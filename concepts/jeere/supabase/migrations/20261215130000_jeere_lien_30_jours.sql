-- Le lien de parrainage, comme un nom d'utilisateur : choisi à l'accueil, puis modifiable une fois tous les 30 jours.
-- Un ancien lien reste valable (table referral_code_history) : ce qu'on a déjà partagé continue de marcher.
-- Ajouts seulement : une table, une colonne vide, les fonctions de lecture du code acceptent aussi les anciens liens.

create table if not exists public.referral_code_history (
  code text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  retired_at timestamptz not null default now()
);
alter table public.referral_code_history enable row level security;   -- no policy: functions only
alter table public.referral_codes add column if not exists changed_at timestamptz;

-- who a code (current or former) belongs to
create or replace function private.referral_owner(p_code text) returns uuid
language sql stable security definer set search_path to 'public', 'private' as $$
  select coalesce(
    (select user_id from public.referral_codes where code = lower(trim(p_code))),
    (select user_id from public.referral_code_history where code = lower(trim(p_code))))
$$;

create or replace function public.referral_lookup(p_code text)
returns text language sql stable security definer set search_path to 'public', 'private' as $$
  select private.referral_name_of(private.referral_owner(p_code))
$$;

create or replace function public.referral_claim(p_code text, p_source text default 'lien'::text)
returns jsonb language plpgsql security definer set search_path to 'public', 'private' as $$
declare
  me uuid := auth.uid(); ref uuid; made timestamptz; my_phone text; her_phone text;
begin
  if me is null then return jsonb_build_object('ok', false, 'reason', 'login'); end if;
  ref := private.referral_owner(p_code);
  if ref is null then return jsonb_build_object('ok', false, 'reason', 'code'); end if;
  if ref = me then return jsonb_build_object('ok', false, 'reason', 'soi'); end if;
  if exists (select 1 from public.referrals where friend = me) then return jsonb_build_object('ok', false, 'reason', 'deja'); end if;
  select created_at into made from auth.users where id = me;
  if made < now() - interval '30 days' then return jsonb_build_object('ok', false, 'reason', 'ancien'); end if;
  if exists (select 1 from public.model_purchases m where m.user_id = me and m.amount > 0) then return jsonb_build_object('ok', false, 'reason', 'achete'); end if;
  select regexp_replace(coalesce(phone, ''), '\D', '', 'g') into my_phone from public.profiles where id = me;
  select regexp_replace(coalesce(phone, ''), '\D', '', 'g') into her_phone from public.profiles where id = ref;
  if length(my_phone) >= 8 and right(my_phone, 8) = right(her_phone, 8) then return jsonb_build_object('ok', false, 'reason', 'soi'); end if;
  insert into public.referrals (referrer, friend, code, source, expires_at)
  values (ref, me, lower(trim(p_code)), case when p_source = 'code' then 'code' else 'lien' end, made + interval '30 days')
  on conflict (friend) do nothing;
  return jsonb_build_object('ok', true, 'name', private.referral_name_of(ref), 'expiresAt', made + interval '30 days');
end $$;

-- the first choice is free; then once every 30 days. The former link keeps working.
create or replace function public.set_my_referral_code(p_code text)
returns jsonb language plpgsql security definer set search_path to 'public', 'private' as $$
declare me uuid := auth.uid(); c text := lower(btrim(coalesce(p_code, ''))); cur text; last timestamptz; owner uuid;
begin
  if me is null then return jsonb_build_object('ok', false, 'reason', 'login'); end if;
  if char_length(c) < 3 or char_length(c) > 34 or c !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then return jsonb_build_object('ok', false, 'reason', 'format'); end if;
  cur := private.referral_code_of(me);
  if cur = c then return jsonb_build_object('ok', true, 'code', c); end if;
  select changed_at into last from public.referral_codes where user_id = me;
  if last is not null and last > now() - interval '30 days' then
    return jsonb_build_object('ok', false, 'reason', 'wait', 'next', last + interval '30 days'); end if;
  owner := private.referral_owner(c);
  if owner is not null and owner <> me then return jsonb_build_object('ok', false, 'reason', 'taken'); end if;
  perform pg_advisory_xact_lock(hashtext('referral_code:' || c));
  delete from public.referral_code_history where code = c and user_id = me;          -- taking back one of his own
  insert into public.referral_code_history (code, user_id) values (cur, me) on conflict (code) do nothing;
  update public.referral_codes set code = c, changed_at = case when exists (select 1 from public.ambassador_profiles where user_id = me and welcomed_at is not null) then now() else null end
    where user_id = me;
  return jsonb_build_object('ok', true, 'code', c);
end $$;

-- his profile now says when his link can change again
create or replace function public.my_ambassador()
returns jsonb language plpgsql security definer set search_path to 'public', 'private' as $$
declare me uuid := auth.uid(); ap public.ambassador_profiles; fn text; c text; last timestamptz;
begin
  if me is null then raise exception 'login'; end if;
  select * into ap from public.ambassador_profiles where user_id = me;
  select first_name into fn from public.profiles where id = me;
  c := private.referral_code_of(me);
  select changed_at into last from public.referral_codes where user_id = me;
  return jsonb_build_object(
    'name', coalesce(nullif(ap.name, ''), fn, ''),
    'photo', coalesce(ap.photo, ''),
    'paypal', coalesce(ap.paypal, ''),
    'welcomed', ap.welcomed_at is not null,
    'code', c,
    'codeFree', last is null or last <= now() - interval '30 days',
    'nextChange', case when last is not null and last > now() - interval '30 days' then last + interval '30 days' end);
end $$;

revoke all on function private.referral_owner(text) from public, anon, authenticated;
