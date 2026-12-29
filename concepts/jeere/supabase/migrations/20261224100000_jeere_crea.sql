-- Jehre Créa (crea.jehre.com): the creatives' own space, apart from the stores. The same Jehre account (auth.users),
-- nothing shared with the stores' tables. Chantier 1: her details, her clients, her quotes (« devis ») with their own
-- page layout, signed and paid by her client on a page of their own (the `crea-devis` function, by the quote's token).
-- Idempotent: every object is created only if missing, and the policies are dropped before being made again.

-- ---------------------------------------------------------------- her details (once): shown on every quote
create table if not exists public.crea_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 80),           -- her name or her studio's
  job text not null default '' check (char_length(job) <= 80),             -- « Web & graphic designer »
  logo text not null default '' check (char_length(logo) <= 500),          -- an https:// image
  email text not null default '' check (char_length(email) <= 120),
  phone text not null default '' check (char_length(phone) <= 30),
  address text not null default '' check (char_length(address) <= 200),
  currency text not null default 'XOF' check (currency in ('XOF', 'CAD', 'EUR', 'USD')),
  pay jsonb not null default '{}'::jsonb,                                  -- { wave, wavePhone, orange, mtn, moov }
  terms text not null default '' check (char_length(terms) <= 3000),       -- her usual conditions
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- her clients
create table if not exists public.crea_clients (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  company text not null default '' check (char_length(company) <= 120),
  whatsapp text not null default '' check (char_length(whatsapp) <= 30),
  email text not null default '' check (char_length(email) <= 120),
  note text not null default '' check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists crea_clients_owner on public.crea_clients (owner, created_at desc);

-- ---------------------------------------------------------------- her layouts (the A4 page she draws, kept to reuse)
create table if not exists public.crea_quote_templates (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users (id) on delete cascade,
  name text not null default 'Mon modèle' check (char_length(name) between 1 and 60),
  layout jsonb not null default '{}'::jsonb check (octet_length(layout::text) <= 200000),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crea_quote_templates_owner on public.crea_quote_templates (owner);

-- ---------------------------------------------------------------- her quotes
create table if not exists public.crea_quotes (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users (id) on delete cascade,
  number integer not null default 0,
  client_id uuid references public.crea_clients (id) on delete set null,
  client jsonb not null default '{}'::jsonb,                 -- { name, company, whatsapp, email } as on the quote
  title text not null default '' check (char_length(title) <= 120),
  lines jsonb not null default '[]'::jsonb check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) <= 40),
  discount bigint not null default 0 check (discount >= 0),  -- in the currency's smallest unit
  currency text not null default 'XOF' check (currency in ('XOF', 'CAD', 'EUR', 'USD')),
  deposit_percent integer not null default 50 check (deposit_percent between 0 and 100),
  delay text not null default '' check (char_length(delay) <= 120),
  revisions integer check (revisions between 0 and 50),
  terms text not null default '' check (char_length(terms) <= 3000),
  valid_until date,
  layout jsonb not null default '{}'::jsonb check (octet_length(layout::text) <= 200000),
  -- written by the base (crea_quotes_compute), never by her browser
  subtotal bigint not null default 0,
  total bigint not null default 0,
  deposit bigint not null default 0,
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  status text not null default 'brouillon' check (status in ('brouillon', 'envoye', 'vu', 'signe', 'acompte', 'solde', 'refuse', 'expire')),
  sent_at timestamptz,
  viewed_at timestamptz,
  signed_at timestamptz,
  signer_name text,
  signature text,                                            -- the drawn signature (a small data:image/png)
  signed_copy jsonb,                                         -- the quote exactly as it was signed
  deposit_paid_at timestamptz,
  balance_asked_at timestamptz,
  balance_paid_at timestamptz,
  refused_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner, number)
);
create index if not exists crea_quotes_owner on public.crea_quotes (owner, created_at desc);

-- ---------------------------------------------------------------- the payments of a quote (deposit, then balance)
create table if not exists public.crea_payments (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.crea_quotes (id) on delete cascade,
  owner uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('acompte', 'solde')),
  method text not null check (method in ('wave', 'orange', 'mtn', 'moov', 'carte', 'especes', 'virement')),
  amount bigint not null check (amount > 0),
  currency text not null,
  status text not null default 'a_verifier' check (status in ('a_verifier', 'paye', 'refuse')),
  proof text,                                                -- the capture of a transfer, in the private bucket
  stripe_session text,
  created_at timestamptz not null default now(),
  verified_at timestamptz
);
create index if not exists crea_payments_quote on public.crea_payments (quote_id);
create index if not exists crea_payments_owner on public.crea_payments (owner, created_at desc);

-- ---------------------------------------------------------------- the totals, the number: always the base's
-- lines: [{ label, detail, qty, price }] with price in the smallest unit (FCFA, or cents)
create or replace function private.crea_quotes_compute() returns trigger
language plpgsql set search_path = public, private as $$
declare s bigint := 0; l jsonb; q numeric; p numeric;
begin
  for l in select * from jsonb_array_elements(coalesce(new.lines, '[]'::jsonb)) loop
    q := greatest(0, least(10000, coalesce(nullif(l->>'qty', '')::numeric, 1)));
    p := greatest(0, least(1e12, coalesce(nullif(l->>'price', '')::numeric, 0)));
    s := s + round(q * p);
  end loop;
  new.subtotal := s;
  new.total := greatest(0, s - least(coalesce(new.discount, 0), s));
  new.deposit := round(new.total * coalesce(new.deposit_percent, 0) / 100.0);
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext('crea_quotes:' || new.owner::text));
    select coalesce(max(number), 0) + 1 into new.number from public.crea_quotes where owner = new.owner;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists crea_quotes_compute on public.crea_quotes;
create trigger crea_quotes_compute before insert or update on public.crea_quotes
  for each row execute function private.crea_quotes_compute();

-- what her browser may never write: the status of a signed or paid quote, the signature, the payments, the token.
-- (The `crea-devis` function writes them with the server key.) Once signed, the quote itself no longer changes.
create or replace function private.crea_quotes_guard() returns trigger
language plpgsql set search_path = public, private as $$
begin
  -- crea_verify_payment (below) says it is the server for its own update
  if auth.role() in ('authenticated', 'anon') and coalesce(current_setting('crea.server', true), '') <> '1' then
    if tg_op = 'INSERT' then
      if new.status <> 'brouillon' or new.signature is not null or new.signed_at is not null or new.deposit_paid_at is not null
        or new.balance_paid_at is not null or new.signed_copy is not null or new.sent_at is not null then
        raise exception 'crea: un nouveau devis commence en brouillon' using errcode = '42501';
      end if;
      return new;
    end if;
    if new.token is distinct from old.token or new.owner is distinct from old.owner or new.number is distinct from old.number
      or new.signature is distinct from old.signature or new.signer_name is distinct from old.signer_name
      or new.signed_at is distinct from old.signed_at or new.signed_copy is distinct from old.signed_copy
      or new.deposit_paid_at is distinct from old.deposit_paid_at or new.balance_paid_at is distinct from old.balance_paid_at
      or new.viewed_at is distinct from old.viewed_at or new.refused_at is distinct from old.refused_at
      or new.sent_at is distinct from old.sent_at or new.balance_asked_at is distinct from old.balance_asked_at then
      raise exception 'crea: champ réservé au serveur' using errcode = '42501';
    end if;
    if new.status is distinct from old.status then
      raise exception 'crea: le statut change par le serveur' using errcode = '42501';
    end if;
    if old.status in ('signe', 'acompte', 'solde') and (new.lines, new.discount, new.currency, new.deposit_percent, new.delay,
      new.revisions, new.terms, new.title, new.client, new.layout) is distinct from (old.lines, old.discount, old.currency,
      old.deposit_percent, old.delay, old.revisions, old.terms, old.title, old.client, old.layout) then
      raise exception 'crea: un devis signé ne se modifie plus' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists crea_quotes_guard on public.crea_quotes;
create trigger crea_quotes_guard before insert or update on public.crea_quotes
  for each row execute function private.crea_quotes_guard();

-- ---------------------------------------------------------------- who reads and writes what: each creative her own
alter table public.crea_profiles enable row level security;
alter table public.crea_clients enable row level security;
alter table public.crea_quote_templates enable row level security;
alter table public.crea_quotes enable row level security;
alter table public.crea_payments enable row level security;

revoke all on public.crea_profiles, public.crea_clients, public.crea_quote_templates, public.crea_quotes, public.crea_payments from anon;
grant select, insert, update on public.crea_profiles to authenticated;
grant select, insert, update, delete on public.crea_clients, public.crea_quote_templates to authenticated;
grant select, insert, update, delete on public.crea_quotes to authenticated;
grant select on public.crea_payments to authenticated;

drop policy if exists crea_profiles_own on public.crea_profiles;
create policy crea_profiles_own on public.crea_profiles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists crea_clients_own on public.crea_clients;
create policy crea_clients_own on public.crea_clients for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
drop policy if exists crea_templates_own on public.crea_quote_templates;
create policy crea_templates_own on public.crea_quote_templates for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
drop policy if exists crea_quotes_own on public.crea_quotes;
create policy crea_quotes_own on public.crea_quotes for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()) and (client_id is null or exists (
    select 1 from public.crea_clients c where c.id = client_id and c.owner = (select auth.uid()))));
-- a signed or paid quote stays (her records and her client's): only a draft, a sent or a refused one is deleted
drop policy if exists crea_quotes_delete on public.crea_quotes;
create policy crea_quotes_delete on public.crea_quotes as restrictive for delete to authenticated
  using (status in ('brouillon', 'envoye', 'vu', 'refuse', 'expire'));
drop policy if exists crea_payments_own on public.crea_payments;
create policy crea_payments_own on public.crea_payments for select to authenticated
  using (owner = (select auth.uid()));

-- the account's double check (as on every table of hers)
do $$ declare t text; begin
  foreach t in array array['crea_profiles', 'crea_clients', 'crea_quote_templates', 'crea_quotes', 'crea_payments'] loop
    execute format('drop policy if exists jehre_second_factor on public.%I', t);
    execute format('create policy jehre_second_factor on public.%I as restrictive for all to authenticated using ((select public.jehre_second_factor_ok()))', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- « Paiement reçu » / « Pas reçu » on a transfer
create or replace function public.crea_verify_payment(p_id uuid, p_ok boolean) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare pay public.crea_payments; q public.crea_quotes;
begin
  if auth.uid() is null then raise exception 'login'; end if;
  select * into pay from public.crea_payments where id = p_id and owner = auth.uid() for update;
  if not found then raise exception 'crea: paiement introuvable' using errcode = '42501'; end if;
  if pay.status <> 'a_verifier' then return jsonb_build_object('ok', true, 'status', pay.status); end if;
  update public.crea_payments set status = case when p_ok then 'paye' else 'refuse' end, verified_at = now() where id = p_id;
  if p_ok then
    perform set_config('crea.server', '1', true);
    select * into q from public.crea_quotes where id = pay.quote_id for update;
    if pay.kind = 'acompte' and q.deposit_paid_at is null then
      update public.crea_quotes set deposit_paid_at = now(), status = case when q.status in ('signe', 'vu', 'envoye') then 'acompte' else q.status end where id = q.id;
    elsif pay.kind = 'solde' and q.balance_paid_at is null then
      update public.crea_quotes set balance_paid_at = now(), status = 'solde' where id = q.id;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'status', case when p_ok then 'paye' else 'refuse' end);
end $$;
revoke all on function public.crea_verify_payment(uuid, boolean) from public, anon;
grant execute on function public.crea_verify_payment(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------- her pictures (logo, images of her quotes): public
-- bucket crea-media, each creative writes only under her own folder (<her id>/…), 5 MB at most, images only
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('crea-media', 'crea-media', true, 5000000, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5000000, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];
drop policy if exists crea_media_insert on storage.objects;
create policy crea_media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'crea-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists crea_media_delete on storage.objects;
create policy crea_media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'crea-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
