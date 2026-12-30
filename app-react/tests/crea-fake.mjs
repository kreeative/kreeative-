// Jehre Créa's stand-in Supabase, with the base's own rules (tables crea_*, storage, the `crea-devis` function):
// shared by tests/crea.test.mjs and the editor tests. Nothing real is read or written.
import assert from 'node:assert/strict';
/* ---------------------------------------------------------------- a stand-in Supabase, with the base's own rules */
export const USER = { id: '11111111-2222-4333-8444-555555555555', aud: 'authenticated', role: 'authenticated', email: 'awa@studio.test', created_at: '2026-11-01T10:00:00Z', email_confirmed_at: '2026-11-01T10:00:00Z', user_metadata: { first_name: 'Awa', has_password: true }, app_metadata: {} };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const session = () => ({ access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600, amr: [{ method: 'otp', timestamp: Math.floor(Date.now() / 1000) - 60 }] })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'refresh', user: USER });
export const uuid = () => crypto.randomUUID();
export const now = () => new Date().toISOString();

export function world() { return { profiles: [], clients: [], quotes: [], payments: [], templates: [], uploads: [], calls: [] }; }
export function compute(q) {
  const sub = (q.lines ?? []).reduce((n, l) => n + Math.round(Math.max(0, Number(l.qty) || 0) * Math.max(0, Number(l.price) || 0)), 0);
  q.subtotal = sub; q.total = Math.max(0, sub - Math.min(q.discount || 0, sub)); q.deposit = Math.round(q.total * (q.deposit_percent ?? 50) / 100);
  q.updated_at = now();
  return q;
}
const TABLES = { crea_profiles: 'profiles', crea_clients: 'clients', crea_quotes: 'quotes', crea_payments: 'payments', crea_quote_templates: 'templates' };
const QDEF = () => ({ id: uuid(), owner: USER.id, number: 0, client_id: null, client: {}, title: '', lines: [], discount: 0, currency: 'XOF', deposit_percent: 50, delay: '', revisions: null, terms: '', valid_until: null, layout: {}, subtotal: 0, total: 0, deposit: 0, token: uuid().replace(/-/g, ''), status: 'brouillon', sent_at: null, viewed_at: null, signed_at: null, signer_name: null, signature: null, signed_copy: null, deposit_paid_at: null, balance_asked_at: null, balance_paid_at: null, refused_at: null, created_at: now(), updated_at: now() });

export async function open(browser, viewport, w, { logged = true } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, ...(viewport.width < 500 ? { isMobile: true, hasTouch: true } : {}) });
  if (logged) await ctx.addInitScript((s) => { if (!window.sessionStorage.getItem('t')) { window.sessionStorage.setItem('t', '1'); window.localStorage.setItem('sb-aezchxfvzfoqlvzchqyk-auth-token', JSON.stringify(s)); } }, session());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
  const reply = (route, status, body, extra = {}) => route.fulfill({ status, contentType: 'application/json', headers: { ...H, ...extra }, body: body === undefined ? '' : JSON.stringify(body) });
  await ctx.route('**/api/geo', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ pay: 'xof', show: 'XOF', rate: 1 }) }));
  await ctx.route(/fonts\.googleapis\.com|fonts\.gstatic\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await ctx.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', async (route) => {
    const req = route.request(), url = new URL(req.url()), p = url.pathname, m = req.method();
    if (m === 'OPTIONS') return reply(route, 204);
    const body = (() => { try { return JSON.parse(req.postData() ?? 'null'); } catch { return null; } })();
    if (p === '/auth/v1/user') return reply(route, 200, USER);
    if (p.startsWith('/auth/v1/')) return reply(route, 200, {});
    if (p.startsWith('/storage/v1/object/crea-media/')) { w.uploads.push(p); return reply(route, 200, { Key: p.slice('/storage/v1/object/'.length) }); }
    if (p === '/functions/v1/crea-devis') { w.calls.push(body); return fn(route, reply, w, body, req.headers().authorization ?? ''); }
    if (p === '/rest/v1/rpc/crea_verify_payment') {
      const pay = w.payments.find((x) => x.id === body.p_id && x.owner === USER.id);
      if (!pay) return reply(route, 403, { message: 'crea: paiement introuvable', code: '42501' });
      if (pay.status === 'a_verifier') {
        pay.status = body.p_ok ? 'paye' : 'refuse';
        const q = w.quotes.find((x) => x.id === pay.quote_id);
        if (body.p_ok && pay.kind === 'acompte' && !q.deposit_paid_at) { q.deposit_paid_at = now(); if (['signe', 'vu', 'envoye'].includes(q.status)) q.status = 'acompte'; }
        if (body.p_ok && pay.kind === 'solde' && !q.balance_paid_at) { q.balance_paid_at = now(); q.status = 'solde'; }
      }
      return reply(route, 200, { ok: true });
    }
    const t = TABLES[p.replace('/rest/v1/', '')];
    if (!t) return reply(route, 200, []);
    const list = w[t];
    const filters = [...url.searchParams].filter(([k]) => !['select', 'order', 'limit', 'on_conflict', 'columns'].includes(k));
    const match = (row) => filters.every(([k, v]) => !v.startsWith('eq.') || String(row[k]) === v.slice(3));
    const one = (req.headers().accept ?? '').includes('vnd.pgrst.object');
    const out = (rows) => (one ? (rows.length ? reply(route, 200, rows[0]) : reply(route, 406, { code: 'PGRST116', message: 'no rows' })) : reply(route, 200, rows));
    if (m === 'GET') return out(list.filter(match));
    if (m === 'POST') {
      const items = Array.isArray(body) ? body : [body];
      const made = items.map((it) => {
        if (t === 'profiles') { const cur = list.find((x) => x.user_id === it.user_id); if (cur) { Object.assign(cur, it); return cur; } list.push({ ...it }); return list[list.length - 1]; }
        if (t === 'quotes') { if (it.status && it.status !== 'brouillon') throw new Error('guard'); const q = compute({ ...QDEF(), ...it }); q.number = Math.max(0, ...list.map((x) => x.number)) + 1; list.push(q); return q; }
        const row = { id: uuid(), created_at: now(), updated_at: now(), ...it }; list.push(row); return row;
      });
      return out(made);
    }
    if (m === 'PATCH') {
      const rows = list.filter(match);
      for (const r of rows) {
        if (t === 'quotes') {
          if ('status' in body || 'token' in body || 'signature' in body) return reply(route, 403, { message: 'crea: champ réservé au serveur', code: '42501' });
          if (['signe', 'acompte', 'solde'].includes(r.status) && ('lines' in body || 'layout' in body)) return reply(route, 403, { message: 'crea: un devis signé ne se modifie plus', code: '42501' });
          Object.assign(r, body); compute(r);
        } else Object.assign(r, body);
      }
      return out(rows);
    }
    if (m === 'DELETE') {
      const rows = list.filter((r) => match(r) && (t !== 'quotes' || ['brouillon', 'envoye', 'vu', 'refuse', 'expire'].includes(r.status)));
      w[t] = list.filter((r) => !rows.includes(r));
      return reply(route, 200, rows, { 'content-range': `*/${rows.length}` });
    }
    return reply(route, 200, []);
  });
  return { ctx, page, errors };
}

// the `crea-devis` function, as written (concepts/jeere/supabase/functions/crea-devis)
export function fn(route, reply, w, b, auth) {
  const pub = (q) => ({ ok: true, quote: q, profile: w.profiles.find((x) => x.user_id === q.owner) ?? {}, payments: w.payments.filter((x) => x.quote_id === q.id) });
  if (['view', 'sign', 'refuse', 'pay'].includes(b.action)) {
    const q = w.quotes.find((x) => x.token === b.token && x.status !== 'brouillon');
    if (!q) return reply(route, 404, { ok: false, message: 'Ce devis est introuvable.' });
    if (b.action === 'view') { if (q.status === 'envoye') { q.status = 'vu'; q.viewed_at = now(); } return reply(route, 200, pub(q)); }
    if (b.action === 'sign') {
      if (!['envoye', 'vu'].includes(q.status)) return reply(route, 409, { ok: false, message: 'Ce devis est déjà signé.' });
      assert.match(b.signature, /^data:image\/png;base64,/); assert.ok(b.name.length >= 2);
      Object.assign(q, { status: 'signe', signer_name: b.name, signature: b.signature, signed_at: now() });
      return reply(route, 200, pub(q));
    }
    if (b.action === 'refuse') { q.status = 'refuse'; q.refused_at = now(); return reply(route, 200, pub(q)); }
    assert.match(b.proof, /^data:image\/(jpeg|png);base64,/);
    w.payments.push({ id: uuid(), quote_id: q.id, owner: q.owner, kind: b.kind, method: b.method, amount: b.kind === 'acompte' ? q.deposit : q.total - q.deposit, currency: q.currency, status: 'a_verifier', proof: `crea/${q.id}/${uuid()}.jpg`, created_at: now() });
    return reply(route, 200, pub(q));
  }
  if (!/^Bearer /.test(auth)) return reply(route, 401, { ok: false, message: 'Connectez-vous.' });
  const q = w.quotes.find((x) => x.id === b.quoteId);
  if (b.action === 'send') { q.sent_at = now(); if (q.status === 'brouillon') q.status = 'envoye'; return reply(route, 200, { ok: true, quote: q }); }
  if (b.action === 'ask_balance') { q.balance_asked_at = now(); return reply(route, 200, { ok: true, quote: q }); }
  if (b.action === 'proof') return reply(route, 200, { ok: true, url: 'https://example.com/capture.jpg' });
  return reply(route, 400, { ok: false });
}

export async function noOverflow(page, what) {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(o <= 1, `${what}: ${o}px de trop en largeur`);
}
