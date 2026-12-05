-- Jehre — Studio, chantier 9 : travailler à plusieurs (présence, curseurs, modifications en direct), commentaires,
-- partage d'un site (Éditeur ou Lecteur), limite d'appels de l'agent.
-- ÉCRITE, NON APPLIQUÉE : à appliquer seulement avec l'accord de la propriétaire.
--
-- Trois tables neuves ; AUCUNE table existante n'est modifiée. Pas de règle ouverte sur ces tables : tout passe par les
-- fonctions ci-dessous, qui vérifient le rôle à chaque appel :
--   l'équipe (jehre_admins fondatrice / admin, ou site_editors : private.is_studio_editor()) → tous les sites ;
--   une personne invitée sur UN site → 'editeur' (modifie ce site) ou 'lecteur' (voit et commente, ne modifie rien).
-- Le direct (présence, curseurs, opérations) passe par un canal privé de Realtime « studio:<id du site> » : les deux
-- règles en bas de ce fichier (sur realtime.messages, la table de Realtime) laissent entrer l'équipe et les invités de
-- ce site seulement. Rien du direct n'est gardé. Les commentaires ne sont jamais dans le document du site : la page
-- publiée ne les voit pas.

create table if not exists public.studio_site_members (
  site_id    uuid not null references public.studio_sites (id) on delete cascade,
  email      text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role       text not null check (role in ('editeur', 'lecteur')),
  invited_by uuid references auth.users (id) on delete set null,
  invited_at timestamptz not null default now(),
  joined_at  timestamptz,
  primary key (site_id, email)
);
alter table public.studio_site_members enable row level security;
revoke all on table public.studio_site_members from anon, authenticated;

create table if not exists public.studio_comments (
  id           uuid primary key default gen_random_uuid(),
  site_id      uuid not null references public.studio_sites (id) on delete cascade,
  page         text not null check (length(page) between 1 and 80),
  node         text not null check (length(node) between 1 and 40),
  x            real not null default 0 check (x between 0 and 1),     -- où, dans la boîte de l'élément (0 à 1) :
  y            real not null default 0 check (y between 0 and 1),     -- l'épingle suit l'élément à chaque taille
  body         text not null check (length(body) between 1 and 2000),
  parent       uuid references public.studio_comments (id) on delete cascade,
  mentions     text[] not null default '{}',
  author       uuid references auth.users (id) on delete set null,
  author_email text not null,
  author_name  text not null,
  created_at   timestamptz not null default now(),
  resolved_at  timestamptz,
  resolved_by  uuid references auth.users (id) on delete set null
);
create index if not exists studio_comments_site_idx on public.studio_comments (site_id, created_at);
create index if not exists studio_comments_parent_idx on public.studio_comments (parent);
alter table public.studio_comments enable row level security;
alter table public.studio_comments replica identity full;   -- prête pour Realtime si on l'ajoute un jour à la publication
revoke all on table public.studio_comments from anon, authenticated;

-- l'agent : une ligne par appel (limite par personne, dans la fonction studio-agent, avec la clé serveur)
create table if not exists public.studio_agent_calls (
  id      bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  site_id uuid references public.studio_sites (id) on delete cascade,
  at      timestamptz not null default now()
);
create index if not exists studio_agent_calls_user_idx on public.studio_agent_calls (user_id, at desc);
alter table public.studio_agent_calls enable row level security;
revoke all on table public.studio_agent_calls from anon, authenticated;

-- Son rôle sur un site : 'fondatrice' | 'admin' | 'equipe' | 'editeur' | 'lecteur' | null
create or replace function private.studio_role(p_site uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select a.role from public.jehre_admins a join auth.users u on lower(u.email) = lower(a.email)
      where u.id = auth.uid() and a.role in ('fondatrice', 'admin') limit 1),
    (select 'equipe' from public.site_editors e join auth.users u on lower(u.email) = lower(e.email) where u.id = auth.uid() limit 1),
    (select m.role from public.studio_site_members m join auth.users u on lower(u.email) = m.email
      where u.id = auth.uid() and m.site_id = p_site and u.email_confirmed_at is not null limit 1)
  )
$$;
create or replace function public.studio_role(p_site uuid) returns text
language sql stable security definer set search_path = public, private as $$ select private.studio_role(p_site) $$;

-- Une personne invitée : le site (comme studio_get), sans le document publié des autres sites
create or replace function public.studio_member_get(p_site uuid) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare r text := private.studio_role(p_site);
begin
  if r is null then raise exception 'studio'; end if;
  update public.studio_site_members m set joined_at = coalesce(m.joined_at, now())
    from auth.users u where u.id = auth.uid() and lower(u.email) = m.email and m.site_id = p_site;
  return (select jsonb_build_object('id', s.id, 'name', s.name, 'storeId', s.store_id, 'slug', st.slug, 'storeName', st.fiche->'store'->>'name',
      'customDomain', case when st.domain_status = 'verified' then st.custom_domain end,
      'doc', s.doc, 'publishedDoc', s.published_doc, 'publishedAt', s.published_at, 'updatedAt', s.updated_at, 'role', r)
    from public.studio_sites s join public.stores st on st.id = s.store_id where s.id = p_site);
end $$;

-- Une personne invitée comme Éditeur enregistre le brouillon (même contrôle p_base que studio_save) ; un Lecteur, jamais
create or replace function public.studio_member_save(p_site uuid, p_doc jsonb, p_name text default null, p_base timestamptz default null) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare cur timestamptz; now_ timestamptz := now(); r text := private.studio_role(p_site);
begin
  if r is null or r = 'lecteur' then raise exception 'studio'; end if;
  select updated_at into cur from public.studio_sites where id = p_site for update;
  if cur is null then return jsonb_build_object('ok', false, 'reason', 'missing'); end if;
  if p_base is not null and cur <> p_base then return jsonb_build_object('ok', false, 'reason', 'conflict', 'updatedAt', cur); end if;
  update public.studio_sites set doc = p_doc, name = coalesce(left(nullif(trim(p_name), ''), 80), name), updated_at = now_, updated_by = auth.uid() where id = p_site;
  return jsonb_build_object('ok', true, 'updatedAt', now_);
end $$;

-- Qui peut ouvrir ce site : l'équipe, puis les invités de ce site
create or replace function public.studio_team(p_site uuid) returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
begin
  if private.studio_role(p_site) is null then raise exception 'studio'; end if;
  return coalesce((select jsonb_agg(x order by x->>'site', x->>'name') from (
      select jsonb_build_object('email', lower(a.email), 'name', coalesce(nullif(u.raw_user_meta_data->>'first_name', ''), split_part(a.email, '@', 1)),
        'role', a.role, 'site', false) as x
        from public.jehre_admins a left join auth.users u on lower(u.email) = lower(a.email) where a.role in ('fondatrice', 'admin')
      union all
      select jsonb_build_object('email', lower(e.email), 'name', coalesce(nullif(u.raw_user_meta_data->>'first_name', ''), split_part(e.email, '@', 1)), 'role', 'equipe', 'site', false)
        from public.site_editors e left join auth.users u on lower(u.email) = lower(e.email)
        where not exists (select 1 from public.jehre_admins a where lower(a.email) = lower(e.email) and a.role in ('fondatrice', 'admin'))
      union all
      select jsonb_build_object('email', m.email, 'name', coalesce(nullif(u.raw_user_meta_data->>'first_name', ''), split_part(m.email, '@', 1)),
        'role', m.role, 'site', true, 'invitedAt', m.invited_at, 'joined', m.joined_at is not null)
        from public.studio_site_members m left join auth.users u on lower(u.email) = m.email where m.site_id = p_site
    ) t), '[]'::jsonb);
end $$;

-- Inviter (l'équipe seulement) : Éditeur ou Lecteur. L'e-mail part de la fonction studio-invite (éteinte).
create or replace function public.studio_invite(p_site uuid, p_email text, p_role text) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare mail text := lower(trim(p_email));
begin
  if not private.is_studio_editor() then return jsonb_build_object('ok', false, 'reason', 'denied'); end if;
  if mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' or length(mail) > 200 or p_role not in ('editeur', 'lecteur') then return jsonb_build_object('ok', false, 'reason', 'email'); end if;
  if exists (select 1 from public.jehre_admins a where lower(a.email) = mail and a.role in ('fondatrice', 'admin'))
     or exists (select 1 from public.site_editors e where lower(e.email) = mail) then return jsonb_build_object('ok', false, 'reason', 'team'); end if;
  if not exists (select 1 from public.studio_sites where id = p_site) then return jsonb_build_object('ok', false, 'reason', 'denied'); end if;
  insert into public.studio_site_members (site_id, email, role, invited_by) values (p_site, mail, p_role, auth.uid())
    on conflict (site_id, email) do update set role = excluded.role;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.studio_invite_remove(p_site uuid, p_email text) returns jsonb
language plpgsql security definer set search_path = public, private as $$
begin
  if not private.is_studio_editor() then raise exception 'studio'; end if;
  delete from public.studio_site_members where site_id = p_site and email = lower(trim(p_email));
  return jsonb_build_object('ok', true);
end $$;

-- Les commentaires d'un site (l'équipe et ses invités, Lecteurs compris)
create or replace function public.studio_comments(p_site uuid) returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
begin
  if private.studio_role(p_site) is null then raise exception 'studio'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'page', c.page, 'node', c.node, 'x', c.x, 'y', c.y, 'body', c.body, 'parent', c.parent,
      'mentions', to_jsonb(c.mentions), 'author', c.author_email, 'authorName', c.author_name, 'createdAt', c.created_at, 'resolved', c.resolved_at is not null) order by c.created_at)
    from (select * from public.studio_comments where site_id = p_site order by created_at desc limit 1000) c), '[]'::jsonb);
end $$;

create or replace function public.studio_comment_add(p_site uuid, p_page text, p_node text, p_x real, p_y real, p_body text, p_parent uuid default null, p_mentions text[] default '{}') returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare u record; row_ public.studio_comments; who text;
begin
  if private.studio_role(p_site) is null then raise exception 'studio'; end if;
  if length(trim(coalesce(p_body, ''))) = 0 or length(p_body) > 2000 then raise exception 'body'; end if;
  if p_parent is not null and not exists (select 1 from public.studio_comments where id = p_parent and site_id = p_site and parent is null) then raise exception 'parent'; end if;
  -- 30 commentaires par minute au plus, par personne
  if (select count(*) from public.studio_comments where author = auth.uid() and created_at > now() - interval '1 minute') >= 30 then raise exception 'rate'; end if;
  select id, email, raw_user_meta_data into u from auth.users where id = auth.uid();
  who := coalesce(nullif(u.raw_user_meta_data->>'first_name', ''), initcap(split_part(split_part(u.email, '@', 1), '.', 1)));
  insert into public.studio_comments (site_id, page, node, x, y, body, parent, mentions, author, author_email, author_name)
  values (p_site, left(p_page, 80), left(p_node, 40), least(1, greatest(0, coalesce(p_x, 0))), least(1, greatest(0, coalesce(p_y, 0))), trim(p_body), p_parent,
    coalesce((select array_agg(distinct lower(m)) from unnest(coalesce(p_mentions, '{}')) m where lower(m) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'), '{}'),
    auth.uid(), lower(u.email), left(who, 60))
  returning * into row_;
  return jsonb_build_object('id', row_.id, 'page', row_.page, 'node', row_.node, 'x', row_.x, 'y', row_.y, 'body', row_.body, 'parent', row_.parent,
    'mentions', to_jsonb(row_.mentions), 'author', row_.author_email, 'authorName', row_.author_name, 'createdAt', row_.created_at, 'resolved', false);
end $$;

create or replace function public.studio_comment_resolve(p_id uuid, p_resolved boolean) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare s uuid;
begin
  select site_id into s from public.studio_comments where id = p_id and parent is null;
  if s is null or private.studio_role(s) is null then raise exception 'studio'; end if;
  update public.studio_comments set resolved_at = case when p_resolved then now() end, resolved_by = case when p_resolved then auth.uid() end where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- Supprimer : son propre commentaire, ou n'importe lequel pour l'équipe (les réponses partent avec)
create or replace function public.studio_comment_delete(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare c public.studio_comments;
begin
  select * into c from public.studio_comments where id = p_id;
  if c.id is null or private.studio_role(c.site_id) is null then raise exception 'studio'; end if;
  if c.author is distinct from auth.uid() and not private.is_studio_editor() then raise exception 'studio'; end if;
  delete from public.studio_comments where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.studio_role(uuid), public.studio_member_get(uuid), public.studio_member_save(uuid, jsonb, text, timestamptz),
  public.studio_team(uuid), public.studio_invite(uuid, text, text), public.studio_invite_remove(uuid, text), public.studio_comments(uuid),
  public.studio_comment_add(uuid, text, text, real, real, text, uuid, text[]), public.studio_comment_resolve(uuid, boolean), public.studio_comment_delete(uuid) from public, anon;
grant execute on function public.studio_role(uuid), public.studio_member_get(uuid), public.studio_member_save(uuid, jsonb, text, timestamptz),
  public.studio_team(uuid), public.studio_invite(uuid, text, text), public.studio_invite_remove(uuid, text), public.studio_comments(uuid),
  public.studio_comment_add(uuid, text, text, real, real, text, uuid, text[]), public.studio_comment_resolve(uuid, boolean), public.studio_comment_delete(uuid) to authenticated;

-- Le direct : le canal privé « studio:<id du site> » (présence et diffusion), pour l'équipe et les invités de ce site
create or replace function private.studio_topic_ok() returns boolean
language plpgsql stable security definer set search_path = public, private as $$
declare t text := realtime.topic();
begin
  if t !~ '^studio:[0-9a-f-]{36}$' then return false; end if;
  return private.studio_role(substring(t from 8)::uuid) is not null;
end $$;
drop policy if exists "studio live: read" on realtime.messages;
create policy "studio live: read" on realtime.messages for select to authenticated
  using (realtime.messages.extension in ('broadcast', 'presence') and private.studio_topic_ok());
drop policy if exists "studio live: write" on realtime.messages;
create policy "studio live: write" on realtime.messages for insert to authenticated
  with check (realtime.messages.extension in ('broadcast', 'presence') and private.studio_topic_ok());
