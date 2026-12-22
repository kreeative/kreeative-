-- Jehre — tests de non-régression de la migration 20261222120000_jeere_securite_monetisation.sql.
-- À lancer dans Supabase › SQL Editor APRÈS la migration. Tout se fait dans une transaction qui finit TOUJOURS par une
-- erreur, donc rien n'est gardé : le message dit « TOUT EST BON (annulé) » ou « ÉCHEC : <les cas> ».
-- Il utilise les boutiques réelles ma-boutique (sans modèle payé) et gosure (modèle payé), sans rien leur laisser.
begin;
create temp table r(k text, v text);
-- 1. publication refusée pour une boutique sans formule
update public.stores set plan='gratuit', plan_promo='essai-coupe', published=false where slug='ma-boutique';
do $t$ declare o uuid; n int; msg text; begin
  select owner into o from public.stores where slug='ma-boutique';
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated', 'aal', 'aal1', 'amr', json_build_array(json_build_object('method','otp','timestamp', extract(epoch from now())::int)))::text, true);
  update public.stores set published=false where slug='ma-boutique';
  set local role authenticated;
  begin update public.stores set published = true where slug='ma-boutique'; get diagnostics n = row_count; msg := 'ACCEPTE lignes=' || n;
  exception when others then msg := 'refuse: '||sqlerrm; end;
  reset role;
  insert into r values ('publish_gratuit', msg);
end $t$;
-- 1b. une boutique avec formule se publie toujours
update public.stores set plan='essentiel', plan_promo='lancement' where slug='ma-boutique';
do $t$ declare o uuid; n int; msg text; begin
  select owner into o from public.stores where slug='ma-boutique';
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated', 'aal', 'aal1', 'amr', json_build_array(json_build_object('method','otp','timestamp', extract(epoch from now())::int)))::text, true);
  set local role authenticated;
  begin update public.stores set published = true where slug='ma-boutique'; get diagnostics n = row_count; msg := 'accepte lignes=' || n;
  exception when others then msg := 'REFUSE: '||sqlerrm; end;
  reset role;
  insert into r values ('publish_essentiel', msg);
end $t$;
-- 2. essai : pas de second mois offert pour un compte qui l'a déjà eu
update public.stores set plan='gratuit', plan_promo=null where slug='gosure';
select public.grant_model_trial((select id from public.stores where slug='gosure'));
insert into r select 'essai_rejoue', plan from public.stores where slug='gosure';
-- 2b. essai sans modèle payé : refusé (compte de ma-boutique, aucun modèle payé)
delete from public.trial_grants where user_id=(select owner from public.stores where slug='ma-boutique');
update public.stores set plan='gratuit', plan_promo=null where slug='ma-boutique';
select public.grant_model_trial((select id from public.stores where slug='ma-boutique'));
insert into r select 'essai_sans_modele', plan from public.stores where slug='ma-boutique';
-- 2c. essai avec modèle payé, jamais eu : accordé une fois
delete from public.trial_grants where user_id=(select owner from public.stores where slug='gosure');
select public.grant_model_trial((select id from public.stores where slug='gosure'));
insert into r select 'essai_premier', plan||' '||plan_promo from public.stores where slug='gosure';
-- 3. promo : jamais au-delà de max_uses
insert into public.store_promos (store_id, code, kind, value, active, max_uses, uses) values ((select id from public.stores where slug='gosure'), 'TESTSECU', 'percent', 10, true, 1, 0);
insert into r values ('promo_1', public.jeere_use_promo((select id from public.store_promos where code='TESTSECU'))::text);
insert into r values ('promo_2', public.jeere_use_promo((select id from public.store_promos where code='TESTSECU'))::text);
-- 4. droits : une vendeuse ne peut pas appeler jeere_use_promo ni grant_model_trial
insert into r values ('auth_use_promo', has_function_privilege('authenticated','public.jeere_use_promo(uuid,int)','execute')::text);
insert into r values ('auth_grant_trial', has_function_privilege('authenticated','public.grant_model_trial(uuid)','execute')::text);
insert into r values ('trial_grants_select', has_table_privilege('authenticated','public.trial_grants','select')::text);

do $z$ declare bad text; begin
  select string_agg(k || '=' || v, ', ') into bad from r where not (
    (k = 'publish_gratuit' and v like 'refuse:%') or (k = 'publish_essentiel' and v like 'accepte%') or
    (k = 'essai_rejoue' and v = 'gratuit') or (k = 'essai_sans_modele' and v = 'gratuit') or (k = 'essai_premier' and v = 'essentiel essai') or
    (k = 'promo_1' and v = 'true') or (k = 'promo_2' and v = 'false') or
    (k in ('auth_use_promo', 'auth_grant_trial', 'trial_grants_select') and v = 'false'));
  -- always an exception: everything done here is rolled back
  if bad is null then raise exception 'TOUT EST BON (annulé)'; else raise exception 'ÉCHEC : %', bad; end if;
end $z$;
