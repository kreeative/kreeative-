// Jehre E2E — the dashboard's isolated test session (taken from tests/admin.test.mjs): Supabase, Stripe, the geo API
// and the connector are answered here. Nothing reaches the real database, no e-mail leaves, no account is made.
// End-to-end checks of the dashboard (home, orders, products), in a real browser, against the built app.
// Supabase is answered by this file: nothing is read from or written to the real database.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://localhost:3100';
const SHOTS = new URL('../../test-results/shots/', import.meta.url).pathname;
const CONNECT = (await import('node:fs')).readFileSync(new URL('../../../concepts/jeere/connect/jeere-connect.js', import.meta.url), 'utf8');
mkdirSync(SHOTS, { recursive: true });

const USER = { id: '11111111-2222-4333-8444-555555555555', aud: 'authenticated', role: 'authenticated', email: 'kady@exemple.com', created_at: '2026-11-01T10:00:00Z', email_confirmed_at: '2026-11-01T10:00:00Z', user_metadata: { first_name: 'Kady', has_password: true }, app_metadata: {} };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
// `amr`: how the session was opened (the token says it): 'otp' for a code received by e-mail, 'password' for the password
const session = (amr = 'otp', user = USER) => ({ access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600, amr: [{ method: amr, timestamp: Math.floor(Date.now() / 1000) - 60 }] })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'refresh', user });
const userOf = (w) => ({ ...USER, user_metadata: { ...USER.user_metadata, ...(w.meta ?? {}) } });
const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();

const store = () => ({
  id: 'aaaaaaaa-0000-4000-8000-000000000001', slug: 'boutique-test', published: true, published_at: ago(200), custom_domain: null, domain_status: 'none', plan: 'essentiel', updated_at: '2026-11-22T10:00:00.000Z', owner: USER.id,
  fiche: { version: 3, template: 'douce', theme: { accent: '#C2410C' }, sections: [{ id: 's1', type: 'hero' }, { id: 's7', type: 'delivery', enabled: true, settings: { title: 'Nos frais de livraison', text: 'Texte.', zones: [{ name: 'Cocody', fee: 1500 }, { name: 'Abobo', fee: 2500 }] } }], payments: { wave: true, orange: false, cod: true }, store: { name: 'Boutique Test', city: 'Abidjan', whatsapp: '+2250707123456' },
    products: [
      { id: 'p1', name: 'Beurre de karité brut', price: 6500, category: 'Corps', description: 'Pot de 250 g.', badge: 'best', art: 'jar', color: '#EFEEE5', image: null, photo: null },
      { id: 'p2', name: 'Savon noir au karité', price: 3000, category: 'Corps', description: '', badge: '', art: 'soap', color: '#DDD', image: null, photo: null },
      { id: 'p3', name: 'Huile de coco vierge', price: 4500, category: 'Cheveux', description: '', badge: 'new', art: 'bottle', color: '#EEE', image: null, photo: null },
    ] },
});
const orders = (sid) => [
  { id: 'o3', store_id: sid, number: 3, status: 'nouvelle', customer: { name: 'Mariam K.', phone: '+225 07 08 09 10 11', commune: 'Cocody', address: 'Riviera 2' }, lines: [{ id: 'p1', name: 'Beurre de karité brut', qty: 2, price: 6500, amount: 13000 }], subtotal: 13000, delivery_fee: 1500, total: 14500, currency: 'XOF', payment: 'Wave', payment_status: '', note: 'Livrer après 17 h.', source: 'boutique', created_at: new Date(Math.max(new Date().setHours(0, 0, 0, 0), Date.now() - 2 * 36e5)).toISOString() },
  { id: 'o2', store_id: sid, number: 2, status: 'confirmee', customer: { name: 'Fatou D.', phone: '+2250101020304', commune: 'Marcory' }, lines: [{ id: 'p3', name: 'Huile de coco vierge', qty: 1, price: 4500, amount: 4500 }], subtotal: 4500, delivery_fee: 1000, total: 5500, currency: 'XOF', payment: 'Orange Money', payment_status: 'payee', note: null, source: 'boutique', created_at: ago(30) },
  { id: 'o1', store_id: sid, number: 1, status: 'livree', customer: { name: 'Grâce A.' }, lines: [{ id: 'p2', name: 'Savon noir au karité', qty: 3, price: 3000, amount: 9000 }], subtotal: 9000, delivery_fee: 0, total: 9000, currency: 'XOF', payment: 'Carte bancaire', payment_status: 'payee', note: null, source: 'boutique', created_at: ago(24 * 9) },
];

async function open(browser, viewport, world, { logged = true, ctxOpts = {} } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, ...ctxOpts });
  // world.once: the session is put in once per tab (a logout then stays a logout across pages)
  if (logged) await ctx.addInitScript(([s, once]) => { if (once && window.sessionStorage.getItem('jehre-test-session')) return; window.sessionStorage.setItem('jehre-test-session', '1'); window.localStorage.setItem('sb-aezchxfvzfoqlvzchqyk-auth-token', JSON.stringify(s)); }, [session(world.amr, userOf(world)), !!world.once]);
  // the guided visit of the editor has its own test: elsewhere she has already seen it
  if (!world.firstVisit) await ctx.addInitScript(() => { window.localStorage.setItem('jehre-editor-tour', '1'); });
  // the payments guide too (its own test shows it the first time)
  if (!world.payGuide) await ctx.addInitScript(() => { window.localStorage.setItem('jeere-pay-guide-seen', '1'); });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }, body: body === undefined ? '' : JSON.stringify(body) });
  // Stripe's embedded forms: a stand-in that draws a recognisable block (no request leaves for Stripe)
  await ctx.route('https://connect-js.stripe.com/**', (route) => route.fulfill({ status: 200, contentType: 'application/javascript', body: `window.StripeConnect = { init: (o) => ({ create: (name) => { const d = document.createElement('div'); d.setAttribute('data-stripe', name); d.textContent = 'Formulaire sécurisé Stripe : ' + name; d.style.cssText = 'padding:24px;border-radius:12px;background:#f6f6f6;font:500 14px Poppins'; d.setOnExit = (f) => { window.__stripeExit = f; }; return d; } }) };` }));
  // her country's money (jehre.com/api/geo): the franc CFA unless the test says otherwise (never the real one)
  await ctx.route('**/api/geo', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(world.zone ?? { pay: 'xof', show: 'XOF', rate: 1 }) }));
  await ctx.route('**/connect/jeere-connect.js', (route) => route.fulfill({ status: 200, contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' }, body: CONNECT }));
  await ctx.route('https://www.theivorysukundu.com/api/admin', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return json(route, 204);
    const b = JSON.parse(req.postData() ?? '{}'); const T = world.tishe;
    (world.tisheCalls ??= []).push(b);
    if (!T) return json(route, 404, { error: 'Not found' });
    if (b.action === 'jeere') return T.noJehre ? json(route, 403, { error: 'No access' }) : json(route, 200, { token: 'tx-session', expiresAt: Date.now() + 864e5, email: 'hello@theivorysukundu.com' });
    if (b.action === 'link') return json(route, 200, { ok: true });
    if ((req.headers().authorization ?? '') !== 'Bearer tx-session') return json(route, 401, { error: 'Please sign in again.' });
    if (b.action === 'overview') return json(route, 200, { stats: { todo: { toOrder: T.orders.filter((o) => o.status === 'new').length, awaitingTracking: T.orders.filter((o) => o.status === 'ordered').length } }, setup: { stripe: true, webhook: true, resend: true }, orders: T.orders });
    if (b.action === 'legacyOrders') return json(route, 200, { orders: [] });
    T.doc ??= { products: [
      { id: 'gid1', handle: 'kente-wave', title: 'Kente Wave Wig', supplier: 'nine', hidden: false, descriptionHtml: '<p>Soft body wave.</p>', media: [], featuredImage: null, options: [{ name: 'Length' }], variants: [{ id: 'v1', selectedOptions: [{ name: 'Length', value: '18"' }], price: { CAD: 320, USD: 235 }, compareAtPrice: null, availableForSale: true }] },
      { id: 'gid2', handle: 'ivory-straight', title: 'Ivory Straight', supplier: 'evelyn', hidden: true, descriptionHtml: '', media: [], featuredImage: null, options: [{ name: 'Length' }], variants: [{ id: 'v2', selectedOptions: [{ name: 'Length', value: '22"' }], price: { CAD: 410, USD: 300 }, compareAtPrice: null, availableForSale: true }] },
    ], discounts: [{ code: 'CIRCLE10', kind: 'percent', percent: 10, active: true, label: '10% off' }], site: { announcements: ['Free shipping over $250'], sale: null },
      shipping: { zones: [{ id: 'ca', label: 'Canada', currency: 'CAD', rate: 15, countries: ['CA'] }, { id: 'us', label: 'États-Unis', currency: 'USD', rate: 20, countries: ['US'] }] } };
    const doc = () => ({ doc: T.doc });
    if (b.action === 'store') return json(route, 200, { ...doc(), usage: { CIRCLE10: 4 } });
    if (b.action === 'saveProduct') { const i = T.doc.products.findIndex((x) => x.id === b.product.id); const np = { ...b.product, handle: b.product.id ? T.doc.products[i].handle : 'new-' + T.doc.products.length, id: b.product.id || 'gid' + (T.doc.products.length + 1) }; if (i >= 0) T.doc.products[i] = np; else T.doc.products.push(np); return json(route, 200, doc()); }
    if (b.action === 'moveProduct') { const i = T.doc.products.findIndex((x) => x.id === b.id), j = b.direction === 'up' ? i - 1 : i + 1; const [x] = T.doc.products.splice(i, 1); T.doc.products.splice(j, 0, x); return json(route, 200, doc()); }
    if (b.action === 'deleteProduct') { T.doc.products = T.doc.products.filter((x) => x.id !== b.id); return json(route, 200, doc()); }
    if (b.action === 'upload') return json(route, 200, { url: 'https://cdn.example/full.jpg', thumb: 'https://cdn.example/thumb.jpg' });
    if (b.action === 'saveCode') { T.doc.discounts = [...T.doc.discounts.filter((x) => x.code !== b.previousCode && x.code !== b.rule.code), b.rule]; return json(route, 200, doc()); }
    if (b.action === 'deleteCode') { T.doc.discounts = T.doc.discounts.filter((x) => x.code !== b.code); return json(route, 200, doc()); }
    if (b.action === 'saveSite') { T.doc.site = { announcements: b.announcements, sale: b.sale }; return json(route, 200, doc()); }
    if (b.action === 'saveShipping') { T.doc.shipping.zones = T.doc.shipping.zones.map((z) => ({ ...z, rate: b.rates[z.id] ?? z.rate })); return json(route, 200, doc()); }
    if (b.action === 'customers') return json(route, 200, { customers: [{ name: 'Ama K.', email: 'ama@exemple.com', country: 'CA', orders: 2, spent: 505, last: new Date().toISOString() }] });
    if (b.action === 'subscribers') return json(route, 200, { subscribers: [{ email: 'circle@exemple.com', firstName: 'Efua', createdAt: new Date().toISOString() }] });
    const o = T.orders.find((x) => x.id === b.id);
    const full = () => ({ ...o, subtotal: o.total - 1500, shippingAmount: 1500, items: [{ title: 'Robe Kente', variant: 'M', quantity: 1, unitAmount: o.total - 1500, total: o.total - 1500 }], timeline: [{ title: 'Commande payée', at: o.createdAt }], paid: true });
    if (b.action === 'order') return json(route, 200, { order: full(), supplierMessages: [{ name: 'Atelier Accra', message: 'Hello, please make 1 Kente dress size M.' }] });
    if (b.action === 'update') { Object.assign(o, { status: b.tracking ? 'shipped' : b.status ?? o.status, supplierRef: b.supplierRef, carrier: b.carrier, trackingNumbers: b.tracking ? [b.tracking] : [] }); return json(route, 200, { order: full(), notified: !!(b.notify && b.tracking) }); }
    if (b.action === 'refund') { Object.assign(o, { refunded: !b.amount, refundedAmount: b.amount ?? o.total }); return json(route, 200, { order: full(), notified: b.notify }); }
    if (b.action === 'email') return json(route, 200, { ok: true });
    return json(route, 400, { error: 'Unknown action' });
  });
  await page.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', async (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    if (method === 'OPTIONS') return json(route, 204);
    const body = (() => { try { return JSON.parse(req.postData() ?? '{}'); } catch { return {}; } })();
    world.calls.push({ method, path: url.pathname, query: url.search, body });
    const p = url.pathname;
    if (p === '/auth/v1/user') {
      if (method === 'PUT') { (world.userPuts ??= []).push(body); if (body.data) world.meta = { ...(world.meta ?? {}), ...body.data }; }
      return json(route, 200, userOf(world));
    }
    if (p === '/auth/v1/logout') { (world.logouts ??= []).push(url.searchParams.get('scope') ?? 'global'); return json(route, 204); }
    // the double check (migration 20261210100000): read by any session; changed only right after a code received by e-mail
    if (p === '/rest/v1/rpc/my_two_factor') return world.two === 'missing' ? json(route, 404, { code: 'PGRST202', message: 'Could not find the function public.my_two_factor' }) : json(route, 200, world.two === true);
    if (p === '/rest/v1/rpc/set_my_two_factor') { if (world.lastAmr !== 'otp') return json(route, 200, { ok: false, reason: 'code' }); world.two = body.p_on; world.lastAmr = ''; return json(route, 200, { ok: true, on: body.p_on }); }
    if (p === '/rest/v1/profiles') { if (method === 'PATCH') Object.assign(world.profile, body); return method === 'GET' ? json(route, 200, (req.headers().accept ?? '').includes('vnd.pgrst.object') ? world.profile : [world.profile]) : json(route, 204); }
    if (p === '/rest/v1/rpc/accept_store_invites') return json(route, 200, []);
    // her private preview token (the editor shows her site at its own address); none: the model's page as before
    if (p === '/rest/v1/rpc/my_store_preview') return json(route, 200, world.previewToken ?? null);
    if (p === '/auth/v1/otp') return json(route, 200, {});
    if (p === '/auth/v1/verify') { if (body.token !== '123456') return json(route, 403, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }); if (world.atlas) world.atlas.state = 'in'; world.lastAmr = 'otp'; return json(route, 200, session('otp', userOf(world))); }
    if (p === '/functions/v1/atlas') {
      const A = world.atlas;
      if (!A || A.state === 'denied') return json(route, 403, { ok: false, code: 'denied', message: 'Cet espace est réservé à l’équipe Jehre.' });
      if (A.state === 'code') return json(route, 403, { ok: false, code: 'code', message: 'Confirmez avec le code reçu par e-mail.', email: USER.email });
      const RK = { fondatrice: 4, admin: 3, support: 2, lecture: 1 };
      const need = { suspend: 'admin', plan: 'admin', interac: 'admin', reset: 'support', mail_box: 'support', mail_get: 'support', mail_thread: 'support', mail_move: 'support', mail_send: 'support', admin_set: 'fondatrice', installed: 'admin', referrals: 'support', referral_add: 'admin', referral_bought: 'admin', referral_note: 'admin', referral_cancel: 'admin', gain_site: 'admin', gain_cancel: 'admin', payout_paid: 'admin', payout_cancel: 'admin' }[body.action];
      if (need && RK[A.role] < RK[need]) return json(route, 403, { ok: false, code: 'role', message: 'Votre rôle ne permet pas cette action.' });
      if (body.action === 'me') return json(route, 200, { ok: true, role: A.role, email: USER.email });
      if (body.action === 'accounts') return json(route, 200, { ok: true, accounts: A.accounts });
      if (body.action === 'suspend') { const a = A.accounts.find((x) => x.id === body.userId); a.suspended = body.on; a.stores.forEach((st) => { st.published = !body.on; }); return json(route, 200, { ok: true }); }
      if (body.action === 'plan') { const st = A.accounts.flatMap((a) => a.stores).find((x) => x.id === body.storeId); st.plan = body.plan; if (body.endOffer) { st.promo = false; st.until = null; } return json(route, 200, { ok: true }); }
      if (body.action === 'installed') { A.accounts.flatMap((a) => a.purchases).find((x) => x.id === body.purchaseId).installedAt = body.done ? new Date().toISOString() : null; return json(route, 200, { ok: true }); }
      if (body.action === 'reset') return json(route, 200, { ok: true });
      // the mailbox (Atlas › Courriels): folders, a search in all, conversations, a folder chosen by hand
      if (body.action === 'mail_box') {
        const M = A.mail ??= mailbox(), q = String(body.q ?? '').toLowerCase();
        const list = M.filter((m) => (q ? `${m.subject} ${m.from} ${m.fromAddr} ${m.peer}`.toLowerCase().includes(q) : m.box === body.box)).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
        const counts = ['principale', 'notifications', 'promotions', 'indesirables', 'envoyes', 'automatiques'].map((box) => ({ box, total: M.filter((m) => m.box === box).length, unread: M.filter((m) => m.box === box && m.dir === 'in' && !m.read).length }));
        return json(route, 200, { ok: true, more: false, counts, mails: list.map((m) => ({ ...m, replied: m.dir === 'in' && M.some((o) => o.box === 'envoyes' && o.peer === m.peer && Date.parse(o.at) > Date.parse(m.at)) })) });
      }
      if (body.action === 'mail_thread') return json(route, 200, { ok: true, mails: (A.mail ??= mailbox()).filter((m) => m.peer === body.peer && m.box !== 'automatiques').sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) });
      if (body.action === 'mail_get') {
        const m = (A.mail ??= mailbox()).find((x) => x.id === body.id); (A.opened ??= []).push(body);
        if (m.dir === 'in') m.read = true;
        const from = m.dir === 'out' ? `Jehre <${m.fromAddr}>` : `${m.from} <${m.fromAddr}>`;
        return json(route, 200, { ok: true, mail: { id: m.id, dir: m.dir, box: m.box, from, to: m.to, cc: [], replyTo: [], subject: m.subject, at: m.at, text: m.body, html: m.html ?? '', messageId: `<${m.id}@mail>`, status: m.dir === 'out' ? 'delivered' : '', files: m.files ?? [] } });
      }
      if (body.action === 'mail_move') { const m = A.mail.find((x) => x.id === body.id); m.box = body.box; (A.moved ??= []).push(body); return json(route, 200, { ok: true }); }
      if (body.action === 'mail_send') { (A.sent ??= []).push(body); (A.mail ??= mailbox()).push({ id: 'sent' + A.sent.length, dir: 'out', box: 'envoyes', at: new Date().toISOString(), from: 'Jehre', fromAddr: body.from + '@jehre.com', to: [body.to], subject: body.subject, peer: body.to, read: true, body: body.text, html: body.html }); return json(route, 200, { ok: true }); }
      if (body.action === 'interac') { (A.interac ??= []).push(body); A.accounts.find((x) => x.id === body.userId).purchases.push({ model: body.model, amount: Math.round(body.amount * 100), currency: 'cad', method: 'interac', at: new Date().toISOString(), install: false }); return json(route, 200, { ok: true }); }
      if (body.action === 'referrals') return json(route, 200, { ok: true, referrals: A.referrals ?? [], earnings: A.earnings ?? [], payouts: A.payouts ?? [], ambassadors: A.ambassadors ?? { total: 12, active: 5, week: 3 }, quiz: A.quiz ?? [] });
      // « Ambassadrices »: a custom site's gain, a gain cancelled, a withdrawal paid or refused
      if (['gain_site', 'gain_cancel', 'payout_paid', 'payout_cancel'].includes(body.action)) {
        (A.refCalls ??= []).push(body);
        if (body.action === 'gain_site') { const amount = Math.round((body.currency === 'cad' ? body.paid * 100 : body.paid) * 0.15); (A.earnings ??= []).unshift({ id: 'g' + Date.now(), referrer: { id: 'u1', email: body.referrerEmail, name: 'Awa Beauté' }, kind: 'site', client: body.client, label: 'Site sur mesure', baseAmount: body.currency === 'cad' ? body.paid * 100 : body.paid, rate: 0.15, amount, currency: body.currency, status: 'en_attente', availableAt: new Date(Date.now() + 14 * 864e5).toISOString(), createdAt: new Date().toISOString() }); return json(route, 200, { ok: true, amount, currency: body.currency }); }
        if (body.action === 'gain_cancel') { const g = (A.earnings ?? []).find((x) => x.id === body.id); if (g) Object.assign(g, { status: 'annule', cancelReason: body.reason }); }
        if (body.action === 'payout_paid' || body.action === 'payout_cancel') { const q = (A.payouts ?? []).find((x) => x.id === body.id); if (q) Object.assign(q, body.action === 'payout_paid' ? { status: 'paye', paidAt: new Date().toISOString(), reference: body.reference } : { status: 'annule', cancelReason: body.reason }); }
        return json(route, 200, { ok: true });
      }
      if (/^referral_/.test(body.action)) {
        (A.refCalls ??= []).push(body);
        if (body.action === 'referral_add') { if (body.friendEmail === 'inconnue@exemple.com') return json(route, 200, { ok: false, message: 'Aucun compte avec l’adresse inconnue@exemple.com.' }); A.referrals.unshift({ id: 'r' + (A.referrals.length + 1), referrer: { id: 'u1', email: body.referrerEmail, name: 'Awa Beauté' }, friend: { id: 'u9', email: body.friendEmail, firstName: '' }, source: 'atlas', createdAt: ago(10), expiresAt: new Date(Date.now() + 29 * 864e5).toISOString(), status: 'inscrite' }); }
        const r = A.referrals.find((x) => x.id === body.id);
        if (body.action === 'referral_bought') Object.assign(r, { status: 'achete', model: body.model, currency: body.currency, boughtAt: new Date().toISOString(), creditDueAt: new Date(Date.now() + 14 * 864e5).toISOString(), creditAmount: body.currency === 'cad' ? 2400 : 10000, creditCurrency: body.currency });
        if (body.action === 'referral_note') r.creditNote = body.note;
        if (body.action === 'referral_cancel') Object.assign(r, { status: 'annulee', cancelReason: body.reason });
        return json(route, 200, { ok: true });
      }
      if (body.action === 'admins') return json(route, 200, { ok: true, admins: A.admins });
      if (body.action === 'admin_set') { A.admins = A.admins.filter((x) => x.email !== body.email); if (body.role) A.admins.push({ email: body.email, role: body.role, added_by: USER.email, added_at: new Date().toISOString() }); return json(route, 200, { ok: true }); }
      if (body.action === 'fiches') return json(route, 200, { ok: true, total: 8, week: 5 });
      if (body.action === 'log') return json(route, 200, { ok: true, log: [{ at: new Date().toISOString(), actor: USER.email, action: 'suspendre', target: 'awa@exemple.com', detail: {} }] });
      if (body.action === 'live') return json(route, 200, { ok: true, now: 3, today: 41, week: 260, countries: [{ country: 'SN', n: 2 }, { country: 'CI', n: 1 }], points: [{ lat: 14.7, lon: -17.45, city: 'Dakar', country: 'SN', at: new Date().toISOString(), path: '/', live: true }, { lat: 5.35, lon: -4.0, city: 'Abidjan', country: 'CI', at: new Date(Date.now() - 36e5).toISOString(), path: '/modeles/' }] });
      return json(route, 400, { ok: false, message: 'Action inconnue.' });
    }
    // the referral (my_referral_code, my_referrals, my_referral_offer): read only, answered here
    if (p === '/rest/v1/rpc/my_referral_code') return json(route, 200, world.amb?.code ?? 'boutique-test');
    // his profile (nom, photo, PayPal), the welcome seen or not, his link
    if (p === '/rest/v1/rpc/my_ambassador') return json(route, 200, world.amb ?? { name: '', photo: '', paypal: '', welcomed: true, code: 'boutique-test', codeFree: false });
    if (p === '/rest/v1/rpc/save_ambassador') {
      (world.ambSaves ??= []).push(body);
      const a = (world.amb ??= { name: '', photo: '', paypal: '', welcomed: true, code: 'boutique-test', codeFree: false });
      if (body.p_name !== null) a.name = body.p_name; if (body.p_paypal !== null) a.paypal = body.p_paypal; if (body.p_photo !== null) a.photo = body.p_photo; if (body.p_welcomed) a.welcomed = true;
      if (body.p_pay_with != null) a.payWith = body.p_pay_with; if (body.p_momo_method != null) a.momoMethod = body.p_momo_method; if (body.p_momo_number != null) a.momoNumber = body.p_momo_number;
      return json(route, 200, { ok: true });
    }
    // the welcome's quiz: answered or not (by default yes, so it stays out of the other tests), and the answers
    if (p === '/rest/v1/rpc/my_ambassador_quiz') return json(route, 200, world.quizDone ?? true);
    if (p === '/rest/v1/rpc/save_ambassador_quiz') {
      (world.quizSaves ??= []).push(body);
      if (!(body.p_age >= 10 && body.p_age <= 99)) return json(route, 200, { ok: false, reason: 'age' });
      world.quizDone = true; return json(route, 200, { ok: true });
    }
    if (p === '/rest/v1/rpc/set_my_referral_code') {
      const a = world.amb; if (!a?.codeFree) return json(route, 200, { ok: false, reason: 'wait', next: new Date(Date.now() + 20 * 864e5).toISOString() });
      if (body.p_code === 'pris') return json(route, 200, { ok: false, reason: 'taken' });
      a.code = body.p_code; return json(route, 200, { ok: true, code: body.p_code });
    }
    if (p === '/rest/v1/rpc/my_referrals') return json(route, 200, world.referrals ?? []);
    // her gains in money (« Ambassadrices »): read, and one withdrawal of all that is available
    if (p === '/rest/v1/rpc/my_earnings') return json(route, 200, world.earnings ?? { balances: [], earnings: [], payouts: [] });
    if (p === '/rest/v1/rpc/my_milestones') return json(route, 200, world.milestones ?? []);
    if (p === '/rest/v1/rpc/my_tier') return json(route, 200, world.tier ?? { tier: 'etoile', sales: 0, value: 0, quarterEnd: '2027-01-01T00:00:00+00:00' });
    if (p === '/rest/v1/rpc/request_referral_payout') {
      (world.payoutCalls ??= []).push(body);
      const E = world.earnings; const b = E?.balances.find((x) => x.currency === body.p_currency);
      if (!b || b.available < (body.p_currency === 'cad' ? 2000 : 10000)) return json(route, 200, { ok: false, reason: 'min' });
      if (body.p_method === 'paypal' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.p_account)) return json(route, 200, { ok: false, reason: 'account' });
      if (body.p_method !== 'paypal' && body.p_account.replace(/\D/g, '').length < 8) return json(route, 200, { ok: false, reason: 'account' });
      const amount = body.p_amount ?? b.available; if (amount > b.available) return json(route, 200, { ok: false, reason: 'more' }); b.requested += amount; b.available -= amount;
      E.payouts.unshift({ id: 'q1', amount, currency: body.p_currency, method: body.p_method, status: 'demande', requestedAt: new Date().toISOString() });
      return json(route, 200, { ok: true, amount, currency: body.p_currency });
    }
    if (p === '/rest/v1/rpc/my_referral_offer') return json(route, 200, world.offer ?? null);
    if (p === '/functions/v1/sites-publish') return json(route, 200, { ok: true, editor: !!world.founder });
    if (p === '/rest/v1/rpc/my_ext_stores') return json(route, 200, world.extStores ?? []);
    if (p === '/rest/v1/rpc/site_visits_live') { (world.siteLive ??= []).push(body); return json(route, 200, { ok: true, now: 2, today: 14, week: 61, points: [{ lat: 45.5, lon: -73.6, city: 'Montréal', country: 'Canada', at: new Date().toISOString(), live: true }, { lat: 5.3, lon: -4.0, city: 'Abidjan', country: 'Côte d’Ivoire', at: new Date().toISOString(), live: false }] }); }
    if (p === '/rest/v1/rpc/my_models') { if (world.modelsLate > 0) { world.modelsLate--; return json(route, 200, []); } return json(route, 200, world.models ?? []); }
    // the pieces in stock (public.product_stock)
    if (p === '/rest/v1/rpc/my_product_stock') return json(route, 200, world.stock ?? {});
    if (p === '/rest/v1/rpc/set_product_stock') { (world.stockCalls ??= []).push(body); world.stock ??= {}; if (body.p_qty === null) delete world.stock[body.p_product]; else world.stock[body.p_product] = body.p_qty; return json(route, 200, { ok: true, qty: body.p_qty }); }
    if (p === '/rest/v1/rpc/my_stores') return json(route, 200, world.stores.map((x) => ({ id: x.id, slug: x.slug })));
    if (p === '/rest/v1/rpc/slug_available') return json(route, 200, { available: !(world.taken ?? []).includes(body.p_slug), reason: 'ok' });
    if (p === '/rest/v1/store_promos') {
      world.promos ??= [];
      if (method === 'GET') return json(route, 200, world.promos);
      if (method === 'POST') { if (world.promos.some((x) => x.code === body.code)) return json(route, 409, { code: '23505', message: 'duplicate' }); world.promos.unshift({ id: 'promo-' + (world.promos.length + 1), uses: 0, active: true, ...body }); return json(route, 201, []); }
      const id = (url.searchParams.get('id') ?? '').replace(/^eq\./, '');
      if (method === 'PATCH') { world.promos = world.promos.map((x) => (x.id === id ? { ...x, ...body } : x)); return json(route, 204); }
      if (method === 'DELETE') { world.promos = world.promos.filter((x) => x.id !== id); return json(route, 204); }
    }
    if (p === '/rest/v1/abandoned_carts') {
      world.carts ??= [];
      const id = (url.searchParams.get('id') ?? '').replace(/^eq\./, '');
      if (method === 'PATCH') { world.carts = world.carts.map((x) => (x.id === id ? { ...x, ...body } : x)); return json(route, 204); }
      return json(route, 200, world.carts.filter((x) => !x.recovered_at));
    }
    if (p === '/rest/v1/install_requests') { if (method === 'POST') { const row = { ...body, id: 'cccccccc-0000-4000-8000-00000000000' + ((world.installs ??= []).length + 1) }; world.installs.push(row); return json(route, 201, [{ id: row.id }]); } return json(route, 200, world.installs ?? []); }
    if (p === '/functions/v1/billing') {
      if (body.action === 'sync') { if (world.planAfter) Object.assign(world.stores[0], world.planAfter, { updated_at: new Date().toISOString() }); return json(route, 200, { ok: true, applied: world.planAfter ? 1 : 0 }); }
      return json(route, 200, world.billing ?? { ok: false, message: 'Paiement simulé : rien n’est prélevé.' });
    }
    if (p === '/functions/v1/domains') {
      const st = world.stores.find((x) => x.id === body.storeId);
      const recs = (d) => [{ type: 'A', name: '@', value: '76.76.21.21', host: d }, { type: 'CNAME', name: 'www', value: 'cname.vercel-dns.com', host: 'www.' + d }];
      if (body.action === 'search') return json(route, 200, { ok: true, configured: true, label: body.name, results: [{ domain: body.name + '.com', available: true, purchaseFcfa: 12500, renewalFcfa: 14000 }, { domain: body.name + '.shop', available: false, purchaseFcfa: null, renewalFcfa: null }, { domain: body.name + '.store', available: true, purchaseFcfa: 4500, renewalFcfa: 38000 }] });
      if (!st) return json(route, 403, { ok: false, message: 'Cette boutique n’est pas à vous.' });
      if (body.action === 'attach') { if (body.domain === 'pris.com') return json(route, 409, { ok: false, code: 'taken', message: 'Ce domaine est déjà relié à une autre boutique Jehre. Si c’est le vôtre, écrivez-nous sur WhatsApp.' }); Object.assign(st, { custom_domain: body.domain, domain_status: 'attached', updated_at: new Date().toISOString() }); return json(route, 200, { ok: true, configured: true, domain: body.domain, status: 'attached', records: recs(body.domain) }); }
      if (body.action === 'verify') { const status = world.dnsReady ? 'verified' : 'attached'; Object.assign(st, { domain_status: status, updated_at: new Date().toISOString() }); return json(route, 200, { ok: true, configured: true, domain: st.custom_domain, status, records: recs(st.custom_domain) }); }
      if (body.action === 'detach') { Object.assign(st, { custom_domain: null, domain_status: 'none', updated_at: new Date().toISOString() }); return json(route, 200, { ok: true, configured: true }); }
      return json(route, 400, { ok: false });
    }
    if (p === '/functions/v1/appel') return json(route, 200, { ok: true });
    // the agent of the ambassadors' guide (parrain-agent): switched on unless world.agentOff
    if (p === '/functions/v1/parrain-agent') {
      if (body.action === 'ping') return json(route, 200, { ok: true, enabled: !world.agentOff });
      if (world.agentOff) return json(route, 200, { ok: false, code: 'disabled' });
      (world.asked ??= []).push(body);
      const a = (world.agentAnswers ?? [])[world.asked.length - 1] ?? { answer: 'Je ne sais pas.', sure: false };
      return json(route, 200, { ok: true, ...a, left: 20 - world.asked.length });
    }
    // notifications (the push function): the key, this device subscribed, a test
    if (p === '/functions/v1/push') {
      (world.push ??= []).push(body.action);
      if (body.action === 'key') return json(route, 200, { ok: true, publicKey: 'BNTVXLn_c6cRMVKbkpr1BduaKTraR6SiIdrmdERlPkz5dHN4cMITxqqfd6WqVzOv6qo83g8xnqedUt3hHZuQ57c' });
      if (body.action === 'test') return json(route, 200, { ok: true, sent: 1, message: 'Notification de test envoyée.' });
      return json(route, 200, { ok: true });
    }
    if (p === '/functions/v1/payments') {
      const C = world.card ?? (world.card = { ok: true, configured: true, connected: false, chargesEnabled: false, detailsSubmitted: false, country: '' });
      if (!world.stores.some((x) => x.id === body.storeId)) return json(route, 403, { ok: false, code: 'forbidden' });
      if (body.action === 'status') return json(route, 200, C);
      if (body.action === 'session') { C.connected = true; C.country = body.country || C.country; return json(route, 200, { ok: true, clientSecret: 'cs_test', publishableKey: 'pk_test', accountId: 'acct_test' }); }
      return json(route, 200, { ok: true, url: 'https://connect.stripe.com/test' });
    }
    if (p === '/functions/v1/bookings') {
      const B = world.booking ?? (world.booking = { settings: bookingSettings(), appts: [] });
      const mine = world.stores.some((x) => x.id === body.storeId) || B.appts.some((a) => a.id === body.id) || (B.blocks ?? []).some((x) => x.id === body.id);
      if (!mine) return json(route, 403, { ok: false, message: 'Cette boutique n’est pas à vous.' });
      if (body.action === 'settings') return json(route, 200, { ok: true, settings: B.settings, configured: B.settings.services.length > 0, store: { id: body.storeId, slug: 'boutique-test', currency: 'XOF' }, bookingUrl: 'https://jehre.com/rdv/?b=boutique-test', payments: ['Wave', 'Orange Money', 'MTN MoMo', 'Moov Money', 'Sur place', 'Carte bancaire'] });
      if (body.action === 'save') { let n = 0; B.settings = { ...body.settings, services: body.settings.services.map((x) => ({ ...x, id: x.id || `s${++n + 10}` })) }; return json(route, 200, { ok: true, settings: B.settings }); }
      if (body.action === 'list') return json(route, 200, { ok: true, appointments: B.appts, blocks: B.blocks ?? [], pending: B.appts.filter((a) => a.status === 'en_attente'), timezone: 'Africa/Abidjan', today: new Date().toISOString().slice(0, 10) });
      if (body.action === 'clients') return json(route, 200, { ok: true, currency: 'XOF', clients: [{ name: 'Mariam K.', phone: '+225 07 08 09 10 11', email: '', visits: 4, upcoming: 1, noShows: 0, cancelled: 0, spent: 80000, last: '', next: '', lastService: 'Pose classique' }, { name: 'Fatou D.', phone: '', email: 'fatou@exemple.com', visits: 1, upcoming: 0, noShows: 1, cancelled: 0, spent: 15000, last: '', next: '', lastService: 'Rehaussement' }] });
      if (body.action === 'create') {
        const sv = B.settings.services.find((x) => x.id === body.serviceId);
        if (B.appts.some((x) => x.starts_at === body.start && x.status !== 'annule')) return json(route, 409, { ok: false, message: 'Ce créneau est déjà occupé (un autre rendez-vous ou un blocage).' });
        const n = { id: `new${B.appts.length}`, number: 20 + B.appts.length, status: 'confirme', starts_at: body.start, ends_at: new Date(Date.parse(body.start) + sv.duration * 60000).toISOString(), service: { name: sv.name, duration: sv.duration, price: sv.price }, customer: body.customer, total: sv.price, deposit: 0, deposit_status: '', currency: 'XOF', memo: body.note, source: 'manuel' };
        B.appts.push(n); return json(route, 200, { ok: true, appointment: n });
      }
      if (body.action === 'block') { const bl = { id: `bl${(B.blocks ?? []).length + 1}`, staff_id: '', starts_at: body.from, ends_at: body.to, reason: body.reason }; B.blocks = [...(B.blocks ?? []), bl]; return json(route, 200, { ok: true, block: bl }); }
      if (body.action === 'unblock') { B.blocks = (B.blocks ?? []).filter((x) => x.id !== body.id); return json(route, 200, { ok: true }); }
      const a = B.appts.find((x) => x.id === body.id);
      if (body.action === 'move') { if (B.appts.some((x) => x.id !== a.id && x.starts_at === body.start && x.status !== 'annule')) return json(route, 409, { ok: false, message: 'Ce créneau est déjà occupé.' }); a.starts_at = body.start; a.ends_at = new Date(Date.parse(body.start) + 90 * 60000).toISOString(); return json(route, 200, { ok: true, appointment: a }); }
      if (body.action === 'memo') { a.memo = body.memo; return json(route, 200, { ok: true, appointment: a }); }
      if (body.action === 'status') { if (world.bookingFails) return json(route, 409, { ok: false, message: 'Ce créneau a été repris par un autre rendez-vous.' }); a.status = body.status; return json(route, 200, { ok: true, appointment: a }); }
      if (body.action === 'deposit') { a.deposit_status = body.depositStatus; return json(route, 200, { ok: true, appointment: a }); }
      if (body.action === 'proof') return json(route, 200, { ok: true, url: PROOF_URL });
      if (body.action === 'verify') { (world.verifies ??= []).push(body); a.deposit_status = body.paid ? 'recu' : 'refuse'; if (body.paid && a.status === 'en_attente') a.status = 'confirme'; return json(route, 200, { ok: true, appointment: a }); }
      return json(route, 400, { ok: false });
    }
    if (p === '/rest/v1/rpc/store_team') return json(route, 200, world.team ?? []);
    if (p === '/rest/v1/rpc/store_visits_live') return json(route, 200, world.live ?? { ok: false, reason: 'plan' });
    if (p === '/rest/v1/store_invites') {
      world.invites ??= [];
      if (method === 'GET') return json(route, 200, world.invites);
      if (method === 'POST') { const inv = { id: `inv${world.invites.length + 1}`, email: body.email, mode: body.mode, store_id: body.store_id, created_at: new Date().toISOString() }; world.invites.unshift(inv); return json(route, 201, [inv]); }
      if (method === 'DELETE') { world.invites = world.invites.filter((x) => !url.search.includes(`id=eq.${x.id}`)); return json(route, 204); }
    }
    if (p === '/rest/v1/store_members') {
      if (method === 'DELETE') { world.team = (world.team ?? []).filter((x) => !url.search.includes(`user_id=eq.${x.user_id}`)); return json(route, 204); }
      return json(route, 200, []);
    }
    // her uploaded photos, shown back (a colour per file) so the captures show real pictures
    if (p.startsWith('/storage/v1/object/public/store-media/')) { const c = ['#E8467C', '#1E9BE0', '#22C97E', '#F0C414', '#6A4CFF'][[...p].reduce((n, ch) => n + ch.charCodeAt(0), 0) % 5]; return route.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="${c}"/></svg>` }); }
    if (p.startsWith('/storage/v1/object/store-media/')) { world.uploads.push(p.replace('/storage/v1/object/store-media/', '')); return json(route, 200, { Key: p }); }
    if (p === '/rest/v1/stores') {
      // the dashboard must ask for HER stores only: a query without the owner filter would return every public store
      if (method === 'GET' && /owner=/.test(url.search)) return json(route, 403, { code: '42501', message: 'permission denied for table stores' });   // as the real database answers
      if (method === 'GET') { if (!/id=in\./.test(url.search)) return json(route, 200, [{ id: 'someone-else', slug: 'autre', fiche: {}, published: true }]); return json(route, 200, world.stores); }
      if (method === 'POST') { const row = { id: `bbbbbbbb-0000-4000-8000-00000000000${world.stores.length + 1}`, owner: USER.id, published: false, published_at: null, custom_domain: null, domain_status: 'none', plan: 'gratuit', updated_at: new Date().toISOString(), ...body }; world.stores.push(row); return json(route, 201, [row]); }
      if (method === 'PATCH') {
        const s = world.stores.find((x) => url.search.includes(`id=eq.${x.id}`));
        const guard = /updated_at=eq\.([^&]+)/.exec(url.search);
        if (!s || world.conflict || (guard && decodeURIComponent(guard[1]) !== s.updated_at)) return json(route, 200, []);
        Object.assign(s, body, { updated_at: new Date().toISOString() });
        return json(route, 200, [s]);
      }
    }
    // the draft of a site online: one row per store, her team only (world.drafts: store id → row)
    if (p === '/rest/v1/store_drafts') {
      const d = (world.drafts ??= {}), id = /store_id=eq\.([^&]+)/.exec(url.search)?.[1] ?? body.store_id;
      if (world.draftDown) return json(route, 503, { message: 'unavailable' });
      if (method === 'GET') return json(route, 200, d[id] ? [d[id]] : []);
      if (method === 'POST') { d[body.store_id] = { ...body, updated_at: new Date().toISOString() }; return json(route, 201, [d[body.store_id]]); }
      if (method === 'DELETE') { delete d[id]; return json(route, 204); }
    }
    if (p === '/functions/v1/orders') {
      (world.verifies ??= []).push(body);
      const o = world.orders.find((x) => x.id === body.orderId);
      if (!o) return json(route, 404, { ok: false, message: 'Commande introuvable.' });
      if (body.action === 'proof') return json(route, 200, { ok: true, url: PROOF_URL });
      if (body.action === 'verify') { o.payment_status = body.paid ? 'payee' : 'refusee'; if (body.paid && o.status === 'nouvelle') o.status = 'confirmee'; return json(route, 200, { ok: true, payment_status: o.payment_status, status: o.status, mailed: true }); }
    }
    if (p.startsWith('/storage/v1/object/sign/payment-proofs/')) return route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PROOF_PNG });
    if (p === '/rest/v1/orders') {
      if (method === 'HEAD') { const n = world.monthOrders ?? world.orders.length; return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*', 'content-range': n ? `0-${n - 1}/${n}` : '*/0' }, body: '' }); }
      if (method === 'GET') return json(route, 200, world.orders);
      if (method === 'PATCH') { const o = world.orders.find((x) => url.search.includes(`id=eq.${x.id}`)); if (!o) return json(route, 200, []); Object.assign(o, body); return json(route, 200, [{ id: o.id }]); }
    }
    return json(route, 404, { message: 'not mocked' });
  });
  return { ctx, page, errors };
}
const bookingSettings = (services = []) => ({ enabled: true, timezone: 'Africa/Abidjan', step: 30, buffer: 0, lead: 120, horizon: 60, openUntil: '', autoConfirm: true, cancelWindow: 24,
  deposit: { mode: 'none', value: 0 }, payments: ['Sur place'], address: '', intro: '', mapUrl: '', policies: { deposit: '', late: '', cancel: '', payment: '', prep: '' },
  hours: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ open: d !== 0, from: d === 6 ? '10:00' : '09:00', to: '18:00', breaks: [] })), services, addons: [], staff: [{ id: 'e1', name: 'Kady', role: '', photo: '', active: true, hours: null }], special: [] });
const world = (over = {}) => { const s = store(); return { calls: [], uploads: [], conflict: false, profile: { id: USER.id, first_name: 'Kady', phone: '+2250707123456', store_name: 'Boutique Test', plan: 'gratuit', studio: null, created_at: '2026-11-01T10:00:00Z' }, stores: [s], orders: orders(s.id), ...over }; };
export { open, world, store, USER, session };
