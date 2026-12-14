-- Ambassadeurs : son profil (nom, photo, PayPal), l'accueil vu une fois, et son lien à son nom.
-- Rien d'existant n'est modifié : une table nouvelle, trois fonctions nouvelles ; le code d'un NOUVEL ambassadeur part
-- de son prénom (avant : du nom de sa boutique). Les codes déjà créés restent tels quels.

create table if not exists public.ambassador_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text,
  photo text,
  paypal text,
  welcomed_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.ambassador_profiles enable row level security;   -- no policy: reached through the functions only

-- His profile, his link, and whether the link may still change (no friend signed up with it yet)
create or replace function public.my_ambassador()
returns jsonb language plpgsql security definer set search_path to 'public', 'private' as $$
declare me uuid := auth.uid(); ap public.ambassador_profiles; fn text;
begin
  if me is null then raise exception 'login'; end if;
  select * into ap from public.ambassador_profiles where user_id = me;
  select first_name into fn from public.profiles where id = me;
  return jsonb_build_object(
    'name', coalesce(nullif(ap.name, ''), fn, ''),
    'photo', coalesce(ap.photo, ''),
    'paypal', coalesce(ap.paypal, ''),
    'welcomed', ap.welcomed_at is not null,
    'code', private.referral_code_of(me),
    'codeFree', not exists (select 1 from public.referrals where referrer = me));
end $$;

-- Saves what is given (null = unchanged). p_welcomed: the welcome was seen.
create or replace function public.save_ambassador(p_name text default null, p_photo text default null, p_paypal text default null, p_welcomed boolean default false)
returns jsonb language plpgsql security definer set search_path to 'public', 'private' as $$
declare me uuid := auth.uid(); n text := btrim(coalesce(p_name, '')); ph text := btrim(coalesce(p_photo, '')); pp text := lower(btrim(coalesce(p_paypal, '')));
begin
  if me is null then return jsonb_build_object('ok', false, 'reason', 'login'); end if;
  if p_name is not null and (char_length(n) < 1 or char_length(n) > 40) then return jsonb_build_object('ok', false, 'reason', 'name'); end if;
  if p_photo is not null and ph <> '' and ph not like 'https://aezchxfvzfoqlvzchqyk.supabase.co/storage/v1/object/public/store-media/' || me::text || '/%' then
    return jsonb_build_object('ok', false, 'reason', 'photo'); end if;
  if p_paypal is not null and pp <> '' and (char_length(pp) > 120 or pp !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then return jsonb_build_object('ok', false, 'reason', 'paypal'); end if;
  insert into public.ambassador_profiles (user_id) values (me) on conflict (user_id) do nothing;
  update public.ambassador_profiles set
    name = case when p_name is null then name else n end,
    photo = case when p_photo is null then photo else nullif(ph, '') end,
    paypal = case when p_paypal is null then paypal else nullif(pp, '') end,
    welcomed_at = case when p_welcomed then coalesce(welcomed_at, now()) else welcomed_at end,
    updated_at = now()
  where user_id = me;
  return jsonb_build_object('ok', true);
end $$;

-- A link of his choice (3 to 34 letters, numbers, dashes), only while no friend signed up with the old one
create or replace function public.set_my_referral_code(p_code text)
returns jsonb language plpgsql security definer set search_path to 'public', 'private' as $$
declare me uuid := auth.uid(); c text := lower(btrim(coalesce(p_code, ''))); cur text;
begin
  if me is null then return jsonb_build_object('ok', false, 'reason', 'login'); end if;
  if char_length(c) < 3 or char_length(c) > 34 or c !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then return jsonb_build_object('ok', false, 'reason', 'format'); end if;
  cur := private.referral_code_of(me);
  if cur = c then return jsonb_build_object('ok', true, 'code', c); end if;
  if exists (select 1 from public.referrals where referrer = me) then return jsonb_build_object('ok', false, 'reason', 'used'); end if;
  if exists (select 1 from public.referral_codes where code = c) then return jsonb_build_object('ok', false, 'reason', 'taken'); end if;
  update public.referral_codes set code = c where user_id = me;
  return jsonb_build_object('ok', true, 'code', c);
end $$;

-- A new link starts from his first name (then his store, as before)
create or replace function private.referral_code_of(uid uuid)
returns text language plpgsql security definer set search_path to 'public', 'private' as $$
declare
  c text; base text; n int := 1;
begin
  select code into c from public.referral_codes where user_id = uid;
  if c is not null then return c; end if;
  select private.referral_slug(coalesce(nullif(a.name, ''), p.first_name)) into base
    from public.profiles p left join public.ambassador_profiles a on a.user_id = p.id where p.id = uid;
  if coalesce(length(base), 0) < 3 then
    select s.slug into base from public.stores s where s.owner = uid order by s.created_at asc limit 1;
  end if;
  if base is null then
    select private.referral_slug(p.store_name) into base from public.profiles p where p.id = uid;
  end if;
  base := left(coalesce(base, ''), 34);
  if length(base) < 3 then base := 'amie-' || substr(md5(uid::text), 1, 6); end if;
  c := base;
  while exists (select 1 from public.referral_codes where code = c) loop
    n := n + 1; c := base || '-' || n;
  end loop;
  insert into public.referral_codes (user_id, code) values (uid, c) on conflict (user_id) do nothing;
  select code into c from public.referral_codes where user_id = uid;
  return c;
end $$;

revoke all on function public.my_ambassador() from public, anon;
revoke all on function public.save_ambassador(text, text, text, boolean) from public, anon;
revoke all on function public.set_my_referral_code(text) from public, anon;
grant execute on function public.my_ambassador() to authenticated;
grant execute on function public.save_ambassador(text, text, text, boolean) to authenticated;
grant execute on function public.set_my_referral_code(text) to authenticated;
