-- La date de création d'une boutique, lisible par une personne connectée : le tableau de bord en a besoin pour laisser
-- aux boutiques d'avant le 24 décembre 2026 leurs anciennes limites de commandes (app-react/src/lib/billing.ts, plansFor).
grant select (created_at) on public.stores to authenticated;
