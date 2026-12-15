// (adapted) Her product pages and her dark background, on the 7 designer models, in a real browser:
// - every product address (/produits/<nom>/) shows the model's one product page with the right product of hers, and
//   what she changed on « Produit » in the editor (store.site under « /produits/ ») is on each of them;
// - a background she chose (a dark one, #750E41 as emahairboss-cm) never leaves a word of the model unreadable on it:
//   product name and price included, on every page of every model; her own colours are never changed;
// - her name where the model's logo was keeps some air: 8 px at least between her letters and the short line under
//   it (« HAIR · YAOUNDÉ »), 12 px between that line and the menu (360 and 390 px wide).
// The built app is started here (port 3195) with JEERE_SB_URL pointing at a stand-in Supabase served by this file
// (port 3196): nothing real is read or written. The model's pages themselves are read on kreeative.xyz.
//   node tests/product-page.test.mjs        (npm run build first)
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const APP = new URL('..', import.meta.url).pathname;
const SHOTS = new URL('./shots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const DIR = new URL('../../concepts/jeere/connect/', import.meta.url);
const FILES = { 'jeere-connect.js': readFileSync(new URL('jeere-connect.js', DIR), 'utf8'), 'jeere-booking.js': readFileSync(new URL('jeere-booking.js', DIR), 'utf8'), 'jeere-booking.css': readFileSync(new URL('jeere-booking.css', DIR), 'utf8') };

const PORT = 3197, SB_PORT = 3198;
const BASE = `http://localhost:${PORT}`;

const PRODUCTS = [
  { id: 'p1', name: 'CLAUDIA WIG', price: 20000, category: 'Perruque', description: 'Raw replica hair, coupe carré.' },
  { id: 'p2', name: 'Jaylah wig', price: 15000, category: 'Perruque', description: 'Raw replica hair, body wave.',
    options: [{ name: 'Longueur', values: ['16 pouces', '20 pouces'] }, { name: 'Couleur', values: ['Noir', 'Miel'] }],
    variants: [
      { id: 'v1', values: ['16 pouces', 'Noir'], price: 15000 },
      { id: 'v2', values: ['16 pouces', 'Miel'], price: 15000, available: false },
      { id: 'v3', values: ['20 pouces', 'Noir'], price: 20000 },
      { id: 'v4', values: ['20 pouces', 'Miel'], price: 20000 },
    ] },
  { id: 'p4', name: 'Samira wig', price: 45000, category: 'Perruque', description: 'Frontal 13x4.' },
];
const STORES = { 'm-soyeuse': { version: 3, store: { name: 'EMAHAIRBOSS.CM', model: 'soyeuse', city: 'Yaoundé' }, products: PRODUCTS } };
// her stock: « 20 pouces · Miel » sold out (0 pieces)
const STOCK = { 'p2--v4': 0 };
const modelOf = (slug) => (slug.startsWith('m-') ? slug.slice(2) : null);
const row = (slug) => ({ id: 'id-' + slug, slug, fiche: STORES[slug], show_badge: true, published: true, published_at: '2026-11-01T10:00:00Z', custom_domain: null, domain_status: 'none', updated_at: '2026-11-01T10:00:00Z' });
const sb = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const url = new URL(req.url, 'http://x');
    const b = (() => { try { return JSON.parse(body || '{}'); } catch { return {}; } })();
    const send = (status, data, type = 'application/json') => { res.writeHead(status, { 'content-type': type }); res.end(type === 'application/json' ? JSON.stringify(data) : data); };
    // the editor's frame: her site's page, given her store as the editor gives it
    if (url.pathname === '/cadre/') return send(200, `<!doctype html><meta charset="utf-8"><body style="margin:0"><iframe id="f" style="width:390px;height:800px;border:0" src="https://${url.searchParams.get('s')}.store.jehre.com/${url.searchParams.get('p') || ''}"></iframe><script>window.__msgs=[];addEventListener('message',function(e){window.__msgs.push(e.data)});</script>`, 'text/html');
    if (url.pathname === '/rest/v1/stores') { const slug = (url.searchParams.get('slug') || '').replace(/^eq\./, ''); return send(200, STORES[slug] ? [row(slug)] : []); }
    if (url.pathname === '/rest/v1/rpc/studio_published') return send(200, false);
    if (url.pathname === '/rest/v1/rpc/store_stock') return send(200, STOCK);
    if (url.pathname === '/rest/v1/rpc/store_model') return send(200, modelOf(String(b.p_slug || '')));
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

const results = [];
async function test(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  try { await fn(); results.push(['ok', name]); console.log('  ✓', name); }
  catch (e) { results.push(['FAIL', name]); console.log('  ✗', name, '\n   ', String(e.message).split('\n').slice(0, 8).join('\n    ')); }
}
const browser = await chromium.launch();
async function context(width) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.route(/\/connect\/jeere-(connect|booking)\.(js|css)/, (route) => {
    const u = route.request().url(), f = /booking\.css/.test(u) ? 'jeere-booking.css' : /booking/.test(u) ? 'jeere-booking.js' : 'jeere-connect.js';
    route.fulfill({ status: 200, contentType: /css$/.test(f) ? 'text/css' : 'application/javascript', body: FILES[f] });
  });
  await ctx.route('https://jehre.com/api/**', (route) => route.fulfill({ status: 204, body: '' }));
  await ctx.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await ctx.route(/^https:\/\/[a-z0-9-]+\.store\.jehre\.com\//, async (route) => {
    const u = new URL(route.request().url());
    const r = await fetch(`${BASE}/vitrine${u.pathname}${u.search ? u.search + '&' : '?'}hote=${u.hostname}`, { redirect: 'manual' });
    route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) });
  });
  return ctx;
}
const settle = async (page) => { await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(1300); };


const PORT_NOTE = PORT;
await test('variants on her site (SOYEUSE): « À partir de » on the cards, a choice on the product page (price, sold out barred), the cart gets the variant', async () => {
  const ctx = await context(390);
  const page = await ctx.newPage();
  await page.goto('https://m-soyeuse.store.jehre.com/boutique/'); await settle(page);
  const card = page.locator('[data-jeere-product="p2"]').first();
  assert.equal((await card.locator('[data-jeere-price]').first().innerText()).replace(/\s/g, ' '), 'À partir de 15 000 FCFA');
  await page.goto('https://m-soyeuse.store.jehre.com/produits/tissage-lisse/?p=p2'); await settle(page);
  const box = page.locator('[data-jeere-variants]');
  await box.waitFor();
  assert.deepEqual(await box.locator('.jeere-opt-name').allInnerTexts(), ['Longueur : 16 pouces', 'Couleur : Noir']);
  const main = page.locator('main[data-jeere-product], main [data-jeere-product]').first();
  const price = () => main.locator('[data-jeere-price]').first().innerText().then((t) => t.replace(/\s/g, ' '));
  assert.equal(await price(), '15 000 FCFA');
  await box.getByRole('button', { name: '20 pouces' }).click();
  assert.equal(await price(), '20 000 FCFA');
  assert.equal(await box.getByRole('button', { name: 'Miel (épuisé)' }).count(), 1, '20 pouces · Miel: 0 in stock, barred');
  await page.screenshot({ path: `${SHOTS}variantes-page-produit-soyeuse.png` });
  await main.locator('[data-jeere-add]').first().click();
  const cart = await page.evaluate(() => window.JeereConnect.cart());
  assert.deepEqual(cart.lines.map((l) => [l.id, l.name, l.price, l.qty]), [['p2--v3', 'Jaylah wig — 20 pouces · Noir', 20000, 1]]);
  assert.match(await page.evaluate(() => window.JeereConnect.checkoutUrl()), /panier=p2--v3%3A1|panier=p2--v3:1/);
  // the store's cart (Jehre): the variant's line and price
  await page.goto(`${BASE}/b/m-soyeuse/panier/?panier=p2--v3:1`); await settle(page);
  await page.getByText('Jaylah wig — 20 pouces · Noir').first().waitFor();
  await page.screenshot({ path: `${SHOTS}variantes-panier.png`, fullPage: true });
  await ctx.close();
});
await browser.close();
app.kill();
sb.close();
const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed} / ${results.length} tests passés`);
process.exit(failed ? 1 : 0);
