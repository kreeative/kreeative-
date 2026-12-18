-- La fondatrice est l'ambassadrice « Spéciale » : 100 % de toutes les ventes de sites.
-- Son solde vient des vrais achats (model_purchases), en lecture seule : aucun gain ni retrait n'est écrit.
create or replace function private.is_founder(uid uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from auth.users u join public.jehre_admins a on lower(a.email) = lower(u.email)
                 where u.id = uid and a.role = 'fondatrice')
$$;

create or replace function public.my_tier()
returns jsonb language plpgsql stable security definer set search_path to 'public', 'private' as $$
begin
  if auth.uid() is null then raise exception 'login'; end if;
  if private.is_founder(auth.uid()) then
    return jsonb_build_object('tier', 'speciale', 'modelRate', 1, 'siteRate', 1,
      'sales', (select count(*) from public.model_purchases where amount > 0),
      'value', 0, 'quarterEnd', date_trunc('quarter', now()) + interval '3 months');
  end if;
  return private.ambassador_tier(auth.uid());
end $$;

create or replace function public.my_earnings()
returns jsonb language plpgsql stable security definer set search_path to 'public', 'private' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'login'; end if;
  if private.is_founder(me) then
    return jsonb_build_object(
      'special', true,
      'balances', (select coalesce(jsonb_agg(jsonb_build_object('currency', c, 'pending', 0, 'available', s, 'requested', 0, 'paid', 0)
          order by c desc), '[]'::jsonb)
        from (select currency c, sum(amount)::bigint s from public.model_purchases where amount > 0 group by currency) t),
      'earnings', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', m.id, 'kind', 'modele', 'client', coalesce(nullif(m.shop_name, ''), 'Boutique'), 'label', case m.model when 'seve' then 'Sève' else initcap(m.model) end,
          'amount', m.amount, 'currency', m.currency, 'status', 'disponible', 'availableAt', m.created_at,
          'createdAt', m.created_at, 'cancelReason', null) order by m.created_at desc), '[]'::jsonb)
        from public.model_purchases m where m.amount > 0),
      'payouts', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'balances', (select coalesce(jsonb_agg(jsonb_build_object(
        'currency', c.cur,
        'pending', coalesce((select sum(amount) from public.referral_earnings where referrer = me and currency = c.cur and status = 'en_attente'), 0),
        'available', private.referral_balance(me, c.cur),
        'requested', coalesce((select sum(amount) from public.referral_payouts where referrer = me and currency = c.cur and status = 'demande'), 0),
        'paid', coalesce((select sum(amount) from public.referral_payouts where referrer = me and currency = c.cur and status = 'paye'), 0))
        order by c.cur desc), '[]'::jsonb)
      from (select distinct currency as cur from public.referral_earnings where referrer = me
            union select distinct currency from public.referral_payouts where referrer = me) c),
    'earnings', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', e.id, 'kind', e.kind, 'client', e.client, 'label', e.label, 'amount', e.amount, 'currency', e.currency,
        'status', e.status, 'availableAt', e.available_at, 'createdAt', e.created_at, 'cancelReason', e.cancel_reason)
        order by e.created_at desc), '[]'::jsonb) from public.referral_earnings e where e.referrer = me),
    'payouts', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'amount', p.amount, 'currency', p.currency, 'method', p.method, 'status', p.status,
        'requestedAt', p.requested_at, 'paidAt', p.paid_at, 'cancelReason', p.cancel_reason)
        order by p.requested_at desc), '[]'::jsonb) from public.referral_payouts p where p.referrer = me)
  );
end $$;

revoke all on function private.is_founder(uuid) from public;
