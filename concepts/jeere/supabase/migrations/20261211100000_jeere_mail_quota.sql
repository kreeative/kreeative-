-- Jehre — limites d'e-mails (migration `jeere_mail_quota`, projet « Jehre », ref aezchxfvzfoqlvzchqyk).
-- PROPOSÉE, PAS ENCORE APPLIQUÉE. À appliquer AVANT de redéployer `orders` et `bookings` : sans elle, ces
-- fonctions envoient leurs e-mails comme avant, sans limite (elles l'écrivent dans leurs journaux).
--
-- Les formulaires publics (commande, rendez-vous) envoient un e-mail à l'adresse que tape n'importe qui. Pour
-- qu'ils ne servent pas à inonder une boîte : au plus 5 e-mails par jour à une même adresse (clé « to:<sha-256> »,
-- l'adresse n'est jamais écrite en clair), et au plus 30 e-mails de rendez-vous par heure envoyés par un compte
-- connecté à ses clientes (clé « account:<id> »).
--
--   public.jeere_mail_quota : un e-mail parti = une ligne (clé, heure). Les lignes de plus de 2 jours s'effacent
--   d'elles-mêmes. Lue et écrite seulement par les fonctions serveur (rôle service) : aucun accès anon/authenticated.
--   public.jeere_mail_quota(p_key, p_limit, p_seconds) → true (et l'e-mail est compté) si moins de p_limit e-mails
--   sont partis sous cette clé pendant les p_seconds dernières secondes ; false sinon. Compter et écrire se font
--   d'un coup (verrou par clé) : deux envois à la même seconde ne passent pas tous les deux au-delà de la limite.
--
-- Aucune table existante n'est touchée. Idempotente.

create table if not exists public.jeere_mail_quota (
  id bigint generated always as identity primary key,
  key text not null constraint jeere_mail_quota_key_len check (length(key) between 1 and 120),
  at timestamptz not null default now()
);
comment on table public.jeere_mail_quota is 'Jehre: e-mails sent by the public forms (orders, bookings) and by accounts to their clients, to cap them. Server only.';
create index if not exists jeere_mail_quota_key_idx on public.jeere_mail_quota (key, at desc);
create index if not exists jeere_mail_quota_at_idx on public.jeere_mail_quota (at);

alter table public.jeere_mail_quota enable row level security;
revoke all on public.jeere_mail_quota from anon, authenticated;

create or replace function public.jeere_mail_quota(p_key text, p_limit integer, p_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  if p_key is null or length(p_key) not between 1 and 120 or p_limit < 1 or p_seconds < 1 then
    return false;
  end if;
  perform pg_advisory_xact_lock(hashtext('jeere_mail_quota:' || p_key));
  select count(*) into n from public.jeere_mail_quota
    where key = p_key and at > now() - make_interval(secs => p_seconds);
  if n >= p_limit then
    return false;
  end if;
  insert into public.jeere_mail_quota (key) values (p_key);
  -- le ménage : de temps en temps, ce qui a plus de 2 jours
  if random() < 0.02 then
    delete from public.jeere_mail_quota where at < now() - interval '2 days';
  end if;
  return true;
end;
$$;
revoke all on function public.jeere_mail_quota(text, integer, integer) from public, anon, authenticated;
grant execute on function public.jeere_mail_quota(text, integer, integer) to service_role;
