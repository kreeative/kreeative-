-- Jehre — sécurité de la monétisation (audit du 22 décembre 2026). Rejouable sans risque (idempotente).
-- Aucune donnée existante n'est changée : les essais déjà accordés restent, les boutiques déjà en ligne restent.

-- 1. Publication : une boutique sans formule (plan 'gratuit', dont celles coupées à la fin de l'essai) ne se remet
--    pas en ligne par elle-même (PATCH stores published=true avec sa session). Le passage à « en ligne » d'une boutique
--    sans formule n'est permis qu'au serveur (fonctions avec la clé de service, tâches planifiées).
create or replace function private.stores_publish_guard()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.published and not coalesce(old.published, false)
     and coalesce(new.plan, 'gratuit') = 'gratuit'
     and coalesce(auth.role(), '') in ('authenticated', 'anon') then
    raise exception 'Choisissez une formule pour mettre votre boutique en ligne.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists stores_publish_guard on public.stores;
create trigger stores_publish_guard before update of published on public.stores
  for each row execute function private.stores_publish_guard();

-- 2. Le mois offert : seulement avec un modèle PAYÉ, une seule fois par compte (même si elle supprime sa boutique et
--    en recrée une, même avec deux boutiques créées en même temps).
create table if not exists public.trial_grants (
  user_id uuid primary key references auth.users(id) on delete cascade,
  store_id uuid,
  granted_at timestamptz not null default now()
);
alter table public.trial_grants enable row level security;
revoke all on public.trial_grants from anon, authenticated;
-- les essais déjà donnés comptent (une seule fois par compte)
insert into public.trial_grants (user_id, store_id, granted_at)
  select distinct on (s.owner) s.owner, s.id, coalesce(s.created_at, now()) from public.stores s
  where s.owner is not null and (s.plan_promo like 'essai%' or s.plan_promo like 'lancement%')
  order by s.owner, s.created_at
on conflict (user_id) do nothing;

create or replace function public.grant_model_trial(p_store uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare st public.stores; o public.launch_offer; m int; got uuid;
begin
  select * into st from public.stores where id = p_store;
  if st.id is null or st.owner is null or st.plan <> 'gratuit' then return; end if;
  -- un modèle réellement payé (pas un modèle à 0, pas un achat remboursé ou contesté)
  if not exists (select 1 from public.model_purchases mp where mp.user_id = st.owner and mp.amount > 0 and mp.revoked_at is null) then return; end if;
  -- une seule fois par compte : la ligne se pose ou rien (atomique, même avec deux appels en même temps)
  insert into public.trial_grants (user_id, store_id) values (st.owner, st.id) on conflict (user_id) do nothing returning user_id into got;
  if got is null then return; end if;
  select * into o from public.launch_offer where id = 1;
  m := greatest(1, coalesce(o.trial_months, 1));
  update public.stores set plan = 'essentiel', plan_until = now() + make_interval(months => m), plan_promo = 'essai' where id = st.id;
end $$;
revoke all on function public.grant_model_trial(uuid) from public, anon, authenticated;

-- la création d'une boutique ne donne plus d'essai sans modèle payé (l'ancien déclencheur donnait un mois à toute
-- première boutique) : elle passe par la règle du modèle ci-dessus
drop trigger if exists stores_launch on public.stores;
create trigger stores_launch after insert on public.stores for each row execute function public.grant_launch_store();

-- 3. Un modèle remboursé ou contesté n'est plus servi (le webhook `billing` remplit revoked_at)
alter table public.model_purchases add column if not exists revoked_at timestamptz;
alter table public.model_purchases add column if not exists revoked_reason text;
create or replace function public.store_model(p_slug text)
returns text language sql stable security definer set search_path to '' as $$
  select m.model from public.model_purchases m join public.stores s on s.owner = m.user_id
  where s.slug = lower(p_slug) and s.published and (m.store_id is null or m.store_id = s.id) and m.revoked_at is null
  order by (m.model = (s.fiche -> 'store' ->> 'model')) desc, m.created_at desc limit 1;
$$;

-- 4. Codes promo : une utilisation est prise d'un coup, jamais au-delà de max_uses (deux commandes en même temps ne
--    passent pas avec un code à usage unique). p_delta -1 rend l'utilisation si la commande n'est pas enregistrée.
create or replace function public.jeere_use_promo(p_id uuid, p_delta int default 1)
returns boolean language plpgsql security definer set search_path to '' as $$
declare n int;
begin
  if p_delta >= 0 then
    update public.store_promos set uses = coalesce(uses, 0) + 1
      where id = p_id and active and (ends_at is null or ends_at > now()) and (max_uses is null or coalesce(uses, 0) < max_uses);
  else
    update public.store_promos set uses = greatest(0, coalesce(uses, 0) - 1) where id = p_id;
  end if;
  get diagnostics n = row_count;
  return n = 1;
end $$;
revoke all on function public.jeere_use_promo(uuid, int) from public, anon, authenticated;
grant execute on function public.jeere_use_promo(uuid, int) to service_role;
