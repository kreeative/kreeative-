-- Jehre — le Studio, chantier 8 : publication, réglages du site, langues, statistiques.
-- À APPLIQUER SEULEMENT AVEC L'ACCORD DE LA PROPRIÉTAIRE.
--
-- Aucune table neuve, aucune table existante modifiée (ni studio_sites, ni studio_versions, ni store_visits).
-- Quatre fonctions :
--   1. studio_publish_history : les publications d'un site (les versions « Publié » que studio_publish écrit déjà),
--      avec l'adresse e-mail de qui a publié. Réservée à l'équipe du Studio.
--   2. studio_redirects : les redirections du site publié (published_doc -> 'redirects'), lues par l'adresse de la
--      boutique (route « vitrine ») pour un site Studio seulement. Publique comme studio_page : elle ne donne que ce
--      que le site publié sert déjà.
--   3. studio_stats : les visites de la boutique reliée (store_visits, gardées 30 jours) : par jour, les pages les plus
--      vues, les pays. La table ne garde ni la provenance (ref, utm) ni l'appareil : la fonction rend des listes vides
--      pour eux, sans rien ajouter à la table. Réservée à l'équipe du Studio.
--   4. studio_sitemap (remplacée) : un site qui a coupé son plan du site (« Référencement › Plan du site ») ou qui
--      demande à ne pas être référencé n'y figure plus. Le reste est inchangé (voir 20261207130000).

create or replace function public.studio_publish_history(p_site uuid) returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
begin
  if not private.is_studio_editor() then raise exception 'studio'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'createdAt', v.created_at, 'by', u.email) order by v.created_at desc)
    from (select * from public.studio_versions where site_id = p_site and label = 'Publié' order by created_at desc limit 30) v
    left join auth.users u on u.id = v.created_by), '[]'::jsonb);
end $$;

create or replace function public.studio_redirects(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when jsonb_typeof(s.published_doc -> 'redirects') = 'array' then s.published_doc -> 'redirects' else '[]'::jsonb end
    from public.studio_sites s join public.stores st on st.id = s.store_id
    where st.slug = lower(p_slug) and st.published and s.pages is not null
  ), '[]'::jsonb)
$$;

create or replace function public.studio_stats(p_site uuid, p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
declare sid uuid; d int := greatest(1, least(coalesce(p_days, 30), 90));
begin
  if not private.is_studio_editor() then raise exception 'studio'; end if;
  select store_id into sid from public.studio_sites where id = p_site;
  if sid is null then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object(
    'ok', true,
    'kept', 30,
    'total', (select count(distinct visitor) from public.store_visits where store_id = sid and at > now() - make_interval(days => d)),
    'days', coalesce((select jsonb_agg(jsonb_build_object('d', day, 'n', n) order by day)
      from (select (at at time zone 'UTC')::date as day, count(distinct visitor) as n from public.store_visits
            where store_id = sid and at > now() - make_interval(days => d) group by 1) x), '[]'::jsonb),
    'pages', coalesce((select jsonb_agg(jsonb_build_object('path', path, 'n', n) order by n desc)
      from (select coalesce(path, '/') as path, count(distinct visitor) as n from public.store_visits
            where store_id = sid and at > now() - make_interval(days => d) group by 1 order by 2 desc limit 10) x), '[]'::jsonb),
    'countries', coalesce((select jsonb_agg(jsonb_build_object('country', country, 'n', n) order by n desc)
      from (select country, count(distinct visitor) as n from public.store_visits
            where store_id = sid and at > now() - make_interval(days => d) and country is not null group by 1 order by 2 desc limit 8) x), '[]'::jsonb),
    'sources', '[]'::jsonb,
    'devices', '[]'::jsonb
  );
end $$;

create or replace function public.studio_sitemap()
returns table (slug text, published_at timestamptz, paths text[])
language sql
stable
security definer
set search_path = ''
as $$
  select st.slug, s.published_at,
    coalesce(array(
      select p.key from jsonb_each_text(s.pages) p
      where p.key ~ '^/([a-z0-9-]+/)*$'
        and p.value !~ '<meta name="robots" content="noindex">'
      order by p.key
    ), '{}')
  from public.studio_sites s
  join public.stores st on st.id = s.store_id
  where st.published and s.pages is not null and jsonb_typeof(s.pages) = 'object'
    and coalesce(s.published_doc #>> '{seo,sitemap}', 'true') <> 'false'
    and coalesce(s.published_doc #>> '{seo,noindex}', 'false') <> 'true'
  limit 5000;
$$;

revoke all on function public.studio_publish_history(uuid), public.studio_stats(uuid, int) from public, anon;
grant execute on function public.studio_publish_history(uuid), public.studio_stats(uuid, int) to authenticated;
revoke all on function public.studio_redirects(text) from public;
grant execute on function public.studio_redirects(text) to anon, authenticated;
revoke all on function public.studio_sitemap() from public, anon, authenticated;
grant execute on function public.studio_sitemap() to service_role;
