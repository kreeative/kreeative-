-- Jehre — l'historique d'un ambassadeur (son profil, décidé par Kelly le 15 décembre 2026).
-- Les étapes franchies, avec leur date : devenu ambassadeur, premier filleul, première vente, 5/10/25/50/100 ventes,
-- Comète puis Soleil atteints (même calcul que private.ambassador_tier, vente par vente), premier argent reçu.
-- Aucune table n'est modifiée.
create schema if not exists private;
create or replace function private.ambassador_milestones(uid uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  cur_q timestamptz := date_trunc('quarter', now());
  q timestamptz; lvl int := 0; n int; acc bigint := 0; total int := 0; r record;
  out jsonb := '[]'::jsonb; d timestamptz;
begin
  -- devenu ambassadeur : son lien créé, ou son accueil terminé
  select least(c.created_at, coalesce(a.welcomed_at, c.created_at)) into d
    from public.referral_codes c left join public.ambassador_profiles a on a.user_id = c.user_id where c.user_id = uid;
  if d is null then select welcomed_at into d from public.ambassador_profiles where user_id = uid; end if;
  if d is not null then out := out || jsonb_build_array(jsonb_build_object('kind', 'joined', 'at', d)); end if;
  -- premier filleul
  select min(created_at) into d from public.referrals where referrer = uid;
  if d is not null then out := out || jsonb_build_array(jsonb_build_object('kind', 'first_friend', 'at', d)); end if;
  -- ses ventes, une par une, trimestre par trimestre (comme son palier)
  select date_trunc('quarter', min(created_at)) into q from public.referral_earnings where referrer = uid and status <> 'annule';
  if q is not null then
    loop
      n := 0;
      for r in select created_at, case when currency = 'cad' then base_amount else round(base_amount * 100.0 / 425) end as v
               from public.referral_earnings
               where referrer = uid and status <> 'annule' and created_at >= q and created_at < q + interval '3 months'
               order by created_at loop
        n := n + 1; total := total + 1; acc := acc + r.v;
        if total = 1 then out := out || jsonb_build_array(jsonb_build_object('kind', 'first_sale', 'at', r.created_at));
        elsif total in (5, 10, 25, 50, 100, 250, 500) then out := out || jsonb_build_array(jsonb_build_object('kind', 'sales', 'n', total, 'at', r.created_at)); end if;
        if lvl < 1 and acc >= 100000 then lvl := 1; out := out || jsonb_build_array(jsonb_build_object('kind', 'tier', 'tier', 'comete', 'at', r.created_at)); end if;
        if lvl < 2 and acc >= 300000 then lvl := 2; out := out || jsonb_build_array(jsonb_build_object('kind', 'tier', 'tier', 'soleil', 'at', r.created_at)); end if;
      end loop;
      exit when q >= cur_q;
      if lvl = 2 and n < 3 then lvl := 1; acc := 100000;
      elsif lvl = 1 and n < 6 then lvl := 0; acc := 0; end if;
      q := q + interval '3 months';
    end loop;
  end if;
  -- premier argent reçu
  select min(paid_at) into d from public.referral_payouts where referrer = uid and status = 'paye';
  if d is not null then out := out || jsonb_build_array(jsonb_build_object('kind', 'first_payout', 'at', d)); end if;
  return out;
end $$;
revoke all on function private.ambassador_milestones(uuid) from public, anon, authenticated;

create or replace function public.my_milestones() returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
begin
  if auth.uid() is null then raise exception 'login'; end if;
  return private.ambassador_milestones(auth.uid());
end $$;
revoke all on function public.my_milestones() from public, anon;
grant execute on function public.my_milestones() to authenticated;
