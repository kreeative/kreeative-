-- Jehre — la galerie publique des templates (chantier 2, décidé par Kelly le 7 décembre 2026).
-- ÉCRITE, PAS ENCORE APPLIQUÉE. À appliquer APRÈS 20261212100000_jeere_designers.sql (le pseudo, la photo et le style
-- sont déjà dans ses deux tables). Aucune table n'est modifiée ici : deux vues et une règle du stockage.
--
--   * le public lit SEULEMENT deux vues : gallery_designers (les profils publics : actifs, avec un pseudo) et
--     gallery_templates (les templates VALIDÉS de ces designers), avec les colonnes utiles à la galerie : jamais le
--     motif d'un refus, le résultat du test, le .zip ni l'adresse de qui a validé ;
--   * les captures d'un template validé deviennent lisibles par tous (liens signés) ; le reste du bucket privé reste
--     à son designer.
-- Les tables gardent leurs règles : un designer ne lit que les siennes, personne d'autre ne les lit.

-- Les profils publics : seulement ce qu'une page publique montre.
create or replace view public.gallery_designers with (security_barrier = true) as
  select d.id, d.handle, d.public_name, d.country, d.portfolio, d.bio, d.photo
  from public.designers d
  where d.status = 'actif' and d.handle is not null;

-- Les templates validés de ces designers.
create or replace view public.gallery_templates with (security_barrier = true) as
  select t.id, t.designer_id, t.name, t.trade, t.kind, t.style, t.price, t.demo_url, t.pages, t.shots, t.reviewed_at as published_at
  from public.designer_templates t
  join public.designers d on d.id = t.designer_id
  where t.status = 'valide' and d.status = 'actif' and d.handle is not null;

revoke all on public.gallery_designers, public.gallery_templates from public;
grant select on public.gallery_designers, public.gallery_templates to anon, authenticated;

-- Les captures d'un template validé : lisibles par tous (liens signés) ; rien d'autre du bucket.
drop policy if exists "designer-files: shots of validated templates" on storage.objects;
create policy "designer-files: shots of validated templates" on storage.objects for select to anon, authenticated
  using (bucket_id = 'designer-files' and exists (select 1 from public.gallery_templates g where storage.objects.name = any (g.shots)));
