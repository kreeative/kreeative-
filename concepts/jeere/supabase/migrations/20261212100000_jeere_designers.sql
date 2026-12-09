-- Jehre — l'espace designer (chantier 1 de la galerie des templates, décidé par Kelly le 7 décembre 2026).
-- Des graphic designers vendent leurs templates de sites aux vendeuses de Jehre. Jehre garde 30 % de chaque vente, le
-- designer 70 %. Le designer fixe son prix entre 25 000 et 300 000 F CFA. Rien n'est publié sans la validation de
-- l'équipe Jehre (Atlas, onglet « Templates »).
-- ÉCRITE, PAS ENCORE APPLIQUÉE. Deux tables neuves et un bucket de fichiers neuf ; aucune table existante n'est modifiée.
--
-- Qui fait quoi (tenu par le serveur, jamais seulement par le navigateur) :
--   * un designer lit et écrit SON profil et SES templates, rien d'autre (RLS) ;
--   * personne d'autre ne lit un template (la galerie publique viendra avec une fonction qui ne montre que les
--     templates validés) ;
--   * le prix est vérifié ici (designer_templates_guard), avec les constantes de private.gallery_rules() ;
--   * un designer ne peut pas valider ni refuser : seule la fonction `atlas` le fait (clé de service ; elle vérifie le
--     rôle fondatrice ou admin dans jehre_admins et le code e-mail de moins de 12 h, comme pour ses autres actions) ;
--   * « Envoyer pour validation » : seulement si le dernier test (fait sur la démo) n'a aucune faute, depuis moins de
--     24 h. Après l'envoi, le template ne se modifie plus ; le designer peut seulement le retirer (retour au brouillon).
--   Les mêmes constantes sont dans app-react/src/lib/gallery.ts : les changer aux deux endroits.

create schema if not exists private;

-- Les règles de la galerie, en un seul endroit côté base.
create or replace function private.gallery_rules() returns jsonb
language sql immutable as $$
  select jsonb_build_object('jehre_share', 0.30, 'min', 25000, 'max', 300000, 'max_templates', 50, 'max_shots', 6)
$$;

-- Appel « de confiance » : la clé de service (fonction atlas) ou le SQL de la console, jamais un navigateur. Le rôle de
-- la requête (« role », posé par l'API pour chaque appel) reste lisible dans une fonction security definer.
create or replace function private.trusted_call() returns boolean
language sql stable as $$ select coalesce(current_setting('role', true), 'none') not in ('anon', 'authenticated') $$;
revoke all on function private.gallery_rules(), private.trusted_call() from public, anon, authenticated;

/* ------------------------------------------------------------------ 1. le profil designer */

create table if not exists public.designers (
  id          uuid primary key references auth.users (id) on delete cascade,
  public_name text not null check (char_length(btrim(public_name)) between 2 and 60),
  country     text not null check (char_length(btrim(country)) between 2 and 60),
  portfolio   text not null check (char_length(portfolio) <= 300 and portfolio ~ '^https://[^\s<>"]{3,}$'),
  bio         text check (bio is null or char_length(bio) <= 280),
  -- son adresse publique jehre.com/designers/<handle>/ (minuscules, unique) et sa photo (bucket public store-media)
  handle      text unique check (handle is null or (handle ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$'
                and handle not in ('kit', 'test', 'espace', 'admin', 'jehre', 'kreeative', 'modeles', 'galerie', 'api', 'compte'))),
  photo       text check (photo is null or (char_length(photo) <= 500 and photo ~ '^https://[^\s<>"]+$')),
  status      text not null default 'actif' check (status in ('actif', 'suspendu')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.designers enable row level security;

drop policy if exists "designers: own profile" on public.designers;
create policy "designers: own profile" on public.designers for select to authenticated using (id = (select auth.uid()));
drop policy if exists "designers: create own profile" on public.designers;
create policy "designers: create own profile" on public.designers for insert to authenticated with check (id = (select auth.uid()));
drop policy if exists "designers: update own profile" on public.designers;
create policy "designers: update own profile" on public.designers for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- pas de suppression depuis le navigateur (son compte supprimé emporte son profil)

-- Le statut (actif / suspendu) ne se change que par l'équipe.
create or replace function private.designers_guard() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  new.public_name := btrim(new.public_name);
  new.country := btrim(new.country);
  new.bio := nullif(btrim(coalesce(new.bio, '')), '');
  new.updated_at := now();
  if not private.trusted_call() then
    if tg_op = 'INSERT' then
      new.status := 'actif'; new.created_at := now();
    else
      new.id := old.id; new.status := old.status; new.created_at := old.created_at;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists designers_guard on public.designers;
create trigger designers_guard before insert or update on public.designers for each row execute function private.designers_guard();

/* ------------------------------------------------------------------ 2. les templates */

create table if not exists public.designer_templates (
  id             uuid primary key default gen_random_uuid(),
  designer_id    uuid not null references public.designers (id) on delete cascade,
  name           text not null check (char_length(btrim(name)) between 2 and 60),
  trade          text not null check (char_length(btrim(trade)) between 2 and 60),       -- le métier visé
  kind           text not null default 'boutique' check (kind in ('boutique', 'rendez-vous')),
  style          text check (style is null or style in ('Minimal', 'Doux', 'Coloré', 'Luxe', 'Audacieux')), -- filtre de la galerie
  price          integer not null,                                                       -- en F CFA (fourchette : gallery_rules)
  demo_url       text check (demo_url is null or (char_length(demo_url) <= 500 and demo_url ~ '^https://[^\s<>"]{3,}$')), -- la démo hébergée
  files_path     text check (files_path is null or files_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.zip$'),
  pages          jsonb not null default '[]'::jsonb check (jsonb_typeof(pages) = 'array'),  -- les pages de son jehre.json
  shots          text[] not null default '{}',                                           -- captures (chemins du bucket)
  status         text not null default 'brouillon' check (status in ('brouillon', 'en_attente', 'valide', 'refuse')),
  refusal_reason text check (refusal_reason is null or char_length(refusal_reason) between 3 and 300),
  test_result    jsonb,                                                                  -- { url, fail, warn, ok, checks: [...] }
  tested_at      timestamptz,
  submitted_at   timestamptz,
  reviewed_at    timestamptz,
  reviewed_by    text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (status <> 'refuse' or refusal_reason is not null)
);
create index if not exists designer_templates_designer_idx on public.designer_templates (designer_id, updated_at desc);
create index if not exists designer_templates_waiting_idx on public.designer_templates (submitted_at) where status = 'en_attente';
alter table public.designer_templates enable row level security;

-- Un designer : seulement les siens. Personne d'autre (la galerie publique passera par une fonction).
drop policy if exists "designer_templates: own" on public.designer_templates;
create policy "designer_templates: own" on public.designer_templates for select to authenticated using (designer_id = (select auth.uid()));
drop policy if exists "designer_templates: create own" on public.designer_templates;
create policy "designer_templates: create own" on public.designer_templates for insert to authenticated
  with check (designer_id = (select auth.uid()) and exists (select 1 from public.designers d where d.id = (select auth.uid()) and d.status = 'actif'));
drop policy if exists "designer_templates: update own" on public.designer_templates;
create policy "designer_templates: update own" on public.designer_templates for update to authenticated
  using (designer_id = (select auth.uid())) with check (designer_id = (select auth.uid()));
-- supprimer : seulement un brouillon ou un refusé
drop policy if exists "designer_templates: delete own draft" on public.designer_templates;
create policy "designer_templates: delete own draft" on public.designer_templates for delete to authenticated
  using (designer_id = (select auth.uid()) and status in ('brouillon', 'refuse'));

-- Les règles d'un template, à chaque écriture.
create or replace function private.designer_templates_guard() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare
  rules jsonb := private.gallery_rules();
  trusted boolean := private.trusted_call();
  same_content boolean;
begin
  new.name := btrim(new.name);
  new.trade := btrim(new.trade);
  new.updated_at := now();
  -- le prix, toujours dans la fourchette (même pour l'équipe)
  if new.price is null or new.price < (rules ->> 'min')::int or new.price > (rules ->> 'max')::int then
    raise exception 'designer_price' using errcode = 'check_violation', hint = format('Entre %s et %s F CFA.', rules ->> 'min', rules ->> 'max');
  end if;
  if coalesce(array_length(new.shots, 1), 0) > (rules ->> 'max_shots')::int then
    raise exception 'designer_shots' using errcode = 'check_violation';
  end if;
  -- les fichiers et les captures sont rangés sous <son id>/<id du template>/
  if new.files_path is not null and new.files_path not like new.designer_id::text || '/' || new.id::text || '/%' then
    raise exception 'designer_path' using errcode = 'check_violation';
  end if;
  if exists (select 1 from unnest(new.shots) s where s !~ ('^' || new.designer_id::text || '/' || new.id::text || '/[A-Za-z0-9._-]{1,80}\.(png|jpe?g|webp)$')) then
    raise exception 'designer_path' using errcode = 'check_violation';
  end if;

  if trusted then
    -- l'équipe (fonction atlas) : valider ou refuser un template en attente, rien d'autre ne change de main
    return new;
  end if;

  if tg_op = 'INSERT' then
    if (select count(*) from public.designer_templates t where t.designer_id = new.designer_id) >= (rules ->> 'max_templates')::int then
      raise exception 'designer_limit' using errcode = 'check_violation';
    end if;
    new.status := 'brouillon'; new.refusal_reason := null; new.submitted_at := null;
    new.reviewed_at := null; new.reviewed_by := null; new.created_at := now();
    return new;
  end if;

  -- UPDATE par le designer
  new.id := old.id; new.designer_id := old.designer_id; new.created_at := old.created_at;
  new.reviewed_at := old.reviewed_at; new.reviewed_by := old.reviewed_by;
  same_content := (new.name, new.trade, new.kind, new.style, new.price, new.demo_url, new.files_path, new.pages, new.shots, new.test_result, new.tested_at)
       is not distinct from (old.name, old.trade, old.kind, old.style, old.price, old.demo_url, old.files_path, old.pages, old.shots, old.test_result, old.tested_at);

  if old.status in ('en_attente', 'valide') then
    -- envoyé (ou en ligne) : il ne se modifie plus ; « Retirer » le remet en brouillon
    if new.status = old.status and same_content then return new; end if;
    if new.status <> 'brouillon' or not same_content then
      raise exception 'designer_locked' using errcode = 'check_violation';
    end if;
    new.submitted_at := null; new.refusal_reason := null;
    return new;
  end if;

  -- brouillon ou refusé : modifiable ; valider / refuser n'est jamais pour lui
  if new.status = 'en_attente' then
    if new.demo_url is null
       or new.test_result is null
       or coalesce((new.test_result ->> 'fail')::int, 1) <> 0
       or coalesce(new.test_result ->> 'url', '') <> new.demo_url
       or new.tested_at is null or new.tested_at < now() - interval '24 hours' then
      raise exception 'designer_test' using errcode = 'check_violation';
    end if;
    new.submitted_at := now(); new.refusal_reason := null;
  elsif new.status = 'brouillon' or (new.status = 'refuse' and old.status = 'refuse') then
    -- un refusé redevient un brouillon dès qu'il change ; son motif reste lisible jusqu'au prochain envoi
    new.refusal_reason := old.refusal_reason;
    new.status := case when old.status = 'refuse' and same_content then 'refuse' else 'brouillon' end;
    new.submitted_at := null;
  else
    raise exception 'designer_status' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists designer_templates_guard on public.designer_templates;
create trigger designer_templates_guard before insert or update on public.designer_templates for each row execute function private.designer_templates_guard();

-- La double vérification (migration 20261210100000), si elle est déjà là : la même règle restrictive sur ces tables.
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'jehre_second_factor_ok') then
    execute 'drop policy if exists jehre_second_factor on public.designers';
    execute 'create policy jehre_second_factor on public.designers as restrictive for all to authenticated using ((select public.jehre_second_factor_ok())) with check ((select public.jehre_second_factor_ok()))';
    execute 'drop policy if exists jehre_second_factor on public.designer_templates';
    execute 'create policy jehre_second_factor on public.designer_templates as restrictive for all to authenticated using ((select public.jehre_second_factor_ok())) with check ((select public.jehre_second_factor_ok()))';
  end if;
end $$;

/* ------------------------------------------------------------------ 3. les fichiers (captures, .zip) */

-- Bucket privé : rien n'est lisible par une adresse publique. Le designer lit, dépose et supprime seulement sous
-- <son id>/ ; Atlas lit avec la clé de service (liens signés d'une heure).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('designer-files', 'designer-files', false, 52428800, array['image/png', 'image/jpeg', 'image/webp', 'application/zip', 'application/x-zip-compressed'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "designer-files: designers read their folder" on storage.objects;
create policy "designer-files: designers read their folder" on storage.objects for select to authenticated
  using (bucket_id = 'designer-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "designer-files: designers upload to their folder" on storage.objects;
create policy "designer-files: designers upload to their folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'designer-files' and (storage.foldername(name))[1] = (select auth.uid())::text
              and exists (select 1 from public.designers d where d.id = (select auth.uid()) and d.status = 'actif'));
drop policy if exists "designer-files: designers replace in their folder" on storage.objects;
create policy "designer-files: designers replace in their folder" on storage.objects for update to authenticated
  using (bucket_id = 'designer-files' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'designer-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "designer-files: designers delete in their folder" on storage.objects;
create policy "designer-files: designers delete in their folder" on storage.objects for delete to authenticated
  using (bucket_id = 'designer-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

grant select, insert, update, delete on public.designers, public.designer_templates to authenticated;
revoke all on public.designers, public.designer_templates from anon;
