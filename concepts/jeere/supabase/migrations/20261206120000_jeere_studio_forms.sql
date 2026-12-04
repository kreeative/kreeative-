-- Jehre — Studio (chantier 6) : les formulaires des sites Studio. Ce qu'une visiteuse envoie est gardé ici ; l'équipe
-- le lit dans le Studio (« Entrées »), le supprime, l'exporte. NE PAS APPLIQUER sans l'accord de la propriétaire.
-- Une table neuve ; aucune table existante n'est modifiée. Pas de règle ouverte : on écrit seulement par
-- studio_form_submit (anonyme, avec des limites de taille et de fréquence par adresse « hachée »), on lit et on
-- supprime seulement par les fonctions de l'équipe (private.is_studio_editor, migration 20261205100000).

create table if not exists public.studio_form_entries (
  id          uuid primary key default gen_random_uuid(),
  site_id     uuid not null references public.studio_sites (id) on delete cascade,
  form        text not null,                          -- l'identifiant du formulaire (le nœud du document)
  form_name   text,                                   -- son nom (« Contact », « Newsletter »)
  page        text,                                   -- la page d'où il a été envoyé (/contact/)
  data        jsonb not null default '{}'::jsonb,     -- { « Libellé » : « réponse » }
  files       jsonb not null default '[]'::jsonb,     -- [{ label, name, type, data (data:…;base64) }], 1 Mo chacun au plus
  ip_hash     text,                                   -- l'adresse de l'envoi, hachée (jamais gardée en clair)
  created_at  timestamptz not null default now(),
  notified_at timestamptz                             -- l'e-mail à la boutique (fonction studio-forms), une seule fois
);
create index if not exists studio_form_entries_site_idx on public.studio_form_entries (site_id, created_at desc);
create index if not exists studio_form_entries_ip_idx on public.studio_form_entries (ip_hash, created_at desc);
alter table public.studio_form_entries enable row level security;

-- Envoyer un formulaire (visiteuse anonyme). p_hp : le champ piège ; rempli, rien n'est gardé (on répond « ok »).
-- Limites : 30 réponses de 5 000 caractères au plus (20 000 en tout), 3 fichiers d'1 Mo ; 5 envois par adresse en
-- 10 minutes, 30 par jour ; 1 000 par site et par jour.
create or replace function public.studio_form_submit(p_site uuid, p_form text, p_name text default null, p_page text default null,
  p_data jsonb default '{}'::jsonb, p_files jsonb default '[]'::jsonb, p_hp text default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  hdrs jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  ip text := trim(split_part(coalesce(hdrs ->> 'cf-connecting-ip', hdrs ->> 'x-real-ip', hdrs ->> 'x-forwarded-for', ''), ',', 1));
  h text; k text; v jsonb; n int := 0; f jsonb; nid uuid;
begin
  if coalesce(p_hp, '') <> '' then return jsonb_build_object('ok', true); end if;
  if p_site is null or not exists (select 1 from public.studio_sites where id = p_site) then return jsonb_build_object('ok', false, 'reason', 'site'); end if;
  if p_form is null or p_form !~ '^[a-z0-9]{6}$' then return jsonb_build_object('ok', false, 'reason', 'form'); end if;
  if jsonb_typeof(p_data) <> 'object' or length(p_data::text) > 20000 then return jsonb_build_object('ok', false, 'reason', 'size'); end if;
  for k, v in select * from jsonb_each(p_data) loop
    n := n + 1;
    if n > 30 or length(k) > 90 or jsonb_typeof(v) <> 'string' or length(v #>> '{}') > 5000 then return jsonb_build_object('ok', false, 'reason', 'size'); end if;
  end loop;
  if jsonb_typeof(coalesce(p_files, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_files, '[]'::jsonb)) > 3 then return jsonb_build_object('ok', false, 'reason', 'size'); end if;
  for f in select * from jsonb_array_elements(coalesce(p_files, '[]'::jsonb)) loop
    if jsonb_typeof(f) <> 'object' or length(coalesce(f ->> 'data', '')) > 1400000 or length(coalesce(f ->> 'name', '')) > 120
      or coalesce(f ->> 'data', '') !~ '^data:(image/(jpeg|png|webp)|application/pdf);base64,[A-Za-z0-9+/=]+$' then
      return jsonb_build_object('ok', false, 'reason', 'file');
    end if;
  end loop;
  h := encode(digest(coalesce(nullif(ip, ''), 'inconnue') || '|jehre-studio-forms', 'sha256'), 'hex');
  if (select count(*) from public.studio_form_entries where ip_hash = h and created_at > now() - interval '10 minutes') >= 5
    or (select count(*) from public.studio_form_entries where ip_hash = h and created_at > now() - interval '1 day') >= 30
    or (select count(*) from public.studio_form_entries where site_id = p_site and created_at > now() - interval '1 day') >= 1000 then
    return jsonb_build_object('ok', false, 'reason', 'rate');
  end if;
  insert into public.studio_form_entries (site_id, form, form_name, page, data, files, ip_hash)
  values (p_site, p_form, left(nullif(trim(coalesce(p_name, '')), ''), 80), left(coalesce(p_page, ''), 200), p_data, coalesce(p_files, '[]'::jsonb), h)
  returning id into nid;
  return jsonb_build_object('ok', true, 'id', nid);
end $$;

-- Les entrées d'un site (équipe), les plus récentes d'abord (500 au plus)
create or replace function public.studio_form_entries(p_site uuid) returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
begin
  if not private.is_studio_editor() then raise exception 'studio'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'form', e.form, 'name', e.form_name, 'page', e.page, 'data', e.data,
      'files', e.files, 'createdAt', e.created_at) order by e.created_at desc)
    from (select * from public.studio_form_entries where site_id = p_site order by created_at desc limit 500) e), '[]'::jsonb);
end $$;

-- Supprimer des entrées (équipe)
create or replace function public.studio_form_entries_delete(p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare n int;
begin
  if not private.is_studio_editor() then raise exception 'studio'; end if;
  delete from public.studio_form_entries where id = any (p_ids);
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'deleted', n);
end $$;

revoke all on function public.studio_form_submit(uuid, text, text, text, jsonb, jsonb, text), public.studio_form_entries(uuid), public.studio_form_entries_delete(uuid[]) from public;
grant execute on function public.studio_form_submit(uuid, text, text, text, jsonb, jsonb, text) to anon, authenticated;
grant execute on function public.studio_form_entries(uuid), public.studio_form_entries_delete(uuid[]) to authenticated;
