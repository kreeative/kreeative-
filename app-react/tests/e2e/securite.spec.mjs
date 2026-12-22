// Jehre E2E — what money depends on, on a computer and a phone:
//   - the dashboard asks for HER store only: every request names her store (store_id / id), never another one;
//   - the order is made on Jehre from start to end: cart → checkout → order recorded → confirmation, never
//     « Commander sur WhatsApp » (WhatsApp only for a question, or her receipt once the order is recorded).
// Supabase is answered in the browser (mock-admin.mjs) and for the server (stand-in.mjs): nothing real is touched.
import { test, expect } from '@playwright/test';
import { open, world } from './mock-admin.mjs';

const BASE = process.env.BASE;
const PAGES = [['accueil', '/admin/'], ['commandes', '/admin/commandes/'], ['produits', '/admin/produits/'], ['clients', '/admin/clients/'], ['paiements', '/admin/paiements/'], ['parametres', '/admin/parametres/']];

let current = null;
test.afterEach(async ({}, info) => {
  if (current && info.status !== info.expectedStatus) {
    const body = await current.screenshot({ fullPage: true }).catch(() => null);
    if (body) await info.attach('echec', { body, contentType: 'image/png' });
  }
  current = null;
});

function onlyHerStore(w) {
  const mine = new Set(w.stores.map((s) => s.id));
  const bad = [];
  for (const c of w.calls) {
    if (!c.path.startsWith('/rest/v1/') || c.method !== 'GET') continue;
    const q = decodeURIComponent(c.query ?? '');
    for (const m of q.matchAll(/store_id=(?:eq\.([^&]+)|in\.\(([^)]*)\))/g)) for (const id of (m[1] ?? m[2]).split(',')) if (!mine.has(id.replace(/"/g, ''))) bad.push(`${c.path}${q}`);
    // her rows go by id; a public store read by its address (a model's demo, published=is.true) is public
    if (c.path === '/rest/v1/stores' && !/(^|[?&])id=(eq|in)\./.test(q) && !(/slug=eq\./.test(q) && /published=is\.true/.test(q))) bad.push(`${c.path}${q} (sans filtre de boutique)`);
    if (c.path === '/rest/v1/orders' && !/store_id=/.test(q)) bad.push(`${c.path}${q} (sans store_id)`);
  }
  expect(bad, 'every request names her store only').toEqual([]);
}

for (const [name, path] of PAGES) {
  test(`isolation store_id · ${name}`, async ({ browser }, info) => {
    const w = world();
    const { viewport, isMobile, hasTouch } = info.project.use;
    const { page, ctx, errors } = await open(browser, viewport, w, { ctxOpts: { isMobile: !!isMobile, hasTouch: !!hasTouch } });
    current = page;
    await page.goto(`${BASE}${path}`);
    await page.locator('main').first().waitFor();
    await page.waitForLoadState('networkidle').catch(() => {});
    expect(w.calls.some((c) => c.path.startsWith('/rest/v1/')), 'the page read its data').toBe(true);
    onlyHerStore(w);
    await expect(page.getByText('autre', { exact: true })).toHaveCount(0);   // the other store the stand-in offers
    expect(errors).toEqual([]);
    await ctx.close();
  });
}

test('paiement natif · panier → commande → confirmation, sans WhatsApp pour commander', async ({ page }, info) => {
  current = page;
  const placed = [];
  await page.addInitScript(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u ?? '')); return null; }; });
  await page.route('https://jehre.com/**', (route) => route.fulfill({ status: 404, body: '' }));
  await page.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', async (route) => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const url = new URL(req.url()), body = (() => { try { return JSON.parse(req.postData() ?? '{}'); } catch { return {}; } })();
    if (url.pathname === '/functions/v1/orders' && body.action === 'place') { placed.push(body); return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ ok: true, number: 9, total: 46500, currency: 'XOF', orderId: 'o9' }) }); }
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });
  await page.goto(`${BASE}/b/boutique-e2e/paiement/?panier=p1:1`);
  await page.locator('.jst-co-summary .jst-mini').first().waitFor();
  await expect(page.getByText('Commander sur WhatsApp')).toHaveCount(0);
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(r.sw).toBeLessThanOrEqual(r.cw);
  await page.locator('select[data-jst-field="commune"]').selectOption('Cocody');
  await page.getByLabel('Nom', { exact: true }).fill('Awa');
  await page.getByLabel('Téléphone WhatsApp').fill('07 08 09 10 11');
  await page.getByRole('radio', { name: /Paiement à la livraison/ }).click();
  await page.locator('[data-jst-action="order"]').click();
  await expect(page.getByRole('heading', { name: 'Commande n° 9 enregistrée !' })).toBeVisible();
  expect(placed.length).toBe(1);
  expect(placed[0].slug).toBe('boutique-e2e');
  expect(placed[0].payment).toBe('Paiement à la livraison');
  expect(await page.evaluate(() => window.__opened.filter((u) => u.includes('wa.me')))).toEqual([]);
  await info.attach('commande-enregistree', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
});
