-- Double vérification (facultative, pour tout le monde) : après le mot de passe, un code reçu par e-mail.
-- ÉCRITE, PAS ENCORE APPLIQUÉE. Aucune donnée existante n'est modifiée : une table neuve (vide), des fonctions, et une
-- règle « restrictive » ajoutée à côté des règles existantes (celles-ci ne changent pas).
--
-- Comment c'est tenu par le serveur :
--   * Le jeton d'une session Supabase dit comment elle a été ouverte (« amr ») : 'password' pour le mot de passe,
--     'otp' pour un code reçu par e-mail ('magiclink', 'recovery'… pour un lien reçu par e-mail).
--   * Double vérification activée : une session ouverte avec le mot de passe SEUL ne lit et n'écrit rien dans les
--     tables (règle restrictive ci-dessous). Seule une session ouverte par le code reçu par e-mail passe.
--   * L'activer ou la désactiver : seulement avec une session ouverte par un code reçu par e-mail il y a moins de
--     10 minutes (set_my_two_factor). Une personne qui n'a que le mot de passe ne peut donc pas l'éteindre.
--   * Désactivée (par défaut) : rien ne change.
-- Ce que cette règle ne couvre PAS (à savoir) : les fonctions « security definer » appelées directement (elles
-- passent outre les règles des tables), les fonctions serveur (Edge Functions, clé de service), le stockage des
-- fichiers (storage.objects), et l'API de connexion elle-même (changer son mot de passe ou ses métadonnées).

create schema if not exists private;

create table if not exists public.account_security (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  two_factor boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.account_security enable row level security;
revoke all on table public.account_security from anon, authenticated;

-- La session en cours a-t-elle été ouverte par un code (ou un lien) reçu par e-mail ? Et quand ?
create or replace function private.email_factor_at() returns timestamptz
language sql stable set search_path = public as $$
  select to_timestamp(max((a ->> 'timestamp')::bigint))
  from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a
  where a ->> 'method' in ('otp', 'magiclink', 'recovery', 'invite', 'email/signup')
$$;

-- Vrai sauf pour une session « mot de passe seul » d'un compte qui a activé la double vérification. Dans le schéma
-- public (les règles des tables sont évaluées avec le rôle de la personne, qui n'a pas accès au schéma private) ;
-- l'appeler directement ne dit rien de plus que my_two_factor().
create or replace function public.jehre_second_factor_ok() returns boolean
language sql stable security definer set search_path = public, private as $$
  select auth.uid() is null
      or not exists (select 1 from public.account_security s where s.user_id = auth.uid() and s.two_factor)
      or private.email_factor_at() is not null
$$;

-- Est-elle activée pour mon compte ? (lisible par une session « mot de passe seul » : la page en a besoin pour
-- demander le code)
create or replace function public.my_two_factor() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select s.two_factor from public.account_security s where s.user_id = auth.uid()), false)
$$;

-- L'activer / la désactiver : avec un code reçu par e-mail il y a moins de 10 minutes.
create or replace function public.set_my_two_factor(p_on boolean) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare at timestamptz := private.email_factor_at();
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'reason', 'login'); end if;
  if at is null or at < now() - interval '10 minutes' then return jsonb_build_object('ok', false, 'reason', 'code'); end if;
  insert into public.account_security (user_id, two_factor, updated_at) values (auth.uid(), coalesce(p_on, false), now())
  on conflict (user_id) do update set two_factor = excluded.two_factor, updated_at = now();
  return jsonb_build_object('ok', true, 'on', coalesce(p_on, false));
end $$;

revoke all on function private.email_factor_at() from public;
revoke all on function public.my_two_factor(), public.set_my_two_factor(boolean) from public, anon;
grant execute on function public.my_two_factor(), public.set_my_two_factor(boolean), public.jehre_second_factor_ok() to authenticated;

-- La règle restrictive, sur chaque table du schéma public qui a déjà ses règles (RLS activé). Elle s'ajoute aux
-- règles existantes (ET) : pour un compte sans double vérification, jehre_second_factor_ok() vaut vrai et rien ne change.
-- « (select …) » : calculé une fois par requête, pas une fois par ligne.
do $$
declare t record;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity and c.relname <> 'account_security'
  loop
    execute format('drop policy if exists jehre_second_factor on public.%I', t.relname);
    execute format('create policy jehre_second_factor on public.%I as restrictive for all to authenticated using ((select public.jehre_second_factor_ok())) with check ((select public.jehre_second_factor_ok()))', t.relname);
  end loop;
end $$;
