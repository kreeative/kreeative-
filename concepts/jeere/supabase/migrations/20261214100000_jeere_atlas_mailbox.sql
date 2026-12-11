-- Atlas › Courriels, like Gmail: every e-mail of @jehre.com (received and sent, read from Resend) is kept here with
-- its folder, so the folders, their counts and the search answer at once. Resend stays the source of the content:
-- only the envelope is copied (date, sender, recipients, subject).
--   dir 'in'  · box principale | notifications | promotions | indesirables
--   dir 'out' · box envoyes (written by a person) | automatiques (codes, reminders, orders…)
--   box_set   · the folder chosen by hand in Atlas (« Déplacer vers »): a new sort never changes it
--   peer      · the other side of the conversation (the sender of a received mail, the recipient of a sent one)
create table if not exists public.atlas_mail (
  id text primary key,
  dir text not null check (dir in ('in', 'out')),
  at timestamptz not null,
  from_addr text not null default '',
  from_name text not null default '',
  to_addr text[] not null default '{}',
  subject text not null default '',
  box text not null check (box in ('principale', 'notifications', 'promotions', 'indesirables', 'envoyes', 'automatiques')),
  box_set boolean not null default false,
  peer text not null default ''
);
create index if not exists atlas_mail_box_at on public.atlas_mail (box, at desc);
create index if not exists atlas_mail_peer_at on public.atlas_mail (peer, at);
alter table public.atlas_mail enable row level security;

-- how far the copy goes: the newest id seen, the oldest page still to read (« after » cursor of Resend), done when
-- the oldest mail is in
create table if not exists public.atlas_mail_sync (
  dir text primary key check (dir in ('in', 'out')),
  oldest text,
  done boolean not null default false,
  synced_at timestamptz
);
alter table public.atlas_mail_sync enable row level security;

-- the counts of the folders: all of them, and the ones not read yet (received mail only)
create or replace function public.atlas_mail_counts()
returns table (box text, total bigint, unread bigint)
language sql stable security definer set search_path = public as $$
  select m.box, count(*), count(*) filter (where m.dir = 'in' and r.id is null)
  from public.atlas_mail m left join public.atlas_mail_read r on r.id = m.id
  group by m.box
$$;
revoke all on function public.atlas_mail_counts() from public, anon, authenticated;
grant execute on function public.atlas_mail_counts() to service_role;
