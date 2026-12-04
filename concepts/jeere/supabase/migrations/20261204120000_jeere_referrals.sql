-- Jehre — le parrainage (décidé par Kelly le 4 décembre 2026) :
--   « 10 % pour toi, 10 % pour ton amie ». L'amie a 10 % de réduction sur son modèle, une seule fois, si elle l'achète
--   dans les 30 jours qui suivent la création de son compte avec le lien (ou le code) de sa marraine. La marraine reçoit
--   10 % du prix de ce modèle, une seule fois, en crédit Jehre, 14 jours après le paiement (le temps d'un remboursement).
--   Pas de limite de nombre. Pas de parrainage de soi-même (même téléphone, ou même carte au moment du crédit).
-- Deux tables neuves ; aucune table existante n'est modifiée. Les tables n'ont pas de règle ouverte : le navigateur
-- passe par les fonctions ci-dessous, la fonction `billing` et Atlas par la clé de service.

create table if not exists public.referral_codes (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  code       text not null unique check (code ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  created_at timestamptz not null default now()
);
alter table public.referral_codes enable row level security;

create table if not exists public.referrals (
  id              uuid primary key default gen_random_uuid(),
  referrer        uuid not null references auth.users (id) on delete cascade,   -- la marraine
  friend          uuid not null unique references auth.users (id) on delete cascade, -- l'amie (une marraine au plus)
  code            text,
  source          text not null default 'lien' check (source in ('lien', 'code', 'atlas')),
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null,                                          -- compte de l'amie + 30 jours
  status          text not null default 'inscrite' check (status in ('inscrite', 'achete', 'credite', 'annulee')),
  model           text,
  currency        text,
  model_price     numeric,           -- prix affiché du modèle (centimes en $ CA, francs en F CFA)
  paid            numeric,           -- ce que l'amie a payé pour le modèle, réduction comprise
  session_id      text,              -- le paiement Stripe (vide : payé hors carte, saisi dans Atlas)
  bought_at       timestamptz,
  credit_due_at   timestamptz,       -- achat + 14 jours
  credit_amount   numeric,
  credit_currency text,
  credited_at     timestamptz,
  credit_ref      text,              -- l'écriture Stripe du crédit
  credit_note     text,              -- Atlas : « déduit à la main (Wave) »…
  cancel_reason   text,
  check (referrer <> friend)
);
create index if not exists referrals_referrer_idx on public.referrals (referrer);
create index if not exists referrals_due_idx on public.referrals (credit_due_at) where status = 'achete';
alter table public.referrals enable row level security;

-- Un code lisible : l'adresse de sa première boutique, sinon son prénom ; unique (« -2 », « -3 »… au besoin).
create or replace function private.referral_slug(t text) returns text language sql immutable as $$
  select trim(both '-' from regexp_replace(lower(translate(coalesce(t, ''), 'ÀÂÄÁÃÉÈÊËÍÎÏÓÔÖÕÚÙÛÜÇàâäáãéèêëíîïóôöõúùûüç', 'AAAAAEEEEIIIOOOOUUUUCaaaaaeeeeiiioooouuuuc')), '[^a-z0-9]+', '-', 'g'))
$$;

create or replace function private.referral_code_of(uid uuid) returns text
language plpgsql security definer set search_path = public, private as $$
declare
  c text; base text; n int := 1;
begin
  select code into c from public.referral_codes where user_id = uid;
  if c is not null then return c; end if;
  select s.slug into base from public.stores s where s.owner = uid order by s.created_at asc limit 1;
  if base is null then
    select private.referral_slug(coalesce(nullif(p.store_name, ''), p.first_name)) into base from public.profiles p where p.id = uid;
  end if;
  base := left(coalesce(base, ''), 34);
  if length(base) < 3 then base := 'amie-' || substr(md5(uid::text), 1, 6); end if;
  c := base;
  while exists (select 1 from public.referral_codes where code = c) loop
    n := n + 1; c := base || '-' || n;
  end loop;
  insert into public.referral_codes (user_id, code) values (uid, c) on conflict (user_id) do nothing;
  select code into c from public.referral_codes where user_id = uid;
  return c;
end $$;

-- Le nom affiché de la marraine : sa première boutique, sinon son prénom
create or replace function private.referral_name_of(uid uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select nullif(trim(s.fiche->'store'->>'name'), '') from public.stores s where s.owner = uid order by s.created_at asc limit 1),
    (select nullif(trim(p.store_name), '') from public.profiles p where p.id = uid),
    (select nullif(trim(p.first_name), '') from public.profiles p where p.id = uid),
    'Une amie')
$$;

-- Mon code de marraine (créé à la première demande)
create or replace function public.my_referral_code() returns text
language plpgsql security definer set search_path = public, private as $$
begin
  if auth.uid() is null then raise exception 'login'; end if;
  return private.referral_code_of(auth.uid());
end $$;

-- Pour la page d'inscription : qui offre les 10 % (le nom seulement ; rien si le code n'existe pas)
create or replace function public.referral_lookup(p_code text) returns text
language sql stable security definer set search_path = public, private as $$
  select private.referral_name_of(c.user_id) from public.referral_codes c where c.code = lower(trim(p_code))
$$;

-- Juste après l'inscription : l'amie rattache son compte à sa marraine
create or replace function public.referral_claim(p_code text, p_source text default 'lien') returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  me uuid := auth.uid(); ref uuid; made timestamptz; my_phone text; her_phone text;
begin
  if me is null then return jsonb_build_object('ok', false, 'reason', 'login'); end if;
  select user_id into ref from public.referral_codes where code = lower(trim(p_code));
  if ref is null then return jsonb_build_object('ok', false, 'reason', 'code'); end if;
  if ref = me then return jsonb_build_object('ok', false, 'reason', 'soi'); end if;
  if exists (select 1 from public.referrals where friend = me) then return jsonb_build_object('ok', false, 'reason', 'deja'); end if;
  select created_at into made from auth.users where id = me;
  if made < now() - interval '30 days' then return jsonb_build_object('ok', false, 'reason', 'ancien'); end if;
  if exists (select 1 from public.model_purchases m where m.user_id = me and m.amount > 0) then return jsonb_build_object('ok', false, 'reason', 'achete'); end if;
  select regexp_replace(coalesce(phone, ''), '\D', '', 'g') into my_phone from public.profiles where id = me;
  select regexp_replace(coalesce(phone, ''), '\D', '', 'g') into her_phone from public.profiles where id = ref;
  if length(my_phone) >= 8 and right(my_phone, 8) = right(her_phone, 8) then return jsonb_build_object('ok', false, 'reason', 'soi'); end if;
  insert into public.referrals (referrer, friend, code, source, expires_at)
  values (ref, me, lower(trim(p_code)), case when p_source = 'code' then 'code' else 'lien' end, made + interval '30 days')
  on conflict (friend) do nothing;
  return jsonb_build_object('ok', true, 'name', private.referral_name_of(ref), 'expiresAt', made + interval '30 days');
end $$;

-- Pour l'amie : son offre en cours (page Modèles)
create or replace function public.my_referral_offer() returns jsonb
language sql stable security definer set search_path = public, private as $$
  select jsonb_build_object('name', private.referral_name_of(r.referrer), 'expiresAt', r.expires_at)
  from public.referrals r where r.friend = auth.uid() and r.status = 'inscrite' and r.expires_at > now()
$$;

-- Pour la marraine : ses amies, étape par étape (jamais l'e-mail ni le téléphone de l'amie)
create or replace function public.my_referrals() returns jsonb
language sql stable security definer set search_path = public, private as $$
  select coalesce(jsonb_agg(x order by x->>'createdAt' desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', r.id,
      'firstName', coalesce(nullif(trim(p.first_name), ''), nullif(trim(u.raw_user_meta_data->>'first_name'), ''), 'Votre amie'),
      'createdAt', r.created_at,
      'expiresAt', r.expires_at,
      'emailConfirmedAt', u.email_confirmed_at,
      'storeCreatedAt', (select min(s.created_at) from public.stores s where s.owner = r.friend),
      'boughtAt', r.bought_at,
      'model', r.model,
      'creditDueAt', r.credit_due_at,
      'creditAmount', r.credit_amount,
      'creditCurrency', r.credit_currency,
      'creditedAt', r.credited_at,
      'status', case when r.status = 'inscrite' and r.expires_at <= now() then 'expiree' else r.status end
    ) as x
    from public.referrals r
    join auth.users u on u.id = r.friend
    left join public.profiles p on p.id = r.friend
    where r.referrer = auth.uid()
  ) t
$$;

revoke all on function public.my_referral_code(), public.referral_claim(text, text), public.my_referral_offer(), public.my_referrals() from public, anon;
grant execute on function public.my_referral_code(), public.referral_claim(text, text), public.my_referral_offer(), public.my_referrals() to authenticated;
revoke all on function public.referral_lookup(text) from public;
grant execute on function public.referral_lookup(text) to anon, authenticated;
revoke all on function private.referral_code_of(uuid), private.referral_name_of(uuid), private.referral_slug(text) from public, anon, authenticated;

-- Chaque heure : les crédits arrivés à 14 jours (fonction billing, action « referrals »)
select cron.schedule('jehre-parrainages', '37 * * * *', $cron$
  select net.http_post(
    url := 'https://aezchxfvzfoqlvzchqyk.supabase.co/functions/v1/billing',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-jeere-cron', (select secret from public.jeere_cron where id = 1)),
    body := '{"action":"referrals"}'::jsonb)
$cron$);
