// End-to-end checks of the public store's cart and checkout (jehre.com/b/<boutique>/panier/ and /paiement/), in a real
// browser, against the built app. The store's row is read on the server: this file starts the built app itself
// (port 3191) with JEERE_SB_URL pointing at a stand-in Supabase it serves (port 3192). In the browser, the `orders` and
// `payments` functions, the visit counter and WhatsApp are answered here: no order is sent, no e-mail leaves.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const APP = new URL('..', import.meta.url).pathname;
const SHOTS = new URL('./shots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const PORT = 3191, SB_PORT = 3192;
const BASE = `http://localhost:${PORT}`;
const PHONE = { ...devices['iPhone 14'], deviceScaleFactor: 2 };
const TOKEN = 'apercu-0123456789abcdefghijkl';

/* ------------------------------------------------------------------ the stores the stand-in Supabase knows */

const fiche = (o = {}) => ({
  version: 1, template: 'cocody', theme: { palette: 'hibiscus', fonts: 'doux', radius: 'round', buttons: 'solid', intensity: 'vivid' },
  store: { name: 'Boutique Test', city: 'Abidjan', niche: 'hair', tagline: 'Perruques et mèches', whatsapp: o.whatsapp ?? '', ...(o.store ?? {}) },
  payments: o.only ?? { wave: true, orange: true, mtn: false, moov: false, cod: true, card: !!o.card },
  sections: [
    { id: 's1', type: 'announcement', enabled: true, settings: { text: 'Livraison offerte ce week-end' } },
    { id: 's2', type: 'delivery', enabled: !o.only, settings: { title: 'Livraison', text: '', zones: [{ name: 'Cocody', fee: 1500 }, { name: 'Abobo', fee: 2500 }] } },
  ],
  products: [
    { id: 'p1', name: 'Perruque lisse', price: 45000, category: 'Perruques', art: 'hair', color: '#9C6B4E' },
    { id: 'p2', name: 'Mèches ondulées', price: 12000, category: 'Mèches', art: 'hair', color: '#3B2A20' },
    { id: 'p3', name: 'Huile légère', price: 6500, category: '', art: 'bottle', color: '#E9D8BD' },
  ],
  pages: [{ id: 'pg1', title: 'À propos', slug: 'a-propos', body: 'x', inMenu: true, inFooter: true }],
});
const row = (slug, o = {}) => ({ id: 'id-' + slug, slug, fiche: fiche(o), show_badge: true, published: true, published_at: '2026-11-01T10:00:00Z', custom_domain: null, domain_status: 'none', updated_at: '2026-11-01T10:00:00Z' });
const STORES = {
  'boutique-test': row('boutique-test'),
  'boutique-wa': row('boutique-wa', { whatsapp: '07 07 12 34 56' }),
  'boutique-promo': row('boutique-promo'),
  'boutique-carte': row('boutique-carte', { card: true }),
  'boutique-vide': row('boutique-vide'),
  // mobile money to her numbers: Orange Money (a capture needed), Wave by its link (none)
  'boutique-momo': row('boutique-momo', { whatsapp: '07 07 12 34 56', store: { pay: { orange: '+2250707000001', wave: 'https://pay.wave.com/m/M_test/c/ci/' } } }),
  'boutique-acompte': row('boutique-acompte', { store: { pay: { orange: '+2250707000001' }, deposit: { on: true, percent: 30 } } }),
  // Wave by its link, the only method (Biche Brune, 23 Dec 2026): ticked on the page without a tap; half to pay now
  'boutique-wave': row('boutique-wave', { store: { currency: 'XOF', pay: { wave: 'https://pay.wave.com/m/M_test/c/sn/' }, deposit: { on: true, percent: 50 } }, only: { wave: true, orange: false, mtn: false, moov: false, cod: false, card: false } }),
};
const sbCalls = [];
const sb = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const url = new URL(req.url, 'http://x');
    sbCalls.push({ path: url.pathname, query: url.search, apikey: req.headers.apikey });
    const send = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
    if (url.pathname === '/rest/v1/stores') {
      const slug = (url.searchParams.get('slug') || '').replace(/^eq\./, '');
      return send(200, url.searchParams.get('published') === 'is.true' && STORES[slug] ? [STORES[slug]] : []);
    }
    if (url.pathname === '/adresses') {      // the stand-in address search
      const q = url.searchParams.get('q') || '', f = (p, at = [-3.96, 5.35]) => ({ type: 'Feature', properties: p, geometry: { type: 'Point', coordinates: at } });
      if (/panne/.test(q)) return send(500, {});
      if (/^Abidjan/.test(q)) return send(200, { features: [f({ type: 'city', name: 'Abidjan', country: 'Côte d’Ivoire' }, [-4.01, 5.32])] });
      return send(200, { features: [
        f({ type: 'country', name: 'France', country: 'France' }),
        f({ type: 'street', name: 'Rue de la Riviera', city: 'Nice', country: 'France' }),
        f({ type: 'locality', name: 'Riviéra 2', district: 'Cocody', city: 'Abidjan', state: 'Abidjan', country: 'Côte d’Ivoire' }),
        f({ type: 'locality', name: 'Riviéra 2', district: 'Cocody', city: 'Abidjan', state: 'Abidjan', country: 'Côte d’Ivoire' }),
        f({ type: 'house', name: 'Pharmacie <b>Riviéra</b>', housenumber: '12', street: 'Rue D29', locality: 'Riviéra 2', district: 'Cocody', city: 'Abidjan', country: 'Côte d’Ivoire' }),
      ] });
    }
    if (url.pathname === '/rest/v1/rpc/store_preview') {
      const b = JSON.parse(body || '{}');
      if (b.p_slug === 'pas-encore' && b.p_token === TOKEN) return send(200, { ...row('pas-encore'), published: false });
      return send(200, null);
    }
    send(404, {});
  });
});
await new Promise((r) => sb.listen(SB_PORT, r));

/* ------------------------------------------------------------------ the built app, reading the stand-in */

const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], { cwd: APP, env: { ...process.env, JEERE_SB_URL: `http://127.0.0.1:${SB_PORT}`, JEERE_ADDRESS_URL: `http://127.0.0.1:${SB_PORT}/adresses` }, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('the app did not start (run npm run build first)')), 30000);
  app.stdout.on('data', (d) => { if (/Ready|started/i.test(String(d))) { clearTimeout(t); resolve(); } });
  app.on('exit', (c) => reject(new Error('the app stopped: ' + c)));
});

const browser = await chromium.launch();

/** A page whose functions are answered by `world` (and recorded in world.calls). */
async function open(world = {}) {
  const ctx = await browser.newContext(PHONE);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  world.calls = [];
  world.opened = [];
  const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
  await ctx.route('https://aezchxfvzfoqlvzchqyk.supabase.co/functions/v1/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return json(route, 204, {});
    const name = new URL(req.url()).pathname.split('/').pop();
    const body = JSON.parse(req.postData() || '{}');
    world.calls.push({ name, body, apikey: req.headers().apikey });
    const answer = world[name] ? world[name](body) : { ok: false };
    return json(route, 200, answer);
  });
  await ctx.route('https://jehre.com/api/visit', (route) => route.fulfill({ status: 204 }));
  await ctx.route('https://js.stripe.com/**', (route) => route.abort());
  // window.open: recorded, never opened (WhatsApp)
  await ctx.addInitScript(() => {
    window.__opened = [];
    window.open = (u) => { window.__opened.push(String(u || '')); return { close() {}, location: {}, opener: null }; };
  });
  return { page, ctx, errors };
}
const fnCalls = (w, name, action) => w.calls.filter((c) => c.name === name && (!action || c.body.action === action));

const results = [];
async function test(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('  ✓', name); }
  catch (e) { results.push(['FAIL', name]); console.log('  ✗', name, '\n   ', String(e.message).split('\n').slice(0, 6).join(' / ')); }
}

await test('the cart from ?panier=: her products only, the quantities, the parameter leaves the address', async () => {
  const w = {};
  const { page, ctx, errors } = await open(w);
  await page.goto(`${BASE}/b/boutique-test/panier/?panier=p1:2,p3:1,inconnu:4`);
  await page.locator('.jst-line').first().waitFor();
  assert.equal(await page.locator('.jst-line').count(), 2);
  assert.deepEqual(await page.locator('.jst-line-name').allTextContents(), ['Perruque lisse', 'Huile légère']);
  assert.deepEqual(await page.locator('.jst-line .jst-step-n').allTextContents(), ['2', '1']);
  assert.equal((await page.locator('.jst-page-sub').textContent()).replace(/\s/g, ' '), '3 articles');
  assert.equal((await page.locator('.jst-cart-summary .jst-row--total dd').textContent()).replace(/\s/g, ' '), '96 500 FCFA');
  assert.equal(new URL(page.url()).search, '');
  assert.equal(await page.title(), 'Panier · Boutique Test');
  assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'), 'noindex, follow');
  // the way back goes to her own site
  assert.equal(await page.locator('.jst-back').getAttribute('href'), 'https://boutique-test.store.jehre.com/');
  assert.equal(await page.locator('.jst-line-name').first().getAttribute('href'), 'https://boutique-test.store.jehre.com/produits/p1');
  // « Fait avec Jehre »
  await page.locator('#jb-badge-row').waitFor();
  await page.screenshot({ path: `${SHOTS}300-panier.png`, fullPage: true });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('+ / − / Retirer, then the empty cart', async () => {
  const { page, ctx, errors } = await open({});
  await page.goto(`${BASE}/b/boutique-test/panier/?panier=p1:1,p2:1`);
  const first = page.locator('.jst-line').first();
  await first.waitFor();
  const minus = first.getByRole('button', { name: 'Diminuer la quantité' });
  assert.equal(await minus.isDisabled(), true, 'never under 1');
  await first.getByRole('button', { name: 'Augmenter la quantité' }).click();
  await first.getByRole('button', { name: 'Augmenter la quantité' }).click();
  assert.equal(await first.locator('.jst-step-n').textContent(), '3');
  await minus.click();
  assert.equal(await first.locator('.jst-step-n').textContent(), '2');
  assert.equal((await page.locator('.jst-cart-summary .jst-row--total dd').textContent()).replace(/\s/g, ' '), '102 000 FCFA');
  assert.equal((await page.locator('.jst-bag-n').textContent()), '3');
  await first.getByRole('button', { name: 'Retirer' }).click();
  assert.equal(await page.locator('.jst-line').count(), 1);
  await page.locator('.jst-line').getByRole('button', { name: 'Retirer' }).click();
  await page.getByText('Votre panier est vide').waitFor();
  await page.screenshot({ path: `${SHOTS}301-panier-vide.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('a cart her site sent with none of her products is empty', async () => {
  const { page, ctx, errors } = await open({});
  await page.goto(`${BASE}/b/boutique-vide/panier/?panier=zz:2`);
  await page.getByText('Votre panier est vide').waitFor();
  assert.equal(await page.locator('.jst-line').count(), 0);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('the checkout: the cart follows, the commune is asked first, then the name and the phone', async () => {
  const w = { orders: () => ({ ok: false }) };
  const { page, ctx, errors } = await open(w);
  await page.goto(`${BASE}/b/boutique-test/panier/?panier=p2:2`);
  await page.getByRole('button', { name: 'Passer au paiement' }).click();
  await page.waitForURL(/\/b\/boutique-test\/paiement\/$/);
  await page.locator('.jst-co-summary .jst-mini').first().waitFor();
  assert.equal(await page.locator('.jst-co-summary .jst-mini').count(), 1);
  assert.equal(await page.locator('.jst-co-summary .jst-mini-q').textContent(), '2');
  assert.equal(await page.title(), 'Commande · Boutique Test');
  const pay = page.locator('[data-jst-action="order"]');
  assert.match((await pay.textContent()).replace(/\s/g, ' '), /Commander · 24 000 FCFA/);
  await pay.click();
  await page.locator('.jst-error').waitFor();
  assert.match(await page.locator('.jst-error').textContent(), /Choisissez votre commune/);
  assert.equal(await page.locator('select[data-jst-field="commune"]').evaluate((e) => e === document.activeElement), true);
  await page.screenshot({ path: `${SHOTS}302-paiement-commune.png` });
  await page.locator('select[data-jst-field="commune"]').selectOption('Abobo');
  assert.equal(await page.locator('.jst-error').count(), 0);
  assert.match((await pay.textContent()).replace(/\s/g, ' '), /Commander · 26 500 FCFA/);
  await pay.click();
  await page.getByRole('heading', { name: 'Il manque vos coordonnées' }).waitFor();
  assert.equal(fnCalls(w, 'orders', 'place').length, 0, 'nothing is sent without a name and a phone');
  await page.getByRole('button', { name: 'Fermer' }).click();
  await page.locator('#jb-sheet').waitFor({ state: 'detached' });
  // the e-mail is required too: the confirmation goes there
  await page.getByLabel('Nom', { exact: true }).fill('Awa'); await page.getByLabel('Téléphone WhatsApp').fill('07 08 09 10 11');
  await pay.click();
  await page.getByRole('heading', { name: 'Il manque votre e-mail' }).waitFor();
  await page.screenshot({ path: `${SHOTS}302-paiement-email.png` });
  await page.getByRole('button', { name: 'Fermer' }).click();
  await page.locator('#jb-sheet').waitFor({ state: 'detached' });
  await page.getByLabel(/^E-mail/).fill('awa@example');
  await pay.click();
  await page.getByRole('heading', { name: 'Vérifiez votre e-mail' }).waitFor();
  assert.equal(fnCalls(w, 'orders', 'place').length, 0, 'nothing is sent without a valid e-mail');
  await page.getByRole('button', { name: 'Fermer' }).click();
  await page.locator('#jb-sheet').waitFor({ state: 'detached' });
  // cash on delivery: « Confirmer la commande »
  await page.getByRole('radio', { name: /Paiement à la livraison/ }).click();
  assert.match(await pay.textContent(), /Confirmer la commande/);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('the order stays on Jehre: recorded by `orders`, confirmed here; WhatsApp only for a question, or her receipt after', async () => {
  const w = { orders: (b) => (b.action === 'place' ? { ok: true, number: 7, total: 61500, currency: 'XOF', orderId: 'o7' } : { ok: true }) };
  const { page, ctx, errors } = await open(w);
  await page.goto(`${BASE}/b/boutique-wa/paiement/?panier=p1:1,p3:2`);
  await page.locator('.jst-co-summary .jst-mini').first().waitFor();
  assert.equal(await page.getByText('Commander sur WhatsApp').count(), 0, 'no « order on WhatsApp »');
  await page.locator('select[data-jst-field="commune"]').selectOption('Cocody');
  await page.getByLabel('Nom', { exact: true }).fill('Awa');
  await page.getByLabel('Téléphone WhatsApp').fill('07 08 09 10 11');
  await page.getByLabel('Téléphone WhatsApp').blur();
  await page.getByLabel(/^E-mail/).fill('awa@example.com');
  await page.getByRole('radio', { name: /Orange Money/ }).click();
  // « Une question ? »: a question only, never the order; the checkout stays
  await page.locator('[data-jst-action="wa"]').click();
  const q = (await page.evaluate(() => window.__opened)).find((u) => u.startsWith('https://wa.me/'));
  assert.equal(decodeURIComponent(q.split('?text=')[1]), 'Bonjour Boutique Test, j’ai une question :');
  assert.match(page.url(), /\/paiement\//);
  // the phone typed: her cart is kept for the shop (`draft`)
  await page.waitForTimeout(300);
  const draft = fnCalls(w, 'orders', 'draft')[0];
  assert.ok(draft, 'a draft is kept');
  assert.deepEqual(draft.body, { action: 'draft', slug: 'boutique-wa', cart: { p1: 1, p3: 2 }, customer: { name: 'Awa', phone: '07 08 09 10 11', email: '', commune: 'Cocody' } });
  const before = (await page.evaluate(() => window.__opened)).length;
  await page.locator('[data-jst-action="order"]').click();
  await page.getByRole('heading', { name: 'Commande n° 7 enregistrée !' }).waitFor();
  const place = fnCalls(w, 'orders', 'place')[0];
  assert.deepEqual(place.body, { action: 'place', slug: 'boutique-wa', cart: { p1: 1, p3: 2 }, payment: 'Orange Money', source: 'boutique', promo: '',
    customer: { name: 'Awa', phone: '07 08 09 10 11', email: 'awa@example.com', commune: 'Cocody', address: '' } });
  assert.equal(place.apikey, 'sb_publishable_w0gqMepSQZn-DWRboBOR1w_rh6-jg_w');
  assert.equal((await page.evaluate(() => window.__opened)).length, before, 'nothing opened by itself');
  const receipt = decodeURIComponent((await page.locator('[data-jb="wa-receipt"]').getAttribute('href')).split('?text=')[1]);
  assert.match(receipt, /^Bonjour Boutique Test, voici le reçu de ma commande n° 7 :/);
  assert.match(receipt, /\nCommande n° 7\n\(Commande depuis/);
  await page.screenshot({ path: `${SHOTS}303-commande-envoyee.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('the order fails: said here with « Réessayer », never sent to WhatsApp instead', async () => {
  let n = 0;
  const w = { orders: (b) => (b.action === 'place' ? (++n === 1 ? { ok: false, message: 'Le serveur ne répond pas.' } : { ok: true, number: 8, total: 45000, currency: 'XOF', orderId: 'o8' }) : { ok: true }) };
  const { page, ctx, errors } = await open(w);
  await page.goto(`${BASE}/b/boutique-wa/paiement/?panier=p1:1`);
  await page.locator('.jst-co-summary .jst-mini').first().waitFor();
  await page.locator('select[data-jst-field="commune"]').selectOption('Cocody');
  await page.getByLabel('Nom', { exact: true }).fill('Awa');
  await page.getByLabel('Téléphone WhatsApp').fill('07 08 09 10 11'); await page.getByLabel(/^E-mail/).fill('awa@example.com');
  await page.getByRole('radio', { name: /Paiement à la livraison/ }).click();
  await page.locator('[data-jst-action="order"]').click();
  await page.getByRole('heading', { name: 'La commande n’est pas partie' }).waitFor();
  assert.equal(await page.locator('#jb-sheet a[href^="https://wa.me/"]').count(), 0);
  await page.getByRole('button', { name: 'Réessayer' }).click();
  await page.getByRole('heading', { name: 'Commande n° 8 enregistrée !' }).waitFor();
  assert.deepEqual(errors, []); await ctx.close();
});

await test('a store without a WhatsApp number: « Une question ? » says what it does', async () => {
  const { page, ctx, errors } = await open({});
  await page.goto(`${BASE}/b/boutique-test/paiement/?panier=p1:1`);
  await page.locator('.jst-co-summary .jst-mini').first().waitFor();
  await page.locator('[data-jst-action="wa"]').click();
  await page.locator('.jst-toast').waitFor();
  assert.match(await page.locator('.jst-toast').textContent(), /poser une question/);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('the promo code: checked by `orders` (action promo), with the cart and the commune', async () => {
  const w = { orders: (b) => (b.action === 'promo' ? (b.code === 'NOEL10' ? { ok: true, code: 'NOEL10', discount: 4500 } : { ok: false, message: 'Ce code a expiré.' }) : { ok: false }) };
  const { page, ctx, errors } = await open(w);
  await page.goto(`${BASE}/b/boutique-promo/paiement/?panier=p1:1`);
  await page.locator('#jb-promo').waitFor();
  await page.locator('select[data-jst-field="commune"]').selectOption('Abobo');
  await page.locator('#jb-promo-in').fill('noel 10!');
  await page.getByRole('button', { name: 'Appliquer' }).click();
  await page.getByText('Code NOEL10 : -4 500 FCFA sur votre commande.').waitFor();
  const call = fnCalls(w, 'orders', 'promo')[0];
  assert.deepEqual(call.body, { action: 'promo', slug: 'boutique-promo', code: 'NOEL10', cart: { p1: 1 }, commune: 'Abobo' });
  await page.locator('#jb-promo-in').fill('VIEUX');
  await page.getByRole('button', { name: 'Appliquer' }).click();
  await page.getByText('Ce code a expiré.').waitFor();
  await page.screenshot({ path: `${SHOTS}304-code-promo.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('the card: `payments` available, the order recorded, then the card form; a refusal is said', async () => {
  const w = {
    payments: (b) => (b.action === 'available' ? { card: true } : b.action === 'intent' ? { ok: false } : { ok: false, message: 'Le paiement par carte est en pause.' }),
    orders: (b) => (b.action === 'place' ? { ok: true, number: 12, total: 51000, orderId: 'o12' } : { ok: false }),
  };
  const { page, ctx, errors } = await open(w);
  await page.goto(`${BASE}/b/boutique-carte/paiement/?panier=p1:1`);
  await page.getByRole('radio', { name: /Carte bancaire/ }).waitFor();
  assert.deepEqual(fnCalls(w, 'payments', 'available')[0].body, { action: 'available', slug: 'boutique-carte' });
  await page.locator('select[data-jst-field="commune"]').selectOption('Cocody');
  await page.getByLabel('Nom', { exact: true }).fill('Fatou');
  await page.getByLabel('Téléphone WhatsApp').fill('0102030405'); await page.getByLabel(/^E-mail/).fill('awa@example.com');
  await page.getByRole('radio', { name: /Carte bancaire/ }).click();
  await page.locator('[data-jst-action="order"]').click();
  await page.getByRole('heading', { name: 'Le paiement par carte n’a pas pu s’ouvrir' }).waitFor();
  assert.deepEqual(fnCalls(w, 'orders', 'place')[0].body, { action: 'place', slug: 'boutique-carte', cart: { p1: 1 }, payment: 'Carte bancaire', source: 'boutique', promo: '',
    customer: { name: 'Fatou', phone: '0102030405', email: 'awa@example.com', commune: 'Cocody', address: '' } });
  assert.deepEqual(fnCalls(w, 'payments', 'intent')[0].body, { action: 'intent', orderId: 'o12' });
  assert.deepEqual(fnCalls(w, 'payments', 'checkout')[0].body, { action: 'checkout', orderId: 'o12', returnUrl: `${BASE}/b/boutique-carte/paiement/` });
  assert.match(await page.locator('#jb-sheet p').first().textContent(), /Le paiement par carte est en pause\. Réessayez, ou choisissez un autre moyen de paiement\./);
  await page.screenshot({ path: `${SHOTS}305-carte-refusee.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('back from Stripe: « payée » only once `payments` confirms it', async () => {
  const w = { payments: (b) => (b.action === 'confirm' ? { paid: true } : { card: false }) };
  const { page, ctx, errors } = await open(w);
  await page.goto(`${BASE}/b/boutique-test/paiement/?paiement=ok&commande=31`);
  await page.getByRole('heading', { name: 'Paiement reçu, merci !' }).waitFor();
  assert.deepEqual(fnCalls(w, 'payments', 'confirm')[0].body, { action: 'confirm', slug: 'boutique-test', number: 31 });
  assert.equal(new URL(page.url()).search, '');
  assert.deepEqual(errors, []); await ctx.close();
});

await test('an unknown store: « Boutique introuvable », kept out of search engines', async () => {
  const { page, ctx, errors } = await open({});
  await page.goto(`${BASE}/b/nexiste-pas/panier/`);
  await page.getByRole('heading', { name: 'Boutique introuvable' }).waitFor();
  await page.getByText('nexiste-pas.store.jehre.com').waitFor();
  assert.equal(await page.title(), 'Boutique introuvable · Jehre');
  assert.match(await page.locator('meta[name="robots"]').getAttribute('content'), /noindex/);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('a private preview (?apercu=): the store not yet online, its bar, noindex', async () => {
  const w = {};
  const { page, ctx, errors } = await open(w);
  await page.goto(`${BASE}/b/pas-encore/panier/?apercu=${TOKEN}`);
  await page.getByText('Aperçu privé : cette boutique n’est pas encore en ligne.', { exact: false }).waitFor();
  assert.match(await page.locator('meta[name="robots"]').getAttribute('content'), /noindex, nofollow/);
  assert.equal(fnCalls(w, 'payments').length + fnCalls(w, 'orders').length, 0, 'a preview never calls the functions');
  assert.ok(sbCalls.some((c) => c.path === '/rest/v1/rpc/store_preview'));
  // the published store is never read without its token
  await page.goto(`${BASE}/b/pas-encore/panier/`);
  await page.getByRole('heading', { name: 'Boutique introuvable' }).waitFor();
  assert.deepEqual(errors, []); await ctx.close();
});

/* ------------------------------------------------------------------ the capture of a mobile money transfer */

/** A real screenshot, as the buyer's « capture » of her transfer. */
async function aCapture(page) { return { name: 'capture.png', mimeType: 'image/png', buffer: await page.screenshot() }; }
async function toCheckout(page, slug, pay) {
  await page.goto(`${BASE}/b/${slug}/paiement/?panier=p1:1,p3:2`);
  await page.locator('.jst-co-summary .jst-mini').first().waitFor();
  await page.locator('select[data-jst-field="commune"]').selectOption('Cocody');
  await page.getByLabel('Nom', { exact: true }).fill('Awa');
  await page.getByLabel('Téléphone WhatsApp').fill('07 08 09 10 11'); await page.getByLabel(/^E-mail/).fill('awa@example.com');
  await page.getByRole('radio', { name: new RegExp(pay) }).click();
}

await test('Orange Money to her number: her number and the amount, then the capture; nothing leaves without it', async () => {
  const w = { orders: (b) => (b.action === 'place' ? { ok: true, number: 8, total: 59500, currency: 'XOF', orderId: 'o8', proof: true } : { ok: true }) };
  const { page, ctx, errors } = await open(w);
  await toCheckout(page, 'boutique-momo', 'Orange Money');
  assert.match(await page.getByRole('radio', { name: /Orange Money/ }).textContent(), /puis la capture du transfert/);
  // right in the page, under the payment methods: never a window over it
  await page.locator('#jb-proof').waitFor();
  assert.equal(await page.locator('#jb-sheet').count(), 0);
  assert.match((await page.locator('.jst-proof-amt').textContent()).replace(/\s/g, ' '), /À payer · Orange Money.*59 500 FCFA/);
  assert.equal((await page.locator('.jb-proof__num b').textContent()), '+2250707000001');
  assert.ok(await page.locator('[data-jb="proof-send"]').isDisabled(), '« Envoyer ma commande » waits for the capture');
  assert.equal(fnCalls(w, 'orders', 'place').length, 0, 'nothing is sent before the capture');
  await page.screenshot({ path: `${SHOTS}310-capture-a-ajouter.png` });
  await page.locator('[data-jb="proof-file"]').setInputFiles(await aCapture(page));
  await page.locator('.jb-proof__drop img').waitFor();
  assert.ok(await page.locator('[data-jb="proof-send"]').isEnabled());
  // another method: the capture of the first one no longer counts
  await page.getByRole('radio', { name: /Paiement à la livraison/ }).click();
  await page.getByRole('radio', { name: /Orange Money/ }).click();
  assert.equal(await page.locator('.jb-proof__drop img').count(), 0, 'the capture is asked again');
  assert.ok(await page.locator('[data-jb="proof-send"]').isDisabled());
  await page.locator('[data-jb="proof-file"]').setInputFiles(await aCapture(page));
  await page.locator('.jb-proof__drop img').waitFor();
  await page.screenshot({ path: `${SHOTS}311-capture-ajoutee.png` });
  await page.locator('[data-jb="proof-send"]').click();
  await page.getByRole('heading', { name: 'Commande n° 8 enregistrée !' }).waitFor();
  const place = fnCalls(w, 'orders', 'place')[0];
  assert.match(place.body.proof, /^data:image\/jpeg;base64,/);
  assert.equal(place.body.payment, 'Orange Money');
  assert.match(await page.locator('#jst-done .jst-done-text').textContent(), /capture de votre paiement/);
  assert.equal(await page.locator('#jb-sheet').count(), 0, 'said in the page, never in a window over it');
  assert.deepEqual(await page.evaluate(() => window.__opened), [], 'WhatsApp is not opened by itself');
  await page.screenshot({ path: `${SHOTS}312-capture-envoyee.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('Jèko (the store linked its own Jèko account): Orange Money paid on Jèko’s page, no capture; back here « payée » only once `jeko` confirms it', async () => {
  const w = {
    jeko: (b) => (b.action === 'available' ? { ok: true, jeko: true, methods: ['wave', 'orange', 'mtn', 'moov', 'djamo'] }
      : b.action === 'checkout' ? { ok: true, url: `${BASE}/b/boutique-momo/paiement/?paiement=ok&via=jeko&commande=8` }
      : b.action === 'confirm' ? { ok: true, paid: true } : { ok: false }),
    orders: (b) => (b.action === 'place' ? { ok: true, number: 8, total: 59500, currency: 'XOF', orderId: 'o8' } : { ok: true }),
  };
  const { page, ctx, errors } = await open(w);
  await toCheckout(page, 'boutique-momo', 'Orange Money');
  assert.match(await page.getByRole('radio', { name: /Orange Money/ }).textContent(), /page sécurisée Jèko/);
  assert.equal(await page.locator('#jb-proof').count(), 0, 'no capture asked');
  await page.locator('[data-jst-action="order"]').click();
  await page.getByRole('heading', { name: 'Paiement reçu, merci !' }).waitFor();
  assert.equal(fnCalls(w, 'orders', 'place')[0].body.payment, 'Orange Money');
  assert.deepEqual(fnCalls(w, 'jeko', 'checkout')[0].body, { action: 'checkout', orderId: 'o8', method: 'orange', returnUrl: `${BASE}/b/boutique-momo/paiement/` });
  assert.deepEqual(fnCalls(w, 'jeko', 'confirm')[0].body, { action: 'confirm', slug: 'boutique-momo', number: 8 });
  assert.equal(fnCalls(w, 'payments', 'confirm').length, 0);
  assert.equal(new URL(page.url()).search, '');
  await page.screenshot({ path: `${SHOTS}320-jeko-payee.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('Jèko refuses to open: said here, « Réessayer » reuses the same order (never a second one)', async () => {
  let n = 0;
  const w = {
    jeko: (b) => (b.action === 'available' ? { ok: true, jeko: true, methods: ['orange'] } : b.action === 'checkout' ? (++n === 1 ? { ok: false, message: 'Jèko ne répond pas. Réessayez dans un instant.' } : { ok: true, url: `${BASE}/b/boutique-momo/paiement/?paiement=annule&via=jeko&commande=8` }) : { ok: false }),
    orders: (b) => (b.action === 'place' ? { ok: true, number: 8, total: 59500, currency: 'XOF', orderId: 'o8' } : { ok: true }),
  };
  const { page, ctx, errors } = await open(w);
  await toCheckout(page, 'boutique-momo', 'Orange Money');
  await page.locator('[data-jst-action="order"]').click();
  await page.getByRole('heading', { name: 'Le paiement n’a pas pu s’ouvrir' }).waitFor();
  await page.locator('#jb-sheet').getByRole('button', { name: 'Réessayer' }).click();
  await page.getByRole('heading', { name: 'Paiement annulé' }).waitFor();
  assert.equal(fnCalls(w, 'orders', 'place').length, 1, 'one order only');
  assert.equal(fnCalls(w, 'jeko', 'checkout').length, 2);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('a capture refused by the server: said in the sheet, never sent on WhatsApp instead', async () => {
  const w = { orders: (b) => (b.action === 'place' ? { ok: false, code: 'proof', message: 'Ajoutez la capture de votre transfert : sans elle, la commande ne part pas.' } : { ok: true }) };
  const { page, ctx, errors } = await open(w);
  await toCheckout(page, 'boutique-momo', 'Orange Money');
  await page.locator('[data-jb="proof-file"]').setInputFiles(await aCapture(page));
  await page.locator('.jb-proof__drop img').waitFor();
  await page.locator('[data-jb="proof-send"]').click();
  await page.locator('.jb-proof .jb-payerr').waitFor();
  assert.match(await page.locator('.jb-proof .jb-payerr').textContent(), /sans elle, la commande ne part pas/);
  assert.equal(await page.locator('#jb-proof').count(), 1);
  assert.deepEqual(await page.evaluate(() => window.__opened), []);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('Wave by her payment link: no capture, the order then « Payer avec Wave »', async () => {
  const w = { orders: (b) => (b.action === 'place' ? { ok: true, number: 9, total: 59500, currency: 'XOF', orderId: 'o9' } : { ok: true }) };
  const { page, ctx, errors } = await open(w);
  await toCheckout(page, 'boutique-momo', 'Wave');
  assert.match(await page.getByRole('radio', { name: /Wave/ }).textContent(), /le lien Wave de la boutique/);
  await page.locator('[data-jst-action="order"]').click();
  await page.getByRole('heading', { name: 'Commande n° 9 enregistrée !' }).waitFor();
  assert.equal(fnCalls(w, 'orders', 'place')[0].body.proof, undefined);
  assert.match(await page.getByRole('link', { name: /Payer 59 500 FCFA avec Wave/ }).getAttribute('href'), /^https:\/\/pay\.wave\.com\/m\/M_test\/c\/ci\/\?amount=59500$/);
  await page.screenshot({ path: `${SHOTS}314-wave-lien.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('the delivery address: proposed while she types (her city first), touched, corrected, a landmark; or written by hand; the order carries it whole', async () => {
  const w = { orders: () => ({ ok: true, number: 1001, total: 46500 }) }; const { page, ctx, errors } = await open(w);
  await page.goto(`${BASE}/b/boutique-wa/paiement/?panier=p1:1`);
  const seek = page.getByRole('combobox', { name: 'Adresse' });
  const list = page.getByRole('listbox', { name: 'Adresses proposées' });
  await seek.fill('ri'); await page.waitForTimeout(500);
  assert.equal(await list.count(), 0, 'nothing under three letters');
  await seek.pressSequentially('viera');
  await list.waitFor();
  assert.deepEqual(await list.getByRole('option').evaluateAll((xs) => xs.map((x) => [x.querySelector('b').textContent, x.querySelector('small').textContent])), [
    ['Riviéra 2, Cocody', 'Abidjan, Côte d’Ivoire'], ['Pharmacie <b>Riviéra</b>, 12 Rue D29, Riviéra 2', 'Abidjan, Côte d’Ivoire'], ['Rue de la Riviera', 'Nice, France']], 'her country first, no repeat, no country alone');
  // (a question never asked before: the answers are kept a day)
  await fetch(`${BASE}/b/boutique-wa/adresses.json?q=riviera%20${Date.now()}`);
  const asked = sbCalls.filter((c) => c.path === '/adresses').at(-1).query;
  assert.match(asked, /lat=5\.32/, 'near her city');
  assert.ok(!/boutique|225/.test(asked), 'only what she typed leaves');
  await seek.evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - 200)); await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}317-adresse-proposee.png` });
  await list.getByRole('option').first().click();
  assert.equal(await page.getByLabel('Rue ou quartier').inputValue(), 'Riviéra 2, Cocody');
  assert.equal(await page.getByLabel('Ville').inputValue(), 'Abidjan');
  assert.equal(await page.getByLabel('Pays').inputValue(), 'Côte d’Ivoire');
  assert.equal(await page.getByLabel('Commune').inputValue(), 'Cocody', 'the commune of that address is chosen for her');
  await page.getByLabel('Repère').fill('Portail bleu');
  await page.screenshot({ path: `${SHOTS}318-adresse-remplie.png` });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing overflows');
  await page.getByLabel('Nom').fill('Awa'); await page.getByLabel('Téléphone WhatsApp').fill('07 08 09 10 11'); await page.getByLabel(/^E-mail/).fill('awa@example.com');
  await page.locator('[data-jst-action="pay"][data-pay="cod"]').click();
  await page.getByRole('button', { name: 'Confirmer la commande' }).click();
  await page.locator('#jst-done').waitFor();
  assert.equal(fnCalls(w, 'orders', 'place')[0].body.customer.address, 'Riviéra 2, Cocody, Abidjan, Côte d’Ivoire · Portail bleu');
  assert.deepEqual(errors, []); await ctx.close();
  // by hand, the search out of order: what she typed is kept, every field is hers
  const w2 = {}; const o = await open(w2);
  await o.page.goto(`${BASE}/b/boutique-wa/paiement/?panier=p1:1`);
  await o.page.getByRole('combobox', { name: 'Adresse' }).fill('panne ruelle 5'); await o.page.waitForTimeout(700);
  assert.equal(await o.page.getByRole('listbox', { name: 'Adresses proposées' }).count(), 0);
  await o.page.getByRole('button', { name: 'Écrire l’adresse à la main' }).click();
  assert.equal(await o.page.getByLabel('Rue ou quartier').inputValue(), 'panne ruelle 5');
  await o.page.getByLabel('Ville').fill('Bouaké');
  await o.page.getByRole('button', { name: 'Chercher une autre adresse' }).click();
  assert.equal(await o.page.getByRole('combobox', { name: 'Adresse' }).inputValue(), '');
  assert.deepEqual(o.errors, []); await o.ctx.close();
  assert.equal((await fetch(`${BASE}/b/inconnue/adresses.json?q=riviera`)).status, 404, 'only for a store that exists');
});

await test('Wave the only method, never tapped: it is ticked, so the order leaves with it and « Payer avec Wave » comes, in the page', async () => {
  const w = { orders: (b) => (b.action === 'place' ? { ok: true, number: 1001, total: 45000, deposit: 22500, currency: 'XOF', orderId: 'o1' } : { ok: true }) };
  const { page, ctx, errors } = await open(w);
  await page.goto(`${BASE}/b/boutique-wave/paiement/?panier=p1:1`);
  await page.locator('.jst-co-summary .jst-mini').first().waitFor();
  assert.equal(await page.getByRole('radio').count(), 1);
  assert.equal(await page.getByRole('radio', { name: /Wave/ }).getAttribute('aria-checked'), 'true');
  assert.match((await page.locator('.jst-co-summary .jst-rows').textContent()).replace(/\s/g, ' '), /Acompte à payer maintenant22 500 FCFA/);
  await page.getByLabel('Nom', { exact: true }).fill('Awa'); await page.getByLabel('Téléphone WhatsApp').fill('07 08 09 10 11'); await page.getByLabel(/^E-mail/).fill('awa@example.com');
  // an iPhone zooms the whole page on a field written under 16 px
  for (const x of await page.locator('input[type=text], input[type=tel], input[type=email], textarea, select').all()) assert.ok(parseFloat(await x.evaluate((n) => getComputedStyle(n).fontSize)) >= 16);
  await page.screenshot({ path: `${SHOTS}315-wave-seul.png`, fullPage: true });
  await page.locator('[data-jst-action="order"]').click();
  await page.getByRole('heading', { name: 'Commande n° 1001 enregistrée !' }).waitFor();
  assert.equal(fnCalls(w, 'orders', 'place')[0].body.payment, 'Wave');
  assert.equal(await page.getByRole('link', { name: /Payer 22 500 FCFA avec Wave/ }).getAttribute('href'), 'https://pay.wave.com/m/M_test/c/sn/?amount=22500');
  assert.equal(await page.locator('#jb-sheet').count(), 0, 'in the page, not in a window over it');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out');
  assert.ok((await page.locator('#jst-done-t').boundingBox()).height < 30, 'the title holds on one line');
  await page.screenshot({ path: `${SHOTS}316-wave-dans-la-page.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('a deposit (30 %): the capture of the deposit only, the rest on delivery', async () => {
  const w = {};
  const { page, ctx, errors } = await open(w);
  await toCheckout(page, 'boutique-acompte', 'Orange Money');
  await page.locator('#jb-proof').waitFor();
  assert.match((await page.locator('.jst-proof-amt').textContent()).replace(/\s/g, ' '), /Acompte · Orange Money.*17 850 FCFA/);
  assert.match(await page.locator('.jb-proof__note').textContent(), /Le reste, 41\s650\sFCFA, se paie à la livraison/);
  await page.screenshot({ path: `${SHOTS}313-capture-acompte.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await browser.close();
app.kill();
sb.close();
const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed} / ${results.length} tests passés`);
process.exit(failed ? 1 : 0);
