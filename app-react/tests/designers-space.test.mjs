// The designer's space (jehre.com/designers/, /designers/espace/, /designers/espace/template/) and its review in Atlas
// (« Templates »), in a real browser, against the built app. Supabase is answered by this file, with the rules of the
// migration 20261212100000_jeere_designers.sql copied in (each designer sees only her own templates, the price range,
// sending only after a test without fault, nothing changes once sent): no account is created, no e-mail is sent,
// nothing is read from or written to the real database. The demos are served here: a good one (the kit's starter
// model, under a designer's address) and a broken one. At the end, the real « atlas » function is run in Node
// (Deno stubbed, its network answered here) for its two new actions.
//   node tests/designers-space.test.mjs     (BASE=http://localhost:3100 by default; CAPTURES=<folder> for the shots)
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://localhost:3100';
const SHOTS = new URL('./shots/', import.meta.url).pathname;
const CAPTURES = process.env.CAPTURES ? process.env.CAPTURES.replace(/\/?$/, '/') : SHOTS;
const GAINS = process.env.GAINS ? process.env.GAINS.replace(/\/?$/, '/') : SHOTS;
const CONNECT_DIR = new URL('../../concepts/jeere/connect/', import.meta.url).pathname;
const SB = 'https://aezchxfvzfoqlvzchqyk.supabase.co';
mkdirSync(SHOTS, { recursive: true }); mkdirSync(CAPTURES, { recursive: true }); mkdirSync(GAINS, { recursive: true });

/* ------------------------------------------------------------------ the people */
const person = (id, email, first) => ({ id, aud: 'authenticated', role: 'authenticated', email, created_at: '2026-12-01T10:00:00Z', email_confirmed_at: '2026-12-01T10:00:00Z', user_metadata: { first_name: first, has_password: true }, app_metadata: {} });
const AWA = person('aaaaaaaa-1111-4111-8111-111111111111', 'awa@studio-awa.example', 'Awa');
const YAO = person('bbbbbbbb-2222-4222-8222-222222222222', 'yao@exemple.com', 'Yao');
const KELLY = person('cccccccc-3333-4333-8333-333333333333', 'fondatrice@exemple.com', 'Kelly');
const NEW = person('dddddddd-4444-4444-8444-444444444444', 'nouvelle@exemple.com', 'Mariam');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const session = (u) => ({ access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, email: u.email, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600, amr: [{ method: 'otp', timestamp: Math.floor(Date.now() / 1000) - 60 }] })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'refresh', user: u });
const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();

/* ------------------------------------------------------------------ the demos */
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg' };
const file = (route, path) => existsSync(path) ? route.fulfill({ status: 200, contentType: TYPES[path.split('.').pop()] ?? 'application/octet-stream', body: readFileSync(path) }) : route.fulfill({ status: 404, body: 'not found' });
const local = (url, prefix, dir) => dir + new URL(url).pathname.replace(prefix, '').replace(/\/$/, '/index.html').replace(/^$/, 'index.html');
const GOOD = 'https://kora-demo.example/';      // a designer's demo: the kit's starter model, served under her address
const BROKEN_URL = 'https://modele-casse.example/';
const BROKEN = {
  'jehre.json': JSON.stringify({ kit: 1, name: 'CASSÉ', type: 'boutique', store: 'casse', pages: [{ path: '', name: 'Accueil', role: 'accueil' }, { path: 'commande/', name: 'Commande', role: 'commande' }], colors: [['#111111', 'Encre']] }),
  '': `<!doctype html><html><head><title>Cassé</title><script src="https://jehre.com/connect/jeere-connect.js" data-store="casse" defer></script></head>
    <body><header><b>CASSÉ</b></header><section><h1>Bienvenue</h1><p>Appelez le 07 00 00 00 00</p><div style="width:620px;height:20px;background:#eee"></div></section>
    <section><article data-jeere-product="p1"><img data-jeere-photo src="https://jehre.com/connect/essai/1.svg" alt=""><h3 data-jeere-name>A</h3></article></section></body></html>`,
  'commande/': `<!doctype html><html lang="fr"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Commande</title><script src="https://jehre.com/connect/jeere-connect.js" data-store="casse" defer></script></head>
    <body><div data-checkout><form data-checkout-form><input name="name"><button data-checkout-submit>OK</button></form></div></body></html>`,
};
let CAPTURE = Buffer.alloc(0);      // a real capture of the good demo, taken first (her « captures »)

/* ------------------------------------------------------------------ the server, answered here */
const RULES = { min: 25000, max: 300000 };
const TPL = (id, over) => ({ id, designer_id: AWA.id, name: 'KORA', trade: 'Beauté', kind: 'boutique', price: 45000, demo_url: GOOD, files_path: null, pages: [], shots: [], status: 'brouillon', refusal_reason: null, test_result: null, tested_at: null, submitted_at: null, reviewed_at: null, reviewed_by: null, created_at: ago(48), updated_at: ago(48), ...over });
const passing = (url) => ({ url, fail: 0, warn: 0, ok: 24, checks: [{ id: 'manifest', group: 'La fiche', level: 'ok', title: 'Fiche du modèle (jehre.json)' }] });
function world(over = {}) {
  return {
    designers: { [AWA.id]: { id: AWA.id, public_name: 'Studio Awa', country: 'Sénégal', portfolio: 'https://behance.net/studio-awa', bio: 'Des sites doux pour les marques de beauté.', status: 'actif' } },
    templates: [], files: [], calls: [], reviews: [], admins: { [KELLY.email]: 'fondatrice' }, signups: [],
    ...over,
  };
}
const SAME = ['name', 'trade', 'kind', 'price', 'demo_url', 'files_path', 'pages', 'shots', 'test_result', 'tested_at'];
/** The rules of designer_templates_guard (the migration), for a designer's own write. */
function guard(old, row) {
  if (!(Number.isInteger(row.price) && row.price >= RULES.min && row.price <= RULES.max)) return 'designer_price';
  if (!old) return Object.assign(row, { status: 'brouillon', refusal_reason: null, submitted_at: null, reviewed_at: null, reviewed_by: null }) && null;
  const same = SAME.every((k) => JSON.stringify(old[k] ?? null) === JSON.stringify(row[k] ?? null));
  Object.assign(row, { id: old.id, designer_id: old.designer_id, reviewed_at: old.reviewed_at, reviewed_by: old.reviewed_by });
  if (old.status === 'en_attente' || old.status === 'valide') {
    if (row.status === old.status && same) return null;
    if (row.status !== 'brouillon' || !same) return 'designer_locked';
    return Object.assign(row, { submitted_at: null, refusal_reason: null }) && null;
  }
  if (row.status === 'en_attente') {
    const t = row.test_result;
    if (!row.demo_url || !t || t.fail !== 0 || t.url !== row.demo_url || !row.tested_at || Date.now() - Date.parse(row.tested_at) > 864e5) return 'designer_test';
    return Object.assign(row, { submitted_at: new Date().toISOString(), refusal_reason: null }) && null;
  }
  if (row.status === 'brouillon' || (row.status === 'refuse' && old.status === 'refuse')) {
    return Object.assign(row, { refusal_reason: old.refusal_reason, status: old.status === 'refuse' && same ? 'refuse' : 'brouillon', submitted_at: null }) && null;
  }
  return 'designer_status';
}

async function open(browser, viewport, w, user, { scale = 2 } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale, locale: 'fr-FR' });
  if (user) await ctx.addInitScript((s) => { if (!window.sessionStorage.getItem('jehre-test-session')) { window.sessionStorage.setItem('jehre-test-session', '1'); window.localStorage.setItem('sb-aezchxfvzfoqlvzchqyk-auth-token', JSON.stringify(s)); } }, session(user));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => { (w.dialogs ??= []).push(d.message()); void d.accept(); });
  await ctx.route('https://jehre.com/connect/**', (route) => file(route, local(route.request().url(), /^\/connect\//, CONNECT_DIR)));
  await ctx.route(`${GOOD}**`, (route) => file(route, local(route.request().url(), /^\//, CONNECT_DIR + 'depart/')));
  await ctx.route(`${BROKEN_URL}**`, (route) => { const p = new URL(route.request().url()).pathname.replace(/^\//, ''); const body = BROKEN[p]; return body === undefined ? route.fulfill({ status: 404, body: 'x' }) : route.fulfill({ status: 200, contentType: p.endsWith('.json') ? 'application/json' : 'text/html; charset=utf-8', body }); });
  await ctx.route('**/api/geo', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ pay: 'xof', show: 'XOF', rate: 1 }) }));
  const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }, body: body === undefined ? '' : JSON.stringify(body) });
  let me = user;      // who the session is (a sign-up changes it)
  await ctx.route(`${SB}/**`, async (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method(), p = url.pathname;
    if (method === 'OPTIONS') return json(route, 204);
    const raw = req.postDataBuffer();
    const body = (() => { try { return JSON.parse(raw?.toString('utf8') ?? '{}'); } catch { return {}; } })();
    w.calls.push({ method, path: p, query: url.search, body, as: me?.email });
    const eq = Object.fromEntries([...url.searchParams].filter(([, v]) => v.startsWith('eq.')).map(([k, v]) => [k, v.slice(3)]));
    const one = (req.headers().accept ?? '').includes('vnd.pgrst.object');
    const out = (rows) => (one ? (rows[0] ? json(route, 200, rows[0]) : json(route, 406, { code: 'PGRST116', message: 'no rows' })) : json(route, 200, rows));
    /* auth */
    if (p === '/auth/v1/user') return me ? json(route, 200, me) : json(route, 401, { msg: 'no session' });
    if (p === '/auth/v1/otp') { w.signups.push(body); return json(route, 200, {}); }
    if (p === '/auth/v1/verify') { if (body.token !== '123456') return json(route, 403, { error_code: 'otp_expired', msg: 'bad' }); me = { ...NEW, user_metadata: { first_name: 'Mariam' } }; return json(route, 200, session(me)); }
    if (p === '/auth/v1/logout') { me = null; return json(route, 204); }
    if (p === '/rest/v1/rpc/my_two_factor') return json(route, 200, false);
    if (p === '/rest/v1/rpc/accept_store_invites' || p === '/rest/v1/rpc/referral_claim') return json(route, 200, []);
    if (p === '/rest/v1/rpc/launch_spots') return json(route, 200, { active: false });
    if (p === '/rest/v1/profiles') return method === 'GET' ? out([{ id: me?.id, first_name: 'Mariam', phone: null, store_name: null, plan: 'gratuit', studio: w.studio ?? null, created_at: ago(1) }]) : json(route, 204);
    /* the designer's rows: her own only (RLS) */
    if (p === '/rest/v1/designers') {
      if (!me) return json(route, 401, { message: 'JWT' });
      if (method === 'GET') return out(Object.values(w.designers).filter((d) => d.id === me.id && (!eq.id || d.id === eq.id)));
      const row = Array.isArray(body) ? body[0] : body;
      if (row.id && row.id !== me.id) return json(route, 403, { code: '42501', message: 'new row violates row-level security policy' });
      const taken = row.handle && Object.values(w.designers).some((d) => d.id !== me.id && d.handle === row.handle);
      if (taken) return json(route, 409, { code: '23505', message: 'duplicate key value violates unique constraint "designers_handle_key"' });
      if (method === 'POST') { w.designers[me.id] = { ...row, id: me.id, status: 'actif' }; return json(route, 201); }
      if (method === 'PATCH') { if (eq.id === me.id) Object.assign(w.designers[me.id], row, { status: w.designers[me.id].status }); return json(route, 204); }
    }
    /* her sites (the plans page) */
    if (p === '/rest/v1/rpc/my_stores') return json(route, 200, (w.stores ?? []).map((x) => ({ id: x.id })));
    if (p === '/rest/v1/store_members') return json(route, 200, []);
    if (p === '/rest/v1/stores') return json(route, 200, (w.stores ?? []).map((x) => ({ custom_domain: null, domain_status: null, published_at: null, plan_until: null, plan_promo: null, updated_at: ago(1), ...x })));
    /* her gains: the rules of 20261214100000_jeere_designer_gains.sql (her own rows; the balance and the payout by the server) */
    const balance = (id) => {
      const now = Date.now(), e = (w.earnings ?? []).filter((x) => x.designer_id === id && x.status !== 'annule'), py = (w.payouts ?? []).filter((x) => x.designer_id === id);
      const ready = e.filter((x) => Date.parse(x.available_at) <= now).reduce((n, x) => n + x.amount, 0), later = e.filter((x) => Date.parse(x.available_at) > now);
      const taken = py.filter((x) => x.status !== 'annule').reduce((n, x) => n + x.amount, 0);
      return { available: Math.max(ready - taken, 0), pending: later.reduce((n, x) => n + x.amount, 0), next_at: later.map((x) => x.available_at).sort()[0] ?? null, paid: py.filter((x) => x.status === 'paye').reduce((n, x) => n + x.amount, 0), asked: py.filter((x) => x.status === 'demande').reduce((n, x) => n + x.amount, 0) };
    };
    if (p === '/rest/v1/rpc/my_designer_balance') return json(route, 200, me ? balance(me.id) : null);
    if (p === '/rest/v1/rpc/request_designer_payout') {
      const b = balance(me.id);
      const why = !['wave', 'orange', 'mtn', 'moov', 'interac'].includes(body.p_method) ? 'method' : String(body.p_account ?? '').trim().length < 6 ? 'account' : !(body.p_amount >= 10000) ? 'min'
        : (w.payouts ?? []).some((x) => x.designer_id === me.id && x.status === 'demande') ? 'open' : body.p_amount > b.available ? 'balance' : '';
      if (why) return json(route, 200, { ok: false, reason: why });
      (w.payouts ??= []).push({ id: 'r' + w.payouts.length, designer_id: me.id, amount: body.p_amount, method: body.p_method, account: body.p_account, status: 'demande', requested_at: new Date().toISOString(), paid_at: null, cancel_reason: null });
      return json(route, 200, { ok: true, balance: balance(me.id) });
    }
    if (p === '/rest/v1/designer_earnings') return json(route, 200, (w.earnings ?? []).filter((x) => x.designer_id === me?.id));
    if (p === '/rest/v1/designer_payouts') return json(route, 200, (w.payouts ?? []).filter((x) => x.designer_id === me?.id).map(({ designer_id, reference, ...x }) => x));
    if (p === '/rest/v1/designer_templates') {
      if (!me) return json(route, 401, { message: 'JWT' });
      const mine = w.templates.filter((t) => t.designer_id === me.id);
      const hit = mine.filter((t) => Object.entries(eq).every(([k, v]) => String(t[k]) === v));
      if (method === 'GET') return out(hit.slice().sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1)));
      if (method === 'DELETE') { w.templates = w.templates.filter((t) => !(hit.includes(t) && ['brouillon', 'refuse'].includes(t.status))); return json(route, 204); }
      if (method === 'POST') {
        const row = { ...(Array.isArray(body) ? body[0] : body) };
        if (row.designer_id !== me.id || !w.designers[me.id]) return json(route, 403, { code: '42501', message: 'new row violates row-level security policy' });
        const bad = guard(null, row); if (bad) return json(route, 400, { code: '23514', message: bad });
        const t = TPL(row.id, { ...row, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }); w.templates.push(t); return json(route, 201, [t]);
      }
      if (method === 'PATCH') {
        const old = hit[0]; if (!old) return json(route, 200, []);
        const row = { ...old, ...body };
        const bad = guard(old, row); if (bad) return json(route, 400, { code: '23514', message: bad });
        Object.assign(old, row, { updated_at: new Date().toISOString() }); return json(route, 200, [old]);
      }
    }
    /* the private bucket: her own folder only */
    if (p.startsWith('/storage/v1/object/sign/designer-files') && method === 'POST') return json(route, 200, (body.paths ?? []).map((x) => ({ path: x, signedURL: `/object/sign/designer-files/${x}?token=t`, error: null })));
    if (p.startsWith('/storage/v1/object/sign/')) return route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: CAPTURE });
    // her photo: the public bucket of the sellers' photos (store-media), her folder
    if (p.startsWith('/storage/v1/object/public/')) return route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: CAPTURE });
    if (p.startsWith('/storage/v1/object/store-media/')) { const path = decodeURIComponent(p.replace('/storage/v1/object/store-media/', '')); if (!me || !path.startsWith(me.id + '/')) return json(route, 403, { message: 'rls' }); (w.photos ??= []).push(path); return json(route, 200, { Key: 'store-media/' + path }); }
    if (p.startsWith('/storage/v1/object/designer-files')) {
      if (method === 'DELETE') { w.files = w.files.filter((f) => !(body.prefixes ?? []).includes(f)); return json(route, 200, []); }
      const path = decodeURIComponent(p.replace('/storage/v1/object/designer-files/', ''));
      if (!me || !path.startsWith(me.id + '/')) return json(route, 403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' });
      w.files.push(path); return json(route, 200, { Id: 'f' + w.files.length, Key: 'designer-files/' + path });
    }
    /* Atlas (its code is checked in Node, below) */
    if (p === '/functions/v1/atlas') {
      const role = me ? w.admins[me.email] : null;
      if (!role) return json(route, 403, { ok: false, code: 'denied', message: 'Cet espace est réservé à l’équipe Jehre.' });
      if (body.action === 'me') return json(route, 200, { ok: true, role, email: me.email });
      if (body.action === 'templates') {
        const sign = (x) => `${SB}/storage/v1/object/sign/designer-files/${x}?token=t`;
        const list = [...w.templates.filter((t) => t.status === 'en_attente'), ...w.templates.filter((t) => t.status === 'valide' || t.status === 'refuse')];
        return json(route, 200, { ok: true, templates: list.map((t) => { const d = w.designers[t.designer_id]; return {
          id: t.id, name: t.name, trade: t.trade, kind: t.kind, price: t.price, demoUrl: t.demo_url, pages: t.pages, status: t.status, refusalReason: t.refusal_reason, test: t.test_result, testedAt: t.tested_at,
          submittedAt: t.submitted_at, reviewedAt: t.reviewed_at, reviewedBy: t.reviewed_by, shots: t.shots.map(sign), files: t.files_path ? sign(t.files_path) : null,
          designer: { id: d.id, name: d.public_name, country: d.country, portfolio: d.portfolio, bio: d.bio ?? '', email: [AWA, YAO].find((u) => u.id === d.id)?.email ?? '' } }; }) });
      }
      if (body.action === 'payouts') return json(route, 200, { ok: true, payouts: (w.payouts ?? []).slice().sort((a, b) => (a.status === 'demande' ? -1 : 1) - (b.status === 'demande' ? -1 : 1)).map((x) => ({ id: x.id, amount: x.amount, method: x.method, account: x.account, status: x.status, requestedAt: x.requested_at, paidAt: x.paid_at, reference: x.reference ?? null, cancelReason: x.cancel_reason, designer: { id: x.designer_id, name: w.designers[x.designer_id]?.public_name ?? '', email: [AWA, YAO].find((u) => u.id === x.designer_id)?.email ?? '' } })) });
      if (body.action === 'payout_paid' || body.action === 'payout_cancel') {
        if (!['fondatrice', 'admin'].includes(role)) return json(route, 403, { ok: false, code: 'role', message: 'Votre rôle ne permet pas cette action.' });
        const x = (w.payouts ?? []).find((y) => y.id === body.id);
        if (!x || x.status !== 'demande') return json(route, 409, { ok: false, message: 'Cette demande est déjà traitée.' });
        Object.assign(x, body.action === 'payout_paid' ? { status: 'paye', paid_at: new Date().toISOString(), reference: body.reference ?? null } : { status: 'annule', cancel_reason: body.reason });
        return json(route, 200, { ok: true });
      }
      if (body.action === 'template_review') {
        if (!['fondatrice', 'admin'].includes(role)) return json(route, 403, { ok: false, code: 'role', message: 'Votre rôle ne permet pas cette action.' });
        w.reviews.push(body);
        if (body.ok !== true && String(body.reason ?? '').trim().length < 3) return json(route, 400, { ok: false, message: 'Écrivez en une phrase pourquoi il est refusé.' });
        const t = w.templates.find((x) => x.id === body.id);
        if (!t || t.status !== 'en_attente') return json(route, 409, { ok: false, message: 'Ce template n’attend plus de validation.' });
        Object.assign(t, { status: body.ok ? 'valide' : 'refuse', refusal_reason: body.ok ? null : body.reason, reviewed_at: new Date().toISOString(), reviewed_by: me.email });
        return json(route, 200, { ok: true });
      }
      return json(route, 400, { ok: false, message: 'Action inconnue.' });
    }
    return json(route, 404, { message: 'not mocked: ' + p });
  });
  return { ctx, page, errors };
}

/* ------------------------------------------------------------------ helpers */
const results = [];
async function test(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  try { await fn(); results.push(['ok', name]); console.log('  ✓', name); }
  catch (e) { results.push(['FAIL', name]); console.log('  ✗', name, '\n   ', String(e.message).split('\n').slice(0, 6).join(' / ')); }
}
const noOverflow = async (page, what) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, `${what}: the page must not scroll sideways`);
const atWidths = async (page, what) => { for (const width of [360, 390, 1440]) { await page.setViewportSize({ width, height: width < 800 ? 800 : 900 }); await page.waitForTimeout(150); await noOverflow(page, `${what} at ${width}`); } };
const pill = (page, name) => page.locator(`article[aria-label="${name}"] span`).filter({ hasText: /^(Brouillon|En attente|Validé|Refusé)$/ }).first();
// her templates: one floating card each, in the list « Mes templates »
const cards = (page) => page.getByRole('list', { name: 'Mes templates' }).locator('article');
const cardNames = async (page) => { await page.getByRole('list', { name: 'Mes templates' }).waitFor(); return cards(page).evaluateAll((a) => a.map((x) => x.getAttribute('aria-label'))); };
const hello = (page, name) => page.getByRole('heading', { level: 1, name: `Bonjour, ${name}` }).waitFor();
const browser = await chromium.launch();
const DESK = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 };

// her « captures »: the good demo, as she would have taken it
{
  const { ctx, page } = await open(browser, { width: 1280, height: 800 }, world(), null, { scale: 1 });
  await page.goto(GOOD); await page.waitForTimeout(600);
  CAPTURE = await page.screenshot({ type: 'png' });
  await ctx.close();
}

await test('/designers/: short, 70 % for the designer, three steps, « Créer mon espace » to the Jehre account then back; on a computer and an iPhone 14', async () => {
  const { ctx, page, errors } = await open(browser, DESK, world(), null);
  await page.goto(`${BASE}/designers/`);
  await page.getByRole('heading', { level: 1, name: 'Vendez vos templates sur Jehre' }).waitFor();
  assert.match(await page.getByLabel('Ce que vous gagnez').innerText(), /70\s%[\s\S]*de chaque vente pour vous[\s\S]*25\s000\sFCFA à 300\s000\sFCFA/);
  assert.deepEqual(await page.locator('ol li b').allInnerTexts(), ['1. Créez', '2. Testez', '3. Vendez']);
  assert.equal(await page.getByRole('link', { name: 'Créer mon espace' }).getAttribute('href'), '/compte/?retour=%2Fdesigners%2Fespace%2F');
  assert.equal(await page.getByRole('navigation', { name: 'Designers' }).getByRole('link', { name: 'Mon espace' }).getAttribute('href'), '/designers/espace/');
  assert.match(await page.evaluate(() => getComputedStyle(document.body).fontFamily), /Poppins/i);
  await page.screenshot({ path: `${CAPTURES}designers-1440.png` });
  await atWidths(page, '/designers/');
  await page.setViewportSize(PHONE);
  await page.screenshot({ path: `${CAPTURES}designers-iphone14.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('Mon espace, logged out: create it or log in, both through the Jehre account', async () => {
  const { ctx, page, errors } = await open(browser, PHONE, world(), null);
  await page.goto(`${BASE}/designers/espace/`);
  await page.getByRole('heading', { name: 'Votre espace designer' }).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Créer mon espace' }).getAttribute('href'), '/compte/?retour=%2Fdesigners%2Fespace%2F');
  assert.equal(await page.getByRole('link', { name: 'Se connecter' }).getAttribute('href'), '/compte/?retour=%2Fdesigners%2Fespace%2F#connexion');
  await noOverflow(page, 'gate');
  assert.deepEqual(errors, []); await ctx.close();
});

await test('sign-up from /designers/: the Jehre account (code by e-mail, password), no store asked, then her designer profile, then her space', async () => {
  const w = world();
  const { ctx, page, errors } = await open(browser, PHONE, w, null);
  await page.goto(`${BASE}/compte/?retour=%2Fdesigners%2Fespace%2F`); await page.waitForSelector('h1');
  await page.getByLabel('Votre prénom').fill('Mariam'); await page.getByLabel('Adresse e-mail').fill('nouvelle@exemple.com');
  await page.getByLabel('Mot de passe', { exact: true }).fill('Karite#2026'); await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await page.waitForFunction(() => document.querySelector('h1')?.textContent === 'Confirmez votre e-mail');
  await page.locator('input[autocomplete="one-time-code"]').click(); await page.keyboard.type('123456');
  await page.waitForURL('**/designers/espace/');
  await page.getByRole('heading', { name: 'Votre profil designer' }).waitFor();
  assert.equal(w.calls.some((c) => c.path === '/rest/v1/profiles' && c.method === 'PATCH' && 'store_name' in c.body), false, 'no store name asked');
  // the profile: a portfolio that is not a link is refused here (the database checks it too)
  await page.getByLabel('Nom public').fill('Mariam Design');
  await page.getByLabel('Pays').selectOption('Côte d’Ivoire');
  await page.getByLabel('Portfolio').fill('mon portfolio');
  await page.getByRole('button', { name: 'Créer mon espace' }).click();
  await page.getByText('Un lien https:// (Behance, Dribbble, votre site…).').waitFor();
  await page.getByLabel('Portfolio').fill('https://dribbble.com/mariam');
  await page.getByRole('button', { name: 'Créer mon espace' }).click();
  await hello(page, 'Mariam Design');
  assert.deepEqual(w.designers[NEW.id], { id: NEW.id, public_name: 'Mariam Design', country: 'Côte d’Ivoire', portfolio: 'https://dribbble.com/mariam', bio: null, handle: 'mariam-design', photo: null, status: 'actif' });
  assert.deepEqual(await cardNames(page), []);
  await page.getByRole('list', { name: 'Mes templates' }).getByRole('link', { name: /Nouveau template/ }).waitFor();
  await page.getByText('70 % de chaque vente vous revient.').waitFor();
  await atWidths(page, 'empty space');
  assert.deepEqual(errors, []); await ctx.close();
});

await test('a new template: the price out of range is refused, then the draft is saved; « Tester » names the faults of a broken demo and « Envoyer » stays shut', async () => {
  const w = world();
  const { ctx, page, errors } = await open(browser, DESK, w, AWA);
  await page.goto(`${BASE}/designers/espace/`);
  await page.getByRole('list', { name: 'Mes templates' }).getByRole('link', { name: /Nouveau template/ }).click();
  await page.getByRole('heading', { level: 1, name: 'Nouveau template' }).waitFor();
  await page.getByLabel('Nom du template').fill('KORA');
  await page.getByLabel('Métier visé').fill('Beauté');
  await page.getByLabel('Prix').fill('10 000');
  await page.getByLabel('Lien de la démo').fill(BROKEN_URL);
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText('Le prix va de 25 000 FCFA à 300 000 FCFA.').waitFor();
  await page.getByLabel('Prix').fill('350000');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText('Le prix va de 25 000 FCFA à 300 000 FCFA.').waitFor();
  assert.equal(w.calls.filter((c) => c.path === '/rest/v1/designer_templates' && c.method !== 'GET').length, 0, 'nothing written');
  await page.getByLabel('Prix').fill('45 000');
  await page.getByText('Pour vous : 31 500 FCFA par vente (70 %).').waitFor();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText('Brouillon enregistré.').waitFor();
  assert.equal(w.templates.length, 1); assert.equal(w.templates[0].price, 45000); assert.equal(w.templates[0].status, 'brouillon');
  assert.match(page.url(), new RegExp(`\\?id=${w.templates[0].id}$`));
  // the broken demo
  await page.getByRole('button', { name: 'Tester' }).click();
  await page.locator('[role="status"]', { hasText: /points? à corriger/ }).waitFor({ timeout: 120000 });
  const fails = await page.locator('li[data-level="fail"] b').allInnerTexts();
  for (const want of ['Fiche du modèle (jehre.json)', 'Pas de coordonnées ni de texte d’exemple', 'Rien ne dépasse sur téléphone']) assert.ok(fails.includes(want), `missing ✗ « ${want} » in ${fails.join(' | ')}`);
  assert.equal(await page.getByRole('button', { name: 'Envoyer pour validation' }).isDisabled(), true);
  await page.getByText('Pour l’envoyer, la démo doit passer le test sans faute.').waitFor();
  await page.screenshot({ path: `${SHOTS}designers-space-test-casse.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('a good demo passes the test; with its captures it is sent: « En attente », locked, only « Retirer »; withdrawn it is a draft again', async () => {
  const w = world({ templates: [TPL('eeeeeeee-0000-4000-8000-000000000001', { name: 'KORA', demo_url: null })] });
  const { ctx, page, errors } = await open(browser, DESK, w, AWA);
  await page.goto(`${BASE}/designers/espace/template/?id=eeeeeeee-0000-4000-8000-000000000001`);
  await page.getByRole('heading', { level: 1, name: 'KORA' }).waitFor();
  await page.getByLabel('Lien de la démo').fill('https://kora-demo.example');
  await page.getByRole('button', { name: 'Tester' }).click();
  await page.locator('[role="status"]', { hasText: 'Prêt pour Jehre' }).waitFor({ timeout: 120000 });
  assert.deepEqual(await page.locator('li[data-level="fail"] b').allInnerTexts(), []);
  assert.equal(await page.getByLabel('Lien de la démo').inputValue(), GOOD);
  // two captures
  await page.locator('input[type="file"][accept^="image"]').setInputFiles([{ name: 'accueil.png', mimeType: 'image/png', buffer: CAPTURE }, { name: 'catalogue.png', mimeType: 'image/png', buffer: CAPTURE }]);
  await page.getByRole('img', { name: 'Capture 2' }).waitFor();
  assert.ok(w.files.every((f) => f.startsWith(`${AWA.id}/eeeeeeee-0000-4000-8000-000000000001/capture-`)), w.files.join(', '));
  assert.equal(await page.getByRole('button', { name: 'Envoyer pour validation' }).isDisabled(), false);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${CAPTURES}formulaire-test-reussi.png`, fullPage: true });
  await page.getByRole('button', { name: 'Envoyer pour validation' }).click();
  await page.getByText('Envoyé à Jehre pour validation.').waitFor();
  const t = w.templates[0];
  assert.equal(t.status, 'en_attente'); assert.equal(t.test_result.fail, 0); assert.equal(t.test_result.url, GOOD); assert.equal(t.demo_url, GOOD);
  assert.equal(t.shots.length, 2); assert.deepEqual(t.pages.map((x) => x.name), ['Accueil', 'Catalogue', 'Produit', 'Commande', 'Mentions légales']);
  // locked: no field, no « Envoyer », only « Retirer »
  await page.getByText('Jehre vérifie votre template. Vous verrez la réponse ici.').waitFor();
  assert.equal(await page.getByLabel('Prix').count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Envoyer pour validation' }).count(), 0);
  // the server refuses a change once sent (the same rule as the database)
  const tried = await page.evaluate(async ([sb, key, id]) => { const s = JSON.parse(localStorage.getItem('sb-aezchxfvzfoqlvzchqyk-auth-token')); const r = await fetch(`${sb}/rest/v1/designer_templates?id=eq.${id}`, { method: 'PATCH', headers: { apikey: key, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify({ price: 50000 }) }); return [r.status, (await r.json()).message]; }, [SB, 'k', t.id]);
  assert.deepEqual(tried, [400, 'designer_locked']);
  await page.getByRole('button', { name: 'Retirer' }).click();
  await page.getByText('Template retiré : c’est de nouveau un brouillon.').waitFor();
  assert.equal(t.status, 'brouillon');
  await page.getByLabel('Prix').waitFor();
  // sent again (the test is still fresh, the demo the same)
  await page.getByRole('button', { name: 'Envoyer pour validation' }).click();
  await page.getByText('Envoyé à Jehre pour validation.').waitFor();
  assert.equal(t.status, 'en_attente');
  assert.deepEqual(errors, []); await ctx.close();
});

await test('the server refuses « en attente » without a passing test, and « validé » from a designer', async () => {
  const w = world({ templates: [TPL('eeeeeeee-0000-4000-8000-000000000002', { name: 'SAHEL' })] });
  const { ctx, page } = await open(browser, PHONE, w, AWA);
  await page.goto(`${BASE}/designers/espace/`); await hello(page, 'Studio Awa');
  const patch = (b) => page.evaluate(async ([sb, b]) => { const s = JSON.parse(localStorage.getItem('sb-aezchxfvzfoqlvzchqyk-auth-token')); const r = await fetch(`${sb}/rest/v1/designer_templates?id=eq.eeeeeeee-0000-4000-8000-000000000002`, { method: 'PATCH', headers: { apikey: 'k', Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify(b) }); return (await r.json()).message ?? 'ok'; }, [SB, b]);
  assert.equal(await patch({ status: 'en_attente' }), 'designer_test');
  assert.equal(await patch({ status: 'valide' }), 'designer_status');
  assert.equal(await patch({ price: 20000 }), 'designer_price');
  assert.equal(w.templates[0].status, 'brouillon');
  await ctx.close();
});

const SPACE_WORLD = () => world({
  designers: {
    [AWA.id]: { id: AWA.id, public_name: 'Studio Awa', country: 'Sénégal', portfolio: 'https://behance.net/studio-awa', bio: 'Des sites doux pour les marques de beauté.', status: 'actif' },
    [YAO.id]: { id: YAO.id, public_name: 'Yao Studio', country: 'Togo', portfolio: 'https://yao.example', bio: null, status: 'actif' },
  },
  templates: [
    TPL('eeeeeeee-0000-4000-8000-00000000000a', { name: 'KORA', trade: 'Beauté', price: 45000, status: 'en_attente', test_result: passing(GOOD), tested_at: ago(2), submitted_at: ago(1), updated_at: ago(1),
      shots: [`${AWA.id}/eeeeeeee-0000-4000-8000-00000000000a/capture-1.png`, `${AWA.id}/eeeeeeee-0000-4000-8000-00000000000a/capture-2.png`], files_path: `${AWA.id}/eeeeeeee-0000-4000-8000-00000000000a/fichiers-1.zip`,
      pages: [{ path: '', name: 'Accueil', role: 'accueil' }, { path: 'catalogue/', name: 'Catalogue', role: 'catalogue' }, { path: 'produit/', name: 'Produit', role: 'produit' }, { path: 'commande/', name: 'Commande', role: 'commande' }, { path: 'mentions-legales/', name: 'Mentions légales', role: 'legal' }] }),
    TPL('eeeeeeee-0000-4000-8000-00000000000b', { name: 'BAOBAB', trade: 'Mode', price: 120000, status: 'valide', test_result: passing(GOOD), tested_at: ago(90), submitted_at: ago(80), reviewed_at: ago(70), reviewed_by: KELLY.email, updated_at: ago(70) }),
    TPL('eeeeeeee-0000-4000-8000-00000000000c', { name: 'LAGUNE', trade: 'Traiteur', kind: 'rendez-vous', price: 30000, status: 'refuse', refusal_reason: 'Les photos du catalogue sont floues.', test_result: passing(GOOD), tested_at: ago(60), reviewed_at: ago(30), reviewed_by: KELLY.email, updated_at: ago(30) }),
    TPL('eeeeeeee-0000-4000-8000-00000000000d', { name: 'NOVA', trade: 'Bijoux', price: 60000, status: 'brouillon', demo_url: null, updated_at: ago(100) }),
    TPL('ffffffff-0000-4000-8000-00000000000e', { designer_id: YAO.id, name: 'ZÉBU', trade: 'Déco', price: 80000, status: 'en_attente', test_result: passing(GOOD), tested_at: ago(5), submitted_at: ago(4), updated_at: ago(4) }),
  ],
});

await test('her space: her templates with their status (pastille), never another designer’s; « Ventes » waits for the gallery', async () => {
  const w = SPACE_WORLD();
  const { ctx, page, errors } = await open(browser, DESK, w, AWA);
  await page.goto(`${BASE}/designers/espace/`);
  await hello(page, 'Studio Awa');
  await cards(page).first().waitFor();
  assert.deepEqual(await cardNames(page), ['KORA', 'LAGUNE', 'BAOBAB', 'NOVA']);
  for (const [n, s] of [['KORA', 'En attente'], ['BAOBAB', 'Validé'], ['LAGUNE', 'Refusé'], ['NOVA', 'Brouillon']]) assert.equal(await pill(page, n).innerText(), s);
  assert.equal(await page.getByText('ZÉBU').count(), 0);
  await page.screenshot({ path: `${CAPTURES}espace-designer-1440.png` });
  await atWidths(page, 'space');
  await page.setViewportSize(PHONE);
  await page.screenshot({ path: `${CAPTURES}espace-designer-iphone14.png`, fullPage: true });
  // the refused one shows why, and can be corrected
  await page.goto(`${BASE}/designers/espace/template/?id=eeeeeeee-0000-4000-8000-00000000000c`);
  await page.getByText('Les photos du catalogue sont floues.').waitFor();
  await page.getByLabel('Prix').waitFor();
  await atWidths(page, 'template form');
  assert.deepEqual(errors, []); await ctx.close();
});

await test('the frame of the sellers’ dashboard, with the designer’s pages only; her figures first, then one floating card per template and a card « Nouveau template »', async () => {
  const w = SPACE_WORLD();
  const { ctx, page, errors } = await open(browser, DESK, w, AWA);
  await page.goto(`${BASE}/designers/espace/`);
  await hello(page, 'Studio Awa');
  const nav = page.getByRole('navigation', { name: 'Espace designer' });
  assert.deepEqual((await nav.getByRole('link').allInnerTexts()).map((x) => x.trim()), ['Accueil', 'Mes templates', 'Nouveau template', 'Gains', 'Abonnement', 'Le kit', 'Tester un template', 'Mon profil']);
  for (const seller of ['Commandes', 'Produits', 'Clients', 'Codes promo', 'Livraison', 'Paiements']) assert.equal(await page.getByRole('link', { name: seller }).count(), 0, `no « ${seller} »`);
  assert.equal(await nav.getByRole('link', { name: 'Accueil' }).getAttribute('aria-current'), 'page');
  // the logo of the dashboard, in the rainbow; the account at the bottom
  assert.equal(await page.locator('aside a[aria-label^="Jehre"] svg').count() > 0, true);
  await page.getByRole('button', { name: /Studio Awa/ }).waitFor();
  // her figures, before her templates
  assert.deepEqual(await page.locator('dl[aria-label="Vos ventes"] dt').allInnerTexts(), ['Ventes', 'Gains', 'Templates en ligne', 'En attente']);
  assert.deepEqual((await page.locator('dl[aria-label="Vos ventes"] dd').allInnerTexts()).map((x) => x.replace(/\s/g, ' ')), ['0', '0 FCFA', '1', '1']);
  const order = await page.evaluate(() => { const k = document.querySelector('dl[aria-label="Vos ventes"]'); const l = document.querySelector('ul[aria-label="Mes templates"]'); return !!k && !!l && !!(k.compareDocumentPosition(l) & Node.DOCUMENT_POSITION_FOLLOWING); });
  assert.equal(order, true, 'the figures come before the templates');
  // each template is its own card; nothing around them draws a block (no ground, no edge, no shadow)
  assert.equal(await cards(page).count(), 4);
  const around = await page.evaluate(() => { const out = []; let el = document.querySelector('ul[aria-label="Mes templates"]'); while (el && el.tagName !== 'MAIN') { const c = getComputedStyle(el); out.push([c.backgroundColor, c.borderTopWidth, c.boxShadow]); el = el.parentElement; } return out; });
  for (const [bg, bw, sh] of around) { assert.equal(bg, 'rgba(0, 0, 0, 0)'); assert.equal(bw, '0px'); assert.equal(sh, 'none'); }
  const each = await cards(page).evaluateAll((a) => a.map((x) => { const c = getComputedStyle(x); return c.backgroundColor !== 'rgba(0, 0, 0, 0)' && c.boxShadow !== 'none'; }));
  assert.deepEqual(each, [true, true, true, true]);
  const add = page.getByRole('list', { name: 'Mes templates' }).getByRole('link', { name: /Nouveau template/ });
  assert.equal(await add.getAttribute('href'), '/designers/espace/template/');
  // the small menu of a card
  await page.getByRole('button', { name: 'Actions : NOVA' }).click();
  assert.deepEqual(await page.getByRole('menu').getByRole('menuitem').allInnerTexts(), ['Ouvrir', 'Supprimer']);
  await page.keyboard.press('Escape');
  await page.mouse.move(2, 2); await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${CAPTURES}apres-accueil-1440.png` });
  await atWidths(page, 'home');
  // a phone: the bar at the bottom (Accueil, Mes templates, Nouveau, Plus), one column of cards
  await page.setViewportSize(PHONE); await page.waitForTimeout(300);
  const xs = await cards(page).evaluateAll((a) => a.map((x) => Math.round(x.getBoundingClientRect().left)));
  assert.equal(new Set(xs).size, 1, 'one column');
  assert.deepEqual(await page.locator('aside a:visible, aside button:visible').allInnerTexts().then((l) => l.map((x) => x.trim().replace(/\s+/g, ' '))), ['Accueil', 'Mes templates', 'Nouveau', 'Plus']);
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(300);
  await page.screenshot({ path: `${CAPTURES}apres-accueil-iphone14.png` });
  await page.screenshot({ path: `${CAPTURES}apres-accueil-iphone14-page.png`, fullPage: true });
  await page.getByRole('button', { name: /Plus/ }).click();
  for (const x of ['Gains', 'Abonnement', 'Le kit', 'Tester un template', 'Mon profil', 'Se déconnecter']) await page.getByRole('menuitem', { name: x }).waitFor();
  // « Mes templates »: the same cards
  await page.goto(`${BASE}/designers/espace/templates/`);
  await page.getByRole('heading', { level: 1, name: 'Mes templates' }).waitFor();
  assert.deepEqual(await cardNames(page), ['KORA', 'LAGUNE', 'BAOBAB', 'NOVA']);
  await atWidths(page, 'templates');
  assert.deepEqual(errors, []); await ctx.close();
});

await test('Abonnement: designing is free, one store plan per site to publish (her sites and their plan); a Studio subscription she has is shown too', async () => {
  const w = SPACE_WORLD();
  const { ctx, page, errors } = await open(browser, DESK, w, AWA);
  await page.goto(`${BASE}/designers/espace/abonnement/`);
  await page.getByRole('heading', { level: 1, name: 'Abonnement' }).waitFor();
  await page.getByText('Votre espace designer est gratuit. Pour mettre un site en ligne, choisissez une formule boutique pour ce site, par mois.').waitFor();
  await page.getByText('Aucun site pour l’instant.').waitFor();
  assert.equal(await page.getByRole('link', { name: 'Voir les formules' }).getAttribute('href'), '/admin/abonnement/');
  assert.equal(await page.getByRole('navigation', { name: 'Espace designer' }).getByRole('link', { name: 'Abonnement' }).getAttribute('aria-current'), 'page');
  assert.equal(await page.getByRole('region', { name: 'Votre abonnement Studio' }).count(), 0);
  await page.screenshot({ path: `${CAPTURES}apres-abonnement-1440-sans.png` });
  await atWidths(page, 'abonnement sans');
  // nothing is bought here: no call to billing
  assert.equal(w.calls.some((c) => c.path.startsWith('/functions/v1/billing')), false);
  await ctx.close();
  // two sites: one with Croissance, one without a plan; and a Studio Pro subscription
  w.stores = [{ id: 's1', slug: 'awa-beaute', fiche: { store: { name: 'Awa Beauté' } }, published: true, plan: 'croissance' }, { id: 's2', slug: 'essai-kora', fiche: { store: { name: 'Essai KORA' } }, published: false, plan: 'gratuit' }];
  const end = new Date(Date.now() + 20 * 864e5);
  w.studio = { version: 1, plan: 'pro', period: 'mois', status: 'active', periodEnd: end.toISOString(), cancelAtPeriodEnd: false };
  const o = await open(browser, DESK, w, AWA);
  await o.page.goto(`${BASE}/designers/espace/abonnement/`);
  const sites = o.page.getByRole('region', { name: 'Mes sites' });
  await sites.getByText('Awa Beauté').waitFor();
  const st = (await sites.innerText()).replace(/\s/g, ' ');
  for (const want of ['Awa Beauté', 'Croissance', 'Essai KORA', 'Aucune formule']) assert.ok(st.includes(want), `missing « ${want} »`);
  assert.equal(await o.page.getByRole('link', { name: 'Choisir une formule' }).getAttribute('href'), '/admin/abonnement/');
  const card = o.page.getByRole('region', { name: 'Votre abonnement Studio' });
  await card.getByRole('heading', { name: 'Studio Pro' }).waitFor();
  const text = (await card.innerText()).replace(/\s/g, ' ');
  for (const want of ['Actif', 'Prochain renouvellement', end.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })]) assert.ok(text.includes(want.replace(/\s/g, ' ')), `missing « ${want} »`);
  await o.page.screenshot({ path: `${CAPTURES}apres-abonnement-1440-avec.png` });
  await atWidths(o.page, 'abonnement avec');
  // a Studio period ended long ago: no Studio card
  w.studio = { ...w.studio, periodEnd: new Date(Date.now() - 30 * 864e5).toISOString() };
  await o.page.reload();
  await o.page.getByRole('region', { name: 'Mes sites' }).getByText('Awa Beauté').waitFor();
  assert.equal(await o.page.getByRole('region', { name: 'Votre abonnement Studio' }).count(), 0);
  assert.deepEqual([...errors, ...o.errors], []); await o.ctx.close();
});

await test('Gains: available, waiting (with its date), paid; the history; « Retirer » checked by the server (10 000 F at least, not more than available, one at a time); Atlas pays by hand', async () => {
  const w = SPACE_WORLD();
  w.earnings = [
    { id: 'g1', designer_id: AWA.id, kind: 'vente', amount: 31500, base_amount: 45000, template_id: 'eeeeeeee-0000-4000-8000-00000000000b', status: 'disponible', available_at: ago(48), created_at: ago(24 * 9) },
    { id: 'g2', designer_id: AWA.id, kind: 'commission', amount: 3000, base_amount: 15000, template_id: null, status: 'en_attente', available_at: ago(-24 * 5), created_at: ago(24 * 9) },
    { id: 'g3', designer_id: AWA.id, kind: 'vente', amount: 84000, base_amount: 120000, template_id: 'eeeeeeee-0000-4000-8000-00000000000b', status: 'en_attente', available_at: ago(-24 * 2), created_at: ago(12) },
    { id: 'g4', designer_id: AWA.id, kind: 'vente', amount: 21000, base_amount: 30000, template_id: 'eeeeeeee-0000-4000-8000-00000000000b', status: 'annule', available_at: ago(10), created_at: ago(24 * 3) },
    { id: 'gy', designer_id: YAO.id, kind: 'vente', amount: 56000, base_amount: 80000, template_id: 'ffffffff-0000-4000-8000-00000000000e', status: 'disponible', available_at: ago(48), created_at: ago(48) },
  ];
  w.payouts = [{ id: 'r0', designer_id: AWA.id, amount: 10000, method: 'orange', account: '+2250707000000', status: 'paye', requested_at: ago(24 * 20), paid_at: ago(24 * 19), cancel_reason: null }];
  const { ctx, page, errors } = await open(browser, DESK, w, AWA);
  await page.goto(`${BASE}/designers/espace/gains/`);
  await page.getByRole('heading', { level: 1, name: 'Gains' }).waitFor();
  assert.equal(await page.getByRole('navigation', { name: 'Espace designer' }).getByRole('link', { name: 'Gains' }).getAttribute('aria-current'), 'page');
  const dd = async () => (await page.locator('dl[aria-label="Vos gains"] dd').allInnerTexts()).map((x) => x.replace(/\s/g, ' '));
  await page.locator('dl[aria-label="Vos gains"]').waitFor();
  assert.deepEqual(await dd(), ['21 500 FCFA', '87 000 FCFA', '10 000 FCFA']);
  const soon = new Date(Date.parse(w.earnings[2].available_at)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  assert.ok((await page.locator('dl[aria-label="Vos gains"]').innerText()).replace(/\s/g, ' ').includes(`dès le ${soon}`.replace(/\s/g, ' ')));
  await page.getByRole('region', { name: 'Historique' }).waitFor();
  const hist = (await page.getByRole('region', { name: 'Historique' }).innerText()).replace(/\s/g, ' ');
  for (const want of ['Vente d’un template', 'Commission de recommandation', '20 % de 15 000 FCFA', 'Annulé', 'Retrait · Orange Money', 'Versé le']) assert.ok(hist.includes(want), `missing « ${want} »`);
  assert.ok(!hist.includes('56 000'), 'never another designer’s gains');
  await page.screenshot({ path: `${GAINS}gains-1440.png` });
  // « Retirer »: too little, too much (said at once); then the server says the same if asked directly
  await page.getByRole('button', { name: 'Retirer' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Montant').fill('5 000');
  await sheet.getByLabel('Numéro').fill('+225 07 07 12 34 56');
  await sheet.getByRole('button', { name: 'Envoyer la demande' }).click();
  await sheet.getByRole('alert').filter({ hasText: /10\s000\sFCFA au moins\./ }).waitFor();
  await sheet.getByLabel('Montant').fill('50 000');
  await sheet.getByRole('button', { name: 'Envoyer la demande' }).click();
  await sheet.getByRole('alert').filter({ hasText: /Votre disponible : 21\s500\sFCFA\./ }).waitFor();
  assert.equal(w.payouts.length, 1, 'nothing asked yet');
  const rpc = (b) => page.evaluate(async ([sb, b]) => { const s = JSON.parse(localStorage.getItem('sb-aezchxfvzfoqlvzchqyk-auth-token')); const r = await fetch(`${sb}/rest/v1/rpc/request_designer_payout`, { method: 'POST', headers: { apikey: 'k', Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return (await r.json()).reason ?? 'ok'; }, [SB, b]);
  assert.equal(await rpc({ p_amount: 50000, p_method: 'wave', p_account: '+2250707123456' }), 'balance');
  assert.equal(await rpc({ p_amount: 9000, p_method: 'wave', p_account: '+2250707123456' }), 'min');
  // Wave, 20 000 F
  await sheet.getByLabel('Montant').fill('20 000');
  await sheet.getByLabel('Recevoir par').selectOption('Wave');
  await page.screenshot({ path: `${GAINS}gains-retirer-1440.png` });
  await sheet.getByRole('button', { name: 'Envoyer la demande' }).click();
  await page.getByText('Votre demande de retrait est en cours.', { exact: false }).waitFor();
  const last = w.payouts.at(-1);
  assert.deepEqual([last.designer_id, last.amount, last.method, last.account, last.status], [AWA.id, 20000, 'wave', '+225 07 07 12 34 56', 'demande']);
  assert.deepEqual(await dd(), ['1 500 FCFA', '87 000 FCFA', '10 000 FCFA']);
  assert.equal(await page.getByRole('button', { name: 'Retirer' }).isDisabled(), true);
  assert.equal(await rpc({ p_amount: 10000, p_method: 'wave', p_account: '+2250707123456' }), 'open');
  await atWidths(page, 'gains');
  await page.setViewportSize(PHONE); await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(300);
  await page.screenshot({ path: `${GAINS}gains-iphone14.png`, fullPage: true });
  assert.deepEqual(errors, []); await ctx.close();
  // Atlas › Retraits: the founder sends the money by hand, then « Payé »; the designer sees it paid
  const k = await open(browser, DESK, w, KELLY);
  await k.page.goto(`${BASE}/atlas/`);
  await k.page.getByRole('button', { name: 'Retraits' }).click();
  const req = k.page.getByRole('region', { name: 'Retrait de Studio Awa' });
  await req.waitFor();
  assert.match((await req.innerText()).replace(/\s/g, ' '), /20 000 FCFA · Wave[\s\S]*\+225 07 07 12 34 56/);
  await k.page.screenshot({ path: `${GAINS}atlas-retraits-1440.png` });
  await req.getByLabel(/Référence du virement/).fill('WAVE-7Q2K');
  await req.getByRole('button', { name: 'Payé' }).click();
  await k.page.getByText('Retrait de Studio Awa noté comme payé.').waitFor();
  assert.equal(w.payouts.at(-1).status, 'paye'); assert.equal(w.payouts.at(-1).reference, 'WAVE-7Q2K');
  await k.page.getByText('Aucune demande en attente.').waitFor();
  await atWidths(k.page, 'atlas retraits');
  assert.deepEqual(k.errors, []); await k.ctx.close();
  const o = await open(browser, PHONE, w, AWA);
  await o.page.goto(`${BASE}/designers/espace/gains/`);
  await o.page.locator('dl[aria-label="Vos gains"]').waitFor();
  assert.equal((await o.page.locator('dl[aria-label="Vos gains"] dd').nth(2).innerText()).replace(/\s/g, ' '), '30 000 FCFA');
  assert.equal(await o.page.getByRole('button', { name: 'Retirer' }).isDisabled(), false);
  await o.ctx.close();
});

await test('Mon profil: her public name changes; on a phone nothing overflows', async () => {
  const w = SPACE_WORLD();
  const { ctx, page, errors } = await open(browser, PHONE, w, AWA);
  await page.goto(`${BASE}/designers/espace/profil/`);
  await page.getByRole('heading', { level: 1, name: 'Mon profil' }).waitFor();
  await page.getByLabel('Nom public').fill('Studio Awa Paris');
  // the handle follows the name until she writes one; a word of Jehre's pages is refused, and one already taken
  assert.equal(await page.getByLabel('Pseudo').inputValue(), 'studio-awa-paris');
  await page.getByLabel('Pseudo').fill('kit');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText('3 à 30 caractères : lettres minuscules, chiffres et tirets.').waitFor();
  await page.getByLabel('Pseudo').fill('yao-studio');
  w.designers[YAO.id].handle = 'yao-studio';
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText('Ce pseudo est déjà pris.').waitFor();
  await page.getByLabel('Pseudo').fill('Studio-Awa');
  assert.equal(await page.getByLabel('Pseudo').inputValue(), 'studio-awa');
  // her photo: chosen, cropped (the dashboard's cropper), then kept in her folder of the public bucket
  await page.getByLabel('Photo de profil').setInputFiles({ name: 'moi.png', mimeType: 'image/png', buffer: CAPTURE });
  await page.getByRole('button', { name: 'Appliquer' }).click();
  await page.getByRole('button', { name: 'Changer la photo' }).waitFor();
  assert.ok((w.photos ?? []).length && w.photos.every((x) => x.startsWith(AWA.id + '/')), (w.photos ?? []).join(', '));
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText('Profil enregistré.').waitFor();
  assert.equal(w.designers[AWA.id].public_name, 'Studio Awa Paris');
  assert.equal(w.designers[AWA.id].handle, 'studio-awa');
  assert.match(w.designers[AWA.id].photo, /^https:\/\/aezchxfvzfoqlvzchqyk\.supabase\.co\/storage\/v1\/object\/public\/store-media\/aaaaaaaa-/);
  // her public page, from her space
  await page.goto(`${BASE}/designers/espace/`);
  assert.equal(await page.getByRole('link', { name: 'Voir ma page publique' }).getAttribute('href'), '/designers/studio-awa/');
  await atWidths(page, 'profil');
  assert.deepEqual(errors, []); await ctx.close();
});

await test('another designer sees none of these templates, even by their address', async () => {
  const w = SPACE_WORLD();
  const { ctx, page, errors } = await open(browser, PHONE, w, YAO);
  await page.goto(`${BASE}/designers/espace/`);
  await hello(page, 'Yao Studio');
  await cards(page).first().waitFor();
  assert.deepEqual(await cardNames(page), ['ZÉBU']);
  await page.goto(`${BASE}/designers/espace/template/?id=eeeeeeee-0000-4000-8000-00000000000a`);
  await page.getByText('Ce template est introuvable.').waitFor();
  assert.equal(await page.getByText('KORA').count(), 0);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('Atlas › Templates: the founder sees what waits (designer, price, demo live, test, captures), refuses with a sentence, validates; the designer sees the new status', async () => {
  const w = SPACE_WORLD();
  const { ctx, page, errors } = await open(browser, DESK, w, KELLY);
  await page.goto(`${BASE}/atlas/`);
  await page.getByRole('button', { name: 'Templates' }).click();
  await page.getByRole('heading', { level: 1, name: /Templates à valider/ }).waitFor();
  assert.match(await page.locator('h1').innerText(), /2$/);
  const review = page.getByRole('region', { name: 'Template KORA' });
  await review.waitFor();
  const text = (await review.innerText()).replace(/\s/g, ' ');
  for (const want of ['Studio Awa', 'Sénégal', AWA.email, '45 000 FCFA', '31 500 FCFA', '13 500 FCFA', 'Test : aucune faute', 'Accueil, Catalogue, Produit, Commande, Mentions légales']) assert.ok(text.includes(want), `missing « ${want} »`);
  assert.equal(await review.getByRole('link', { name: 'Ouvrir la démo' }).getAttribute('href'), GOOD);
  assert.equal(await review.getByRole('img', { name: /Capture/ }).count(), 2);
  assert.ok(await review.getByRole('link', { name: 'Fichiers .zip' }).count());
  // the demo, live in its frame
  await page.frameLocator('iframe[title="Aperçu de KORA"]').locator('body').waitFor();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${CAPTURES}atlas-templates-a-valider.png` });
  await review.getByRole('button', { name: 'Téléphone' }).click(); await page.waitForTimeout(500);
  // refuse: a sentence is required
  await review.getByRole('button', { name: 'Refuser' }).click();
  await review.getByRole('button', { name: 'Confirmer le refus' }).click();
  await review.getByText('Écrivez en une phrase pourquoi il est refusé.').waitFor();
  assert.equal(w.reviews.length, 0, 'nothing sent without a reason');
  await review.getByLabel('Motif du refus').fill('Le panier ne s’ouvre pas sur téléphone.');
  await review.getByRole('button', { name: 'Confirmer le refus' }).click();
  await page.getByText('KORA est refusé : Studio Awa verra le motif.').waitFor();
  assert.deepEqual(w.reviews.pop(), { action: 'template_review', id: 'eeeeeeee-0000-4000-8000-00000000000a', ok: false, reason: 'Le panier ne s’ouvre pas sur téléphone.' });
  // the next one: validated
  const zebu = page.getByRole('region', { name: 'Template ZÉBU' });
  await zebu.getByRole('button', { name: 'Valider' }).click();
  await page.getByText('ZÉBU est validé.').waitFor();
  assert.deepEqual(w.reviews.pop(), { action: 'template_review', id: 'ffffffff-0000-4000-8000-00000000000e', ok: true });
  await page.getByText('Rien à valider pour l’instant.').waitFor();
  const done = await page.getByRole('region', { name: 'Déjà traités' }).innerText();
  assert.match(done, /KORA[\s\S]*Le panier ne s’ouvre pas sur téléphone/);
  await atWidths(page, 'atlas templates');
  await ctx.close();
  // the designer, in her space
  const o = await open(browser, PHONE, w, AWA);
  await o.page.goto(`${BASE}/designers/espace/`);
  await hello(o.page, 'Studio Awa');
  await cards(o.page).first().waitFor();
  assert.equal(await pill(o.page, 'KORA').innerText(), 'Refusé');
  await o.page.goto(`${BASE}/designers/espace/template/?id=eeeeeeee-0000-4000-8000-00000000000a`);
  await o.page.getByText('Le panier ne s’ouvre pas sur téléphone.').waitFor();
  const y = await open(browser, PHONE, w, YAO);
  await y.page.goto(`${BASE}/designers/espace/`);
  await cards(y.page).first().waitFor();
  assert.equal(await pill(y.page, 'ZÉBU').innerText(), 'Validé');
  assert.deepEqual([...errors, ...o.errors, ...y.errors], []); await o.ctx.close(); await y.ctx.close();
});

await test('Atlas › Templates, read-only role: sees, cannot decide; on a phone nothing overflows', async () => {
  const w = SPACE_WORLD(); w.admins['lecture@exemple.com'] = 'lecture';
  const reader = person('99999999-0000-4000-8000-000000000009', 'lecture@exemple.com', 'Lea');
  const { ctx, page, errors } = await open(browser, PHONE, w, reader);
  await page.goto(`${BASE}/atlas/`);
  await page.getByRole('button', { name: 'Templates' }).click();
  await page.getByRole('region', { name: 'Template KORA' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Valider' }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Refuser' }).count(), 0);
  await page.getByText('Votre rôle permet de voir seulement.').waitFor();
  await noOverflow(page, 'atlas templates phone');
  assert.deepEqual(errors, []); await ctx.close();
});

await test('the test page still works on its own (the shared test): the starter model is ready', async () => {
  const { ctx, page, errors } = await open(browser, DESK, world(), null);
  await page.goto(`${BASE}/designers/test/`);
  await page.getByLabel('Adresse du modèle').fill(GOOD);
  await page.getByRole('button', { name: 'Tester' }).click();
  await page.getByRole('status').filter({ hasText: /Prêt pour Jehre|à corriger/ }).waitFor({ timeout: 120000 });
  assert.match(await page.getByRole('status').filter({ hasText: /Prêt pour Jehre|à corriger/ }).innerText(), /Prêt pour Jehre/);
  assert.deepEqual(errors, []); await ctx.close();
});

await browser.close();

/* ------------------------------------------------------------------ the real « atlas » function, in Node */
await test('atlas function: « templates » signs the private files; « template_review » and the payouts need admin, a sentence to refuse, a request still open', async () => {
  const TMP = mkdtempSync(join(tmpdir(), 'designers-atlas-'));
  let handler = null;
  globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'service', SUPABASE_ANON_KEY: 'anon' })[k] }, serve: (h) => { handler = h; } };
  const f = join(TMP, 'atlas.mts'); writeFileSync(f, readFileSync(new URL('../../concepts/jeere/supabase/functions/atlas/index.ts', import.meta.url), 'utf8'));
  await import(pathToFileURL(f).href);
  const db = { role: 'fondatrice', tpl: { id: 'eeeeeeee-0000-4000-8000-00000000000a', designer_id: AWA.id, name: 'KORA', status: 'en_attente', shots: [`${AWA.id}/x/capture-1.png`], files_path: `${AWA.id}/x/f.zip`, price: 45000 }, patches: [], logs: [], signed: [] };
  const j = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url), method = String(init.method ?? 'GET').toUpperCase(), p = url.pathname;
    if (p === '/auth/v1/user') return j({ id: KELLY.id, email: KELLY.email });
    if (p.startsWith('/auth/v1/admin/users/')) return j({ email: AWA.email });
    if (p === '/rest/v1/jehre_admins') return j([{ role: db.role }]);
    if (p === '/rest/v1/atlas_log') { db.logs.push(JSON.parse(init.body)); return j({}, 201); }
    if (p === '/rest/v1/designer_templates') {
      if (method === 'GET') return j(url.searchParams.get('status') === 'eq.en_attente' || url.searchParams.get('id') ? [db.tpl] : []);
      if (method === 'PATCH') { db.patches.push({ q: url.search, d: JSON.parse(init.body) }); return j(db.tpl.status === 'en_attente' ? [{ ...db.tpl, ...JSON.parse(init.body) }] : []); }
    }
    if (p === '/rest/v1/designers') return j([{ id: AWA.id, public_name: 'Studio Awa', country: 'Sénégal', portfolio: 'https://behance.net/studio-awa', bio: null }]);
    if (p === '/rest/v1/designer_payouts') {
      if (method === 'GET') return j([db.payout]);
      if (method === 'PATCH') { db.payPatches.push({ q: url.search, d: JSON.parse(init.body) }); const was = db.payout.status; Object.assign(db.payout, JSON.parse(init.body)); return j(was === 'demande' ? [db.payout] : []); }
    }
    if (p === '/storage/v1/object/sign/designer-files') { const b = JSON.parse(init.body); db.signed.push(b); return j(b.paths.map((x) => ({ path: x, signedURL: `/object/sign/designer-files/${x}?token=t` }))); }
    return j([], 404);
  };
  const now = Math.floor(Date.now() / 1000);
  const token = `${b64({ alg: 'HS256' })}.${b64({ sub: KELLY.id, amr: [{ method: 'otp', timestamp: now - 60 }] })}.sig`;
  const call = async (body) => { const r = await handler(new Request('https://fn.test/atlas', { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(body) })); return [r.status, await r.json()]; };
  try {
    let [s, r] = await call({ action: 'templates' });
    assert.equal(s, 200); assert.equal(r.templates.length, 1);
    assert.equal(r.templates[0].shots[0], `https://db.test/storage/v1/object/sign/designer-files/${AWA.id}/x/capture-1.png?token=t`);
    assert.equal(r.templates[0].designer.name, 'Studio Awa'); assert.equal(r.templates[0].designer.email, AWA.email);
    assert.deepEqual(db.signed[0], { expiresIn: 3600, paths: [`${AWA.id}/x/capture-1.png`, `${AWA.id}/x/f.zip`] });
    [s, r] = await call({ action: 'template_review', id: db.tpl.id, ok: false, reason: ' ' });
    assert.equal(s, 400); assert.equal(db.patches.length, 0);
    db.role = 'support';
    [s, r] = await call({ action: 'template_review', id: db.tpl.id, ok: true });
    assert.equal(s, 403); assert.equal(r.code, 'role'); assert.equal(db.patches.length, 0);
    db.role = 'admin';
    [s, r] = await call({ action: 'template_review', id: db.tpl.id, ok: false, reason: 'Les photos sont floues.' });
    assert.equal(s, 200); assert.equal(r.ok, true);
    assert.match(db.patches[0].q, /id=eq\.eeeeeeee-0000-4000-8000-00000000000a&status=eq\.en_attente/);
    assert.equal(db.patches[0].d.status, 'refuse'); assert.equal(db.patches[0].d.refusal_reason, 'Les photos sont floues.'); assert.equal(db.patches[0].d.reviewed_by, KELLY.email);
    assert.equal(db.logs.at(-1).action, 'template refusé');
    db.tpl.status = 'valide';
    [s, r] = await call({ action: 'template_review', id: db.tpl.id, ok: true });
    assert.equal(s, 409); assert.equal(db.patches.length, 1);
    // the payouts: read by every role; « Payé » / « Refuser » by an admin only, on a request still open
    db.payout = { id: 'dddddddd-0000-4000-8000-000000000001', designer_id: AWA.id, amount: 20000, method: 'wave', account: '+2250707123456', status: 'demande', requested_at: new Date().toISOString() }; db.payPatches = [];
    db.role = 'lecture';
    [s, r] = await call({ action: 'payouts' });
    assert.equal(s, 200); assert.equal(r.payouts[0].designer.name, 'Studio Awa'); assert.equal(r.payouts[0].amount, 20000);
    [s, r] = await call({ action: 'payout_paid', id: db.payout.id });
    assert.equal(s, 403); assert.equal(db.payPatches.length, 0);
    db.role = 'admin';
    [s, r] = await call({ action: 'payout_cancel', id: db.payout.id, reason: '' });
    assert.equal(s, 400); assert.equal(db.payPatches.length, 0);
    [s, r] = await call({ action: 'payout_paid', id: db.payout.id, reference: 'WAVE-7Q2K' });
    assert.equal(s, 200);
    assert.match(db.payPatches[0].q, /status=eq\.demande/); assert.equal(db.payPatches[0].d.status, 'paye'); assert.equal(db.payPatches[0].d.reference, 'WAVE-7Q2K'); assert.equal(db.payPatches[0].d.paid_by, KELLY.email);
    assert.equal(db.logs.at(-1).action, 'retrait payé');
    [s, r] = await call({ action: 'payout_paid', id: db.payout.id });
    assert.equal(s, 409);
  } finally { globalThis.fetch = realFetch; }
});

const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed} / ${results.length} tests passés`);
process.exit(failed ? 1 : 0);
