-- Ambassadrice Spéciale (fondatrice) : ses filleules sont les boutiques qui ont acheté un site (model_purchases).
create or replace function public.my_referrals()
returns jsonb language sql stable security definer set search_path to 'public', 'private' as $$
  select case when private.is_founder(auth.uid()) then (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id,
      'firstName', coalesce(nullif(trim(m.shop_name), ''), 'Boutique'),
      'createdAt', m.created_at, 'expiresAt', m.created_at + interval '30 days',
      'emailConfirmedAt', m.created_at, 'storeCreatedAt', m.created_at, 'boughtAt', m.created_at,
      'model', m.model, 'creditDueAt', m.created_at, 'creditAmount', m.amount, 'creditCurrency', m.currency,
      'creditedAt', m.created_at, 'status', 'credite') order by m.created_at desc), '[]'::jsonb)
    from public.model_purchases m where m.amount > 0)
  else (
  select coalesce(jsonb_agg(x order by x->>'createdAt' desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', r.id,
      'firstName', coalesce(nullif(trim(p.first_name), ''), nullif(trim(u.raw_user_meta_data->>'first_name'), ''), 'Votre amie'),
      'createdAt', r.created_at,
      'expiresAt', r.expires_at,
      'emailConfirmedAt', u.email_confirmed_at,
      'storeCreatedAt', (select min(s.created_at) from public.stores s where s.owner = r.friend),
      'boughtAt', r.bought_at,
      'model', r.model,
      'creditDueAt', r.credit_due_at,
      'creditAmount', r.credit_amount,
      'creditCurrency', r.credit_currency,
      'creditedAt', r.credited_at,
      'status', case when r.status = 'inscrite' and r.expires_at <= now() then 'expiree' else r.status end
    ) as x
    from public.referrals r
    join auth.users u on u.id = r.friend
    left join public.profiles p on p.id = r.friend
    where r.referrer = auth.uid()
  ) t) end
$$;
