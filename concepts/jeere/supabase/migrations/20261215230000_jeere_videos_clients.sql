-- Jehre — vidéos des sites et accès d'une cliente à SON site (15 décembre 2026)
--
-- 1. store-videos : les vidéos qu'elle met sur son site depuis l'Éditeur simple (jeere-connect, clé store.site.v),
--    comme store-media pour les photos : public en lecture, chacune écrit dans son dossier (<son user id>/…).
-- 2. site_clients : une cliente qui modifie son propre site fait main dans « Mes sites » (Studio). Une ligne =
--    une adresse e-mail et le dossier du site (ex. websites/pink-frame-studio/). sites-publish ne lui ouvre que ce
--    dossier, sur la branche des sites ; site_editors (la fondatrice) garde tous les sites. Lue par le service seulement.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('store-videos', 'store-videos', true, 52428800, array['video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "store-videos: owners upload to their folder" on storage.objects;
create policy "store-videos: owners upload to their folder" on storage.objects for insert
  with check (bucket_id = 'store-videos' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "store-videos: owners replace in their folder" on storage.objects;
create policy "store-videos: owners replace in their folder" on storage.objects for update
  using (bucket_id = 'store-videos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'store-videos' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "store-videos: owners read their folder" on storage.objects;
create policy "store-videos: owners read their folder" on storage.objects for select
  using (bucket_id = 'store-videos' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "store-videos: owners delete in their folder" on storage.objects;
create policy "store-videos: owners delete in their folder" on storage.objects for delete
  using (bucket_id = 'store-videos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create table if not exists public.site_clients (
  email text not null check (email = lower(btrim(email)) and email like '%@%'),
  path text not null check (path ~ '^[a-z0-9][a-z0-9-]*(/[a-z0-9][a-z0-9-]*)*/$'),
  note text,
  created_at timestamptz not null default now(),
  primary key (email, path)
);
alter table public.site_clients enable row level security;
revoke all on public.site_clients from anon, authenticated;
