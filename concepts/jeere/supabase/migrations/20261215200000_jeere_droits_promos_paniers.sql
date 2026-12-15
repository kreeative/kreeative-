-- Codes promo et paniers abandonnés : le tableau de bord écrit directement dans ces tables, protégées par leurs règles
-- (propriétaire, agence ou éditrice de la boutique, et la double vérification quand elle est activée). Les droits de
-- base du rôle « authenticated » manquaient : « Le code n'a pas pu être créé » (emahairboss, 15 déc.).
grant select, insert, update, delete on public.store_promos to authenticated;
grant select on public.abandoned_carts to authenticated;
grant update (relaunched_at, recovered_at) on public.abandoned_carts to authenticated;
