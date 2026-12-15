-- Le stock des produits : un nombre de pièces par produit, qui baisse à chaque commande et remonte si elle est annulée.
-- À part de la fiche (stores.fiche) : une vente ne doit jamais faire échouer l'enregistrement de la boutique.
-- Un produit sans ligne ici n'est pas suivi (vente sans limite, comme avant). « Rupture de stock » à la main reste
-- dans la fiche (produit.available = false), choisi par la vendeuse.
-- Ajouts seulement : une table, une colonne vide sur orders, des fonctions nouvelles.

create table if not exists public.product_stock (
  store_id uuid not null references public.stores (id) on delete cascade,
  product_id text not null check (product_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  qty integer not null check (qty >= 0 and qty <= 1000000),
  updated_at timestamptz not null default now(),
  primary key (store_id, product_id)
);
alter table public.product_stock enable row level security;   -- no policy: through the functions only

-- what an order took from the stock ([{id, qty}]), given back once if it is cancelled
alter table public.orders add column if not exists stock_taken jsonb;

-- who may change the stock of a store: the same people who may change its products
create or replace function private.can_edit_store(p_store uuid) returns boolean
language sql stable security definer set search_path to 'public', 'private' as $$
  select auth.uid() is not null and (
    exists (select 1 from public.stores s where s.id = p_store and s.owner = auth.uid())
    or public.jeere_store_role(p_store) = any (array['owner', 'agency', 'editor']))
$$;

-- the stock of a published store, read by its site ({ productId: qty })
create or replace function public.store_stock(p_slug text) returns jsonb
language sql stable security definer set search_path to 'public', 'private' as $$
  select coalesce(jsonb_object_agg(ps.product_id, ps.qty), '{}'::jsonb)
  from public.product_stock ps join public.stores s on s.id = ps.store_id
  where s.slug = lower(trim(p_slug)) and s.published is true
$$;

-- her stock, in her dashboard
create or replace function public.my_product_stock(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public', 'private' as $$
begin
  if not private.can_edit_store(p_store) then return '{}'::jsonb; end if;
  return (select coalesce(jsonb_object_agg(product_id, qty), '{}'::jsonb) from public.product_stock where store_id = p_store);
end $$;

-- a number of pieces for a product; null: no longer followed
create or replace function public.set_product_stock(p_store uuid, p_product text, p_qty integer) returns jsonb
language plpgsql security definer set search_path to 'public', 'private' as $$
begin
  if not private.can_edit_store(p_store) then return jsonb_build_object('ok', false, 'reason', 'role'); end if;
  if not public.jehre_second_factor_ok() then return jsonb_build_object('ok', false, 'reason', 'code'); end if;
  if p_product !~ '^[A-Za-z0-9_-]{1,64}$' then return jsonb_build_object('ok', false, 'reason', 'product'); end if;
  if p_qty is null then
    delete from public.product_stock where store_id = p_store and product_id = p_product;
    return jsonb_build_object('ok', true, 'qty', null);
  end if;
  if p_qty < 0 or p_qty > 1000000 then return jsonb_build_object('ok', false, 'reason', 'qty'); end if;
  insert into public.product_stock (store_id, product_id, qty) values (p_store, p_product, p_qty)
    on conflict (store_id, product_id) do update set qty = excluded.qty, updated_at = now();
  return jsonb_build_object('ok', true, 'qty', p_qty);
end $$;

-- an order takes its pieces, all or nothing ([{id, qty}]); short: what is missing, with what is left
create or replace function private.take_product_stock(p_store uuid, p_lines jsonb) returns jsonb
language plpgsql security definer set search_path to 'public', 'private' as $$
declare l jsonb; have integer; short jsonb := '[]'::jsonb; taken jsonb := '[]'::jsonb;
begin
  for l in select * from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
    select qty into have from public.product_stock where store_id = p_store and product_id = l->>'id' for update;
    if have is null then continue; end if;   -- not followed
    if have < (l->>'qty')::int then short := short || jsonb_build_object('id', l->>'id', 'left', have); end if;
  end loop;
  if jsonb_array_length(short) > 0 then return jsonb_build_object('ok', false, 'short', short); end if;
  for l in select * from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
    update public.product_stock set qty = qty - (l->>'qty')::int, updated_at = now()
      where store_id = p_store and product_id = l->>'id';
    if found then taken := taken || jsonb_build_object('id', l->>'id', 'qty', (l->>'qty')::int); end if;
  end loop;
  return jsonb_build_object('ok', true, 'taken', taken);
end $$;

-- the pieces of an order come back (cancelled, or the order could not be saved)
create or replace function private.give_back_product_stock(p_store uuid, p_lines jsonb) returns void
language plpgsql security definer set search_path to 'public', 'private' as $$
declare l jsonb;
begin
  for l in select * from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
    update public.product_stock set qty = least(1000000, qty + (l->>'qty')::int), updated_at = now()
      where store_id = p_store and product_id = l->>'id';
  end loop;
end $$;

-- the orders function (service key) calls these two through public wrappers kept to the service role
create or replace function public.jeere_take_stock(p_store uuid, p_lines jsonb) returns jsonb
language sql security definer set search_path to 'public', 'private' as $$ select private.take_product_stock(p_store, p_lines) $$;
create or replace function public.jeere_give_back_stock(p_store uuid, p_lines jsonb) returns void
language sql security definer set search_path to 'public', 'private' as $$ select private.give_back_product_stock(p_store, p_lines) $$;

revoke all on function private.can_edit_store(uuid) from public, anon, authenticated;
revoke all on function private.take_product_stock(uuid, jsonb) from public, anon, authenticated;
revoke all on function private.give_back_product_stock(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.jeere_take_stock(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.jeere_give_back_stock(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.jeere_take_stock(uuid, jsonb) to service_role;
grant execute on function public.jeere_give_back_stock(uuid, jsonb) to service_role;
revoke all on function public.store_stock(text) from public;
grant execute on function public.store_stock(text) to anon, authenticated;
revoke all on function public.my_product_stock(uuid) from public, anon;
revoke all on function public.set_product_stock(uuid, text, integer) from public, anon;
grant execute on function public.my_product_stock(uuid) to authenticated;
grant execute on function public.set_product_stock(uuid, text, integer) to authenticated;
