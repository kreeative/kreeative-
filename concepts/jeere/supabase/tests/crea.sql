-- Jehre Créa, chantier 1: the base. Run AFTER the migration, inside one transaction that is always cancelled at the
-- end (« raise exception »), so nothing stays. Two real accounts are borrowed only as owners, never changed.
do $$
declare a uuid; b uuid; cl uuid; q uuid; r public.crea_quotes; n int; pid uuid; ok boolean;
begin
  select id into a from auth.users u where not exists (select 1 from public.account_security s where s.user_id = u.id and s.two_factor) order by created_at limit 1;
  select id into b from auth.users u where id <> a and not exists (select 1 from public.account_security s where s.user_id = u.id and s.two_factor) order by created_at limit 1;

  -- A, logged in
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'amr', json_build_array(json_build_object('method','otp','timestamp',extract(epoch from now())::int)))::text, true);
  set local role authenticated;
  insert into public.crea_profiles (user_id, name, currency) values (a, 'Studio Test', 'XOF') on conflict (user_id) do update set name = excluded.name;
  insert into public.crea_clients (owner, name) values (a, 'Client Test') returning id into cl;
  insert into public.crea_quotes (owner, client_id, title, lines, discount, deposit_percent)
    values (a, cl, 'Logo', '[{"label":"Logo","qty":1,"price":150000},{"label":"Cartes","qty":2,"price":25000}]', 20000, 50) returning * into r;
  if r.subtotal <> 200000 or r.total <> 180000 or r.deposit <> 90000 or r.number < 1 then raise exception 'ÉCHEC totaux %', row_to_json(r); end if;
  q := r.id;

  -- a new quote never starts signed; the status and the token are the server's
  begin insert into public.crea_quotes (owner, status) values (a, 'signe'); raise exception 'ÉCHEC: devis signé à la création';
  exception when insufficient_privilege then null; end;
  begin update public.crea_quotes set status = 'solde' where id = q; raise exception 'ÉCHEC: statut changé par le navigateur';
  exception when insufficient_privilege then null; end;
  begin update public.crea_quotes set token = 'x' where id = q; raise exception 'ÉCHEC: jeton changé';
  exception when insufficient_privilege then null; end;
  -- a total typed by the browser is recomputed
  update public.crea_quotes set total = 1, title = 'Logo 2' where id = q returning * into r;
  if r.total <> 180000 then raise exception 'ÉCHEC: total du navigateur gardé'; end if;
  -- payments: read only
  begin insert into public.crea_payments (quote_id, owner, kind, method, amount, currency, status) values (q, a, 'acompte', 'wave', 90000, 'XOF', 'paye'); raise exception 'ÉCHEC: paiement écrit par le navigateur';
  exception when insufficient_privilege then null; end;

  -- B sees nothing of A, and cannot point a quote at A's client
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated', 'amr', json_build_array(json_build_object('method','otp','timestamp',extract(epoch from now())::int)))::text, true);
  set local role authenticated;
  select count(*) into n from public.crea_quotes where owner = a; if n <> 0 then raise exception 'ÉCHEC: B voit les devis de A'; end if;
  select count(*) into n from public.crea_clients where owner = a; if n <> 0 then raise exception 'ÉCHEC: B voit les clients de A'; end if;
  begin insert into public.crea_quotes (owner, client_id) values (b, cl); raise exception 'ÉCHEC: B utilise le client de A';
  exception when insufficient_privilege then null; end;
  update public.crea_quotes set title = 'piraté' where id = q; get diagnostics n = row_count; if n <> 0 then raise exception 'ÉCHEC: B modifie le devis de A'; end if;
  begin perform public.crea_verify_payment(gen_random_uuid(), true); raise exception 'ÉCHEC: B valide un paiement';
  exception when insufficient_privilege then null; end;

  -- the server (crea-devis) signs and records a transfer to check
  reset role;
  perform set_config('request.jwt.claims', '', true);
  update public.crea_quotes set status = 'signe', signed_at = now(), signer_name = 'Client Test', signed_copy = '{}' where id = q;
  insert into public.crea_payments (quote_id, owner, kind, method, amount, currency) values (q, a, 'acompte', 'wave', 90000, 'XOF') returning id into pid;

  -- A: a signed quote no longer changes; she confirms the transfer
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'amr', json_build_array(json_build_object('method','otp','timestamp',extract(epoch from now())::int)))::text, true);
  set local role authenticated;
  begin update public.crea_quotes set lines = '[]' where id = q; raise exception 'ÉCHEC: devis signé modifié';
  exception when insufficient_privilege then null; end;
  begin delete from public.crea_quotes where id = q; get diagnostics n = row_count; if n <> 0 then raise exception 'ÉCHEC: devis signé supprimé'; end if; end;
  perform public.crea_verify_payment(pid, true);
  select * into r from public.crea_quotes where id = q;
  if r.status <> 'acompte' or r.deposit_paid_at is null then raise exception 'ÉCHEC: acompte non enregistré (%)', r.status; end if;
  reset role;

  raise exception 'TOUT EST BON (annulé)';
end $$;
