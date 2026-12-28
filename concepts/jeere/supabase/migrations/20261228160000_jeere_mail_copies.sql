-- Courriels : une copie gardée pour de bon. Resend efface le contenu d'un courriel après 30 jours environ ; la fonction
-- « mail-keep » copie chaque heure ce qui est reçu et ce qui est écrit à la main (jamais les courriels automatiques :
-- ils portent des codes de connexion). Lu seulement par « mail-keep » (clé de service), qui demande d'abord à « atlas » ou à
-- « boutique-mail » si la personne a droit à cette boîte.
create table if not exists public.mail_copies (
  id text primary key,
  dir text not null check (dir in ('in', 'out')),
  at timestamptz not null,
  mail jsonb not null,
  files jsonb not null default '[]'::jsonb,   -- [{ name, path, size }] dans le bucket privé « mail-files »
  kept_at timestamptz not null default now()
);
alter table public.mail_copies enable row level security;
revoke all on table public.mail_copies from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit) values ('mail-files', 'mail-files', false, 10485760)
on conflict (id) do nothing;

select cron.schedule('jehre-mail-copies', '52 * * * *', $cron$
  select net.http_post(
    url := 'https://aezchxfvzfoqlvzchqyk.supabase.co/functions/v1/mail-keep',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-jeere-cron', (select secret from public.jeere_cron where id = 1)),
    body := '{}'::jsonb,
    timeout_milliseconds := 5000)
$cron$);
