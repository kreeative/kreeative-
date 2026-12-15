-- La règle de lecture « Studio » des codes promo appelait private.is_studio_editor(), que le rôle « authenticated » ne
-- peut pas appeler : toute lecture (et l'insertion, qui relit la ligne) échouait. Elle passe par une fonction publique.
create or replace function public.jehre_is_studio_editor() returns boolean
language sql stable security definer set search_path to 'public', 'private' as $$ select private.is_studio_editor() $$;
revoke all on function public.jehre_is_studio_editor() from public, anon;
grant execute on function public.jehre_is_studio_editor() to authenticated;
drop policy if exists store_promos_studio_read on public.store_promos;
create policy store_promos_studio_read on public.store_promos for select to authenticated using ((select public.jehre_is_studio_editor()));
