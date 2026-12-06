-- Jehre — Studio, travail à plusieurs : les règles du direct (realtime.messages) appelaient private.studio_topic_ok(),
-- mais les comptes connectés n'ont pas accès au schéma private : le direct aurait été refusé à tout le monde.
-- Une fonction-pont dans public (security definer, ne répond que oui/non pour le canal en cours) ; les deux règles
-- l'appellent. Aucune table ni donnée touchée ; seules les deux règles du Studio sont recréées.
create or replace function public.studio_topic_ok() returns boolean
language sql stable security definer set search_path = public, private as $$
  select private.studio_topic_ok();
$$;
revoke all on function public.studio_topic_ok() from public;
grant execute on function public.studio_topic_ok() to authenticated;

drop policy if exists "studio live: read" on realtime.messages;
create policy "studio live: read" on realtime.messages for select to authenticated
  using (realtime.messages.extension in ('broadcast', 'presence') and public.studio_topic_ok());
drop policy if exists "studio live: write" on realtime.messages;
create policy "studio live: write" on realtime.messages for insert to authenticated
  with check (realtime.messages.extension in ('broadcast', 'presence') and public.studio_topic_ok());
