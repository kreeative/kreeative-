-- Jehre — « Ambassadrices » : elle choisit combien retirer (au moins 10 000 F, ou 20 $ CA ; au plus son disponible).
-- Sans montant : tout le disponible, comme avant. Aucune table n'est modifiée ; seule la fonction change.

drop function if exists public.request_referral_payout(text, text, text);
create or replace function public.request_referral_payout(p_currency text, p_method text, p_account text, p_amount integer default null) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare me uuid := auth.uid(); cur text := lower(coalesce(p_currency, '')); amt integer; avail integer; low integer; acc text := btrim(coalesce(p_account, ''));
begin
  if me is null then return jsonb_build_object('ok', false, 'reason', 'login'); end if;
  if cur not in ('xof', 'cad') then return jsonb_build_object('ok', false, 'reason', 'currency'); end if;
  if p_method not in ('wave', 'orange', 'mtn', 'moov', 'paypal', 'interac') then return jsonb_build_object('ok', false, 'reason', 'method'); end if;
  if char_length(acc) < 6 or char_length(acc) > 120 then return jsonb_build_object('ok', false, 'reason', 'account'); end if;
  if p_method in ('paypal', 'interac') and acc !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('ok', false, 'reason', 'account'); end if;
  if p_method not in ('paypal', 'interac') and length(regexp_replace(acc, '\D', '', 'g')) < 8 then return jsonb_build_object('ok', false, 'reason', 'account'); end if;
  perform pg_advisory_xact_lock(hashtext('referral_payout:' || me::text || ':' || cur));
  if exists (select 1 from public.referral_payouts where referrer = me and currency = cur and status = 'demande') then
    return jsonb_build_object('ok', false, 'reason', 'open');
  end if;
  avail := private.referral_balance(me, cur);
  low := case when cur = 'xof' then 10000 else 2000 end;
  amt := coalesce(p_amount, avail);
  if amt > avail then return jsonb_build_object('ok', false, 'reason', 'more', 'available', avail); end if;
  if amt < low then return jsonb_build_object('ok', false, 'reason', 'min', 'available', avail); end if;
  insert into public.referral_payouts (referrer, amount, currency, method, account) values (me, amt, cur, p_method, acc);
  return jsonb_build_object('ok', true, 'amount', amt, 'currency', cur);
end $$;
revoke all on function public.request_referral_payout(text, text, text, integer) from public, anon;
grant execute on function public.request_referral_payout(text, text, text, integer) to authenticated;
