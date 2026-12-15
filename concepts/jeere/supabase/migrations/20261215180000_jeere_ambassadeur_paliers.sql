-- Jehre — les paliers des ambassadeurs (décidé par Kelly le 15 décembre 2026).
--   ⭐ Étoile  : au départ                                         → 10 % d'un modèle, 15 % d'un site sur mesure
--   ☄️ Comète  : quand ses ventes atteignent 1 000 $ CA → 15 % · 20 %
--   ☀️ Soleil  : quand ses ventes atteignent 3 000 $ CA → 20 % · 25 %
-- (Kelly, le 15 : pas « par mois » ni « par trimestre » : quand on atteint. Les ventes s'additionnent ; après une
-- descente, on repart du bas du palier où l'on est.)
-- Les ventes : le prix de référence de ses gains non annulés (un modèle, ce qu'une cliente a payé pour un site) ; les
-- francs CFA comptent à 425 F pour 1 $ CA. On monte tout de suite, dès que le seuil est atteint. Au trimestre suivant,
-- on garde son palier avec au moins 6 ventes (Comète) ou 3 ventes (Soleil) : plus on a vendu, moins il en faut dans le trimestre ; sinon on descend d'un cran.
-- Le pourcentage est celui du palier au moment de la vente. Aucune table n'est modifiée.

create schema if not exists private;

create or replace function private.ambassador_tier(uid uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  cur_q timestamptz := date_trunc('quarter', now());
  q timestamptz; lvl int := 0; earned int; n int := 0; v bigint := 0; acc bigint := 0;
  names text[] := array['etoile', 'comete', 'soleil'];
begin
  select date_trunc('quarter', min(created_at)) into q from public.referral_earnings where referrer = uid and status <> 'annule';
  q := coalesce(q, cur_q);
  loop
    select count(*), coalesce(sum(case when currency = 'cad' then base_amount else round(base_amount * 100.0 / 425) end), 0)
      into n, v from public.referral_earnings
      where referrer = uid and status <> 'annule' and created_at >= q and created_at < q + interval '3 months';
    acc := acc + v;
    earned := case when acc >= 300000 then 2 when acc >= 100000 then 1 else 0 end;
    lvl := greatest(lvl, earned);
    exit when q >= cur_q;
    -- the quarter ends: kept with enough sales, else one step down, back to the bottom of that tier
    if lvl = 2 and n < 3 then lvl := 1; acc := 100000;
    elsif lvl = 1 and n < 6 then lvl := 0; acc := 0; end if;
    q := q + interval '3 months';
  end loop;
  return jsonb_build_object(
    'tier', names[lvl + 1],
    'modelRate', (array[0.10, 0.15, 0.20])[lvl + 1],
    'siteRate', (array[0.15, 0.20, 0.25])[lvl + 1],
    'sales', n,                                   -- ventes du trimestre en cours
    'value', acc,                                 -- ses ventes comptées pour monter, en centimes de $ CA
    'quarterEnd', cur_q + interval '3 months');
end $$;
revoke all on function private.ambassador_tier(uuid) from public, anon, authenticated;

-- pour lui : son palier
create or replace function public.my_tier() returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
begin
  if auth.uid() is null then raise exception 'login'; end if;
  return private.ambassador_tier(auth.uid());
end $$;
revoke all on function public.my_tier() from public, anon;
grant execute on function public.my_tier() to authenticated;

-- pour le serveur (billing, atlas) : le pourcentage d'un nouveau gain
create or replace function public.ambassador_rate(uid uuid, kind text) returns numeric
language sql stable security definer set search_path = public, private as $$
  select (private.ambassador_tier(uid) ->> case when kind = 'site' then 'siteRate' else 'modelRate' end)::numeric
$$;
revoke all on function public.ambassador_rate(uuid, text) from public, anon, authenticated;
grant execute on function public.ambassador_rate(uuid, text) to service_role;

-- pour Atlas : le palier de chaque ambassadeur qui a déjà gagné
create or replace function public.ambassador_tiers() returns jsonb
language sql stable security definer set search_path = public, private as $$
  select coalesce(jsonb_agg(private.ambassador_tier(r.referrer) || jsonb_build_object('id', r.referrer)), '[]'::jsonb)
  from (select distinct referrer from public.referral_earnings) r
$$;
revoke all on function public.ambassador_tiers() from public, anon, authenticated;
grant execute on function public.ambassador_tiers() to service_role;

-- chaque nouveau gain prend le pourcentage de son palier, quel que soit le serveur qui l'écrit (billing, atlas)
create or replace function private.earning_tier_rate() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  new.rate := public.ambassador_rate(new.referrer, new.kind);
  new.amount := greatest(1, round(new.base_amount * new.rate))::integer;
  return new;
end $$;
drop trigger if exists referral_earnings_tier_rate on public.referral_earnings;
create trigger referral_earnings_tier_rate before insert on public.referral_earnings
  for each row execute function private.earning_tier_rate();
