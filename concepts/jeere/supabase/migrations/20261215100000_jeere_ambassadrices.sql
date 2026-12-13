-- Jehre — le programme « Ambassadrices » (décidé par Kelly le 13 décembre 2026) : le parrainage paie en argent.
--   * Une amie achète un modèle avec le lien (ou le code) : sa marraine gagne 10 % du prix du modèle. L'amie garde ses
--     10 % de réduction. Le gain est « en attente », puis « disponible » 14 jours après le paiement (le temps d'un
--     remboursement) ; annulé si le paiement est remboursé ou payé avec la carte de la marraine.
--   * Un site sur mesure vendu grâce à elle : 15 % de ce que la cliente a payé, saisi par l'équipe dans Atlas.
--   * Tout le monde peut gagner : il suffit d'un compte Jehre (pas besoin de boutique).
--   * Retrait de tout le disponible d'une monnaie, à partir de 10 000 F (ou 20 $ CA), par Wave, Orange Money, MTN, Moov,
--     PayPal ou Interac ; l'équipe fait le virement à la main puis le marque « Payé » dans Atlas.
-- Remplace le crédit Stripe du parrainage du 4 décembre (aucun crédit n'avait encore été versé).
-- Deux tables neuves ; aucune table existante n'est modifiée. Qui écrit : seulement le serveur (fonctions billing et
-- atlas, avec la clé de service) et request_referral_payout ci-dessous, qui vérifie le montant disponible. Chacune lit
-- les siens par my_earnings().

create schema if not exists private;

/* ------------------------------------------------------------------ 1. ses gains */
create table if not exists public.referral_earnings (
  id            uuid primary key default gen_random_uuid(),
  referrer      uuid not null references auth.users (id) on delete cascade,     -- l'ambassadrice
  referral_id   uuid references public.referrals (id) on delete set null,       -- l'amie venue par son lien (modèle)
  kind          text not null check (kind in ('modele', 'site')),
  client        text not null default '',                                       -- son prénom, ou le nom de la cliente du site
  label         text not null default '',                                       -- « SOYEUSE », « Site sur mesure »
  base_amount   integer not null check (base_amount > 0),                       -- le prix de référence (F CFA, ou centimes de $ CA)
  rate          numeric not null check (rate > 0 and rate < 1),                 -- 0,10 ou 0,15
  amount        integer not null check (amount > 0),                            -- son gain, dans la même monnaie
  currency      text not null check (currency in ('xof', 'cad')),
  source_ref    text not null,                                                  -- le paiement d'origine (jamais deux fois)
  status        text not null default 'en_attente' check (status in ('en_attente', 'disponible', 'annule')),
  available_at  timestamptz not null,                                           -- paiement + 14 jours
  cancel_reason text,
  note          text,
  created_by    text not null default 'billing',                                -- « billing » ou l'e-mail de l'équipe
  created_at    timestamptz not null default now(),
  unique (kind, source_ref)
);
create index if not exists referral_earnings_referrer_idx on public.referral_earnings (referrer, created_at desc);
create index if not exists referral_earnings_due_idx on public.referral_earnings (available_at) where status = 'en_attente';
alter table public.referral_earnings enable row level security;

/* ------------------------------------------------------------------ 2. ses retraits */
create table if not exists public.referral_payouts (
  id            uuid primary key default gen_random_uuid(),
  referrer      uuid not null references auth.users (id) on delete cascade,
  amount        integer not null check (amount > 0),
  currency      text not null check (currency in ('xof', 'cad')),
  method        text not null check (method in ('wave', 'orange', 'mtn', 'moov', 'paypal', 'interac')),
  account       text not null check (char_length(btrim(account)) between 6 and 120),   -- numéro, ou e-mail PayPal / Interac
  status        text not null default 'demande' check (status in ('demande', 'paye', 'annule')),
  requested_at  timestamptz not null default now(),
  paid_at       timestamptz,
  paid_by       text,
  reference     text,                                                           -- la référence du virement
  cancel_reason text,
  notified_at   timestamptz,                                                    -- l'équipe prévenue (fonction billing, chaque heure)
  check (amount >= case when currency = 'xof' then 10000 else 2000 end)
);
-- une demande à la fois par monnaie
create unique index if not exists referral_payouts_one_open on public.referral_payouts (referrer, currency) where status = 'demande';
create index if not exists referral_payouts_open_idx on public.referral_payouts (requested_at) where status = 'demande';
alter table public.referral_payouts enable row level security;

/* ------------------------------------------------------------------ 3. ce qu'elle peut retirer (par monnaie) */
create or replace function private.referral_balance(uid uuid, cur text) returns integer
language sql stable security definer set search_path = public as $$
  select greatest(0,
    coalesce((select sum(amount) from public.referral_earnings where referrer = uid and currency = cur and status = 'disponible'), 0)
    - coalesce((select sum(amount) from public.referral_payouts where referrer = uid and currency = cur and status in ('demande', 'paye')), 0))::integer
$$;
revoke all on function private.referral_balance(uuid, text) from public, anon, authenticated;

/* ------------------------------------------------------------------ 4. pour elle : ses gains et ses retraits */
create or replace function public.my_earnings() returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'login'; end if;
  return jsonb_build_object(
    'balances', (select coalesce(jsonb_agg(jsonb_build_object(
        'currency', c.cur,
        'pending', coalesce((select sum(amount) from public.referral_earnings where referrer = me and currency = c.cur and status = 'en_attente'), 0),
        'available', private.referral_balance(me, c.cur),
        'requested', coalesce((select sum(amount) from public.referral_payouts where referrer = me and currency = c.cur and status = 'demande'), 0),
        'paid', coalesce((select sum(amount) from public.referral_payouts where referrer = me and currency = c.cur and status = 'paye'), 0))
        order by c.cur desc), '[]'::jsonb)
      from (select distinct currency as cur from public.referral_earnings where referrer = me
            union select distinct currency from public.referral_payouts where referrer = me) c),
    'earnings', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', e.id, 'kind', e.kind, 'client', e.client, 'label', e.label, 'amount', e.amount, 'currency', e.currency,
        'status', e.status, 'availableAt', e.available_at, 'createdAt', e.created_at, 'cancelReason', e.cancel_reason)
        order by e.created_at desc), '[]'::jsonb) from public.referral_earnings e where e.referrer = me),
    'payouts', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'amount', p.amount, 'currency', p.currency, 'method', p.method, 'status', p.status,
        'requestedAt', p.requested_at, 'paidAt', p.paid_at, 'cancelReason', p.cancel_reason)
        order by p.requested_at desc), '[]'::jsonb) from public.referral_payouts p where p.referrer = me)
  );
end $$;
revoke all on function public.my_earnings() from public, anon;
grant execute on function public.my_earnings() to authenticated;

/* ------------------------------------------------------------------ 5. elle demande son retrait : tout le disponible */
create or replace function public.request_referral_payout(p_currency text, p_method text, p_account text) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare me uuid := auth.uid(); cur text := lower(coalesce(p_currency, '')); amt integer; low integer; acc text := btrim(coalesce(p_account, ''));
begin
  if me is null then return jsonb_build_object('ok', false, 'reason', 'login'); end if;
  if cur not in ('xof', 'cad') then return jsonb_build_object('ok', false, 'reason', 'currency'); end if;
  if p_method not in ('wave', 'orange', 'mtn', 'moov', 'paypal', 'interac') then return jsonb_build_object('ok', false, 'reason', 'method'); end if;
  if char_length(acc) < 6 or char_length(acc) > 120 then return jsonb_build_object('ok', false, 'reason', 'account'); end if;
  if p_method in ('paypal', 'interac') and acc !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('ok', false, 'reason', 'account'); end if;
  if p_method not in ('paypal', 'interac') and length(regexp_replace(acc, '\D', '', 'g')) < 8 then return jsonb_build_object('ok', false, 'reason', 'account'); end if;
  -- one request at a time: two clicks never ask twice
  perform pg_advisory_xact_lock(hashtext('referral_payout:' || me::text || ':' || cur));
  if exists (select 1 from public.referral_payouts where referrer = me and currency = cur and status = 'demande') then
    return jsonb_build_object('ok', false, 'reason', 'open');
  end if;
  amt := private.referral_balance(me, cur);
  low := case when cur = 'xof' then 10000 else 2000 end;
  if amt < low then return jsonb_build_object('ok', false, 'reason', 'min', 'available', amt); end if;
  insert into public.referral_payouts (referrer, amount, currency, method, account) values (me, amt, cur, p_method, acc);
  return jsonb_build_object('ok', true, 'amount', amt, 'currency', cur);
end $$;
revoke all on function public.request_referral_payout(text, text, text) from public, anon;
grant execute on function public.request_referral_payout(text, text, text) to authenticated;

/* ------------------------------------------------------------------ 6. pour Atlas (clé de service) : ce qu'il lui reste */
create or replace function public.referral_left(uid uuid, cur text) returns integer
language sql stable security definer set search_path = public, private as $$ select private.referral_balance(uid, cur) $$;
revoke all on function public.referral_left(uuid, text) from public, anon, authenticated;
grant execute on function public.referral_left(uuid, text) to service_role;
