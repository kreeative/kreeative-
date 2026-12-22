-- La boîte mail d'une boutique qui vit sur son propre site (The Ivory Sukundu : @theivorysukundu.com), à part de celle
-- de Jehre (public.atlas_mail). Resend garde le contenu ; seule l'enveloppe est copiée ici (date, expéditeur,
-- destinataires, objet, dossier), pour que les dossiers et la recherche répondent tout de suite.
--   dir 'in'  · box principale | notifications | promotions | indesirables
--   dir 'out' · box envoyes (écrit par une personne) | automatiques (les messages de la boutique)
--   box_set   · dossier choisi à la main, ou courriel envoyé d'ici : un nouveau tri n'y touche jamais
-- Lue et écrite par la fonction « boutique-mail » seulement (clé de service, aucune règle d'accès ouverte).
create table if not exists public.ext_mail (
  id text primary key,
  site text not null,
  dir text not null check (dir in ('in', 'out')),
  at timestamptz not null,
  from_addr text not null default '',
  from_name text not null default '',
  to_addr text[] not null default '{}',
  subject text not null default '',
  box text not null check (box in ('principale', 'notifications', 'promotions', 'indesirables', 'envoyes', 'automatiques')),
  box_set boolean not null default false,
  peer text not null default '',
  read_at timestamptz
);
create index if not exists ext_mail_box_at on public.ext_mail (site, box, at desc);
create index if not exists ext_mail_peer_at on public.ext_mail (site, peer, at);
alter table public.ext_mail enable row level security;
revoke all on public.ext_mail from anon, authenticated;

-- où en est la copie : la date du plus récent déjà vu, la page la plus ancienne encore à lire, fini ou non
create table if not exists public.ext_mail_sync (
  site text not null,
  dir text not null check (dir in ('in', 'out')),
  newest_at timestamptz,
  oldest text,
  done boolean not null default false,
  synced_at timestamptz,
  primary key (site, dir)
);
alter table public.ext_mail_sync enable row level security;
revoke all on public.ext_mail_sync from anon, authenticated;

create or replace function public.ext_mail_counts(p_site text)
returns table (box text, total bigint, unread bigint)
language sql stable security definer set search_path = '' as $$
  select m.box, count(*), count(*) filter (where m.dir = 'in' and m.read_at is null)
  from public.ext_mail m where m.site = p_site group by m.box
$$;
revoke all on function public.ext_mail_counts(text) from public, anon, authenticated;
grant execute on function public.ext_mail_counts(text) to service_role;
