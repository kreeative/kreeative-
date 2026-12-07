// « Partir de zéro »: DÉPART, the least expensive model (10 000 F, 23,99 $ CA), from end to end, in a real browser. The
// Modèles page (its card last, with its price; its window: the price and the card payment, no installation, no option),
// the payment asked of `billing` (simulated), DÉPART put on her store on the way back, the editor and the dashboard on
// DÉPART with her store, the switch to another model she bought (her DÉPART texts kept aside), then her public site: her
// name, her logo, her colours, her products in the catalogue and on the product page, the cart, the legal page.
//   BASE=http://localhost:3100 node tests/depart.test.mjs      (npm run build, and the app started on BASE)
// The dashboard part runs against BASE with Supabase answered here. The public part starts the built app itself
// (port 3256) with JEERE_SB_URL pointing at a stand-in Supabase served here (port 3257), which also serves DÉPART's
// pages from this repository (JEERE_DEPART_URL). Nothing real is read or written: no payment, no order, no e-mail.
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://localhost:3100';
const APP = new URL('..', import.meta.url).pathname;
const SHOTS = process.env.SHOTS_DIR ?? new URL('./shots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const CONNECT_DIR = new URL('../../concepts/jeere/connect/', import.meta.url).pathname;
const THUMBS = new URL('../../concepts/jeere/studio/sites/thumbs/', import.meta.url).pathname;
const PORT = 3256, SB_PORT = 3257;
const SHOP_BASE = `http://localhost:${PORT}`;
const PHONE = { width: 390, height: 844 }, DESK = { width: 1440, height: 900 };
const sp = (s) => String(s ?? '').replace(/\s/g, ' ');
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png' };
/** a file of this repository, or 404 */
const local = (path) => (existsSync(path) ? { status: 200, contentType: TYPES[path.split('.').pop()] ?? 'application/octet-stream', body: readFileSync(path) } : { status: 404, body: 'not found' });
const connectFile = (pathname) => local(CONNECT_DIR + pathname.replace(/^\/connect\//, '').replace(/\/$/, '/index.html'));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const results = [];
async function test(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  try { await fn(); results.push(['ok', name]); console.log('  ✓', name); }
  catch (e) { results.push(['FAIL', name]); console.log('  ✗', name, '\n   ', String(e.message).split('\n').slice(0, process.env.LONG ? 40 : 8).join('\n    ')); }
}

/* ------------------------------------------------------------------ the dashboard, Supabase answered here */

const USER = { id: '11111111-2222-4333-8444-555555555555', aud: 'authenticated', role: 'authenticated', email: 'kady@exemple.com', created_at: '2026-11-01T10:00:00Z', email_confirmed_at: '2026-11-01T10:00:00Z', user_metadata: { first_name: 'Kady', has_password: true }, app_metadata: {} };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const session = () => ({ access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'refresh', user: USER });
const STORE_ID = 'aaaaaaaa-0000-4000-8000-000000000001';
// the photos of the kit's test store (concepts/jeere/connect/essai/), the logo a small square
const PHOTO = 'https://photos.depart.test/1.svg';
const PRODUCTS = [
  { id: 'p1', name: 'Sérum éclat', price: 12000, category: 'Soins', description: 'Flacon de 30 ml.', image: PHOTO },
  { id: 'p2', name: 'Savon noir', price: 3500, category: 'Soins', description: '', image: 'https://photos.depart.test/2.svg' },
  { id: 'p3', name: 'Bougie vanille', price: 8000, category: 'Maison', description: 'Cire de soja.', image: null },
];
const world = (model, over = {}) => ({
  calls: [], models: [],
  profile: { id: USER.id, first_name: 'Kady', phone: '+2250707123456', store_name: 'Kady Beauté', plan: 'gratuit', studio: null, created_at: '2026-11-01T10:00:00Z' },
  stores: [{ id: STORE_ID, slug: 'kady-beaute', published: false, published_at: null, custom_domain: null, domain_status: 'none', plan: 'essentiel', updated_at: '2026-11-22T10:00:00.000Z', owner: USER.id,
    fiche: { version: 3, store: { name: 'Kady Beauté', city: 'Abidjan', whatsapp: '+2250707123456', ...(model ? { model } : {}) }, products: PRODUCTS.map((p) => ({ ...p })) } }],
  ...over,
});

async function openAdmin(browser, viewport, w) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, isMobile: viewport.width < 600, hasTouch: viewport.width < 600 });
  await ctx.addInitScript((s) => { window.localStorage.setItem('sb-aezchxfvzfoqlvzchqyk-auth-token', JSON.stringify(s)); window.localStorage.setItem('jehre-editor-tour', '1'); window.localStorage.setItem('jehre-editor-tip', '1'); window.localStorage.setItem('jeere-pay-guide-seen', '1'); }, session());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }, body: body === undefined ? '' : JSON.stringify(body) });
  await ctx.route('**/api/geo', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(w.zone ?? { pay: 'xof', show: 'XOF', rate: 1 }) }));
  // DÉPART, the connector and the cards' pictures: this repository's files (as jehre.com will serve them)
  await ctx.route('https://jehre.com/connect/**', (route) => route.fulfill(connectFile(new URL(route.request().url()).pathname)));
  await ctx.route('https://jehre.com/studio/sites/thumbs/**', (route) => route.fulfill(local(THUMBS + new URL(route.request().url()).pathname.split('/').pop())));
  await ctx.route('https://kreeative.xyz/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>modèle</title>' }));
  await ctx.route('https://photos.depart.test/**', (route) => { const f = new URL(route.request().url()).pathname.slice(1); return route.fulfill(/^[0-9]\.svg$/.test(f) ? local(CONNECT_DIR + 'essai/' + f) : { status: 200, contentType: 'image/png', body: PNG }); });
  // the card payment: never opened (recorded, not loaded)
  await ctx.route('https://checkout.stripe.com/**', (route) => { w.stripe = route.request().url(); return route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Stripe (simulé)</h1>' }); });
  await page.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', async (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method(), p = url.pathname;
    if (method === 'OPTIONS') return json(route, 204);
    const body = (() => { try { return JSON.parse(req.postData() ?? '{}'); } catch { return {}; } })();
    w.calls.push({ method, path: p, query: url.search, body });
    if (p === '/auth/v1/user') return json(route, 200, USER);
    if (p === '/rest/v1/profiles') return method === 'GET' ? json(route, 200, (req.headers().accept ?? '').includes('vnd.pgrst.object') ? w.profile : [w.profile]) : json(route, 204);
    if (p === '/rest/v1/rpc/my_models') return json(route, 200, w.models);
    if (p === '/rest/v1/rpc/my_stores') return json(route, 200, w.stores.map((x) => ({ id: x.id, slug: x.slug })));
    if (p === '/rest/v1/rpc/slug_available') return json(route, 200, { available: true });
    if (p === '/rest/v1/rpc/my_referral_code') return json(route, 200, 'kady-beaute');
    if (p === '/rest/v1/rpc/my_referral_offer') return json(route, 200, w.referral ? { name: 'Awa', expiresAt: new Date(Date.now() + 9 * 86400000).toISOString() } : null);
    if (p === '/functions/v1/billing') {
      if (body.action === 'sync') return json(route, 200, { ok: true, applied: 0 });
      // the server's price (billing: MODELS.depart 10 000 F, CAD_MODEL.depart 2399)
      if (body.action === 'model') { w.price = body.model === 'depart' ? (body.currency === 'cad' ? 2399 : 10000) : null; return json(route, 200, { ok: true, url: 'https://checkout.stripe.com/c/pay/modele', price: w.price }); }
      return json(route, 400, { ok: false });
    }
    if (p === '/rest/v1/stores') {
      if (method === 'GET') return json(route, 200, /id=in\./.test(url.search) ? w.stores : []);
      if (method === 'PATCH') { const s = w.stores[0]; Object.assign(s, body, { updated_at: new Date().toISOString() }); return json(route, 200, [s]); }
      if (method === 'POST') { const s = { id: STORE_ID, published: false, published_at: null, custom_domain: null, domain_status: 'none', plan: null, updated_at: new Date().toISOString(), ...body }; w.stores.push(s); return json(route, 201, [s]); }
    }
    if (method === 'HEAD') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*', 'content-range': '*/0' }, body: '' });
    if (p.startsWith('/rest/v1/rpc/')) return json(route, 200, null);
    if (p.startsWith('/rest/v1/')) return json(route, 200, []);
    return json(route, 200, { ok: false });
  });
  return { ctx, page, errors };
}
const paid = (w) => w.calls.filter((c) => c.path === '/functions/v1/billing' && c.body.action !== 'sync');
const writes = (w) => w.calls.filter((c) => c.path === '/rest/v1/stores' && (c.method === 'PATCH' || c.method === 'POST'));
const loaded = (page, sel) => page.locator(sel).evaluate((im) => im.complete && im.naturalWidth > 0);

const browser = await chromium.launch();

for (const [vp, tag] of [[DESK, 'ordinateur'], [PHONE, 'iphone-14']]) {
  await test(`Modèles (${tag}) : DÉPART en dernier, 10 000 FCFA, sa vraie vignette ; la fenêtre : son prix et « Payer par carte », sans installation ni option`, async () => {
    const w = world('');
    const { page, ctx, errors } = await openAdmin(browser, vp, w);
    await page.goto(`${BASE}/admin/modeles/`);
    const cards = page.locator('ul > li').filter({ has: page.getByRole('link', { name: 'Voir la démo', exact: true }) });
    await cards.last().waitFor();
    const last = cards.last();
    assert.match(sp(await last.textContent()), /^DÉPART\s*Partir de zéro · tout métier\s*10 000 FCFA/);
    // the designer models first, GUILLEMOT, then DÉPART, the least expensive
    const names = await cards.evaluateAll((l) => l.map((li) => li.querySelector('p')?.textContent));
    assert.deepEqual(names, ['SÈVE', 'SOYEUSE', 'MICHOU', 'ANSE', 'REGARD', 'VERNIE', 'MINUIT', 'GUILLEMOT', 'DÉPART']);
    assert.equal(await page.getByText('Gratuit').count(), 0);
    const img = last.locator('img');
    assert.equal(await img.getAttribute('src'), 'https://jehre.com/studio/sites/thumbs/concepts--depart.webp');
    await img.scrollIntoViewIfNeeded();
    await page.waitForFunction((el) => el.complete && el.naturalWidth > 0, await img.elementHandle());
    assert.equal(await loaded(last, 'img'), true);
    assert.equal(await last.getByRole('link', { name: 'Voir la démo', exact: true }).getAttribute('href'), '/admin/modeles/apercu/?m=depart');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}depart-modeles-${tag}.png`, fullPage: tag === 'ordinateur' });
    if (tag === 'iphone-14') { await last.evaluate((n) => n.scrollIntoView({ block: 'center' })); await page.waitForTimeout(300); await page.screenshot({ path: `${SHOTS}depart-modeles-carte-${tag}.png` }); }
    await last.getByRole('button', { name: 'Choisir le modèle DÉPART' }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByRole('button', { name: 'Payer par carte' }).waitFor();
    assert.deepEqual(await sheet.getByRole('button').allInnerTexts().then((l) => l.map((x) => x.trim()).filter(Boolean)), ['Plus tard', 'Payer par carte']);
    assert.equal(await sheet.getByRole('radio').count(), 0, 'no installation, no made-to-measure');
    assert.equal(await sheet.getByRole('checkbox').count(), 0, 'no option');
    assert.match(sp(await sheet.textContent()), /10 000 FCFA, payé une seule fois\./);
    assert.doesNotMatch(sp(await sheet.textContent()), /installation|installer/i);
    await page.waitForFunction(() => { const im = document.querySelector('[role="dialog"] img'); return !!im && im.complete && im.naturalWidth > 0; });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}depart-fenetre-${tag}.png` });
    assert.deepEqual(paid(w), [], 'nothing asked before « Payer par carte »');
    assert.deepEqual(errors, []); await ctx.close();
  });
}

await test('DÉPART : « Payer par carte » demande à billing le modèle depart (10 000 F, ou 23,99 $ CA hors zone) ; au retour de Stripe, c’est son modèle', async () => {
  for (const zone of ['xof', 'cad']) {
    const w = world('', zone === 'cad' ? { zone: { pay: 'cad', show: 'CAD', rate: 1 } } : {});
    const { page, ctx, errors } = await openAdmin(browser, DESK, w);
    await page.goto(`${BASE}/admin/modeles/?choisir=depart`);
    const sheet = page.getByRole('dialog');
    // her money comes from /api/geo, read after the window opens: wait for it
    if (zone === 'cad') { await sheet.getByText(/23,99/).first().waitFor({ timeout: 10000 }); assert.match(sp(await sheet.textContent()), /23,99 \$/); }
    await sheet.getByRole('button', { name: 'Payer par carte' }).click();
    await page.waitForURL(/checkout\.stripe\.com/);
    const call = paid(w)[0];
    assert.equal(call.body.action, 'model'); assert.equal(call.body.model, 'depart'); assert.equal(call.body.currency, zone);
    assert.equal(call.body.install, false); assert.equal(call.body.shop, false); assert.equal(call.body.storeId, STORE_ID);
    assert.equal(w.price, zone === 'cad' ? 2399 : 10000);
    assert.equal(writes(w).length, 0, 'nothing written before the payment');
    if (zone === 'xof') {
      // back from Stripe: the purchase is in her account (her only model, so the one her store shows)
      w.models = [{ model: 'depart', install: false, store_id: STORE_ID }];
      await page.goto(`${BASE}/admin/modeles/?modele=ok&nom=depart`);
      await page.getByText('Paiement reçu. Le modèle DÉPART est à vous, il est dans votre compte.').waitFor({ timeout: 30000 });
      await page.getByRole('link', { name: 'Modifier mon site' }).first().waitFor();
      await page.screenshot({ path: `${SHOTS}depart-paye.png` });
    }
    assert.deepEqual(errors, []); await ctx.close();
  }
});

await test('DÉPART et le parrainage : −10 % sur la carte (9 000 FCFA), comme pour les autres modèles', async () => {
  const w = world('', { referral: true });
  const { page, ctx, errors } = await openAdmin(browser, DESK, w);
  await page.goto(`${BASE}/admin/modeles/`);
  const last = page.locator('ul > li').filter({ hasText: 'DÉPART' }).last();
  await last.waitFor();
  await page.getByText(/−10 % offerts par/).waitFor();
  assert.match(sp(await last.innerText()), /10 000 FCFA\s*−10 % : 9 000 FCFA/);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('L’éditeur sur DÉPART (acheté) : son nom, ses produits, sans paiement', async () => {
  const w = world('depart', { models: [{ model: 'depart', install: false, store_id: STORE_ID }] });
  const { page, ctx, errors } = await openAdmin(browser, DESK, w);
  await page.goto(`${BASE}/admin/editeur/?b=${STORE_ID}`);
  const frame = page.locator('iframe[title="Votre site"]');
  await frame.waitFor();
  assert.equal(await frame.getAttribute('src'), 'https://jehre.com/connect/depart/');
  const site = page.frameLocator('iframe[title="Votre site"]');
  await site.locator('[data-jeere-pickable]').first().waitFor({ timeout: 30000 });
  await site.locator('a.logo', { hasText: 'Kady Beauté' }).waitFor();
  assert.deepEqual(await site.locator('.grid [data-jeere-product] [data-jeere-name]').allInnerTexts().then((l) => l.slice(0, 3)), ['Sérum éclat', 'Savon noir', 'Bougie vanille']);
  assert.equal(await site.getByText('DÉPART', { exact: true }).count(), 0);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${SHOTS}depart-editeur-ordinateur.png` });
  assert.deepEqual(paid(w), []);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('Tableau de bord : « Votre boutique » montre son site DÉPART avec ses produits ; la page Modèles montre « Ma boutique » sur DÉPART', async () => {
  const w = world('depart', { models: [{ model: 'depart', install: false, store_id: STORE_ID }] });
  const { page, ctx, errors } = await openAdmin(browser, DESK, w);
  await page.goto(`${BASE}/admin/`);
  const prev = page.getByRole('region', { name: 'Votre boutique' });
  const frame = prev.locator('iframe');
  await frame.waitFor();
  assert.equal(await frame.getAttribute('src'), 'https://jehre.com/connect/depart/');
  const site = prev.frameLocator('iframe');
  await site.locator('a.logo', { hasText: 'Kady Beauté' }).waitFor({ timeout: 30000 });
  await site.locator('.grid [data-jeere-name]', { hasText: 'Sérum éclat' }).first().waitFor();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}depart-tableau-de-bord.png` });
  await page.goto(`${BASE}/admin/modeles/`);
  await page.getByText('Modèle DÉPART', { exact: true }).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Modifier mon site' }).first().getAttribute('href'), `/admin/editeur/?b=${STORE_ID}`);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('Plus tard, un vrai modèle (SÈVE, acheté) : « Utiliser » le met sur sa boutique, ses textes de DÉPART sont gardés et reviennent quand elle revient sur DÉPART', async () => {
  const mine = { t: { '/|t|0': 'Mes produits faits main.' } };
  const w = world('depart', { models: [{ model: 'seve', install: false, store_id: null }, { model: 'depart', install: false, store_id: STORE_ID }] });
  w.stores[0].fiche.store.site = mine;
  const { page, ctx, errors } = await openAdmin(browser, DESK, w);
  await page.goto(`${BASE}/admin/modeles/`);
  const other = page.getByRole('region', { name: 'Vos autres modèles' });
  await other.locator('li', { hasText: 'SÈVE' }).getByRole('button', { name: 'Utiliser' }).click();
  await page.getByText('Votre boutique utilise maintenant le modèle SÈVE.').waitFor();
  let st = writes(w).at(-1).body.fiche.store;
  assert.equal(st.model, 'seve'); assert.equal(st.site, undefined); assert.deepEqual(st.siteBy, { depart: mine });
  await page.goto(`${BASE}/admin/modeles/`);
  await page.getByRole('region', { name: 'Vos autres modèles' }).locator('li', { hasText: 'DÉPART' }).getByRole('button', { name: 'Utiliser' }).click();
  await page.getByText('Votre boutique utilise maintenant le modèle DÉPART.').waitFor();
  st = writes(w).at(-1).body.fiche.store;
  assert.equal(st.model, 'depart'); assert.deepEqual(st.site, mine); assert.equal(st.siteBy, undefined);
  assert.deepEqual(paid(w), [], 'a model she owns: no payment');
  assert.deepEqual(errors, []); await ctx.close();
});

/* ------------------------------------------------------------------ her public site on DÉPART */

const LOGO = 'https://photos.depart.test/logo.png';
const shopFiche = (over = {}) => ({
  version: 3,
  store: { name: 'Kady Beauté', city: 'Bouaké', whatsapp: '+2250707123456', model: 'depart', logo: LOGO, site: { b: { btnBg: '#750E41', btnText: '#FFFFFF' } }, ...over },
  payments: { wave: true, orange: true, cod: true },
  sections: [{ id: 's7', type: 'delivery', enabled: true, settings: { title: 'Livraison', text: '', zones: [{ name: 'Cocody', fee: 1500 }, { name: 'Abobo', fee: 2500 }] } }],
  products: PRODUCTS.map((p) => ({ ...p })),
});
// kady: DÉPART bought and chosen; awa: she bought SÈVE, then DÉPART, and chose DÉPART
const SITES = { kady: shopFiche(), awa: shopFiche({ name: 'Awa Maison' }) };
const BOUGHT = { kady: ['depart'], awa: ['depart', 'seve'] };
// public.store_model: the model of her fiche if she bought it, else the latest she bought
const storeModel = (slug) => { const l = BOUGHT[slug] ?? []; return l.includes(SITES[slug]?.store.model) ? SITES[slug].store.model : l[0] ?? null; };
const srow = (slug) => ({ id: 'id-' + slug, slug, fiche: SITES[slug], show_badge: true, published: true, published_at: '2026-11-01T10:00:00Z', custom_domain: null, domain_status: 'none', updated_at: '2026-11-01T10:00:00Z' });
const sb = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const url = new URL(req.url, 'http://x');
    const b = (() => { try { return JSON.parse(body || '{}'); } catch { return {}; } })();
    const send = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
    // DÉPART's pages, as jehre.com/connect/depart/ serves them
    if (url.pathname.startsWith('/connect/')) { const f = connectFile(url.pathname); res.writeHead(f.status, { 'content-type': f.contentType ?? 'text/plain' }); return res.end(f.body); }
    if (url.pathname === '/rest/v1/stores') { const slug = (url.searchParams.get('slug') || '').replace(/^eq\./, ''); return send(200, SITES[slug] ? [srow(slug)] : []); }
    if (url.pathname === '/rest/v1/rpc/studio_published') return send(200, false);
    if (url.pathname === '/rest/v1/rpc/store_model') return send(200, storeModel(b.p_slug));
    if (url.pathname.startsWith('/rest/v1/rpc/')) return send(200, null);
    send(404, {});
  });
});
await new Promise((r) => sb.listen(SB_PORT, r));
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], { cwd: APP, env: { ...process.env, JEERE_SB_URL: `http://127.0.0.1:${SB_PORT}`, JEERE_DEPART_URL: `http://127.0.0.1:${SB_PORT}/connect/depart/` }, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('the app did not start (run npm run build first)')), 30000);
  app.stdout.on('data', (d) => { if (/Ready|started/i.test(String(d))) { clearTimeout(t); resolve(); } });
  app.on('exit', (c) => reject(new Error('the app stopped: ' + c)));
});

async function openShop(viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, isMobile: viewport.width < 600, hasTouch: viewport.width < 600 });
  const page = await ctx.newPage();
  const errors = [], asked = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await ctx.route('https://jehre.com/connect/**', (route) => route.fulfill(connectFile(new URL(route.request().url()).pathname)));
  await ctx.route('https://jehre.com/api/**', (route) => route.fulfill({ status: 204, body: '' }));
  await ctx.route('https://jehre.com/b/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Panier Jehre</title><h1>Panier Jehre</h1>' }));
  await ctx.route('https://photos.depart.test/**', (route) => { const f = new URL(route.request().url()).pathname.slice(1); return route.fulfill(/^[0-9]\.svg$/.test(f) ? local(CONNECT_DIR + 'essai/' + f) : { status: 200, contentType: 'image/png', body: PNG }); });
  await ctx.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', (route) => {
    const u = new URL(route.request().url()); asked.push(route.request().method() + ' ' + u.pathname);
    // her published store, as Supabase gives it to the order page (jeere-commande.js)
    const slug = (u.searchParams.get('slug') || '').replace(/^eq\./, '');
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(u.pathname === '/rest/v1/stores' && SITES[slug] ? [srow(slug)] : []) });
  });
  await ctx.route(/^https:\/\/[a-z0-9-]+\.store\.jehre\.com\//, async (route) => {
    const u = new URL(route.request().url());
    const r = await fetch(`${SHOP_BASE}/vitrine${u.pathname}${u.search ? u.search + '&' : '?'}hote=${u.hostname}`, { redirect: 'manual' });
    if (r.status >= 300 && r.status < 400) return route.fulfill({ status: r.status, headers: { location: new URL(r.headers.get('location'), u).href } });
    route.fulfill({ status: r.status, contentType: r.headers.get('content-type') || 'text/html', body: await r.text() });
  });
  return { ctx, page, errors, asked };
}
const settle = async (page) => { await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(700); };
// what must never be on her store: DÉPART's name, its sample products and texts, words of a demo
const SAMPLE = /DÉPART|Départ|Produit \d|10 000 FCFA|écrite par la boutique dans Jehre|fictif|démo|démonstration|exemple/;

await test('Son site sur DÉPART (iPhone 14) : son nom, son logo, sa couleur de boutons, ses produits ; catalogue, produit, panier, commande, mentions légales sans texte d’exemple', async () => {
  const { ctx, page, errors } = await openShop(PHONE);
  await page.goto('https://kady.store.jehre.com/');
  await settle(page);
  assert.match(await page.title(), /Kady Beauté/);
  // DÉPART's own style sheet, from jehre.com (its grid of cards)
  assert.equal(await page.locator('.grid').first().evaluate((g) => getComputedStyle(g).display), 'grid');
  assert.doesNotMatch(await page.title(), /DÉPART/);
  // her logo in DÉPART's logo place, her name in the footer
  await page.locator('header [data-jeere-logo-img] img').first().waitFor();
  assert.equal(await page.locator('header [data-jeere-logo-img] img').first().getAttribute('src'), LOGO);
  assert.match(sp(await page.locator('footer').innerText()), /Kady Beauté/);
  // her products in the cards; the cards she has no product for are not shown
  const cards = page.locator('.grid [data-jeere-product]:visible');
  assert.deepEqual(await cards.locator('[data-jeere-name]').allInnerTexts(), ['Sérum éclat', 'Savon noir', 'Bougie vanille']);
  assert.match(sp(await cards.first().locator('[data-jeere-price]').innerText()), /12 000 FCFA/);
  // her colour on the buttons (Branding)
  assert.equal(await page.locator('.hero .btn').evaluate((b) => getComputedStyle(b).backgroundColor), 'rgb(117, 14, 65)');
  assert.doesNotMatch(sp(await page.locator('body').innerText()), SAMPLE);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false);
  await page.screenshot({ path: `${SHOTS}depart-site-accueil-iphone-14.png` });
  await page.screenshot({ path: `${SHOTS}depart-site-accueil-iphone-14-entier.png`, fullPage: true });
  // the catalogue: her products, her categories
  await page.goto('https://kady.store.jehre.com/catalogue/');
  await settle(page);
  assert.deepEqual(await page.locator('[data-catalog] [data-jeere-product]:visible [data-jeere-name]').allInnerTexts(), ['Sérum éclat', 'Savon noir', 'Bougie vanille']);
  assert.doesNotMatch(sp(await page.locator('body').innerText()), SAMPLE);
  await page.screenshot({ path: `${SHOTS}depart-site-catalogue-iphone-14.png`, fullPage: true });
  // the product page of the card clicked
  await page.locator('[data-catalog] [data-jeere-product="p3"] a').first().click();
  await page.waitForURL(/\/produit\/\?p=p3$/);
  await settle(page);
  assert.equal(await page.locator('main h1').innerText(), 'Bougie vanille');
  assert.match(sp(await page.locator('main').innerText()), /8 000 FCFA.*Cire de soja\./);
  assert.doesNotMatch(sp(await page.locator('body').innerText()), SAMPLE);
  await page.screenshot({ path: `${SHOTS}depart-site-produit-iphone-14.png`, fullPage: true });
  // a product without a description: no sample text in its place
  await page.goto('https://kady.store.jehre.com/produit/?p=p2');
  await settle(page);
  assert.equal(await page.locator('main h1').innerText(), 'Savon noir');
  assert.doesNotMatch(sp(await page.locator('body').innerText()), SAMPLE);
  // the cart: her product, her checkout on Jehre
  await page.locator('main [data-jeere-add]').click();
  await page.waitForTimeout(300);
  const cart = await page.evaluate(() => window.JeereConnect.cart());
  assert.equal(cart.count, 1); assert.equal(cart.lines[0].name, 'Savon noir'); assert.match(cart.url, /^https:\/\/jehre\.com\/b\/kady\//);
  await page.goto('https://kady.store.jehre.com/commande/');
  await settle(page);
  assert.match(sp(await page.locator('.recap').innerText()), /Savon noir.*3 500 FCFA/);
  assert.equal(await page.locator('[data-communes] option', { hasText: 'Cocody' }).count(), 1);
  assert.doesNotMatch(sp(await page.locator('body').innerText()), SAMPLE);
  await page.screenshot({ path: `${SHOTS}depart-site-commande-iphone-14.png`, fullPage: true });
  await page.goto('https://kady.store.jehre.com/mentions-legales/');
  await settle(page);
  assert.doesNotMatch(sp(await page.locator('body').innerText()), SAMPLE);
  assert.doesNotMatch(sp(await page.locator('body').innerText()), /ivoirien|\[[^\]]*\]/);
  await page.screenshot({ path: `${SHOTS}depart-site-mentions-iphone-14.png`, fullPage: true });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('Son site : elle a SÈVE et DÉPART, DÉPART choisi montre DÉPART ; SÈVE choisi montre SÈVE', async () => {
  const { ctx, page, errors } = await openShop(DESK);
  await page.goto('https://awa.store.jehre.com/');
  await settle(page);
  assert.equal(await page.locator('.hero h1').count(), 1, 'DÉPART’s page');
  assert.match(await page.title(), /Awa Maison/);
  await page.screenshot({ path: `${SHOTS}depart-site-accueil-ordinateur.png` });
  // the same store with SÈVE chosen: the server serves SÈVE, never DÉPART
  const r = await fetch(`${SHOP_BASE}/vitrine/?hote=awa.store.jehre.com`, { redirect: 'manual' });
  assert.equal(r.status, 200);
  SITES.awa.store.model = 'seve';
  const r2 = await (await fetch(`${SHOP_BASE}/vitrine/?hote=awa.store.jehre.com`, { redirect: 'manual' })).text();
  assert.doesNotMatch(r2, /connect\/depart\//);
  assert.deepEqual(errors, []); await ctx.close();
});

await browser.close();
app.kill();
sb.close();
const failed = results.filter((r) => r[0] === 'FAIL');
console.log(`\n${results.length - failed.length}/${results.length} ok`);
process.exit(failed.length ? 1 : 0);
