// Security fixes of the server functions (concepts/jeere/supabase/functions) and of the static site's service worker
// and routes, checked by running the real code in Node: each Deno function is imported as it is (Node strips the
// types), with `Deno.env` / `Deno.serve` stubbed and every network call answered by this file (Supabase, Stripe,
// Resend). Nothing is read from or written to the real database, no e-mail is sent, Stripe is never called.
//   node tests/server-security.test.mjs   (no server needed; ONLY=<regexp> to run some checks)
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const FN = new URL('../../concepts/jeere/supabase/functions/', import.meta.url);
const SITE = new URL('../../concepts/jeere/', import.meta.url);
const ROOT = new URL('../../', import.meta.url);
const TMP = mkdtempSync(join(tmpdir(), 'server-security-'));

/* ------------------------------------------------------------------ Deno, stubbed */
let env = {}, handler = null, loads = 0;
globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };
async function load(name, vars) {
  env = { SUPABASE_URL: 'https://db.test', SUPABASE_SECRET_KEYS: JSON.stringify({ default: 'sb_secret_test' }), SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: 'sb_publishable_test' }), ...vars };
  handler = null;
  // a fresh copy each time (its constants read the env at load), as an ES module (.mts: Node strips the types)
  const file = join(TMP, name + '-' + (++loads) + '.mts');
  writeFileSync(file, readFileSync(new URL(name + '/index.ts', FN), 'utf8'));
  await import(pathToFileURL(file).href);
  assert.ok(handler, name + ': Deno.serve was not called');
  return handler;
}

/* ------------------------------------------------------------------ the network, answered here */
const j = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });
function world(over = {}) {
  const w = {
    tables: {}, mails: [], patches: [], inserts: [], stripeCalls: [], quota: {}, n: 1000, user: null,
    stripe: () => j({ error: { message: 'not simulated' } }, 400),
    resend: () => j({}, 404), resendFail: false,
    ...over,
  };
  w.rpc = {
    jeere_mail_quota: ({ p_key, p_limit, p_seconds }) => {
      const now = Date.now();
      const list = (w.quota[p_key] ?? []).filter((t) => t > now - p_seconds * 1000);
      if (list.length >= p_limit) { w.quota[p_key] = list; return false; }
      w.quota[p_key] = [...list, now];
      return true;
    },
    jeere_next_order_number: () => ++w.n,
    jeere_next_booking_number: () => ++w.n,
    ...(over.rpc ?? {}),
  };
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const method = String(init.method ?? 'GET').toUpperCase();
    const body = init.body ? String(init.body) : '';
    if (url.host === 'api.resend.com') {
      if (url.pathname === '/emails' && method === 'POST') {
        if (w.resendFail) return j({ statusCode: 422, message: 'Resend internal detail: domain bonjour@jehre.com not verified, key re_abc' }, 422);
        w.mails.push(JSON.parse(body));
        return j({ id: 'mail_' + w.mails.length });
      }
      return w.resend(url, method);
    }
    if (url.host === 'api.stripe.com') { w.stripeCalls.push({ method, path: url.pathname, body }); return w.stripe(url, method, body); }
    if (url.pathname === '/auth/v1/user') return w.user ? j(w.user) : j({}, 401);
    if (url.pathname.startsWith('/auth/v1/admin/users/')) return j({ email: 'boutique@exemple.com' });
    if (url.pathname.startsWith('/functions/v1/')) return j({ ok: true });
    const m = url.pathname.match(/^\/rest\/v1\/(.+)$/);
    if (!m) return j({}, 404);
    const t = m[1];
    if (t.startsWith('rpc/')) { const fn = w.rpc[t.slice(4)]; return fn ? j(fn(JSON.parse(body || '{}'))) : j({ code: 'PGRST202' }, 404); }
    const eq = [...url.searchParams].filter(([k, v]) => k !== 'select' && v.startsWith('eq.'));
    const found = (w.tables[t] ?? []).filter((r) => eq.every(([k, v]) => r[k] === undefined || String(r[k]) === v.slice(3)));
    if (method === 'GET') return j(found);
    if (method === 'PATCH') { const d = JSON.parse(body); w.patches.push({ t, q: url.search, d }); return j(found.map((r) => ({ ...r, ...d }))); }
    if (method === 'POST') { const d = JSON.parse(body); w.inserts.push({ t, d }); return j([{ id: randomUUID(), ...d }], 201); }
    return j([]);
  };
  return w;
}
const post = (h, body, headers = {}) => h(new Request('https://fn.test/', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }));
const stripeSig = (secret, payload) => { const t = Math.floor(Date.now() / 1000); return 't=' + t + ',v1=' + createHmac('sha256', secret).update(t + '.' + payload).digest('hex'); };
const form = (body) => Object.fromEntries(new URLSearchParams(body));

/* ------------------------------------------------------------------ the checks */
const checks = [];
const check = (name, fn) => checks.push({ name, fn });

const STORE = '11111111-2222-4333-8444-555555555555';
const OWNER = '99999999-2222-4333-8444-555555555555';
const ORDER = 'aaaaaaaa-2222-4333-8444-555555555555';

check('payments : carte avec code promo → Stripe demande le total après réduction', async () => {
  const w = world({ stripe: (url, method, body) => (url.pathname === '/v1/checkout/sessions' ? j({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/1' }) : j({}, 404)) });
  w.tables.orders = [{ id: ORDER, store_id: STORE, number: 7, total: 9000, subtotal: 10000, delivery_fee: 0, discount: 1000, promo_code: 'BIENVENUE', currency: 'XOF', lines: [{ name: 'Robe wax', qty: 2, price: 5000, amount: 10000 }], customer: { email: 'awa@exemple.com' }, payment_status: null, status: 'nouvelle' }];
  w.tables.stores = [{ id: STORE, slug: 'awa-beaute', fiche: { store: { name: 'Awa Beauté' } }, owner: OWNER, plan: 'gratuit', custom_domain: null }];
  w.tables.store_payments = [{ store_id: STORE, account_id: 'acct_1', charges_enabled: true }];
  const h = await load('payments', { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_test' });
  const r = await (await post(h, { action: 'checkout', orderId: ORDER })).json();
  assert.equal(r.ok, true, JSON.stringify(r));
  const f = form(w.stripeCalls.find((c) => c.path === '/v1/checkout/sessions').body);
  assert.equal(f['line_items[0][price_data][unit_amount]'], '9000');
  assert.equal(f['line_items[0][quantity]'], '1');
  assert.equal(f['line_items[1][quantity]'], undefined, 'une seule ligne');
  assert.match(f['line_items[0][price_data][product_data][description]'], /BIENVENUE/);
  assert.equal(f['payment_intent_data[application_fee_amount]'], '180');

  // the webhook: a session of 9 000 F (the total after the code) marks the order paid
  w.tables.orders[0].payment_ref = 'cs_test_1';
  const ev = (amount) => JSON.stringify({ type: 'checkout.session.completed', account: 'acct_1', livemode: false, data: { object: { id: 'cs_test_1', payment_status: 'paid', amount_total: amount, currency: 'xof', metadata: { order_id: ORDER, store_id: STORE } } } });
  const low = ev(8999);
  assert.equal((await (await post(h, low, { 'Stripe-Signature': stripeSig('whsec_test', low) })).json()).ignored, 'amount');
  assert.equal(w.patches.filter((p) => p.t === 'orders' && p.d.payment_status === 'payee').length, 0);
  const good = ev(9000);
  const res = await (await post(h, good, { 'Stripe-Signature': stripeSig('whsec_test', good) })).json();
  assert.equal(res.ok, true); assert.equal(res.ignored, undefined);
  assert.equal(w.patches.filter((p) => p.t === 'orders' && p.d.payment_status === 'payee').length, 1);
});

check('payments : sans réduction, les lignes du panier restent telles quelles', async () => {
  const w = world({ stripe: () => j({ id: 'cs_test_2', url: 'https://checkout.stripe.com/c/2' }) });
  w.tables.orders = [{ id: ORDER, store_id: STORE, number: 8, total: 11500, delivery_fee: 1500, currency: 'XOF', lines: [{ name: 'Robe', qty: 2, price: 5000, amount: 10000 }], customer: {}, payment_status: null, status: 'nouvelle' }];
  w.tables.stores = [{ id: STORE, slug: 'awa-beaute', fiche: {}, owner: OWNER, plan: 'essentiel' }];
  w.tables.store_payments = [{ store_id: STORE, account_id: 'acct_1', charges_enabled: true }];
  const h = await load('payments', { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_test' });
  assert.equal((await (await post(h, { action: 'checkout', orderId: ORDER })).json()).ok, true);
  const f = form(w.stripeCalls[0].body);
  assert.equal(f['line_items[0][price_data][product_data][name]'], 'Robe');
  assert.equal(f['line_items[0][quantity]'], '2');
  assert.equal(f['line_items[1][price_data][product_data][name]'], 'Livraison');
});

check('orders : 5 e-mails par jour au plus à une même adresse (casse, +tag, points Gmail compris)', async () => {
  const w = world();
  w.tables.stores = [{ id: STORE, slug: 'awa-beaute', owner: OWNER, published: true, contact_email: 'boutique@exemple.com', notifications: {}, fiche: { store: { name: 'Awa Beauté' }, products: [{ id: 'p1', name: 'Robe', price: 5000 }] } }];
  const h = await load('orders', { RESEND_API_KEY: 're_test' });
  const emails = ['Victime@Gmail.com', 'victime+1@gmail.com', 'v.ictime@googlemail.com', 'victime@gmail.com', 'VICTIME+zz@gmail.com', 'vic.time@gmail.com'];
  const out = [];
  for (const [i, email] of emails.entries()) {
    out.push(await (await post(h, { action: 'place', slug: 'awa-beaute', cart: { p1: 1 }, customer: { name: 'Test', phone: '+225 07 00 00 0' + i + ' ' + i, email } })).json());
  }
  out.forEach((o) => assert.equal(o.ok, true, JSON.stringify(o)));
  const toClient = w.mails.filter((m) => m.to[0] !== 'boutique@exemple.com');
  assert.equal(toClient.length, 5, 'cinq e-mails à la cliente, pas six');
  assert.equal(w.mails.length - toClient.length, 6, 'la boutique reçoit chaque commande');
  assert.deepEqual(out[5].emails.find((x) => x.kind === 'confirmation'), { kind: 'confirmation', ok: false });
  // another address is not held back
  const other = await (await post(h, { action: 'place', slug: 'awa-beaute', cart: { p1: 1 }, customer: { name: 'Fatou', phone: '+225 05 11 22 33 44', email: 'fatou@exemple.com' } })).json();
  assert.equal(other.emails.find((x) => x.kind === 'confirmation').ok, true);
  // the key never holds the address itself
  assert.ok(Object.keys(w.quota).every((k) => /^to:[0-9a-f]{64}$/.test(k)), Object.keys(w.quota).join());
});

check('orders : sans la migration jeere_mail_quota, les e-mails partent comme avant', async () => {
  const w = world({ rpc: { jeere_mail_quota: undefined } });
  delete w.rpc.jeere_mail_quota;
  w.tables.stores = [{ id: STORE, slug: 'awa-beaute', owner: OWNER, published: true, contact_email: 'boutique@exemple.com', notifications: {}, fiche: { products: [{ id: 'p1', name: 'Robe', price: 5000 }] } }];
  const h = await load('orders', { RESEND_API_KEY: 're_test' });
  const warn = console.warn; console.warn = () => {};
  try {
    const o = await (await post(h, { action: 'place', slug: 'awa-beaute', cart: { p1: 1 }, customer: { name: 'Test', phone: '+225 07 07 07 07 07', email: 'a@exemple.com' } })).json();
    assert.equal(o.emails.find((x) => x.kind === 'confirmation').ok, true);
  } finally { console.warn = warn; }
});

check('bookings : un compte connecté envoie 30 e-mails de rendez-vous par heure au plus', async () => {
  const APPT = 'bbbbbbbb-2222-4333-8444-555555555555';
  const w = world({ user: { id: OWNER, email: 'kady@exemple.com' } });
  w.tables.stores = [{ id: STORE, slug: 'awa-beaute', owner: OWNER, published: true, contact_email: 'boutique@exemple.com', notifications: {}, fiche: { store: { name: 'Awa Beauté' } } }];
  w.tables.appointments = [{ id: APPT, store_id: STORE, number: 101, status: 'en_attente', staff_id: 'e1', starts_at: '2027-01-10T10:00:00Z', ends_at: '2027-01-10T11:00:00Z', busy_until: '2027-01-10T11:00:00Z', service: { name: 'Pose de cils', duration: 60 }, customer: { name: 'Cible', email: 'cible@exemple.com' }, currency: 'XOF', emails: [] }];
  const h = await load('bookings', { RESEND_API_KEY: 're_test' });
  const auth = { Authorization: 'Bearer user-session-token' };
  for (let i = 0; i < 31; i++) assert.equal((await (await post(h, { action: 'status', id: APPT, status: 'confirme' }, auth)).json()).ok, true);
  assert.equal(w.mails.length, 30, 'trente e-mails, pas trente et un');
  const last = w.patches.filter((p) => p.t === 'appointments' && p.d.emails).pop();
  assert.equal(last.d.emails.at(-1).reason, 'limit');
});

check('bookings : formulaire public → 5 e-mails par jour à une adresse ; le rappel du cron n’est pas compté', async () => {
  const APPT = 'cccccccc-2222-4333-8444-555555555555';
  const w = world();
  w.tables.stores = [{ id: STORE, slug: 'awa-beaute', owner: OWNER, published: true, contact_email: 'boutique@exemple.com', notifications: {}, fiche: { store: { name: 'Awa Beauté' } } }];
  w.tables.appointments = [{ id: APPT, store_id: STORE, number: 102, status: 'confirme', staff_id: 'e1', starts_at: '2027-02-10T10:00:00Z', ends_at: '2027-02-10T11:00:00Z', busy_until: '2027-02-10T11:00:00Z', service: { name: 'Ongles', duration: 60 }, customer: { name: 'Cible', email: 'cible@exemple.com' }, currency: 'XOF', emails: [], token: 'f'.repeat(64) }];
  const h = await load('bookings', { RESEND_API_KEY: 're_test' });
  // the same address already received 5 e-mails today from the forms (orders, bookings): the cancel e-mail waits
  const key = 'to:' + createHash('sha256').update('cible@exemple.com').digest('hex');
  for (let i = 0; i < 5; i++) assert.equal(w.rpc.jeere_mail_quota({ p_key: key, p_limit: 5, p_seconds: 86400 }), true);
  const r = await (await post(h, { action: 'cancel', token: 'f'.repeat(64) })).json();
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(w.mails.filter((m) => m.to[0] === 'cible@exemple.com').length, 0, 'pas un sixième e-mail');
  assert.equal(w.mails.filter((m) => m.to[0] === 'boutique@exemple.com').length, 0, 'l’annulation n’écrit qu’à la cliente');
  // the cron's reminder the day before is not counted (a real appointment): it still goes
  w.tables.jeere_cron = [{ secret: 'cron-secret' }];
  Object.assign(w.tables.appointments[0], { status: 'confirme', emails: [], created_at: '2026-01-01T00:00:00Z' });
  const rem = await (await post(h, { action: 'remind' }, { 'x-jeere-cron': 'cron-secret' })).json();
  assert.equal(rem.sent, 1, JSON.stringify(rem));
  assert.equal(w.mails.filter((m) => m.to[0] === 'cible@exemple.com').length, 1);
  assert.equal((await post(h, { action: 'remind' }, { 'x-jeere-cron': 'cron-secre' })).status, 403);
});

check('billing : un vieil événement « abonnement actif » ne réactive pas un abonnement résilié', async () => {
  const w = world({
    stripe: (url, method) => (method === 'GET' && url.pathname === '/v1/subscriptions/sub_1'
      ? j({ id: 'sub_1', status: 'canceled', customer: 'cus_1', metadata: { user_id: OWNER, kind: 'boutique', plan: 'pro', store_id: STORE } })
      : j({}, 404)),
  });
  w.tables.profiles = [{ id: OWNER, plan: null, studio: null }];
  w.tables.stores = [{ id: STORE, owner: OWNER, plan: 'pro', plan_promo: null }];
  const h = await load('billing', { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_BILLING_WEBHOOK_SECRET: 'whsec_bill' });
  const stale = JSON.stringify({ type: 'customer.subscription.updated', created: 1, data: { object: { id: 'sub_1', status: 'active', customer: 'cus_1', metadata: { user_id: OWNER, kind: 'boutique', plan: 'pro', store_id: STORE } } } });
  assert.equal((await post(h, stale, { 'Stripe-Signature': stripeSig('whsec_bill', stale) })).status, 200);
  const storePatches = w.patches.filter((p) => p.t === 'stores');
  assert.equal(storePatches.length, 1, JSON.stringify(storePatches));
  assert.equal(storePatches[0].d.plan, 'gratuit', 'l’état lu chez Stripe (résilié) est appliqué');
  // Stripe unreachable: 503, so that Stripe sends the event again
  const w2 = world({ stripe: () => j({ error: { message: 'down' } }, 500) });
  w2.tables.profiles = w.tables.profiles; w2.tables.stores = [{ id: STORE, owner: OWNER, plan: 'gratuit', plan_promo: null }];
  assert.equal((await post(h, stale, { 'Stripe-Signature': stripeSig('whsec_bill', stale) })).status, 503);
  assert.equal(w2.patches.length, 0);
});

check('mailforward : l’erreur de Resend n’est pas renvoyée à l’appelant', async () => {
  const ID = randomUUID();
  const w = world({
    resendFail: true,
    resend: (url) => (url.pathname === '/emails/receiving/' + ID ? j({ from: 'Inconnu <x@exemple.com>', to: ['contact@jehre.com'], subject: 'Bonjour', text: 'Salut' })
      : url.pathname.endsWith('/attachments') ? j({ data: [] }) : j({}, 404)),
  });
  const h = await load('mailforward', { RESEND_API_KEY: 're_test' });
  const err = console.error; console.error = () => {};
  try {
    const r = await post(h, { type: 'email.received', data: { email_id: ID } });
    assert.equal(r.status, 502);
    const text = await r.text();
    assert.doesNotMatch(text, /Resend internal|re_abc|not verified/);
    assert.equal(JSON.parse(text).code, 'send');
  } finally { console.error = err; }
});

check('secrets internes : comparés à temps constant partout (x-jeere-cron, x-jeere-internal, x-jeere-admin)', async () => {
  for (const f of readdirSync(FN)) {
    let src = '';
    try { src = readFileSync(new URL(f + '/index.ts', FN), 'utf8'); } catch { continue; }
    assert.doesNotMatch(src, /headers\.get\([^)]*\)\s*[!=]==/, f + ' compare encore un en-tête avec === / !==');
    assert.doesNotMatch(src, /[!=]==\s*(SECRET|ADMIN_KEY|WEBHOOK_SECRET)\b/, f + ' compare encore un secret avec === / !==');
  }
  // and they still let the right secret through, and only it
  const w = world();
  w.tables.jeere_cron = [{ secret: 'cron-secret-123' }];
  const h = await load('annonce', {});
  assert.equal((await post(h, {}, { 'x-jeere-cron': 'cron-secret-12' })).status, 403);
  assert.equal((await post(h, {}, { 'x-jeere-cron': 'cron-secret-1234' })).status, 403);
  assert.equal((await post(h, {}, {})).status, 403);
  assert.equal((await post(h, {}, { 'x-jeere-cron': 'cron-secret-123' })).status, 503, 'le bon secret passe (puis pas de clé Resend)');
  w.tables.jeere_cron = [{ secret: '' }];
  assert.equal((await post(h, {}, { 'x-jeere-cron': '' })).status, 403, 'pas de secret enregistré : personne');
});

check('push : seuls les services de notification connus sont acceptés comme abonnement', async () => {
  const src = readFileSync(new URL('push/index.ts', FN), 'utf8');
  const code = src.slice(src.indexOf('const PUSH_HOSTS'), src.indexOf('/* ------------------------------------------------------------------ the VAPID keys'));
  const pushService = vm.runInNewContext(code.replace(/: string\): boolean/, ')').replace(/let u: URL;/, 'let u;') + '; pushService', { URL });
  for (const ok of ['https://fcm.googleapis.com/fcm/send/abc:def', 'https://updates.push.services.mozilla.com/wpush/v2/xyz', 'https://web.push.apple.com/QWERTY', 'https://wns2-par02p.notify.windows.com/w/?token=1', 'https://android.googleapis.com/gcm/send/1'])
    assert.equal(pushService(ok), true, ok);
  for (const bad of ['http://fcm.googleapis.com/fcm/send/1', 'https://evil.com/fcm.googleapis.com', 'https://fcm.googleapis.com.evil.com/x', 'https://169.254.169.254/latest', 'https://user:pw@fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'https://notpush.apple.com.evil.org/', 'javascript:alert(1)', ''])
    assert.equal(pushService(bad), false, bad);
  // the link of a notification: a path of the dashboard only, never «//other.site»
  assert.match(src, /\/\^\\\/\(\?!\[\\\/\\\\\]\)/);
});

check('admin/sw.js : une notification n’ouvre que jehre.com (ou une adresse relative)', async () => {
  const listeners = {};
  const opened = [];
  const self = {
    location: new URL('https://jehre.com/admin/sw.js'),
    addEventListener: (t, f) => { listeners[t] = f; },
    skipWaiting: () => {}, registration: { showNotification: async () => {} },
    clients: { claim: async () => {}, matchAll: async () => [], openWindow: async (u) => { opened.push(u); } },
  };
  vm.runInNewContext(readFileSync(new URL('admin/sw.js', SITE), 'utf8'), { self, URL });
  const click = async (url) => { let p; listeners.notificationclick({ notification: { close() {}, data: { url } }, waitUntil: (x) => { p = x; } }); await p; return opened.at(-1); };
  assert.equal(await click('/admin/#commandes'), 'https://jehre.com/admin/#commandes');
  assert.equal(await click('https://www.jehre.com/admin/'), 'https://www.jehre.com/admin/');
  assert.equal(await click('https://evil.com/phish'), 'https://jehre.com/admin/');
  assert.equal(await click('//evil.com/x'), 'https://jehre.com/admin/');
  assert.equal(await click('javascript:alert(1)'), 'https://jehre.com/admin/');
  assert.equal(await click('http://jehre.com.evil.com/'), 'https://jehre.com/admin/');
  assert.equal(await click(undefined), 'https://jehre.com/admin/');
});

check('vercel.json : /concepts/jeere/ ne renvoie jamais vers un autre site ; les routes existantes restent', async () => {
  const cfg = JSON.parse(readFileSync(new URL('vercel.json', ROOT), 'utf8'));
  const redirects = cfg.routes.filter((r) => r.status >= 300 && r.status < 400);
  const paths = ['/concepts/jeere/', '/concepts/jeere/admin/', '/concepts/jeere//evil.com', '/concepts/jeere/\\evil.com', '/concepts/jeere//\\evil.com', '/atlas', '/admin', '/compte', '/abonnements/x', '/creer', '/modeles/seve', '/admin-classique/x'];
  for (const p of paths) {
    for (const r of redirects) {
      const m = new RegExp(r.src).exec(p);
      if (!m) continue;
      const loc = r.headers.Location.replace(/\$(\d)/g, (_, i) => m[+i] ?? '');
      const u = new URL(loc, 'https://jehre.com' + p);
      assert.ok(['jehre.com', 'www.jehre.com'].includes(u.hostname), p + ' → ' + loc);
    }
  }
  const conc = redirects.find((r) => r.src.startsWith('^/concepts/jeere/'));
  assert.equal(new RegExp(conc.src).exec('/concepts/jeere/admin/')[1], 'admin/');
  assert.equal(new RegExp(conc.src).exec('/concepts/jeere/')[1], '');
  // the proxies to jehre-app and /atlas are untouched
  assert.ok(cfg.routes.some((r) => r.src === '^/(admin|compte|atlas)/((?:[^.?]*/)?[^./?]*/?)$' && r.dest === 'https://jehre-app.vercel.app/$1/$2'));
  assert.ok(cfg.routes.some((r) => r.src === '^/_next/(.*)$' && r.dest === 'https://jehre-app.vercel.app/_next/$1'));
});

check('.vercelignore : le code serveur et les règles de la base ne sont pas publiés', async () => {
  const lines = readFileSync(new URL('.vercelignore', ROOT), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  assert.ok(lines.includes('/concepts/jeere/supabase/'), lines.join());
  // nothing the site serves reads them: no page, script or api/ function names that folder
  const api = readdirSync(new URL('api/', ROOT)).map((f) => readFileSync(new URL('api/' + f, ROOT), 'utf8')).join('\n');
  assert.doesNotMatch(api, /concepts\/jeere\/supabase/);
  assert.doesNotMatch(JSON.stringify(JSON.parse(readFileSync(new URL('vercel.json', ROOT), 'utf8')).functions), /supabase/);
});

/* ------------------------------------------------------------------ audit monétisation (22 décembre 2026) */
const shop = (fiche = {}) => ({ id: STORE, slug: 'awa-beaute', owner: OWNER, published: true, contact_email: 'boutique@exemple.com', notifications: {}, fiche: { store: { name: 'Awa Beauté', ...(fiche.store ?? {}) }, products: [{ id: 'p1', name: 'Robe', price: 5000 }] } });
const PROMO = 'cccccccc-2222-4333-8444-555555555555';

check('orders : un code promo à usage unique ne passe qu’une fois, même avec deux commandes en même temps', async () => {
  let left = 1;
  const w = world({ rpc: { jeere_use_promo: ({ p_delta }) => { if (p_delta < 0) { left++; return true; } if (left <= 0) return false; left--; return true; } } });
  w.tables.stores = [shop()];
  w.tables.store_promos = [{ id: PROMO, store_id: STORE, code: 'UNEFOIS', kind: 'percent', value: 10, active: true, max_uses: 1, uses: 0 }];
  const h = await load('orders', {});
  const one = () => post(h, { action: 'place', slug: 'awa-beaute', cart: { p1: 1 }, promo: 'UNEFOIS', customer: { name: 'Awa', phone: '+225 07 00 00 00 0' + Math.floor(Math.random() * 9), email: 'awa@exemple.com' } }).then((r) => r.json());
  const [a, b] = await Promise.all([one(), one()]);
  assert.deepEqual([a.ok, b.ok].sort(), [false, true], JSON.stringify([a, b]));
  assert.equal([a, b].find((x) => !x.ok).code, 'promo');
  assert.equal(w.inserts.filter((x) => x.t === 'orders').length, 1, 'une seule commande enregistrée');
  assert.equal(w.patches.filter((x) => x.t === 'store_promos').length, 0, 'le compteur ne se change plus par lecture puis écriture');
});

check('orders : la commande non enregistrée rend l’utilisation du code', async () => {
  const calls = [];
  const w = world({ rpc: { jeere_use_promo: (b) => { calls.push(b.p_delta); return true; } } });
  w.tables.stores = [shop()];
  w.tables.store_promos = [{ id: PROMO, store_id: STORE, code: 'NOEL', kind: 'percent', value: 10, active: true, max_uses: 5, uses: 0 }];
  const h = await load('orders', {});
  const real = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => { const u = new URL(typeof input === 'string' ? input : input.url); if (u.pathname === '/rest/v1/orders' && String(init.method).toUpperCase() === 'POST') return new Response('{}', { status: 500 }); return real(input, init); };
  try {
    const r = await (await post(h, { action: 'place', slug: 'awa-beaute', cart: { p1: 1 }, promo: 'NOEL', customer: { name: 'Awa', phone: '+225 07 00 00 00 01', email: 'awa@exemple.com' } })).json();
    assert.equal(r.ok, false);
    assert.deepEqual(calls, [1, -1], 'pris puis rendu');
  } finally { globalThis.fetch = real; }
});

check('orders : l’option produits se lit sur le modèle ACHETÉ, jamais sur la fiche (une fiche réécrite ne la contourne pas)', async () => {
  const w = world({ rpc: { store_model: () => 'regard' } });
  w.tables.stores = [shop({ store: { model: 'seve' } })];
  w.tables.model_purchases = [];
  const h = await load('orders', {});
  const r = await (await post(h, { action: 'place', slug: 'awa-beaute', cart: { p1: 1 }, customer: { name: 'Awa', phone: '+225 07 00 00 00 02', email: 'awa@exemple.com' } })).json();
  assert.equal(r.ok, false); assert.equal(r.code, 'products_off');
  assert.equal(w.inserts.filter((x) => x.t === 'orders').length, 0);
});

check('billing : un remboursement complet ou un litige retire le modèle et annule le gain de parrainage ; un remboursement partiel non', async () => {
  const w = world({ stripe: (url) => (url.pathname === '/v1/checkout/sessions' && url.searchParams.get('payment_intent') === 'pi_1' ? j({ data: [{ id: 'cs_model_1' }] }) : j({}, 404)) });
  const h = await load('billing', { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_BILLING_WEBHOOK_SECRET: 'whsec_bill' });
  const ev = (type, o) => JSON.stringify({ type, data: { object: o } });
  const send = (p) => post(h, p, { 'Stripe-Signature': stripeSig('whsec_bill', p) });
  // partial: nothing taken back
  assert.equal((await send(ev('charge.refunded', { id: 'ch_1', payment_intent: 'pi_1', refunded: false, amount_refunded: 1000 }))).status, 200);
  assert.equal(w.patches.length, 0);
  // full refund
  assert.equal((await send(ev('charge.refunded', { id: 'ch_1', payment_intent: 'pi_1', refunded: true }))).status, 200);
  const mp = w.patches.find((x) => x.t === 'model_purchases');
  assert.ok(mp && /session_id=eq\.cs_model_1/.test(mp.q) && /revoked_at=is\.null/.test(mp.q) && mp.d.revoked_reason === 'rembourse', JSON.stringify(w.patches));
  const re = w.patches.find((x) => x.t === 'referral_earnings');
  assert.ok(re && re.d.status === 'annule' && /status=in\.\(en_attente,disponible\)/.test(decodeURIComponent(re.q)));
  // a dispute
  w.patches.length = 0;
  assert.equal((await send(ev('charge.dispute.created', { id: 'dp_1', payment_intent: 'pi_1' }))).status, 200);
  assert.equal(w.patches.find((x) => x.t === 'model_purchases').d.revoked_reason, 'litige');
  // unsigned, or signed with another secret: refused, nothing changed
  w.patches.length = 0;
  assert.ok((await post(h, ev('charge.dispute.created', { payment_intent: 'pi_1' }))).status >= 400);
  const forged = ev('charge.dispute.created', { payment_intent: 'pi_1' });
  assert.equal((await post(h, forged, { 'Stripe-Signature': stripeSig('whsec_autre', forged) })).status, 400);
  assert.equal(w.patches.length, 0);
});

check('handoff : un membre de l’équipe Jehre n’obtient pas de lien (le code e-mail d’Atlas ne se contourne pas)', async () => {
  const w = world({ user: { id: OWNER, email: 'equipe@jehre.com' } });
  w.tables.jehre_admins = [{ email: 'equipe@jehre.com', role: 'support' }];
  w.tables.session_handoffs = [];
  const h = await load('handoff', {});
  const r = await post(h, { action: 'create' }, { Authorization: 'Bearer session-mot-de-passe' });
  assert.equal(r.status, 403);
  assert.equal(w.inserts.filter((x) => x.t === 'session_handoffs').length, 0);
  // a seller still gets one
  const w2 = world({ user: { id: OWNER, email: 'vendeuse@exemple.com' } });
  w2.tables.jehre_admins = []; w2.tables.session_handoffs = [];
  const r2 = await (await post(h, { action: 'create' }, { Authorization: 'Bearer session' })).json();
  assert.equal(r2.ok, true, JSON.stringify(r2));
});

check('atlas : « Voir son compte » (miroir, une vraie session de la vendeuse) réservé aux admins ; la liste des parrainages au support', async () => {
  const src = readFileSync(new URL('atlas/index.ts', FN), 'utf8');
  const mirror = src.slice(src.indexOf("if (action === 'mirror')"), src.indexOf("if (action === 'mirror')") + 300);
  assert.match(mirror, /if \(!need\('admin'\)\) return no\(\);/);
  const refs = src.slice(src.indexOf("if (action === 'referrals')"), src.indexOf("if (action === 'referrals')") + 120);
  assert.match(refs, /if \(!need\('support'\)\) return no\(\);/);
  // the button is drawn only for an admin (Atlas's page: `admin` = can(role, 'admin'))
  const page = readFileSync(new URL('../src/app/atlas/page.tsx', import.meta.url), 'utf8') + readFileSync(new URL('../src/app/atlas/Store.tsx', import.meta.url), 'utf8') + readFileSync(new URL('../src/app/atlas/Referrals.tsx', import.meta.url), 'utf8');
  assert.match(page, /const admin = can\(role, 'admin'\)/);
  for (const m of page.matchAll(/void mirror\(/g)) assert.match(page.slice(Math.max(0, m.index - 260), m.index), /admin && /, 'chaque bouton « Voir son compte » est réservé aux admins');
});


check('crea-devis : le client ne voit, ne signe et ne paie que par un vrai lien ; les montants viennent du devis, jamais du navigateur', async () => {
  const w = world();
  const Q = 'cccccccc-2222-4333-8444-555555555555', TOKEN = 'a'.repeat(32), DRAFT = 'b'.repeat(32);
  const quote = { id: Q, owner: OWNER, number: 3, token: TOKEN, status: 'envoye', currency: 'XOF', total: 180000, deposit: 90000, deposit_percent: 50, lines: [{ label: 'Logo', qty: 1, price: 180000 }], valid_until: '2999-01-01', signed_at: null, deposit_paid_at: null, balance_asked_at: null, balance_paid_at: null };
  w.tables.crea_quotes = [quote, { ...quote, id: 'dddddddd-2222-4333-8444-555555555555', token: DRAFT, status: 'brouillon' }];
  w.tables.crea_profiles = [{ user_id: OWNER, name: 'Studio Awa', pay: { orange: '+2250707123456' } }];
  w.tables.crea_payments = [];
  const f0 = globalThis.fetch;
  globalThis.fetch = (i, init) => (String(typeof i === 'string' ? i : i.url).includes('/storage/v1/object/') ? Promise.resolve(j({ Key: 'ok' })) : f0(i, init));
  const h = await load('crea-devis', {});
  const sig = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(400, 1)]).toString('base64');
  const jpg = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(2000, 2)]).toString('base64');
  // a made-up token, a draft: nothing
  assert.equal((await post(h, { action: 'view', token: 'x'.repeat(32) })).status, 404);
  assert.equal((await post(h, { action: 'view', token: DRAFT })).status, 404);
  assert.equal((await post(h, { action: 'view', token: "a' or 1=1" })).status, 404);
  // seen: « vu », and her client never receives her account's id nor the token of the quote
  const v = await (await post(h, { action: 'view', token: TOKEN })).json();
  assert.equal(v.ok, true); assert.equal(v.quote.owner, undefined); assert.equal(v.quote.token, undefined);
  assert.ok(w.patches.some((x) => x.t === 'crea_quotes' && x.d.status === 'vu'));
  // paying before signing: refused
  assert.equal((await post(h, { action: 'pay', token: TOKEN, kind: 'acompte', method: 'orange', proof: jpg })).status, 409);
  // signing: a drawn signature is needed
  assert.equal((await post(h, { action: 'sign', token: TOKEN, name: 'Awa', signature: 'data:image/png;base64,AAAA' })).status, 400);
  assert.equal((await (await post(h, { action: 'sign', token: TOKEN, name: 'Awa Koné', signature: sig })).json()).ok, true);
  const signed = w.patches.find((x) => x.t === 'crea_quotes' && x.d.status === 'signe');
  assert.ok(signed && signed.d.signed_copy && signed.q.includes('status=in.(envoye,vu)'));
  // the deposit: its amount is the quote's, whatever the browser says; a method she does not offer is refused
  Object.assign(quote, { status: 'signe', signed_at: new Date().toISOString() });
  assert.equal((await post(h, { action: 'pay', token: TOKEN, kind: 'acompte', method: 'wave', proof: jpg })).status, 400);
  assert.equal((await post(h, { action: 'pay', token: TOKEN, kind: 'acompte', method: 'orange' })).status, 400);
  const pay = await (await post(h, { action: 'pay', token: TOKEN, kind: 'acompte', method: 'orange', proof: jpg, amount: 1 })).json();
  assert.equal(pay.ok, true);
  const ins = w.inserts.find((x) => x.t === 'crea_payments');
  assert.equal(ins.d.amount, 90000); assert.equal(ins.d.status, undefined, 'à vérifier par elle, jamais payé d’office'); assert.match(ins.d.proof, /^crea\/cccccccc-/);
  // the balance is not asked yet: refused
  assert.equal((await post(h, { action: 'pay', token: TOKEN, kind: 'solde', method: 'orange', proof: jpg })).status, 409);
  // her actions need her session, and only on her own quotes
  assert.equal((await post(h, { action: 'send', quoteId: Q })).status, 401);
  w.user = { id: '77777777-2222-4333-8444-555555555555' };
  assert.equal((await post(h, { action: 'ask_balance', quoteId: Q }, { Authorization: 'Bearer someone-else' })).status, 404);
  globalThis.fetch = f0;
});

check('jeko : sans les clés de Jehre rien ne change ; la boutique relie SON compte Jèko, Jehre ne signe et ne paie que ce qu’elle a ouvert, pour le montant de la commande', async () => {
  const JEKO_STORE = 'eeeeeeee-2222-4333-8444-555555555555', MERCHANT = 'ffffffff-2222-4333-8444-555555555555', REQ = '12121212-2222-4333-8444-555555555555', PR = '34343434-2222-4333-8444-555555555555';
  const calls = [];
  let pr = { id: PR, storeId: JEKO_STORE, reference: '', status: 'pending' };
  const w = world();
  w.tables.stores = [{ id: STORE, slug: 'awa-beaute', owner: OWNER, plan: 'gratuit', published: true, custom_domain: null }];
  w.tables.orders = [{ id: ORDER, store_id: STORE, number: 9, total: 17500, deposit: 0, currency: 'XOF', payment: 'Wave', payment_ref: '', payment_status: null, status: 'nouvelle' }];
  w.tables.store_jeko = [];
  const f0 = globalThis.fetch;
  globalThis.fetch = async (i, init = {}) => {
    const u = new URL(typeof i === 'string' ? i : i.url);
    if (u.host !== 'api.jeko.africa') return f0(i, init);
    const method = String(init.method ?? 'GET'), body = init.body ? JSON.parse(String(init.body)) : null, hd = init.headers ?? {};
    calls.push({ method, path: u.pathname, body, key: hd['X-API-KEY'] });
    if (u.pathname === '/partner_api/service_providers/business_link_requests') return body.phone === '+2250707123456' ? j([{ id: REQ, status: 'pending', merchantBusinessId: MERCHANT, merchantBusinessName: 'Awa Beauté SARL', redirectUrl: 'https://app.jeko.africa/invite/1' }], 201) : j({ id: 'user_not_found', message: 'no' }, 404);
    if (u.pathname === '/partner_api/service_providers/business_api_keys') return j({ id: 'key_merchant_1', key: 'secret_merchant_1', name: body.name, businessId: MERCHANT, scopes: body.scopes }, 201);
    if (u.pathname === '/partner_api/stores') return hd['X-API-KEY'] === 'secret_merchant_1' ? j([{ id: JEKO_STORE, name: 'Jehre' }]) : j({ id: 'unauthorized' }, 401);
    if (u.pathname === '/partner_api/service_providers/business_webhook_subscriptions') return j({ id: '56565656-2222-4333-8444-555555555555', secret: 'whk_store_secret', url: body.url, events: body.events }, 201);
    if (u.pathname.endsWith('/fee_catalog')) return j({ id: 'x', merchantBusinessId: MERCHANT, serviceProviderFeeCatalogId: body.feeCatalogId });
    if (u.pathname === '/partner_api/payment_requests' && method === 'POST') { pr = { ...pr, reference: body.reference }; return j({ id: PR, storeId: body.storeId, reference: body.reference, status: 'pending', redirectUrl: 'https://pay.jeko.africa/pay_request/pr/' + PR }, 201); }
    if (u.pathname === '/partner_api/payment_requests/' + PR) return j(pr);
    return j({ id: 'not_found' }, 404);
  };
  // 1. without Jehre's keys: « bientôt », never offered, never charged
  let h = await load('jeko', {});
  assert.equal((await (await post(h, { action: 'available', slug: 'awa-beaute' })).json()).jeko, false);
  assert.equal((await post(h, { action: 'checkout', orderId: ORDER, method: 'wave' })).status, 503);
  assert.equal(calls.length, 0);
  h = await load('jeko', { JEKO_API_KEY: 'sp_secret', JEKO_API_KEY_ID: 'sp_id', JEKO_WEBHOOK_SECRET: 'whk_jehre', JEKO_FEE_CATALOGS: JSON.stringify({ gratuit: '78787878-2222-4333-8444-555555555555' }) });
  // 2. only her, with her session; a phone that is not Ivorian is refused before Jèko is asked
  assert.equal((await post(h, { action: 'link', storeId: STORE, phone: '+2250707123456' })).status, 401);
  w.user = { id: '77777777-2222-4333-8444-555555555555' };
  assert.equal((await post(h, { action: 'link', storeId: STORE, phone: '+2250707123456' }, { Authorization: 'Bearer other' })).status, 403);
  w.user = { id: OWNER };
  assert.equal((await post(h, { action: 'link', storeId: STORE, phone: '+33 6 12 34 56 78' }, { Authorization: 'Bearer her' })).status, 400);
  const link = await (await post(h, { action: 'link', storeId: STORE, phone: '07 07 12 34 56' }, { Authorization: 'Bearer her' })).json();
  assert.equal(link.ok, true); assert.equal(link.redirectUrl, 'https://app.jeko.africa/invite/1');
  const saved = w.inserts.find((x) => x.t === 'store_jeko').d;
  assert.equal(saved.owner_phone, '+2250707123456'); assert.equal(saved.status, 'demande');
  w.tables.store_jeko = [{ store_id: STORE, ...saved, linked_at: null, fee_catalog_id: null }];
  // 3. she accepts in the Jèko app: Jehre's webhook, signed with Jehre's secret, finishes the link
  const ev = JSON.stringify({ id: REQ, status: 'accepted', merchantBusinessId: MERCHANT, merchantBusinessName: 'Awa Beauté SARL' });
  const hmac = (k, b) => createHmac('sha256', k).update(b).digest('hex');
  const hook = (q, b, sig, event) => h(new Request('https://fn.test/?' + q, { method: 'POST', headers: { 'content-type': 'application/json', 'Jeko-Signature': sig, ...(event ? { 'Jeko-Event': event } : {}) }, body: b }));
  assert.equal((await hook('hook=jehre', ev, hmac('wrong', ev), 'SERVICE_PROVIDER_LINK_REQUEST')).status, 401);
  assert.equal((await hook('hook=jehre', ev, hmac('whk_jehre', ev), 'SERVICE_PROVIDER_LINK_REQUEST')).status, 200);
  const linked = w.patches.filter((x) => x.t === 'store_jeko').reduce((a, x) => ({ ...a, ...x.d }), {});
  assert.equal(linked.status, 'lie'); assert.equal(linked.api_key, 'secret_merchant_1'); assert.equal(linked.jeko_store_id, JEKO_STORE); assert.equal(linked.webhook_secret, 'whk_store_secret');
  assert.equal(linked.fee_catalog_id, '78787878-2222-4333-8444-555555555555', 'la commission de Jehre selon son offre');
  assert.deepEqual(calls.find((c) => c.path.endsWith('business_api_keys')).body.scopes, ['stores:read', 'payments:read', 'payments:write', 'transactions:read'], 'jamais de virement');
  Object.assign(w.tables.store_jeko[0], linked);
  // the linked store never leaks its secrets to the browser
  const stat = await (await post(h, { action: 'status', storeId: STORE }, { Authorization: 'Bearer her' })).json();
  assert.equal(stat.state, 'on'); assert.ok(!JSON.stringify(stat).includes('secret_merchant_1') && !JSON.stringify(stat).includes('whk_store_secret'));
  assert.deepEqual((await (await post(h, { action: 'available', slug: 'awa-beaute' })).json()).methods, ['wave', 'orange', 'mtn', 'moov', 'djamo']);
  // 4. the checkout: the order's own amount (in Jèko's hundredths), on her Jèko store, with her key
  const co = await (await post(h, { action: 'checkout', orderId: ORDER, method: 'wave', amount: 1, returnUrl: 'https://evil.test/' })).json();
  assert.equal(co.ok, true); assert.match(co.url, /^https:\/\/pay\.jeko\.africa\//);
  const req = calls.find((c) => c.path === '/partner_api/payment_requests');
  assert.equal(req.body.amountCents, 1750000); assert.equal(req.body.storeId, JEKO_STORE); assert.equal(req.key, 'secret_merchant_1');
  assert.match(req.body.paymentDetails.data.successUrl, /^https:\/\/jehre\.com\/b\/awa-beaute\/\?paiement=ok&via=jeko&commande=9$/, 'jamais une adresse étrangère');
  assert.equal((await post(h, { action: 'checkout', orderId: ORDER, method: 'paypal' })).status, 400);
  w.tables.orders[0].payment_ref = PR;
  // 5. the store's webhook: signed with ITS secret, and paid only once Jèko itself says « success » for that request
  const tx = (id) => JSON.stringify({ id: 'txn_1', status: 'success', transactionType: 'payment', storeId: JEKO_STORE, transactionDetails: { id, reference: pr.reference } });
  assert.equal((await hook('hook=store&s=' + STORE, tx(PR), hmac('whk_jehre', tx(PR)), 'TRANSACTION_COMPLETED')).status, 401);
  await hook('hook=store&s=' + STORE, tx(PR), hmac('whk_store_secret', tx(PR)), 'TRANSACTION_COMPLETED');
  assert.equal(w.patches.filter((p) => p.t === 'orders' && p.d.payment_status === 'payee').length, 0, 'pending chez Jèko : pas payée');
  pr = { ...pr, status: 'success', storeId: '90909090-2222-4333-8444-555555555555' };
  await hook('hook=store&s=' + STORE, tx(PR), hmac('whk_store_secret', tx(PR)), 'TRANSACTION_COMPLETED');
  assert.equal(w.patches.filter((p) => p.t === 'orders' && p.d.payment_status === 'payee').length, 0, 'une autre boutique Jèko : pas payée');
  pr = { ...pr, storeId: JEKO_STORE };
  await hook('hook=store&s=' + STORE, tx(PR), hmac('whk_store_secret', tx(PR)), 'TRANSACTION_COMPLETED');
  assert.equal(w.patches.filter((p) => p.t === 'orders' && p.d.payment_status === 'payee').length, 1);
  // a francs-CFA-only rule: another currency is refused
  w.tables.orders[0] = { ...w.tables.orders[0], currency: 'CAD', payment_status: null };
  assert.equal((await post(h, { action: 'checkout', orderId: ORDER, method: 'wave' })).status, 409);
  globalThis.fetch = f0;
});

/* ------------------------------------------------------------------ run */
const only = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
let failed = 0;
const realFetch = globalThis.fetch;
for (const c of checks) {
  if (only && !only.test(c.name)) continue;
  try { await c.fn(); console.log('ok  ' + c.name); } catch (e) { failed++; console.log('ÉCHEC  ' + c.name + '\n      ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n      ')); }
}
globalThis.fetch = realFetch;
console.log(failed ? failed + ' échec(s)' : 'tout est bon');
process.exit(failed ? 1 : 0);
