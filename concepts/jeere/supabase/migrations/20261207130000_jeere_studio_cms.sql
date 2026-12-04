-- Jehre — le CMS du Studio (chantier 7). À APPLIQUER SEULEMENT AVEC L'ACCORD DE LA PROPRIÉTAIRE.
--
-- Les collections et leurs éléments vivent dans le document du site (studio_sites.doc, champ « cms ») : aucune
-- table neuve, aucune table existante modifiée. Le Studio fabrique une page par élément publié (/blog/<adresse>/),
-- gardée avec les autres pages publiées (studio_sites.pages, au plus 40 pages de 2 Mo : studio_publish le vérifie
-- déjà). Un visiteur ne lit donc jamais une collection : seulement les pages publiées, par studio_page.
--
-- Cette migration ajoute une seule fonction : les adresses publiées de chaque site Studio, pour le plan du site
-- (Edge Function `store-sitemap`, rôle de service seulement). Une page marquée « noindex » est laissée de côté.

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
  limit 5000;
$$;
revoke all on function public.studio_sitemap() from public, anon, authenticated;
grant execute on function public.studio_sitemap() to service_role;
