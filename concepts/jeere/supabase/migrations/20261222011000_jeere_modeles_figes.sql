-- Les modèles figés : chaque boutique garde la copie du modèle qu'elle a achetée (app-react/public/modeles/).
-- Le modèle peut changer ensuite, la boutique ne bouge pas. Rien d'existant n'est modifié.

-- les copies d'un modèle : écrites une fois, jamais modifiées ni effacées
create table if not exists public.model_versions (
  model text not null check (model ~ '^[a-z][a-z0-9-]{1,30}$'),
  version integer not null check (version > 0),
  hash text not null check (hash ~ '^[0-9a-f]{12}$'),
  created_at timestamptz not null default now(),
  primary key (model, version),
  unique (model, hash)
);
-- la copie de chaque boutique, pour chaque modèle qu'elle a acheté
create table if not exists public.store_models (
  store_id uuid not null references public.stores(id) on delete cascade,
  model text not null,
  version integer not null,
  pinned_at timestamptz not null default now(),
  primary key (store_id, model),
  foreign key (model, version) references public.model_versions (model, version)
);
alter table public.model_versions enable row level security;
alter table public.store_models enable row level security;
revoke all on public.model_versions, public.store_models from public, anon, authenticated;

create or replace function public.model_versions_frozen() returns trigger language plpgsql set search_path to '' as $$
begin
  raise exception 'Une version de modèle ne se modifie pas et ne s''efface pas.';
end $$;
revoke all on function public.model_versions_frozen() from public, anon, authenticated;
drop trigger if exists model_versions_frozen on public.model_versions;
create trigger model_versions_frozen before update or delete on public.model_versions
  for each row execute function public.model_versions_frozen();

-- donne à chaque boutique d'un compte la copie de ses modèles : la dernière au moment de l'achat (la première pour un
-- achat plus ancien que les copies). Une copie déjà donnée ne change pas.
create or replace function public.pin_store_models(p_owner uuid) returns void
language sql security definer set search_path to '' as $$
  insert into public.store_models (store_id, model, version)
  select distinct on (s.id, m.model) s.id, m.model,
    coalesce((select max(v.version) from public.model_versions v where v.model = m.model and v.created_at <= m.created_at),
             (select min(v.version) from public.model_versions v where v.model = m.model))
  from public.model_purchases m
  join public.stores s on s.owner = m.user_id and (m.store_id is null or m.store_id = s.id)
  where m.user_id = p_owner and exists (select 1 from public.model_versions v where v.model = m.model)
  order by s.id, m.model, m.created_at
  on conflict (store_id, model) do nothing;
$$;
revoke all on function public.pin_store_models(uuid) from public, anon, authenticated;
grant execute on function public.pin_store_models(uuid) to service_role;

create or replace function public.on_model_pin() returns trigger
language plpgsql security definer set search_path to '' as $$
declare who uuid;
begin
  if tg_table_name = 'stores' then who := new.owner; else who := new.user_id; end if;
  if who is not null then perform public.pin_store_models(who); end if;
  return new;
exception when others then
  -- un achat ou une boutique n'est jamais empêché : la copie sera donnée à la première visite
  raise warning 'on_model_pin: %', sqlerrm;
  return new;
end $$;
revoke all on function public.on_model_pin() from public, anon, authenticated;
drop trigger if exists model_purchase_pin on public.model_purchases;
create trigger model_purchase_pin after insert or update of user_id, store_id on public.model_purchases
  for each row execute function public.on_model_pin();
drop trigger if exists stores_model_pin on public.stores;
create trigger stores_model_pin after insert or update of owner on public.stores
  for each row execute function public.on_model_pin();

-- la copie qu'une adresse montre : le modèle en service (store_model), ou celui demandé par l'éditeur
create or replace function public.store_model_version(p_slug text, p_model text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m text; s record; r jsonb;
begin
  m := coalesce(p_model, public.store_model(p_slug));
  if m is null then return null; end if;
  select id, owner into s from public.stores where slug = lower(p_slug);
  if not found then return null; end if;
  select jsonb_build_object('model', x.model, 'version', x.version, 'hash', v.hash) into r
    from public.store_models x join public.model_versions v using (model, version) where x.store_id = s.id and x.model = m;
  if r is null and p_model is null then
    perform public.pin_store_models(s.owner);
    select jsonb_build_object('model', x.model, 'version', x.version, 'hash', v.hash) into r
      from public.store_models x join public.model_versions v using (model, version) where x.store_id = s.id and x.model = m;
  end if;
  return r;
end $$;
revoke all on function public.store_model_version(text, text) from public;
grant execute on function public.store_model_version(text, text) to anon, authenticated, service_role;
