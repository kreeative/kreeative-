-- Les copies figées faites par app-react/scripts/figer-modele.mjs. À passer APRÈS la mise en ligne de l'app.
insert into public.model_versions (model, version, hash) values
  ('seve', 1, 'b70f2028c2d1'),
  ('soyeuse', 1, 'fb9b3168a752'),
  ('michou', 1, '79130a981c8a'),
  ('anse', 1, '6d95a5333333'),
  ('regard', 1, '387fe779ab55'),
  ('vernie', 1, '773458ded559'),
  ('minuit', 1, '5a9ff3585215')
on conflict do nothing;

-- les boutiques déjà vendues : la copie du modèle tel qu'il est aujourd'hui (leur site ne change pas)
select public.pin_store_models(u.user_id) from (select distinct user_id from public.model_purchases where user_id is not null) u;
