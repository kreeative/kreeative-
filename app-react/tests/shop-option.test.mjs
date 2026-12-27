// The option « Vendre aussi des produits » of the booking models (REGARD, VERNIE, MINUIT), from end to end, in a real
// browser: the Modèles page (on her own and with the team's installation), the signed installation form, the payment
// asked of `billing`, the Produits page before and after the option (and back from the card payment), the editor's
// « Grille de produits », then her public site with her products, the cart and the order.
//   BASE=http://localhost:3200 node tests/shop-option.test.mjs      (npm run build, and the app started on BASE)
// The dashboard part runs against BASE with Supabase answered here. The public part starts the built app itself
// (port 3193) with JEERE_SB_URL pointing at a stand-in Supabase served here (port 3194). The model's pages are read on
// kreeative.xyz, as the live site does. Nothing real is read or written: no payment, no order, no e-mail.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://localhost:3100';
const APP = new URL('..', import.meta.url).pathname;
const SHOTS = process.env.SHOTS_DIR ?? new URL('./shots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const CONNECT = readFileSync(new URL('../../concepts/jeere/connect/jeere-connect.js', import.meta.url), 'utf8');
const PORT = 3193, SB_PORT = 3194;
const SHOP_BASE = `http://localhost:${PORT}`;
const PHONE = { width: 390, height: 844 }, DESK = { width: 1440, height: 900 };
const sp = (s) => String(s ?? '').replace(/\s/g, ' ');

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
const PRODUCTS = [
  { id: 'p1', name: 'Sérum cils', price: 12000, category: 'Soins', description: 'Flacon de 5 ml.', image: null },
  { id: 'p2', name: 'Kit faux cils', price: 6500, category: 'Cils', description: '', image: null },
];
const world = (model, over = {}) => ({
  calls: [], installs: [], models: [{ model, install: false, store_id: null }],
  profile: { id: USER.id, first_name: 'Kady', phone: '+2250707123456', store_name: 'Kady Beauté', plan: 'gratuit', studio: null, created_at: '2026-11-01T10:00:00Z' },
  stores: [{ id: STORE_ID, slug: 'kady-beaute', published: true, published_at: '2026-11-02T10:00:00Z', custom_domain: null, domain_status: 'none', plan: 'essentiel', updated_at: '2026-11-22T10:00:00.000Z', owner: USER.id,
    fiche: { version: 3, store: { name: 'Kady Beauté', city: 'Abidjan', whatsapp: '+2250707123456', model }, products: PRODUCTS.map((p) => ({ ...p })) } }],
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
  await ctx.route('**/connect/jeere-connect.js', (route) => route.fulfill({ status: 200, contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' }, body: CONNECT }));
  await ctx.route('**/connect/jeere-booking.js', (route) => route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  // the card payment: never opened (Stripe's page is recorded, not loaded)
  await ctx.route('https://checkout.stripe.com/**', (route) => { w.stripe = route.request().url(); return route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Stripe (simulé)</h1>' }); });
  await page.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', async (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method(), p = url.pathname;
    if (method === 'OPTIONS') return json(route, 204);
    const body = (() => { try { return JSON.parse(req.postData() ?? '{}'); } catch { return {}; } })();
    w.calls.push({ method, path: p, query: url.search, body });
    if (p === '/auth/v1/user') return json(route, 200, USER);
    if (p === '/rest/v1/profiles') return method === 'GET' ? json(route, 200, (req.headers().accept ?? '').includes('vnd.pgrst.object') ? w.profile : [w.profile]) : json(route, 204);
    if (p === '/rest/v1/rpc/my_models') { if (w.modelsLate > 0) { w.modelsLate--; return json(route, 200, w.models.filter((x) => x.model !== 'option-produits')); } return json(route, 200, w.models); }
    if (p === '/rest/v1/rpc/my_stores') return json(route, 200, w.role && w.role !== 'owner' ? [] : w.stores.map((x) => ({ id: x.id, slug: x.slug })));
    if (p === '/rest/v1/store_members') return json(route, 200, w.role && w.role !== 'owner' ? w.stores.map((x) => ({ store_id: x.id, role: w.role })) : []);
    if (p === '/rest/v1/rpc/my_referral_code') return json(route, 200, 'kady-beaute');
    if (p === '/rest/v1/install_requests') { if (method === 'POST') { const row = { ...body, id: 'cccccccc-0000-4000-8000-00000000000' + (w.installs.length + 1) }; w.installs.push(row); return json(route, 201, [{ id: row.id }]); } return json(route, 200, w.installs); }
    if (p === '/functions/v1/billing') {
      if (body.action === 'sync') return json(route, 200, { ok: true, applied: 0 });
      // the server's rules, as `billing` applies them: the option for a booking model only, never twice for a store
      const RDV = ['regard', 'vernie', 'minuit'];
      const has = w.models.some((x) => x.model === 'option-produits' && (x.store_id === body.storeId || x.store_id === null));
      if (body.action === 'shop_option') {
        if (!RDV.includes(w.stores[0].fiche.store.model)) return json(route, 400, { ok: false, message: 'Cette option est pour les sites de réservation.' });
        if (has) return json(route, 409, { ok: false, message: 'Cette boutique vend déjà des produits.' });
        // the option bought later: 35 000 F / 83,99 $ CA (with the model it stays 25 000 F / 59,99 $ CA); only the owner
        if (w.role && w.role !== 'owner') return json(route, 400, { ok: false, message: 'Cette boutique n’est pas à vous.' });
        w.optionPrice = body.currency === 'cad' ? 8399 : 35000;
        return json(route, 200, { ok: true, url: 'https://checkout.stripe.com/c/pay/option', price: w.optionPrice, currency: body.currency === 'cad' ? 'cad' : 'xof' });
      }
      if (body.action === 'model') return json(route, 200, { ok: true, url: 'https://checkout.stripe.com/c/pay/modele', price: 0 });
      return json(route, 400, { ok: false });
    }
    if (p === '/rest/v1/stores') {
      if (method === 'GET') return json(route, 200, /id=in\./.test(url.search) ? w.stores : []);
      if (method === 'PATCH') { const s = w.stores[0]; Object.assign(s, body, { updated_at: new Date().toISOString() }); return json(route, 200, [s]); }
    }
    if (method === 'HEAD') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*', 'content-range': '*/0' }, body: '' });
    if (p.startsWith('/rest/v1/rpc/')) return json(route, 200, null);
    if (p.startsWith('/rest/v1/')) return json(route, 200, []);
    if (p === '/functions/v1/bookings') return json(route, 200, { ok: false });
    return json(route, 200, { ok: false });
  });
  return { ctx, page, errors };
}
const billing = (w, action) => w.calls.filter((c) => c.path === '/functions/v1/billing' && c.body.action === action);

/** the Modèles page, the sheet of one model open (?choisir=<slug>, as the site's links do) */
async function openModel(page, slug) {
  await page.goto(`${BASE}/admin/modeles/?choisir=${slug}`);
  await page.getByRole('heading', { name: 'Comment voulez-vous l’installer ?' }).waitFor();
  return page.getByRole('dialog');
}

const browser = await chromium.launch();

for (const [vp, tag] of [[PHONE, 'telephone'], [DESK, 'ordinateur']]) {
  await test(`Modèles (${tag}) : REGARD seule, la case « Vendre aussi des produits » et le total 50 000 → 75 000 F ; le paiement demande l’option`, async () => {
    const w = world('regard', { models: [] }); delete w.stores[0].fiche.store.model;
    const { page, ctx, errors } = await openAdmin(browser, vp, w);
    const sheet = await openModel(page, 'regard');
    const box = sheet.getByRole('checkbox', { name: /Vendre aussi des produits.*\+25.000.FCFA/ });
    await box.waitFor();
    assert.match(sp(await sheet.textContent()), /Total : 50 000 FCFA\./);
    // taken now 25 000 F; a short grey line says it costs more later
    const later = sheet.getByText('35 000 FCFA plus tard.', { exact: true });
    assert.equal(await later.count(), 1);
    assert.equal(await later.evaluate((n) => n.tagName), 'SMALL');
    await box.check();
    assert.match(sp(await sheet.textContent()), /Total : 75 000 FCFA\./);
    await box.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}modeles-seule-option-${tag}.png` });
    await sheet.getByRole('button', { name: 'Payer par carte' }).click();
    await page.waitForURL(/checkout\.stripe\.com/);
    const call = billing(w, 'model')[0];
    assert.equal(call.body.model, 'regard'); assert.equal(call.body.shop, true); assert.equal(call.body.install, false); assert.equal(call.body.storeId, STORE_ID);
    assert.deepEqual(errors, []); await ctx.close();
  });

  await test(`Modèles (${tag}) : REGARD avec l’installation, la case est là aussi ; total « à partir de » 150 000 → 175 000 F ; le formulaire signé compte l’option`, async () => {
    const w = world('regard', { models: [] }); delete w.stores[0].fiche.store.model;
    const { page, ctx, errors } = await openAdmin(browser, vp, w);
    const sheet = await openModel(page, 'regard');
    await sheet.getByRole('radio', { name: /Jehre installe tout pour moi/ }).check();
    const box = sheet.getByRole('checkbox', { name: /Vendre aussi des produits/ });
    await box.waitFor();
    assert.match(sp(await sheet.textContent()), /Total : à partir de 150 000 FCFA\./);
    await box.check();
    assert.match(sp(await sheet.textContent()), /Total : à partir de 175 000 FCFA\./);
    await box.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}modeles-installation-option-${tag}.png` });
    assert.equal(await sheet.getByText('35 000 FCFA plus tard.', { exact: true }).count(), 1);
    await sheet.getByRole('button', { name: 'Remplir le formulaire' }).click();
    await page.waitForURL(/\/admin\/modeles\/installation\/\?m=regard&produits=1$/);
    await page.getByRole('heading', { name: 'Formulaire d’installation' }).waitFor();
    // the form: the option ticked, its line, the total; the text she signs says it
    assert.equal(await page.getByRole('checkbox', { name: /Vendre aussi des produits/ }).isChecked(), true);
    assert.equal(await page.getByText('35 000 FCFA plus tard.', { exact: true }).count(), 1);
    const total = page.getByRole('region', { name: 'Signature' });
    assert.match(sp(await total.textContent()), /Option vente de produits25 000 FCFA/);
    assert.match(sp(await total.textContent()), /Total, payé une seule fois175 000 FCFA/);
    const terms = page.getByLabel('Formulaire à lire');
    assert.match(sp(await terms.textContent()), /Option vente de produits : 25 000 FCFA\. Total payé une seule fois : 175 000 FCFA\./);
    await page.getByLabel('Ce que vous vendez').fill('Extensions de cils et sourcils');
    await terms.evaluate((n) => { n.scrollTop = n.scrollHeight; });
    await page.getByRole('checkbox', { name: /J’ai lu ce formulaire/ }).check();
    await page.getByLabel('Votre nom légal').fill('Kady Traoré');
    const pad = page.locator('canvas').first();
    await pad.scrollIntoViewIfNeeded();
    const bb = await pad.boundingBox();
    await page.mouse.move(bb.x + 20, bb.y + 20); await page.mouse.down(); await page.mouse.move(bb.x + 120, bb.y + 50, { steps: 6 }); await page.mouse.move(bb.x + 200, bb.y + 30, { steps: 6 }); await page.mouse.up();
    await page.screenshot({ path: `${SHOTS}installation-formulaire-option-${tag}.png`, fullPage: true });
    const pay = page.getByRole('button', { name: /^Signer et payer 175.000.FCFA$/ });
    await pay.click();
    await page.waitForURL(/checkout\.stripe\.com/);
    const row = w.installs[0];
    assert.equal(row.terms_version, 'installation-2026-12-06');
    assert.match(sp(row.terms_text), /Option vente de produits : 25 000 FCFA/);
    const call = billing(w, 'model')[0];
    assert.equal(call.body.shop, true); assert.equal(call.body.install, true); assert.equal(call.body.installRequestId, row.id);
    assert.deepEqual(errors, []); await ctx.close();
  });
}

await test('Installation sans l’option : pas de ligne, total 150 000 F, le paiement ne demande pas l’option ; la décocher sur le formulaire la retire', async () => {
  const w = world('vernie', { models: [] }); delete w.stores[0].fiche.store.model;
  const { page, ctx, errors } = await openAdmin(browser, DESK, w);
  await page.goto(`${BASE}/admin/modeles/installation/?m=vernie&produits=1`);
  const box = page.getByRole('checkbox', { name: /Vendre aussi des produits/ });
  await box.waitFor();
  await box.uncheck();
  const total = page.getByRole('region', { name: 'Signature' });
  assert.doesNotMatch(sp(await total.textContent()), /Option vente de produits/);
  assert.match(sp(await total.textContent()), /Total, payé une seule fois150 000 FCFA/);
  assert.doesNotMatch(sp(await page.getByLabel('Formulaire à lire').textContent()), /Option vente/);
  await page.getByLabel('Ce que vous vendez').fill('Ongles');
  await page.getByLabel('Formulaire à lire').evaluate((n) => { n.scrollTop = n.scrollHeight; });
  await page.getByRole('checkbox', { name: /J’ai lu ce formulaire/ }).check();
  await page.getByLabel('Votre nom légal').fill('Kady Traoré');
  const pad = page.locator('canvas').first(); await pad.scrollIntoViewIfNeeded(); const bb = await pad.boundingBox();
  await page.mouse.move(bb.x + 20, bb.y + 20); await page.mouse.down(); await page.mouse.move(bb.x + 160, bb.y + 40, { steps: 8 }); await page.mouse.up();
  await page.getByRole('button', { name: /^Signer et payer 150.000.FCFA$/ }).click();
  await page.waitForURL(/checkout\.stripe\.com/);
  assert.equal(billing(w, 'model')[0].body.shop, false);
  assert.doesNotMatch(w.installs[0].terms_text, /Option vente/);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('Hors zone franc CFA : 119,99 $ + 59,99 $ = 179,98 $ CA (seule) ; à partir de 369,98 $ → 429,97 $ CA (installation)', async () => {
  const w = world('minuit', { models: [], zone: { pay: 'cad', show: 'CAD', rate: 1 } }); delete w.stores[0].fiche.store.model;
  const { page, ctx, errors } = await openAdmin(browser, DESK, w);
  const sheet = await openModel(page, 'minuit');
  const box = sheet.getByRole('checkbox', { name: /Vendre aussi des produits.*\+59,99.\$.CA/ });
  await box.check();
  assert.match(sp(await sheet.textContent()), /Total : 179,98 \$ CA\./);
  assert.match(sp(await sheet.textContent()), /83,99 \$ CA plus tard\./);
  await sheet.getByRole('radio', { name: /Jehre installe tout pour moi/ }).check();
  assert.match(sp(await sheet.textContent()), /Total : à partir de 429,97 \$ CA\./);
  await box.uncheck();
  assert.match(sp(await sheet.textContent()), /Total : à partir de 369,98 \$ CA\./);
  assert.deepEqual(errors, []); await ctx.close();
});

/** the card's place and the rainbow around the chosen choices, read in the page */
const looks = (page) => page.evaluate(() => {
  const d = document.querySelector('[role="dialog"]'), r = d.getBoundingClientRect();
  const edge = (n) => { const c = n.closest('label'), cs = getComputedStyle(c); return { rainbow: /gradient/.test(cs.backgroundImage) && cs.borderTopColor === 'rgba(0, 0, 0, 0)', border: cs.borderTopColor }; };
  const radios = [...d.querySelectorAll('input[type="radio"]')].map((i) => ({ on: i.checked, ...edge(i) }));
  const shop = d.querySelector('input[type="checkbox"]');
  return { left: r.left, right: window.innerWidth - r.right, top: r.top, bottom: window.innerHeight - r.bottom, width: r.width, vw: window.innerWidth,
    scroll: d.scrollHeight > d.clientHeight, bar: d.offsetWidth - d.clientWidth, radios, shop: shop ? { on: shop.checked, ...edge(shop) } : null,
    wide: [...d.querySelectorAll('*')].filter((n) => n.getBoundingClientRect().right > window.innerWidth + 1 || n.getBoundingClientRect().left < -1).map((n) => n.className || n.tagName).slice(0, 4),
    doc: document.documentElement.scrollWidth - window.innerWidth };
});

for (const [vp, tag] of [[{ width: 360, height: 760 }, '360'], [PHONE, 'iphone14'], [DESK, '1440']]) {
  await test(`Fenêtre d’achat (${tag}) : une carte flottante centrée (ni sur le côté, ni « Ouvrir en grand ») ; le choix entouré d’arc-en-ciel ; « Vendre aussi des produits » en carte, cochable ; rien ne déborde ; Échap ferme`, async () => {
    const w = world('minuit', { models: [] }); delete w.stores[0].fiche.store.model;
    const { page, ctx, errors } = await openAdmin(browser, vp, w);
    const sheet = await openModel(page, 'minuit');
    await page.waitForTimeout(500);
    assert.equal(await page.getByRole('button', { name: 'Ouvrir en grand' }).count(), 0);
    let l = await looks(page);
    // centred, floating: the same room on the left and on the right, never stuck to an edge
    assert.ok(Math.abs(l.left - l.right) <= 2, `centrée (${l.left} / ${l.right})`);
    if (vp.width > 820) { assert.ok(l.width <= 561 && l.width >= 520, `≈ 560 px (${l.width})`); assert.ok(l.top >= 20 && l.bottom >= 20, `flottante (${l.top} / ${l.bottom})`); }
    else { assert.ok(l.left >= 15.5 && l.left <= 16.5, `16 px des bords (${l.left})`); assert.ok(l.bottom >= 15.5 && l.top >= 15.5, `pas collée en bas (${l.top} / ${l.bottom})`); }
    assert.equal(l.bar, 0, 'aucune barre de défilement');
    // the chosen way in rainbow, the others a thin grey edge
    assert.deepEqual(l.radios.map((x) => x.on), [true, false, false]);
    assert.deepEqual(l.radios.map((x) => x.rainbow), [true, false, false], JSON.stringify(l.radios));
    // « Vendre aussi des produits »: a card of its own, ticked by a tap anywhere on it, then in rainbow
    const card = sheet.locator('label', { has: page.getByRole('checkbox', { name: /Vendre aussi des produits/ }) });
    assert.match(sp(await card.innerText()), /Vendre aussi des produits\s*Panier et paiement sur votre site · \+25 000 FCFA\s*35 000 FCFA plus tard\./);
    assert.equal(l.shop.rainbow, false);
    await card.getByText('Panier et paiement sur votre site', { exact: false }).click();
    await page.waitForTimeout(350);
    l = await looks(page);
    assert.equal(l.shop.on, true); assert.equal(l.shop.rainbow, true);
    assert.match(sp(await sheet.textContent()), /Total : 75 000 FCFA\./);
    await sheet.getByText('Jehre installe tout pour moi').click(); await page.waitForTimeout(350);
    l = await looks(page);
    assert.deepEqual(l.radios.map((x) => x.rainbow), [false, true, false]);
    await sheet.getByText('Je remplis moi-même').click(); await page.waitForTimeout(350);
    l = await looks(page);
    assert.deepEqual(l.wide, [], `déborde : ${l.wide.join(', ')}`); assert.ok(l.doc <= 0);
    await sheet.evaluate((n) => { n.scrollTop = 0; }); await page.waitForTimeout(200);
    await page.screenshot({ path: `${SHOTS}achat-minuit-${tag}.png` });
    if (l.scroll) { await sheet.evaluate((n) => { n.scrollTop = n.scrollHeight; }); await page.waitForTimeout(200); await page.screenshot({ path: `${SHOTS}achat-minuit-${tag}-bas.png` }); }
    // the keyboard stays in the card
    for (let i = 0; i < 14; i++) await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')), true, 'le focus reste dans la fenêtre');
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    assert.deepEqual(errors, []); await ctx.close();
  });
}

await test('Fenêtre d’achat : un clic à côté et la croix la ferment', async () => {
  const w = world('minuit', { models: [] }); delete w.stores[0].fiche.store.model;
  const { page, ctx, errors } = await openAdmin(browser, DESK, w);
  await openModel(page, 'minuit');
  await page.mouse.click(30, 450);
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  const sheet = await openModel(page, 'minuit');
  await sheet.getByRole('button', { name: 'Fermer' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('Formulaire d’installation : « Vendre aussi des produits » en carte, entourée d’arc-en-ciel cochée, grise décochée ; rien ne déborde', async () => {
  for (const [vp, tag] of [[{ width: 360, height: 760 }, '360'], [PHONE, 'iphone14'], [DESK, '1440']]) {
    const w = world('minuit', { models: [] }); delete w.stores[0].fiche.store.model;
    const { page, ctx, errors } = await openAdmin(browser, vp, w);
    await page.goto(`${BASE}/admin/modeles/installation/?m=minuit&produits=1`);
    const box = page.getByRole('checkbox', { name: /Vendre aussi des produits/ });
    await box.waitFor();
    const edge = () => box.evaluate((i) => { const cs = getComputedStyle(i.closest('label')); return /gradient/.test(cs.backgroundImage) && cs.borderTopColor === 'rgba(0, 0, 0, 0)'; });
    assert.equal(await box.isChecked(), true); assert.equal(await edge(), true);
    assert.match(sp(await page.locator('label', { has: box }).innerText()), /Vendre aussi des produits\s*Panier et paiement sur votre site · \+25 000 FCFA\s*35 000 FCFA plus tard\./);
    const o = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth - window.innerWidth, wide: [...document.querySelectorAll('main *')].filter((n) => n.getBoundingClientRect().right > window.innerWidth + 1).map((n) => n.className || n.tagName).slice(0, 4) }));
    assert.ok(o.doc <= 0 && !o.wide.length, JSON.stringify(o));
    await box.scrollIntoViewIfNeeded(); await page.evaluate(() => window.scrollBy(0, -120)); await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}installation-vendre-aussi-${tag}.png` });
    await box.uncheck(); await page.waitForTimeout(300);
    assert.equal(await edge(), false);
    assert.deepEqual(errors, []); await ctx.close();
  }
});

await test('Un modèle boutique (SÈVE) et le site sur mesure : jamais la case', async () => {
  const w = world('seve', { models: [] }); delete w.stores[0].fiche.store.model;
  const { page, ctx, errors } = await openAdmin(browser, DESK, w);
  const sheet = await openModel(page, 'seve');
  for (const way of [/Je remplis moi-même/, /Jehre installe tout pour moi/, /Un site 100 % sur mesure/]) {
    await sheet.getByRole('radio', { name: way }).check();
    assert.equal(await sheet.getByRole('checkbox', { name: /Vendre aussi des produits/ }).count(), 0);
  }
  await page.keyboard.press('Escape');
  const s2 = await openModel(page, 'regard');
  await s2.getByRole('radio', { name: /Un site 100 % sur mesure/ }).check();
  assert.equal(await s2.getByRole('checkbox', { name: /Vendre aussi des produits/ }).count(), 0);
  assert.deepEqual(errors, []); await ctx.close();
});

for (const [vp, tag] of [[PHONE, 'telephone'], [DESK, 'ordinateur']]) {
  await test(`Produits (${tag}) : sans l’option, la propriétaire voit l’offre à 35 000 F (prix « plus tard ») ; paiement annulé ; retour payé (l’option arrive un peu après) ; puis ses produits`, async () => {
    const w = world('regard');
    w.models[0].store_id = STORE_ID;
    const { page, ctx, errors } = await openAdmin(browser, vp, w);
    await page.goto(`${BASE}/admin/produits/`);
    await page.getByText('Vendre aussi des produits', { exact: true }).waitFor();
    const buy = page.getByRole('button', { name: /^Activer pour 35.000.FCFA$/ });
    await buy.waitFor();
    assert.match(sp(await page.locator('main').textContent()), /C’est une option à 35 000 FCFA, payée une seule fois\./);
    assert.doesNotMatch(sp(await page.locator('main').textContent()), /25 000/);
    await page.screenshot({ path: `${SHOTS}produits-sans-option-${tag}.png` });
    await buy.click();
    await page.waitForURL(/checkout\.stripe\.com/);
    const call = billing(w, 'shop_option')[0];
    assert.equal(call.body.storeId, STORE_ID); assert.match(call.body.returnUrl, /\/admin\/produits\/$/);
    assert.equal(call.body.currency, 'xof'); assert.equal(w.optionPrice, 35000);
    // back, the payment cancelled
    await page.goto(`${BASE}/admin/produits/?option=annule`);
    await page.getByText('Paiement annulé. Rien n’a été prélevé.').waitFor();
    await page.getByRole('button', { name: /^Activer pour/ }).waitFor();
    // back, paid: the webhook writes the option a moment later; the page waits for it, never offers to pay again
    w.models.push({ model: 'option-produits', store_id: STORE_ID }); w.modelsLate = 3;
    await page.goto(`${BASE}/admin/produits/?option=ok`);
    // « Paiement reçu » while the option is on its way, or her products at once if it is already there
    await page.getByText('Paiement reçu').or(page.getByText('Sérum cils').first()).first().waitFor();
    assert.equal(await page.getByRole('button', { name: /^Activer pour/ }).count(), 0);
    await page.getByText('Sérum cils').first().waitFor({ timeout: 15000 });
    await page.screenshot({ path: `${SHOTS}produits-avec-option-${tag}.png` });
    assert.deepEqual(errors, []); await ctx.close();
  });
}

await test('Produits hors zone franc CFA : « Activer pour 83,99 $ CA », le paiement demandé en dollars canadiens', async () => {
  const w = world('vernie', { zone: { pay: 'cad', show: 'CAD', rate: 1 } });
  w.models[0].store_id = STORE_ID;
  const { page, ctx, errors } = await openAdmin(browser, PHONE, w);
  await page.goto(`${BASE}/admin/produits/`);
  const buy = page.getByRole('button', { name: /^Activer pour 83,99.\$.CA$/ });
  await buy.waitFor();
  assert.match(sp(await page.locator('main').textContent()), /C’est une option à 83,99 \$ CA, payée une seule fois\./);
  await page.screenshot({ path: `${SHOTS}produits-sans-option-cad-telephone.png` });
  await buy.click();
  await page.waitForURL(/checkout\.stripe\.com/);
  assert.equal(billing(w, 'shop_option')[0].body.currency, 'cad'); assert.equal(w.optionPrice, 8399);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('Produits : une boutique partagée (agence, invitée) montre l’offre sans bouton : « Seule la propriétaire peut l’activer. »', async () => {
  for (const role of ['agency', 'editor']) {
    const w = world('regard', { role });
    w.models[0].store_id = STORE_ID;
    const { page, ctx, errors } = await openAdmin(browser, DESK, w);
    await page.goto(`${BASE}/admin/produits/`);
    await page.getByText('Seule la propriétaire peut l’activer.', { exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: /^Activer pour/ }).count(), 0, role);
    assert.equal(billing(w, 'shop_option').length, 0);
    if (role === 'agency') await page.screenshot({ path: `${SHOTS}produits-sans-option-agence-ordinateur.png` });
    assert.deepEqual(errors, []); await ctx.close();
  }
});

await test('Produits : l’option payée avec le modèle avant que la boutique existe (enregistrée sans boutique) ouvre bien ses produits', async () => {
  // as in the real base: her first model is paid a few seconds before her store is made (model_purchases.store_id null)
  const w = world('minuit', { models: [{ model: 'minuit', install: false, store_id: null }, { model: 'option-produits', install: false, store_id: null }] });
  const { page, ctx, errors } = await openAdmin(browser, DESK, w);
  await page.goto(`${BASE}/admin/produits/`);
  await page.getByText('Sérum cils').first().waitFor();
  assert.equal(await page.getByRole('button', { name: /^Activer pour/ }).count(), 0);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('Éditeur : la « Grille de produits » n’est proposée qu’avec l’option', async () => {
  for (const withOpt of [false, true]) {
    const w = world('regard');
    if (withOpt) w.models.push({ model: 'option-produits', store_id: STORE_ID });
    const { page, ctx, errors } = await openAdmin(browser, DESK, w);
    await page.goto(`${BASE}/admin/editeur/`);
    const left = page.getByRole('complementary', { name: 'Sections de la page' });
    await page.frameLocator('iframe[title="Votre site"]').locator('[data-jeere-pickable]').first().waitFor({ timeout: 60000 });
    await page.waitForTimeout(800);
    await left.getByRole('button', { name: 'Ajouter une section' }).click();
    const items = await page.getByRole('menu', { name: 'Type de section' }).getByRole('menuitem').allInnerTexts();
    assert.equal(items.includes('Grille de produits'), withOpt, JSON.stringify(items));
    if (withOpt) {
      await page.getByRole('menuitem', { name: 'Grille de produits' }).click();
      const site = page.frameLocator('iframe[title="Votre site"]');
      await site.locator('[data-jeere-added] button[data-jeere-add]').first().waitFor();
      assert.deepEqual(await site.locator('[data-jeere-added] button[data-jeere-add]').evaluateAll((l) => l.map((b) => b.getAttribute('data-jeere-add'))), ['p1', 'p2']);
      await page.screenshot({ path: `${SHOTS}editeur-grille-produits.png` });
    }
    assert.deepEqual(errors, []); await ctx.close();
  }
});

/* ------------------------------------------------------------------ her public site: the products, the cart, the order */

const site = (model, withProducts) => ({
  version: 3,
  store: { name: 'Kady Beauté', city: 'Abidjan', whatsapp: '', model, ...(withProducts ? { site: { a: { '/': [{ id: 'prod01', type: 'products', after: 1, title: 'La boutique' }] } } } : {}) },
  payments: { wave: true, orange: true, cod: true },
  sections: [{ id: 's7', type: 'delivery', enabled: true, settings: { title: 'Livraison', text: '', zones: [{ name: 'Cocody', fee: 1500 }, { name: 'Abobo', fee: 2500 }] } }],
  products: PRODUCTS.map((p) => ({ ...p })),
});
const SITES = {};
for (const m of ['regard', 'vernie', 'minuit']) { SITES['kady-' + m] = site(m, true); SITES['nue-' + m] = site(m, false); }
const srow = (slug) => ({ id: 'id-' + slug, slug, fiche: SITES[slug], show_badge: true, published: true, published_at: '2026-11-01T10:00:00Z', custom_domain: null, domain_status: 'none', updated_at: '2026-11-01T10:00:00Z' });
const sb = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const url = new URL(req.url, 'http://x');
    const b = (() => { try { return JSON.parse(body || '{}'); } catch { return {}; } })();
    const send = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
    if (url.pathname === '/rest/v1/stores') { const slug = (url.searchParams.get('slug') || '').replace(/^eq\./, ''); return send(200, SITES[slug] ? [srow(slug)] : []); }
    if (url.pathname === '/rest/v1/rpc/studio_published') return send(200, false);
    if (url.pathname === '/rest/v1/rpc/store_model') return send(200, SITES[b.p_slug] ? SITES[b.p_slug].store.model : null);
    if (url.pathname.startsWith('/rest/v1/rpc/')) return send(200, null);
    send(404, {});
  });
});
await new Promise((r) => sb.listen(SB_PORT, r));
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], { cwd: APP, env: { ...process.env, JEERE_SB_URL: `http://127.0.0.1:${SB_PORT}` }, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('the app did not start (run npm run build first)')), 30000);
  app.stdout.on('data', (d) => { if (/Ready|started/i.test(String(d))) { clearTimeout(t); resolve(); } });
  app.on('exit', (c) => reject(new Error('the app stopped: ' + c)));
});

async function openShop(viewport, w) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, isMobile: viewport.width < 600, hasTouch: viewport.width < 600 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  w.calls = [];
  const json = (route, status, data) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(data) });
  await ctx.route(/\/connect\/jeere-(connect|booking)\.js/, (route) => route.fulfill({ status: 200, contentType: 'application/javascript', body: /booking/.test(route.request().url()) ? '' : CONNECT }));
  await ctx.route('https://jehre.com/api/**', (route) => route.fulfill({ status: 204, body: '' }));
  await ctx.route('https://js.stripe.com/**', (route) => route.abort());
  await ctx.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return json(route, 204, {});
    const name = new URL(req.url()).pathname.split('/').pop();
    const body = (() => { try { return JSON.parse(req.postData() || '{}'); } catch { return {}; } })();
    w.calls.push({ name, body });
    if (name === 'orders') return json(route, 200, w.orders ? w.orders(body) : { ok: true });
    return json(route, 200, name === 'stores' ? [] : { ok: false });
  });
  // her address and Jehre's cart, answered by the app started here
  await ctx.route(/^https:\/\/[a-z0-9-]+\.store\.jehre\.com\//, async (route) => {
    const u = new URL(route.request().url());
    const r = await fetch(`${SHOP_BASE}/vitrine${u.pathname}?hote=${u.hostname}`, { redirect: 'manual' });
    if (r.status >= 300 && r.status < 400) return route.fulfill({ status: r.status, headers: { location: r.headers.get('location') } });
    route.fulfill({ status: r.status, contentType: r.headers.get('content-type') || 'text/html', body: await r.text() });
  });
  await ctx.route(/^https:\/\/jehre\.com\/(?!connect\/|api\/)/, async (route) => {
    const u = new URL(route.request().url());
    const r = await fetch(`${SHOP_BASE}${u.pathname}${u.search}`, { redirect: 'manual', headers: Object.fromEntries(Object.entries(route.request().headers()).filter(([k]) => !/^(host|connection|content-length|accept-encoding)$/i.test(k))) });
    if (r.status >= 300 && r.status < 400) return route.fulfill({ status: r.status, headers: { location: new URL(r.headers.get('location'), 'https://jehre.com').href } });
    route.fulfill({ status: r.status, headers: Object.fromEntries([...r.headers].filter(([k]) => !/^(content-encoding|content-length|transfer-encoding|connection)$/i.test(k))), body: Buffer.from(await r.arrayBuffer()) });
  });
  await ctx.addInitScript(() => { window.open = () => ({ close() {}, location: {}, opener: null }); });
  return { ctx, page, errors };
}

for (const m of ['regard', 'vernie', 'minuit']) {
  for (const [vp, tag] of [[PHONE, 'telephone'], [DESK, 'ordinateur']]) {
    await test(`${m.toUpperCase()} (${tag}) : ses produits sur son site, « Commander » ouvre le panier Jehre, puis la page commande ; la commande part par \`orders\``, async () => {
      const w = { orders: (b) => (b.action === 'place' ? { ok: true, number: 12, total: 13500, currency: 'XOF', orderId: 'o12' } : { ok: true }) };
      const { ctx, page, errors } = await openShop(vp, w);
      await page.goto(`https://kady-${m}.store.jehre.com/`);
      await page.waitForLoadState('networkidle').catch(() => {});
      const grid = page.locator('[data-jeere-added="prod01"]');
      await grid.waitFor();
      assert.deepEqual(await grid.locator('button[data-jeere-add]').evaluateAll((l) => l.map((b) => b.textContent)), ['Commander', 'Commander']);
      const gt = sp(await grid.textContent()); assert.match(gt, /La boutique.*Sérum cils.*12 000 FCFA.*Kit faux cils.*6 500 FCFA/, JSON.stringify(gt));
      // the model has no basket of its own: no count anywhere on her site
      assert.equal(await page.locator('[data-jeere-count]').count(), 0);
      // « Commander » reads on the model's background (MINUIT is dark: the button is light there)
      const look = await grid.locator('button[data-jeere-add]').first().evaluate((b) => {
        const rgb = (v) => (/rgba?\(([^)]+)\)/.exec(v) || [0, '0,0,0'])[1].split(',').map(parseFloat);
        const L = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
        let n = b.parentElement, bg = null;
        while (n && !bg) { const c = rgb(getComputedStyle(n).backgroundColor); if ((getComputedStyle(n).backgroundColor.match(/,/g) || []).length < 3 || c[3] > 0.5) bg = c; n = n.parentElement; }
        bg = bg || [255, 255, 255];
        const a = L(rgb(getComputedStyle(b).backgroundColor)), p = L(bg);
        return (Math.max(a, p) + 0.05) / (Math.min(a, p) + 0.05);
      });
      assert.ok(look >= 3, `the button stands out from the page (contrast ${look.toFixed(2)})`);
      await grid.evaluate((n) => { n.scrollIntoView(); window.scrollBy(0, -140); });
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}site-${m}-produits-${tag}.png` });
      await grid.locator('button[data-jeere-add="p1"]').click();
      await page.waitForURL(/^https:\/\/jehre\.com\/b\/kady-[a-z]+\/panier\/?(\?|$)/);
      await page.locator('.jst-line').first().waitFor();
      assert.deepEqual(await page.locator('.jst-line-name').allTextContents(), ['Sérum cils']);
      assert.equal(await page.locator('.jst-back').getAttribute('href'), `https://kady-${m}.store.jehre.com/`);
      await page.screenshot({ path: `${SHOTS}site-${m}-panier-${tag}.png` });
      // back to her site, a second product: the cart keeps the first
      await page.goto(`https://kady-${m}.store.jehre.com/`);
      await page.locator('[data-jeere-added="prod01"] button[data-jeere-add="p2"]').click();
      await page.waitForURL(/\/panier\/?(\?|$)/);
      await page.locator('.jst-line').nth(1).waitFor();
      assert.deepEqual(await page.locator('.jst-line-name').allTextContents(), ['Sérum cils', 'Kit faux cils']);
      await page.getByRole('button', { name: 'Passer au paiement' }).click();
      await page.waitForURL(/\/paiement\/$/);
      await page.locator('select[data-jst-field="commune"]').selectOption('Cocody');
      await page.getByLabel('Nom', { exact: true }).fill('Awa');
      await page.getByLabel('Téléphone WhatsApp').fill('07 08 09 10 11'); await page.getByLabel(/^E-mail/).fill('awa@example.com');
      await page.getByRole('radio', { name: /Paiement à la livraison/ }).click();
      await page.screenshot({ path: `${SHOTS}site-${m}-commande-${tag}.png`, fullPage: true });
      await page.locator('[data-jst-action="order"]').click();
      await page.getByRole('heading', { name: 'Commande n° 12 enregistrée !' }).waitFor();
      const place = w.calls.find((c) => c.name === 'orders' && c.body.action === 'place');
      assert.equal(place.body.slug, `kady-${m}`); assert.deepEqual(place.body.cart, { p1: 1, p2: 1 }, JSON.stringify(place.body) + " / " + JSON.stringify(w.calls.map((c) => c.name + ":" + c.body.action)));
      if (tag === 'telephone') await page.screenshot({ path: `${SHOTS}site-${m}-commande-envoyee-${tag}.png` });
      assert.deepEqual(errors, []); await ctx.close();
    });
  }
}

await test('Sans l’option (aucune grille ajoutée) : rien de la boutique sur le site ; une commande forcée est refusée par le serveur et le dit', async () => {
  const w = { orders: (b) => (b.action === 'place' ? { ok: false, code: 'products_off', message: 'Cette boutique ne vend pas encore de produits en ligne. Écrivez-lui sur WhatsApp.' } : { ok: true }) };
  const { ctx, page, errors } = await openShop(DESK, w);
  await page.goto('https://nue-regard.store.jehre.com/');
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(800);
  assert.equal(await page.locator('[data-jeere-added], [data-jeere-add], [data-jeere-count], [data-jeere-checkout]').count(), 0);
  await page.goto('https://jehre.com/b/nue-regard/paiement/?panier=p1:1');
  await page.locator('select[data-jst-field="commune"]').selectOption('Abobo');
  await page.getByLabel('Nom', { exact: true }).fill('Awa');
  await page.getByLabel('Téléphone WhatsApp').fill('07 08 09 10 11'); await page.getByLabel(/^E-mail/).fill('awa@example.com');
  await page.getByRole('radio', { name: /Paiement à la livraison/ }).click();
  await page.locator('[data-jst-action="order"]').click();
  await page.getByText('Cette boutique ne vend pas encore de produits en ligne.', { exact: false }).first().waitFor();
  assert.deepEqual(errors, []); await ctx.close();
});

await browser.close();
app.kill();
sb.close();
const failed = results.filter((r) => r[0] === 'FAIL');
console.log(`\n${results.length - failed.length}/${results.length} ok`);
process.exit(failed.length ? 1 : 0);
