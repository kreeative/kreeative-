-- The draft of a site already online: kept apart from `stores`, so clients keep seeing the published site
-- and nobody outside the store's team can read it. Nothing existing is changed.
create table if not exists public.store_drafts (
  store_id uuid primary key references public.stores(id) on delete cascade,
  fiche jsonb not null,
  base jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
alter table public.store_drafts enable row level security;
revoke all on public.store_drafts from anon;
grant select, insert, update, delete on public.store_drafts to authenticated;
create policy "Team reads the draft" on public.store_drafts for select to authenticated
  using (public.jeere_store_role(store_id) = any (array['owner','agency','editor']));
create policy "Team writes the draft" on public.store_drafts for insert to authenticated
  with check (public.jeere_store_role(store_id) = any (array['owner','agency','editor']));
create policy "Team updates the draft" on public.store_drafts for update to authenticated
  using (public.jeere_store_role(store_id) = any (array['owner','agency','editor']))
  with check (public.jeere_store_role(store_id) = any (array['owner','agency','editor']));
create policy "Team drops the draft" on public.store_drafts for delete to authenticated
  using (public.jeere_store_role(store_id) = any (array['owner','agency','editor']));
