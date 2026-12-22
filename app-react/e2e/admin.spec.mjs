// Jehre E2E — the dashboard, the editor and the native checkout, on a computer (1440 × 900) and a phone (390 × 844).
// Each page is captured (attached to the report, and kept in test-results/captures/) and checked:
//   - nothing scrolls sideways (scrollWidth <= clientWidth);
//   - the active item of the menu has no black ground and is not cut;
//   - a focused control shows ONE focus mark (never an outline AND a ring);
//   - every request for a store's data names HER store only (store_id / id);
//   - the editor shows its spacing controls in px;
//   - the order is made on Jehre from start to end (never « Commander sur WhatsApp »).
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { open, world } from './mock.mjs';

const BASE = process.env.BASE;
const CAPTURES = new URL('../test-results/captures/', import.meta.url).pathname;
mkdirSync(CAPTURES, { recursive: true });
// [name, address, under « Plus » on a phone (no tab of its own there)]
const PAGES = [
  ['accueil', '/admin/', false],
  ['commandes', '/admin/commandes/', false],
  ['produits', '/admin/produits/', false],
  ['clients', '/admin/clients/', true],
  ['paiements', '/admin/paiements/', true],
  ['parametres', '/admin/parametres/', true],
];

/** the page under test, captured when a check fails (the context is ours, not the runner's) */
let current = null;
test.afterEach(async ({}, info) => {
  if (current && info.status !== info.expectedStatus) {
    const body = await current.screenshot({ fullPage: true }).catch(() => null);
    if (body) await info.attach('echec', { body, contentType: 'image/png' });
  }
  current = null;
});

async function openAs(browser, info, w) {
  const { viewport, isMobile, hasTouch } = info.project.use;
  const o = await open(browser, viewport, w, { ctxOpts: { isMobile: !!isMobile, hasTouch: !!hasTouch } });
  current = o.page;
  return o;
}
async function capture(page, info, name) {
  const file = `${CAPTURES}${info.project.name}-${name}.png`;
  await page.screenshot({ path: file, fullPage: true });
  await info.attach(name, { path: file, contentType: 'image/png' });
}

/* ------------------------------------------------------------------ the checks */

async function noSidewaysScroll(page) {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(r.sw, `scrollWidth ${r.sw} > clientWidth ${r.cw}`).toBeLessThanOrEqual(r.cw);
}

async function activeItemClean(page) {
  const items = await page.evaluate(() => {
    const rgb = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const [r, g, b, a = 1] = m[1].split(',').map((x) => parseFloat(x)); return { r, g, b, a }; };
    const dark = (c) => { const x = rgb(c); return !!x && x.a > 0.5 && (0.2126 * x.r + 0.7152 * x.g + 0.0722 * x.b) / 255 < 0.25; };
    return [...document.querySelectorAll('a[aria-current="page"]')].filter((a) => a.getBoundingClientRect().width > 0 && getComputedStyle(a).visibility !== 'hidden').map((a) => {
      // its menu: the first box around it that has a size (a <nav> may be display: contents)
      const nav = a.closest('nav, [role="navigation"]') ?? document.body;
      let frame = a.parentElement; while (frame && frame !== document.body && frame.getBoundingClientRect().width < a.getBoundingClientRect().width) frame = frame.parentElement;
      const box = a.getBoundingClientRect(), nb = (frame ?? document.body).getBoundingClientRect();
      // the moving pill under the active item (usePill) counts as its ground
      const pill = nav.querySelector('[data-pill]');
      const label = a.querySelector('span') ?? a;
      return {
        text: (a.textContent ?? '').trim(),
        darkGround: dark(getComputedStyle(a).backgroundColor) || (!!pill && pill.getBoundingClientRect().width > 0 && dark(getComputedStyle(pill).backgroundColor)),
        // (a word hidden on purpose, icons only on a phone: not a cut)
        cut: (label.clientWidth > 2 && label.scrollWidth > label.clientWidth + 1) || box.left < nb.left - 1 || box.right > nb.right + 1,
      };
    });
  });
  expect(items.length, 'an active item in the menu').toBeGreaterThan(0);
  for (const it of items) {
    expect(it.darkGround, `« ${it.text} »: no black ground`).toBe(false);
    expect(it.cut, `« ${it.text} »: not cut`).toBe(false);
  }
}

async function oneFocusMark(page) {
  await page.locator('body').click({ position: { x: 1, y: 1 } }).catch(() => {});
  const seen = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    const r = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body || !(el instanceof HTMLElement)) return null;
      const on = getComputedStyle(el), outline = on.outlineStyle !== 'none' && parseFloat(on.outlineWidth) > 0, ring = on.boxShadow;
      el.blur();
      const off = getComputedStyle(el).boxShadow;
      el.focus({ preventScroll: true });
      return { what: el.getAttribute('aria-label') || (el.textContent ?? '').trim().slice(0, 30) || el.tagName, double: outline && ring !== 'none' && ring !== off };
    });
    if (r) seen.push(r);
  }
  for (const r of seen) expect(r.double, `« ${r.what} »: one focus mark (an outline, or a ring, not both)`).toBe(false);
}

function onlyHerStore(w) {
  const mine = new Set(w.stores.map((s) => s.id));
  const bad = [];
  for (const c of w.calls) {
    if (!c.path.startsWith('/rest/v1/') || c.method !== 'GET') continue;
    const q = decodeURIComponent(c.query ?? '');
    for (const m of q.matchAll(/store_id=(?:eq\.([^&]+)|in\.\(([^)]*)\))/g)) for (const id of (m[1] ?? m[2]).split(',')) if (!mine.has(id.replace(/"/g, ''))) bad.push(`${c.path}${q}`);
    // a public store read by its address (a model's demo: published=is.true) is public; HER rows go by id
    if (c.path === '/rest/v1/stores' && !/(^|[?&])id=(eq|in)\./.test(q) && !(/slug=eq\./.test(q) && /published=is\.true/.test(q))) bad.push(`${c.path}${q} (sans filtre de boutique)`);
    if (c.path === '/rest/v1/orders' && !/store_id=/.test(q)) bad.push(`${c.path}${q} (sans store_id)`);
  }
  expect(bad, 'every request names her store only').toEqual([]);
}

/* ------------------------------------------------------------------ the six pages of the dashboard */

for (const [name, path, underMore] of PAGES) {
  test(`tableau de bord · ${name}`, async ({ browser }, info) => {
    const w = world();
    const { page, ctx, errors } = await openAs(browser, info, w);
    await page.goto(`${BASE}${path}`);
    await page.locator('main').first().waitFor();
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(600);
    await capture(page, info, name);
    await noSidewaysScroll(page);
    if (!(underMore && info.project.name === 'telephone')) await activeItemClean(page);
    await oneFocusMark(page);
    onlyHerStore(w);
    expect(errors).toEqual([]);
    await ctx.close();
  });
}

/* ------------------------------------------------------------------ the editor */

test('éditeur · /admin/editeur/ (contrôles en px)', async ({ browser }, info) => {
  const w = world();
  w.models = [{ model: 'soyeuse', install: false }];
  w.stores[0].fiche.store.model = 'soyeuse';
  const { page, ctx, errors } = await openAs(browser, info, w);
  await page.goto(`${BASE}/admin/editeur/`);
  const site = page.frameLocator('iframe[title="Votre site"]');
  await site.locator('[data-jeere-pickable]').first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(800);
  await capture(page, info, 'editeur');
  await noSidewaysScroll(page);
  if (info.project.name === 'telephone') { onlyHerStore(w); expect(errors).toEqual([]); await ctx.close(); return; }   // the px controls: on a computer
  // a text chosen: its spacing, in px
  const para = site.locator('p', { hasText: 'Des cheveux humains bruts' }).first();
  await para.scrollIntoViewIfNeeded();
  const style = page.getByRole('region', { name: 'Style du texte choisi' });
  for (let i = 0; i < 5 && !(await style.isVisible()); i++) { await page.waitForTimeout(700); await para.click(); await style.waitFor({ timeout: 2000 }).catch(() => {}); }
  const space = style.getByRole('group', { name: 'Espacement' });
  await expect(space.getByLabel('Dessous', { exact: true })).toBeVisible();
  await expect(space.getByText('px', { exact: true }).first()).toBeVisible();
  await capture(page, info, 'editeur-px');
  await noSidewaysScroll(page);
  onlyHerStore(w);
  expect(errors).toEqual([]);
  await ctx.close();
});

/* ------------------------------------------------------------------ the classic dashboard */

test('tableau de bord classique · /admin-classique/', async ({ page }, info) => {
  current = page;
  // the isolated session never reaches the real site: a redirect to jehre.com stops here
  let left = '';
  await page.route('https://jehre.com/**', (route) => { left = route.request().url(); return route.fulfill({ status: 404, body: '' }); });
  const r = await page.goto(`${BASE}/admin-classique/`);
  await page.waitForLoadState('networkidle').catch(() => {});
  const missing = !!left || !r || r.status() === 404 || !(await page.locator('main h1, main h2, h1').count());
  test.skip(missing, `La page /admin-classique/ n’existe pas dans l’app${left ? ' (elle renvoie vers ' + left + ')' : ''} : à créer ou à retirer de la liste.`);
  await capture(page, info, 'admin-classique');
  await noSidewaysScroll(page);
});

/* ------------------------------------------------------------------ the native checkout */

test('paiement natif · panier → commande → confirmation, sans WhatsApp pour commander', async ({ page }, info) => {
  current = page;
  const placed = [];
  await page.addInitScript(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u ?? '')); return null; }; });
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
  await capture(page, info, 'paiement');
  await noSidewaysScroll(page);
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
  await capture(page, info, 'commande-enregistree');
  await noSidewaysScroll(page);
});
