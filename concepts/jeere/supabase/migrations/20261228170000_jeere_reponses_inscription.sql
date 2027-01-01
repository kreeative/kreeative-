-- Les réponses des clientes vont droit à la boutique (décision de Kelly, 28 décembre 2026). Les courriels de commande et
-- de rendez-vous partent de commandes@jehre.com ; « orders » et « bookings » y mettent stores.contact_email comme adresse
-- de réponse. Elle était vide partout : les réponses arrivaient chez Jehre. Elle vaut maintenant l'adresse avec laquelle
-- la boutique s'est inscrite, et la suit. Colonne lisible par le serveur seulement (aucun droit pour anon ni authenticated).
create or replace function private.store_contact_email() returns trigger
language plpgsql security definer set search_path = '' as $$
declare was text; mail text;
begin
  select lower(u.email) into mail from auth.users u where u.id = new.owner;
  if tg_op = 'UPDATE' then select lower(u.email) into was from auth.users u where u.id = old.owner; end if;
  -- une autre adresse, choisie exprès, reste
  if new.contact_email is null or (tg_op = 'UPDATE' and new.contact_email = was) then
    new.contact_email := case when mail ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then mail end;
  end if;
  return new;
end $$;

create or replace function private.store_contact_follow() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is distinct from old.email then
    update public.stores set contact_email = nullif(lower(new.email), '')
     where owner = new.id and (contact_email is null or contact_email = lower(old.email));
  end if;
  return new;
exception when others then
  raise warning 'store_contact_follow: %', sqlerrm;   -- jamais au prix du changement d'adresse lui-même
  return new;
end $$;
revoke all on function private.store_contact_email(), private.store_contact_follow() from public, anon, authenticated;

-- « zz » : après stores_touch, qui peut refuser un changement de propriétaire
drop trigger if exists stores_zz_contact on public.stores;
create trigger stores_zz_contact before insert or update of owner on public.stores
  for each row execute function private.store_contact_email();
drop trigger if exists on_auth_user_email on auth.users;
create trigger on_auth_user_email after update of email on auth.users
  for each row execute function private.store_contact_follow();

-- les boutiques d'aujourd'hui (sans toucher à leur date de modification : un éditeur ouvert ne doit pas croire à un conflit)
alter table public.stores disable trigger stores_touch;
update public.stores s set contact_email = lower(u.email) from auth.users u
 where u.id = s.owner and s.contact_email is null and lower(u.email) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$';
alter table public.stores enable trigger stores_touch;
