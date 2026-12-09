-- Jehre — les gains à verser aux designers (chantier 3, décidé par Kelly le 9 décembre 2026). STRUCTURE SEULEMENT :
-- aucun paiement réel n'est branché ici, aucun webhook n'est touché.
-- ÉCRITE, PAS ENCORE APPLIQUÉE. À appliquer après 20261212100000_jeere_designers.sql. Trois tables neuves ; aucune
-- table existante n'est modifiée.
--
-- Les règles (les mêmes constantes sont dans app-react/src/lib/gallery.ts) :
--   * vente d'un template : 70 % au designer, disponibles quand Stripe a réglé les fonds (la date « available_on » du
--     paiement sur le solde Stripe) ; annulée si remboursée ;
--   * recommandation : 20 % du PREMIER paiement de la personne venue par le lien du designer, UNE SEULE FOIS ;
--     disponible 14 jours après ce paiement (comme le parrainage) ; annulée si remboursée ;
--   * retrait : 10 000 F au moins, par Wave, Orange Money, MTN, Moov ou Interac ; l'équipe fait le virement à la main
--     dans Atlas, puis « Payé ».
-- Qui écrit : seulement le serveur (la fonction billing quand elle sera branchée, la fonction atlas, et
-- request_designer_payout ci-dessous, qui vérifie le montant disponible). Le designer lit les siens.

create schema if not exists private;

create or replace function private.gains_rules() returns jsonb
language sql immutable as $$
  select jsonb_build_object('designer_share', 0.70, 'referral_share', 0.20, 'referral_hold_days', 14, 'payout_min', 10000)
$$;
revoke all on function private.gains_rules() from public, anon, authenticated;

/* ------------------------------------------------------------------ 1. qui a été recommandé par qui */
create table if not exists public.designer_referrals (
  user_id     uuid primary key references auth.users (id) on delete cascade,   -- la personne recommandée (une fois)
  designer_id uuid not null references public.designers (id) on delete cascade,
  created_at  timestamptz not null default now(),
  check (user_id <> designer_id)
);
alter table public.designer_referrals enable row level security;
drop policy if exists "designer_referrals: own" on public.designer_referrals;
create policy "designer_referrals: own" on public.designer_referrals for select to authenticated using (designer_id = (select auth.uid()));

/* ------------------------------------------------------------------ 2. ses gains (ventes et commissions) */
create table if not exists public.designer_earnings (
  id            uuid primary key default gen_random_uuid(),
  designer_id   uuid not null references public.designers (id) on delete cascade,
  kind          text not null check (kind in ('vente', 'commission')),
  amount        integer not null check (amount > 0),              -- F CFA, sa part (70 % ou 20 %)
  base_amount   integer not null check (base_amount > 0),         -- le paiement d'origine
  currency      text not null default 'xof',
  template_id   uuid references public.designer_templates (id) on delete set null,   -- une vente
  referred_user uuid references auth.users (id) on delete set null,                -- une commission
  source_ref    text not null,                                    -- le paiement Stripe (unique : jamais deux fois)
  status        text not null default 'en_attente' check (status in ('en_attente', 'disponible', 'annule')),
  available_at  timestamptz not null,                             -- fonds réglés (vente) ou paiement + 14 jours
  cancel_reason text,
  created_at    timestamptz not null default now(),
  unique (kind, source_ref),
  check ((kind = 'vente' and template_id is not null) or (kind = 'commission' and referred_user is not null))
);
-- une seule commission par personne recommandée
create unique index if not exists designer_earnings_one_commission on public.designer_earnings (referred_user) where kind = 'commission';
create index if not exists designer_earnings_designer_idx on public.designer_earnings (designer_id, created_at desc);
alter table public.designer_earnings enable row level security;
drop policy if exists "designer_earnings: own" on public.designer_earnings;
create policy "designer_earnings: own" on public.designer_earnings for select to authenticated using (designer_id = (select auth.uid()));

/* ------------------------------------------------------------------ 3. ses retraits */
create table if not exists public.designer_payouts (
  id           uuid primary key default gen_random_uuid(),
  designer_id  uuid not null references public.designers (id) on delete cascade,
  amount       integer not null check (amount >= 10000),
  method       text not null check (method in ('wave', 'orange', 'mtn', 'moov', 'interac')),
  account      text not null check (char_length(btrim(account)) between 6 and 120),   -- numéro ou e-mail Interac
  status       text not null default 'demande' check (status in ('demande', 'paye', 'annule')),
  requested_at timestamptz not null default now(),
  paid_at      timestamptz,
  paid_by      text,
  reference    text,                                               -- la référence du virement, notée par l'équipe
  cancel_reason text
);
-- une demande à la fois
create unique index if not exists designer_payouts_one_open on public.designer_payouts (designer_id) where status = 'demande';
create index if not exists designer_payouts_open_idx on public.designer_payouts (requested_at) where status = 'demande';
alter table public.designer_payouts enable row level security;
drop policy if exists "designer_payouts: own" on public.designer_payouts;
create policy "designer_payouts: own" on public.designer_payouts for select to authenticated using (designer_id = (select auth.uid()));

-- Aucune règle d'écriture pour le navigateur : seulement le serveur.
revoke insert, update, delete on public.designer_referrals, public.designer_earnings, public.designer_payouts from anon, authenticated;
grant select on public.designer_referrals, public.designer_earnings, public.designer_payouts to authenticated;

/* ------------------------------------------------------------------ 4. son solde, et sa demande de retrait */
-- disponible = gains non annulés dont la date est passée − retraits demandés ou payés ; en attente = les autres
create or replace function private.designer_balance_of(uid uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with e as (
    select coalesce(sum(amount) filter (where status <> 'annule' and available_at <= now()), 0) as ready,
           coalesce(sum(amount) filter (where status <> 'annule' and available_at > now()), 0) as waiting,
           min(available_at) filter (where status <> 'annule' and available_at > now()) as next_at
    from public.designer_earnings where designer_id = uid
  ), p as (
    select coalesce(sum(amount) filter (where status in ('demande', 'paye')), 0) as taken,
           coalesce(sum(amount) filter (where status = 'paye'), 0) as paid,
           coalesce(sum(amount) filter (where status = 'demande'), 0) as asked
    from public.designer_payouts where designer_id = uid
  )
  select jsonb_build_object('available', greatest(e.ready - p.taken, 0), 'pending', e.waiting, 'next_at', e.next_at, 'paid', p.paid, 'asked', p.asked)
  from e, p
$$;
revoke all on function private.designer_balance_of(uuid) from public, anon, authenticated;

create or replace function public.my_designer_balance() returns jsonb
language sql stable security definer set search_path = public, private as $$
  select case when auth.uid() is null then null else private.designer_balance_of(auth.uid()) end
$$;

-- « Retirer » : le serveur vérifie tout (designer actif, minimum, montant disponible, une demande à la fois, moyen).
create or replace function public.request_designer_payout(p_amount integer, p_method text, p_account text) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  uid uuid := auth.uid();
  bal jsonb;
  minimum int := (private.gains_rules() ->> 'payout_min')::int;
begin
  if uid is null then return jsonb_build_object('ok', false, 'reason', 'login'); end if;
  if not exists (select 1 from public.designers d where d.id = uid and d.status = 'actif') then return jsonb_build_object('ok', false, 'reason', 'designer'); end if;
  if p_method is null or p_method not in ('wave', 'orange', 'mtn', 'moov', 'interac') then return jsonb_build_object('ok', false, 'reason', 'method'); end if;
  if p_account is null or char_length(btrim(p_account)) not between 6 and 120 then return jsonb_build_object('ok', false, 'reason', 'account'); end if;
  if p_amount is null or p_amount < minimum then return jsonb_build_object('ok', false, 'reason', 'min', 'min', minimum); end if;
  if exists (select 1 from public.designer_payouts where designer_id = uid and status = 'demande') then return jsonb_build_object('ok', false, 'reason', 'open'); end if;
  perform pg_advisory_xact_lock(hashtext('designer_payout:' || uid::text));
  bal := private.designer_balance_of(uid);
  if p_amount > (bal ->> 'available')::int then return jsonb_build_object('ok', false, 'reason', 'balance', 'available', (bal ->> 'available')::int); end if;
  insert into public.designer_payouts (designer_id, amount, method, account) values (uid, p_amount, p_method, btrim(p_account));
  return jsonb_build_object('ok', true, 'balance', private.designer_balance_of(uid));
end $$;

revoke all on function public.my_designer_balance(), public.request_designer_payout(integer, text, text) from public, anon;
grant execute on function public.my_designer_balance(), public.request_designer_payout(integer, text, text) to authenticated;

-- La double vérification (migration 20261210100000), si elle est déjà là : la même règle restrictive sur ces tables.
do $$
declare t text;
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'jehre_second_factor_ok') then
    foreach t in array array['designer_referrals', 'designer_earnings', 'designer_payouts'] loop
      execute format('drop policy if exists jehre_second_factor on public.%I', t);
      execute format('create policy jehre_second_factor on public.%I as restrictive for all to authenticated using ((select public.jehre_second_factor_ok())) with check ((select public.jehre_second_factor_ok()))', t);
    end loop;
  end if;
end $$;
