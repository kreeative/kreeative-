-- Jehre — le nouveau Studio (chantier 1, décidé par Kelly le 4 décembre 2026) : l'outil de la fondatrice et de son
-- équipe, comme Framer, branché sur les données de Jehre. Un site Studio est relié à une boutique ; publié, il remplace
-- à son adresse (<boutique>.store.jehre.com, ou son domaine) le modèle qu'elle avait. Ses produits, prestations et
-- commandes ne changent pas.
-- Deux tables neuves ; aucune table existante n'est modifiée. Pas de règle ouverte : le Studio passe par les fonctions
-- ci-dessous (réservées à l'équipe : rôle fondatrice ou admin dans jehre_admins, ou adresse dans site_editors), et
-- l'adresse publique lit seulement la page publiée (studio_page).

create table if not exists public.studio_sites (
  id            uuid primary key default gen_random_uuid(),
  store_id      uuid not null unique references public.stores (id) on delete cascade,  -- un site Studio par boutique
  name          text not null default 'Nouveau site',
  doc           jsonb not null default '{}'::jsonb,        -- le brouillon (le document du Studio)
  published_doc jsonb,                                     -- le document publié
  pages         jsonb,                                     -- les pages publiées : { "/": "<!doctype html>…", … }
  published_at  timestamptz,
  created_at    timestamptz not null default now(),
  created_by    uuid references auth.users (id) on delete set null,
  updated_at    timestamptz not null default now(),
  updated_by    uuid references auth.users (id) on delete set null
);
alter table public.studio_sites enable row level security;

create table if not exists public.studio_versions (
  id         uuid primary key default gen_random_uuid(),
  site_id    uuid not null references public.studio_sites (id) on delete cascade,
  label      text,
  doc        jsonb not null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);
create index if not exists studio_versions_site_idx on public.studio_versions (site_id, created_at desc);
alter table public.studio_versions enable row level security;

create or replace function private.is_studio_editor() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from auth.users u
    where u.id = auth.uid() and (
      exists (select 1 from public.jehre_admins a where lower(a.email) = lower(u.email) and a.role in ('fondatrice', 'admin'))
      or exists (select 1 from public.site_editors e where lower(e.email) = lower(u.email))
    )
  )
$$;

-- Pour le Studio : suis-je de l'équipe ?
create or replace function public.studio_me() returns boolean
language sql stable security definer set search_path = public, private as $$ select private.is_studio_editor() $$;

-- Les sites Studio, avec leur boutique
create or replace function public.studio_list() returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
begin
  if not private.is_studio_editor() then raise exception 'studio'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', s.id, 'name', s.name, 'storeId', s.store_id, 'slug', st.slug, 'storeName', st.fiche->'store'->>'name',
      'publishedAt', s.published_at, 'updatedAt', s.updated_at) order by s.updated_at desc)
    from public.studio_sites s join public.stores st on st.id = s.store_id), '[]'::jsonb);
end $$;

-- Les boutiques qu'on peut relier à un nouveau site
create or replace function public.studio_stores() returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
begin
  if not private.is_studio_editor() then raise exception 'studio'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', st.id, 'slug', st.slug, 'name', st.fiche->'store'->>'name', 'published', st.published,
      'hasSite', exists (select 1 from public.studio_sites s where s.store_id = st.id)) order by st.slug)
    from public.stores st), '[]'::jsonb);
end $$;

create or replace function public.studio_create(p_store uuid, p_name text, p_doc jsonb) returns uuid
language plpgsql security definer set search_path = public, private as $$
declare nid uuid;
begin
  if not private.is_studio_editor() then raise exception 'studio'; end if;
  insert into public.studio_sites (store_id, name, doc, created_by, updated_by)
  values (p_store, left(coalesce(nullif(trim(p_name), ''), 'Nouveau site'), 80), coalesce(p_doc, '{}'::jsonb), auth.uid(), auth.uid())
  returning id into nid;
  return nid;
end $$;

-- Le site entier (brouillon, publié, boutique)
create or replace function public.studio_get(p_site uuid) returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
begin
  if not private.is_studio_editor() then raise exception 'studio'; end if;
  return (select jsonb_build_object('id', s.id, 'name', s.name, 'storeId', s.store_id, 'slug', st.slug, 'storeName', st.fiche->'store'->>'name',
      'customDomain', case when st.domain_status = 'verified' then st.custom_domain end,
      'doc', s.doc, 'publishedDoc', s.published_doc, 'publishedAt', s.published_at, 'updatedAt', s.updated_at)
    from public.studio_sites s join public.stores st on st.id = s.store_id where s.id = p_site);
end $$;

-- Enregistrer le brouillon. p_base : l'updated_at lu ; s'il a changé entre-temps, rien n'est écrit (conflict).
create or replace function public.studio_save(p_site uuid, p_doc jsonb, p_name text default null, p_base timestamptz default null) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare cur timestamptz; now_ timestamptz := now();
begin
  if not private.is_studio_editor() then raise exception 'studio'; end if;
  select updated_at into cur from public.studio_sites where id = p_site for update;
  if cur is null then return jsonb_build_object('ok', false, 'reason', 'missing'); end if;
  if p_base is not null and cur <> p_base then return jsonb_build_object('ok', false, 'reason', 'conflict', 'updatedAt', cur); end if;
  update public.studio_sites set doc = p_doc, name = coalesce(left(nullif(trim(p_name), ''), 80), name), updated_at = now_, updated_by = auth.uid() where id = p_site;
  return jsonb_build_object('ok', true, 'updatedAt', now_);
end $$;

-- Publier : le document et ses pages HTML déjà fabriquées par le Studio (au plus 2 Mo par page, 40 pages)
create or replace function public.studio_publish(p_site uuid, p_doc jsonb, p_pages jsonb) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare k text; v jsonb; n int := 0;
begin
  if not private.is_studio_editor() then raise exception 'studio'; end if;
  if jsonb_typeof(p_pages) <> 'object' or not (p_pages ? '/') then return jsonb_build_object('ok', false, 'reason', 'pages'); end if;
  for k, v in select * from jsonb_each(p_pages) loop
    n := n + 1;
    if n > 40 or k !~ '^/([a-z0-9-]+/)*$' or jsonb_typeof(v) <> 'string' or length(v #>> '{}') > 2000000 then
      return jsonb_build_object('ok', false, 'reason', 'pages');
    end if;
  end loop;
  update public.studio_sites set published_doc = p_doc, pages = p_pages, published_at = now(), updated_by = auth.uid() where id = p_site;
  insert into public.studio_versions (site_id, label, doc, created_by) values (p_site, 'Publié', p_doc, auth.uid());
  return jsonb_build_object('ok', true, 'publishedAt', now());
end $$;

create or replace function public.studio_unpublish(p_site uuid) returns jsonb
language plpgsql security definer set search_path = public, private as $$
begin
  if not private.is_studio_editor() then raise exception 'studio'; end if;
  update public.studio_sites set pages = null, published_at = null where id = p_site;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.studio_versions_list(p_site uuid) returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
begin
  if not private.is_studio_editor() then raise exception 'studio'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'label', v.label, 'createdAt', v.created_at) order by v.created_at desc)
    from (select * from public.studio_versions where site_id = p_site order by created_at desc limit 50) v), '[]'::jsonb);
end $$;

create or replace function public.studio_version_save(p_site uuid, p_label text, p_doc jsonb) returns uuid
language plpgsql security definer set search_path = public, private as $$
declare nid uuid;
begin
  if not private.is_studio_editor() then raise exception 'studio'; end if;
  insert into public.studio_versions (site_id, label, doc, created_by) values (p_site, left(nullif(trim(p_label), ''), 80), p_doc, auth.uid()) returning id into nid;
  return nid;
end $$;

create or replace function public.studio_version_get(p_version uuid) returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
begin
  if not private.is_studio_editor() then raise exception 'studio'; end if;
  return (select doc from public.studio_versions where id = p_version);
end $$;

-- L'adresse publique de la boutique : sa page Studio publiée (null si la boutique n'a pas de site Studio publié)
create or replace function public.studio_page(p_slug text, p_path text) returns text
language sql stable security definer set search_path = public as $$
  select s.pages ->> p_path
  from public.studio_sites s join public.stores st on st.id = s.store_id
  where st.slug = lower(p_slug) and st.published and s.pages is not null
$$;
-- La boutique a-t-elle un site Studio publié ? (pour qu'une page absente ne retombe pas sur le modèle)
create or replace function public.studio_published(p_slug text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.studio_sites s join public.stores st on st.id = s.store_id where st.slug = lower(p_slug) and st.published and s.pages is not null)
$$;

revoke all on function public.studio_me(), public.studio_list(), public.studio_stores(), public.studio_create(uuid, text, jsonb), public.studio_get(uuid),
  public.studio_save(uuid, jsonb, text, timestamptz), public.studio_publish(uuid, jsonb, jsonb), public.studio_unpublish(uuid),
  public.studio_versions_list(uuid), public.studio_version_save(uuid, text, jsonb), public.studio_version_get(uuid) from public, anon;
grant execute on function public.studio_me(), public.studio_list(), public.studio_stores(), public.studio_create(uuid, text, jsonb), public.studio_get(uuid),
  public.studio_save(uuid, jsonb, text, timestamptz), public.studio_publish(uuid, jsonb, jsonb), public.studio_unpublish(uuid),
  public.studio_versions_list(uuid), public.studio_version_save(uuid, text, jsonb), public.studio_version_get(uuid) to authenticated;
revoke all on function public.studio_page(text, text), public.studio_published(text) from public;
grant execute on function public.studio_page(text, text), public.studio_published(text) to anon, authenticated;
revoke all on function private.is_studio_editor() from public, anon, authenticated;

-- Le bloc « Code promo » du Studio lit les codes de la boutique reliée : l'équipe du Studio peut les lire (lecture seule).
create policy store_promos_studio_read on public.store_promos for select to authenticated using (private.is_studio_editor());
