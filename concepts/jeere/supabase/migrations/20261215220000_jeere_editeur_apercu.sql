-- The editor shows her site at its own address (<slug>.store.jehre.com), prepared by the same server as her site
-- online, with her draft laid on it: one way to draw her site, so the editor, « Aperçu » and her site online never
-- differ. Her address opens a store not yet published only with its private preview token (stores.preview_token),
-- which the dashboard cannot read: this gives it to her team (owner, agency, editor) and to no one else.
create or replace function public.my_store_preview(p_store uuid)
returns text
language sql
stable
security definer
set search_path to ''
as $$
  select s.preview_token
  from public.stores s
  where s.id = p_store
    and (s.owner = (select auth.uid()) or public.jeere_store_role(s.id) = any (array['agency', 'editor']));
$$;

revoke all on function public.my_store_preview(uuid) from public, anon;
grant execute on function public.my_store_preview(uuid) to authenticated;
