-- Ambassadeurs : le petit quiz de l'accueil (ce qu'il fait, son âge, son pays, comment il a connu Jehre).
-- Ajouts seulement : des colonnes vides sur ambassador_profiles et deux fonctions nouvelles ; my_ambassador et
-- save_ambassador ne changent pas. Atlas lit ces colonnes avec la clé de service (fonction atlas, action referrals).

alter table public.ambassador_profiles
  add column if not exists occupation text,          -- etudiant · salarie · independant · createur · recherche · autre
  add column if not exists occupation_other text,    -- ce qu'il a écrit quand il a choisi « Autre »
  add column if not exists age smallint,
  add column if not exists country text,             -- le nom du pays, tel qu'il l'a choisi ou écrit
  add column if not exists heard text,               -- tiktok · instagram · whatsapp · facebook · ami · boutique · google · autre
  add column if not exists heard_other text,
  add column if not exists quiz_at timestamptz;

-- Has he answered the quiz?
create or replace function public.my_ambassador_quiz()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select coalesce((select quiz_at is not null from public.ambassador_profiles where user_id = auth.uid()), false)
$$;

-- His answers, all at once (checked here: the page is only a form)
create or replace function public.save_ambassador_quiz(p_occupation text, p_occupation_other text, p_age int, p_country text, p_heard text, p_heard_other text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  me uuid := auth.uid();
  o text := lower(btrim(coalesce(p_occupation, ''))); oo text := btrim(coalesce(p_occupation_other, ''));
  c text := btrim(coalesce(p_country, ''));
  h text := lower(btrim(coalesce(p_heard, ''))); ho text := btrim(coalesce(p_heard_other, ''));
begin
  if me is null then return jsonb_build_object('ok', false, 'reason', 'login'); end if;
  if o not in ('etudiant', 'salarie', 'independant', 'createur', 'recherche', 'autre') then return jsonb_build_object('ok', false, 'reason', 'occupation'); end if;
  if o = 'autre' and (char_length(oo) < 2 or char_length(oo) > 60) then return jsonb_build_object('ok', false, 'reason', 'occupation_other'); end if;
  if p_age is null or p_age < 10 or p_age > 99 then return jsonb_build_object('ok', false, 'reason', 'age'); end if;
  if char_length(c) < 2 or char_length(c) > 60 then return jsonb_build_object('ok', false, 'reason', 'country'); end if;
  if h not in ('tiktok', 'instagram', 'whatsapp', 'facebook', 'ami', 'boutique', 'google', 'autre') then return jsonb_build_object('ok', false, 'reason', 'heard'); end if;
  if h = 'autre' and (char_length(ho) < 2 or char_length(ho) > 60) then return jsonb_build_object('ok', false, 'reason', 'heard_other'); end if;
  insert into public.ambassador_profiles (user_id) values (me) on conflict (user_id) do nothing;
  update public.ambassador_profiles set
    occupation = o, occupation_other = case when o = 'autre' then oo end, age = p_age, country = c,
    heard = h, heard_other = case when h = 'autre' then ho end, quiz_at = now(), updated_at = now()
  where user_id = me;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.my_ambassador_quiz() from public, anon;
revoke all on function public.save_ambassador_quiz(text, text, int, text, text, text) from public, anon;
grant execute on function public.my_ambassador_quiz() to authenticated;
grant execute on function public.save_ambassador_quiz(text, text, int, text, text, text) to authenticated;
