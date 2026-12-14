-- Ambassadeurs : « Pose la question de ta cliente » (onglet Guide de /parrain/). Chaque question posée à l'agent Jehre
-- est gardée ici : elle compte pour la limite (20 par jour et par personne) et l'équipe peut relire ce que les
-- clientes demandent (et si l'agent était sûr de sa réponse). Table neuve ; rien d'existant ne change.
-- Écrite et lue seulement par le serveur (fonction parrain-agent, clé de service) : aucune règle pour les comptes.

create table if not exists public.ambassador_questions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  question   text not null check (char_length(question) between 1 and 600),
  answer     text,
  sure       boolean,
  at         timestamptz not null default now()
);
create index if not exists ambassador_questions_user_idx on public.ambassador_questions (user_id, at desc);
alter table public.ambassador_questions enable row level security;
revoke all on public.ambassador_questions from anon, authenticated;
