# Jehre — RUNBOOK

Gestes d'urgence et de tous les jours, sans IA. Équipe Vercel : **management-7548s-projects**. Supabase : projet **aezchxfvzfoqlvzchqyk**.

| Quoi | Où |
|---|---|
| Tableau de bord, Studio, boutiques `/b/` (admin.jehre.com) | Vercel › projet **jehre-app**, branche `migration-react`, dossier `app-react/` |
| Site jehre.com (pages statiques, connecteur `connect/jeere-connect.js`) | Vercel › projet **jehre**, branche `claude/session-setup-kcwzk4`, dossier `concepts/jeere/` |
| Base, fonctions serveur, secrets | supabase.com › projet aezchxfvzfoqlvzchqyk |

---

## 1. Rollback Vercel en 1 minute

1. vercel.com › projet **jehre-app** (ou **jehre**) › onglet **Deployments**.
2. Trouver la dernière version qui marchait (statut **Ready**, cible **Production**, date avant le problème).
3. Menu **⋯** › **Instant Rollback** (ou **Promote to Production**) › confirmer.
4. Ouvrir https://admin.jehre.com (ou https://jehre.com), recharger sans cache (Ctrl Maj R) et vérifier.

En ligne de commande : `npx vercel rollback <url-du-deploiement> --scope management-7548s-projects`.

Le code fautif reste sur la branche : le corriger, puis republier. Une base de données n'est **jamais** remise en arrière par un rollback Vercel.

---

## 2. Vérifier un webhook et lire les logs

### Stripe (paiement par carte, abonnements)
- **Paiement d'une boutique** (Stripe Connect) → fonction `payments`. **Abonnement Jehre** → fonction `billing`.
- dashboard.stripe.com › **Developers › Webhooks** › l'endpoint `…supabase.co/functions/v1/payments` (ou `/billing`) :
  - chaque événement doit être en **200**. Si c'est 400 « signature », le secret ne correspond pas : recopier le `whsec_…` de l'endpoint dans Supabase › Edge Functions › Secrets (`STRIPE_WEBHOOK_SECRET` pour payments, `STRIPE_BILLING_WEBHOOK_SECRET` pour billing) ;
  - **Resend** sur un événement le renvoie, sans risque : la commande n'est marquée payée qu'une fois.
- Vérifier la commande : Supabase › Table Editor › `orders` › `payment_status` = `payee`.

### Wave, Orange Money, MTN, Moov
- **Il n'y a pas de webhook.** Avec un lien Wave, la boutique confirme à la main. Avec un numéro, la cliente envoie la capture du transfert (`orders.payment_status` = `a_verifier`), puis la boutique clique sur « Paiement reçu » dans Commandes.

### Logs Supabase
- Supabase › **Edge Functions** › la fonction (`orders`, `payments`, `billing`, `bookings`…) › **Logs** : filtrer sur `error` ou sur le numéro de commande.
- Supabase › **Logs Explorer** › `postgres_logs` pour une erreur SQL, `auth_logs` pour une connexion.

### Logs Vercel
- vercel.com › projet › **Logs** (Runtime) : filtrer sur le chemin (`/b/`, `/admin/`) et sur le statut 500.
- Un déploiement en échec : **Deployments** › le déploiement › **Build Logs**.

---

## 3. Appliquer une migration SQL idempotente et vérifier le RLS

1. Créer `concepts/jeere/supabase/migrations/AAAAMMJJHHMMSS_jeere_<sujet>.sql`. Le fichier doit pouvoir être rejoué sans casser :
   ```sql
   create table if not exists public.exemple (id uuid primary key default gen_random_uuid(), store_id uuid not null references public.stores(id));
   alter table public.exemple add column if not exists note text;
   alter table public.exemple enable row level security;
   drop policy if exists exemple_owner on public.exemple;
   create policy exemple_owner on public.exemple for all to authenticated
     using (exists (select 1 from public.stores s where s.id = store_id and s.owner = auth.uid()))
     with check (exists (select 1 from public.stores s where s.id = store_id and s.owner = auth.uid()));
   grant select, insert, update, delete on public.exemple to authenticated;
   create or replace function public.ma_fonction() returns void language sql as $$ select 1 $$;
   ```
   Ne jamais supprimer ni réécrire de données existantes. Ne pas renommer les tables ni les fonctions.
2. L'essayer d'abord **dans une transaction annulée** (Supabase › SQL Editor) : coller le fichier entre `begin;` et `rollback;`.
3. L'appliquer : SQL Editor › coller › **Run**, ou `supabase db push` depuis `concepts/jeere/`.
4. Vérifier le RLS, toujours avec `rollback` à la fin :
   ```sql
   begin;
   select set_config('request.jwt.claims', json_build_object('sub', '<uuid de la propriétaire>', 'role', 'authenticated')::text, true);
   set local role authenticated;
   select count(*) from public.exemple;          -- ses lignes à elle
   insert into public.exemple (store_id) values ('<store_id d''une AUTRE boutique>');   -- doit être REFUSÉ
   rollback;
   ```
   Refaire le test avec le `sub` d'une inconnue : elle ne doit rien voir. Ensuite, Supabase › **Advisors › Security** ne doit signaler aucune table « RLS disabled ».
5. Commit du fichier de migration sur la branche.

---

## 4. Changer un token CSS, un texte ou un réglage boutique (branche + preview)

1. Partir de la branche de production et créer une branche :
   ```bash
   git fetch origin && git checkout -b fix/<sujet> origin/migration-react
   ```
2. Modifier :
   - **Token CSS** (couleur, rayon, espace) : `app-react/src/styles/tokens.css`. Pour le Studio : variables `--st-*` dans `concepts/jeere/studio/studio-shell.css`.
   - **Texte** : chercher la phrase exacte avec `grep -rn "la phrase" app-react/src`, la changer dans le fichier `.tsx`.
   - **Réglage d'une boutique** (nom, WhatsApp, paiements, livraison) : passer par **son tableau de bord** (admin.jehre.com › Paramètres), sans toucher au code. En dernier recours seulement : Supabase › `stores` › `fiche` (JSON), après en avoir copié l'ancienne valeur.
3. Vérifier en local :
   ```bash
   cd app-react && npm ci && npm run typecheck && npm run build && npm start   # puis http://localhost:3100
   ```
4. Pousser : `git push -u origin fix/<sujet>`. Vercel crée une **preview** : son lien est dans vercel.com › jehre-app › Deployments (ou sur la pull request).
5. Vérifier la preview sur téléphone et sur ordinateur.
6. Fusionner dans `migration-react`, puis publier en production (Vercel › le déploiement › **Promote to Production**). Limite : 100 déploiements par 24 h, donc regrouper les changements.

Le site jehre.com (`concepts/jeere/`) est gelé : seulement des corrections urgentes, sur la branche `claude/session-setup-kcwzk4`, qui se publie dès le push.

---

## 5. Les vérifications avant la production

- **Une commande pour tout lancer :** `cd app-react && npm run verify`. Elle enchaîne types, lint, build, puis les tests E2E dans Chromium (`tests/e2e/`, ordinateur 1440 × 900 et téléphone 390 × 844, captures de référence dans `tests/e2e/snapshots/`), avec une session de test isolée : aucune vraie donnée, aucun e-mail.
- **Avant un push :** `git config core.hooksPath .githooks` (une seule fois par copie du dépôt). Ensuite, un push vers `migration-react` ou `main` est bloqué si une vérification échoue.
- **Sur GitHub :** le workflow « E2E app » (types, lint, build, E2E) tourne sur chaque pull request et sur chaque push vers `migration-react`. En cas d'échec, les captures sont dans **Actions › le run › Artifacts › e2e-captures-…**.
- **À régler une fois** (réservé aux admins du dépôt) : GitHub › Settings › Branches › règle sur `migration-react` › **Require status checks to pass** › cocher « e2e » (workflow E2E app). Dans Vercel : jehre-app › Settings › **Deployment Checks**, ajouter le workflow « E2E app », pour qu'une version ne passe pas en production avant le feu vert.
