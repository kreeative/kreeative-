// The public gallery of templates (jehre.com/modeles/), a template's page (/modeles/t/<id>/) and a designer's public
// page (/designers/<pseudo>/), in a real browser, against the built app. Supabase is answered by this file with the
// two public views of the migration 20261213100000_jeere_gallery.sql (validated templates of public profiles only):
// nothing is read from or written to the real database. The demos and the captures are served from this repository.
//   node tests/gallery.test.mjs     (BASE=http://localhost:3100 by default; CAPTURES=<folder> for the shots)
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://localhost:3100';
const SHOTS = new URL('./shots/', import.meta.url).pathname;
const CAPTURES = process.env.CAPTURES ? process.env.CAPTURES.replace(/\/?$/, '/') : SHOTS;
const JEERE = new URL('../../concepts/jeere/', import.meta.url).pathname;
const SB = 'https://aezchxfvzfoqlvzchqyk.supabase.co';
mkdirSync(SHOTS, { recursive: true }); mkdirSync(CAPTURES, { recursive: true });

const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg' };
const file = (route, path) => existsSync(path) ? route.fulfill({ status: 200, contentType: TYPES[path.split('.').pop()] ?? 'application/octet-stream', body: readFileSync(path) }) : route.fulfill({ status: 404, body: 'not found' });
const GOOD = 'https://kora-demo.example/';
const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
let CAPTURE = Buffer.alloc(0);

const AWA = 'aaaaaaaa-1111-4111-8111-111111111111', YAO = 'bbbbbbbb-2222-4222-8222-222222222222', NOPAGE = 'cccccccc-3333-4333-8333-333333333333';
const PAGES = [{ path: '', name: 'Accueil', role: 'accueil' }, { path: 'catalogue/', name: 'Catalogue', role: 'catalogue' }, { path: 'produit/', name: 'Produit', role: 'produit' }, { path: 'commande/', name: 'Commande', role: 'commande' }];
const T = (id, designer_id, name, trade, price, over = {}) => ({ id, designer_id, name, trade, kind: 'boutique', style: 'Doux', price, demo_url: GOOD, pages: PAGES, shots: [`${designer_id}/${id}/capture-1.png`], status: 'valide', published_at: ago(10), ...over });
const world = () => ({
  calls: [],
  designers: [
    { id: AWA, handle: 'studio-awa', public_name: 'Studio Awa', country: 'Sénégal', portfolio: 'https://behance.net/studio-awa', bio: 'Des sites doux pour les marques de beauté.', photo: `${SB}/storage/v1/object/public/store-media/${AWA}/photo.webp`, status: 'actif' },
    { id: YAO, handle: 'yao', public_name: 'Yao Studio', country: 'Togo', portfolio: 'https://yao.example', bio: null, photo: null, status: 'actif' },
    { id: NOPAGE, handle: null, public_name: 'Sans Pseudo', country: 'Mali', portfolio: 'https://x.example', bio: null, photo: null, status: 'actif' },
  ],
  templates: [
    T('eeeeeeee-0000-4000-8000-00000000000a', AWA, 'KORA', 'Beauté', 45000, { published_at: ago(2) }),
    T('eeeeeeee-0000-4000-8000-00000000000b', AWA, 'BAOBAB', 'Mode', 120000, { style: 'Audacieux', published_at: ago(30) }),
    T('eeeeeeee-0000-4000-8000-00000000000f', AWA, 'SAHEL', 'Traiteur', 180000, { kind: 'rendez-vous', style: 'Luxe', published_at: ago(5) }),
    T('ffffffff-0000-4000-8000-00000000000e', YAO, 'ZÉBU', 'Déco', 30000, { style: 'Minimal', published_at: ago(1) }),
    // never in the gallery: waiting, refused, a draft, and a designer without a public page
    T('eeeeeeee-0000-4000-8000-0000000000c1', AWA, 'LAGUNE', 'Traiteur', 30000, { status: 'refuse' }),
    T('eeeeeeee-0000-4000-8000-0000000000c2', AWA, 'NOVA', 'Bijoux', 60000, { status: 'brouillon' }),
    T('eeeeeeee-0000-4000-8000-0000000000c3', YAO, 'ATTENTE', 'Fleurs', 40000, { status: 'en_attente' }),
    T('eeeeeeee-0000-4000-8000-0000000000c4', NOPAGE, 'CACHÉ', 'Fleurs', 40000),
  ],
});
// the two views of the migration
const publicDesigners = (w) => w.designers.filter((d) => d.status === 'actif' && d.handle).map(({ status, ...d }) => d);
const publicTemplates = (w) => w.templates.filter((t) => t.status === 'valide' && publicDesigners(w).some((d) => d.id === t.designer_id)).map(({ status, ...t }) => t);
const HIDDEN = ['LAGUNE', 'NOVA', 'ATTENTE', 'CACHÉ', 'Sans Pseudo'];

async function open(browser, viewport, w, { scale = 2 } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale, locale: 'fr-FR' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await ctx.route('https://jehre.com/connect/**', (route) => file(route, JEERE + 'connect/' + new URL(route.request().url()).pathname.replace(/^\/connect\//, '').replace(/\/$/, '/index.html')));
  await ctx.route('https://jehre.com/studio/**', (route) => file(route, JEERE + new URL(route.request().url()).pathname.replace(/^\//, '')));
  await ctx.route(`${GOOD}**`, (route) => file(route, JEERE + 'connect/depart/' + new URL(route.request().url()).pathname.replace(/^\//, '').replace(/\/$/, '/index.html').replace(/^$/, 'index.html')));
  const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
  await ctx.route(`${SB}/**`, async (route) => {
    const req = route.request(), url = new URL(req.url()), p = url.pathname, method = req.method();
    if (method === 'OPTIONS') return json(route, 204, {});
    w.calls.push({ method, path: p, query: url.search });
    if (p === '/auth/v1/user') return json(route, 401, {});
    const q = [...url.searchParams].filter(([k]) => !['select', 'order', 'limit'].includes(k));
    const match = (row) => q.every(([k, v]) => v.startsWith('eq.') ? String(row[k]) === v.slice(3) : v.startsWith('neq.') ? String(row[k]) !== v.slice(4) : v.startsWith('in.(') ? v.slice(4, -1).split(',').map((x) => x.replace(/"/g, '')).includes(String(row[k])) : true);
    const one = (req.headers().accept ?? '').includes('vnd.pgrst.object');
    const out = (rows) => (one ? (rows[0] ? json(route, 200, rows[0]) : json(route, 406, { code: 'PGRST116' })) : json(route, 200, rows));
    // only the two views can be read by a visitor
    if (p === '/rest/v1/gallery_designers') return out(publicDesigners(w).filter(match));
    if (p === '/rest/v1/gallery_templates') return out(publicTemplates(w).filter(match).sort((a, b) => (b.published_at ?? '').localeCompare(a.published_at ?? '')));
    if (p.startsWith('/rest/v1/designer')) return json(route, 401, { message: 'permission denied' });
    if (p === '/storage/v1/object/sign/designer-files' && method === 'POST') {
      const asked = JSON.parse(req.postData() ?? '{}').paths ?? [];
      const ok = new Set(publicTemplates(w).flatMap((t) => t.shots));
      (w.signed ??= []).push(...asked);
      return json(route, 200, asked.map((x) => ok.has(x) ? { path: x, signedURL: `/object/sign/designer-files/${x}?token=t`, error: null } : { path: x, signedURL: null, error: 'Object not found' }));
    }
    if (p.startsWith('/storage/v1/object/')) return route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: CAPTURE });
    return json(route, 404, { message: 'not mocked: ' + p });
  });
  return { ctx, page, errors };
}

const results = [];
async function test(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  try { await fn(); results.push(['ok', name]); console.log('  ✓', name); }
  catch (e) { results.push(['FAIL', name]); console.log('  ✗', name, '\n   ', String(e.message).split('\n').slice(0, 6).join(' / ')); }
}
const noOverflow = async (page, what) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, `${what}: the page must not scroll sideways`);
const atWidths = async (page, what) => { for (const width of [360, 390, 1440]) { await page.setViewportSize({ width, height: width < 800 ? 800 : 900 }); await page.waitForTimeout(150); await noOverflow(page, `${what} at ${width}`); } };
const names = (page, label = 'Templates') => page.getByRole('list', { name: label }).locator('article').evaluateAll((a) => a.map((x) => x.getAttribute('aria-label')));
const noneHidden = async (page) => { const text = await page.locator('body').innerText(); for (const h of HIDDEN) assert.ok(!text.includes(h), `« ${h} » must not be shown`); };
const browser = await chromium.launch();
const DESK = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 };
const KREEATIVE = ['ANSE', 'MICHOU', 'REGARD', 'SÈVE', 'SOYEUSE', 'VERNIE', 'MINUIT'];

{
  const { ctx, page } = await open(browser, { width: 1280, height: 2400 }, world(), { scale: 1 });
  await page.goto(GOOD); await page.waitForTimeout(600);
  CAPTURE = await page.screenshot({ type: 'png' });
  await ctx.close();
}

await test('the gallery: the 7 models of Kreeative and the validated templates, never one that is not validated; one floating card each', async () => {
  const w = world();
  const { ctx, page, errors } = await open(browser, DESK, w);
  await page.goto(`${BASE}/modeles/`);
  await page.getByRole('heading', { level: 1, name: 'Les templates Jehre' }).waitFor();
  await page.getByRole('list', { name: 'Templates' }).locator('article').nth(10).waitFor();
  assert.deepEqual(await names(page), [...KREEATIVE, 'ZÉBU', 'KORA', 'SAHEL', 'BAOBAB']);
  await noneHidden(page);
  // the captures asked are those of validated templates only
  assert.ok((w.signed ?? []).every((x) => !/c[1-4]\//.test(x)), (w.signed ?? []).join(', '));
  // a card: its capture, name, trade, price, designer (her page); a model of Kreeative opens its live demo
  const kora = page.locator('article[aria-label="KORA"]');
  assert.match((await kora.innerText()).replace(/\s/g, ' '), /KORA[\s\S]*Beauté[\s\S]*Studio Awa[\s\S]*45 000 FCFA/);
  assert.equal(await kora.getByRole('link', { name: 'KORA' }).getAttribute('href'), '/modeles/t/eeeeeeee-0000-4000-8000-00000000000a/');
  assert.equal(await kora.getByRole('link', { name: 'Studio Awa' }).getAttribute('href'), '/designers/studio-awa/');
  assert.equal(await page.locator('article[aria-label="SÈVE"]').getByRole('link', { name: 'SÈVE' }).getAttribute('href'), '/modeles/seve/');
  assert.match(await page.locator('article[aria-label="SÈVE"]').innerText(), /Kreeative/);
  // the cards are separate: nothing around them draws a block
  const around = await page.evaluate(() => { const out = []; let el = document.querySelector('ul[aria-label="Templates"]'); while (el && el.tagName !== 'MAIN') { const c = getComputedStyle(el); out.push(c.backgroundColor === 'rgba(0, 0, 0, 0)' && c.boxShadow === 'none'); el = el.parentElement; } return out; });
  assert.ok(around.every(Boolean));
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${CAPTURES}galerie-1440.png` });
  await atWidths(page, 'gallery');
  await page.setViewportSize(PHONE); await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(400);
  await page.screenshot({ path: `${CAPTURES}galerie-iphone14.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('the gallery: search (name, trade, style, designer), the tabs, the four filters (several choices each)', async () => {
  const { ctx, page, errors } = await open(browser, DESK, world());
  await page.goto(`${BASE}/modeles/`);
  await page.getByRole('list', { name: 'Templates' }).locator('article').nth(10).waitFor();
  const search = page.getByLabel('Rechercher un template');
  await search.fill('kora'); assert.deepEqual(await names(page), ['KORA']);
  await search.fill('studio awa'); assert.deepEqual(await names(page), ['KORA', 'SAHEL', 'BAOBAB']);
  await search.fill('audacieux'); assert.deepEqual(await names(page), ['MICHOU', 'BAOBAB']);
  await search.fill('deco'); assert.deepEqual(await names(page), ['ZÉBU']);
  await search.fill('rien de tel'); await page.getByText('Aucun template ne correspond.').waitFor();
  await page.getByRole('button', { name: 'Tout effacer' }).last().click();
  assert.equal(await search.inputValue(), '');
  // tabs
  const tab = (n) => page.getByRole('group', { name: 'Trier' }).getByRole('button', { name: n });
  await tab('Par Kreeative').click(); assert.deepEqual(await names(page), KREEATIVE);
  await tab('Nouveaux').click(); assert.deepEqual((await names(page)).slice(0, 4), ['ZÉBU', 'KORA', 'SAHEL', 'BAOBAB']);
  await tab('Petits prix').click();
  const small = await names(page);
  assert.deepEqual(small.slice(0, 1), ['ZÉBU']); assert.ok(!small.includes('ANSE') && !small.includes('MICHOU') && !small.includes('BAOBAB'));
  await tab('Populaires').click();
  // the filters: ONE row of four drop-down buttons; each list can take several choices, Escape closes it
  const row = page.getByRole('group', { name: 'Filtres' });
  assert.deepEqual((await row.getByRole('button').allInnerTexts()).map((x) => x.trim()), ['Métier', 'Type', 'Prix', 'Style']);
  const btn = (n) => row.getByRole('button', { name: new RegExp(`^${n}`) });
  const tick = async (menu, ...opts) => {
    await btn(menu).click();
    const list = page.getByRole('listbox', { name: menu });
    for (const o of opts) await list.getByRole('option', { name: o, exact: true }).click();
    await page.keyboard.press('Escape');
    await list.waitFor({ state: 'detached' });
  };
  await tick('Type', 'Rendez-vous'); assert.deepEqual(await names(page), ['REGARD', 'VERNIE', 'MINUIT', 'SAHEL']);
  await tick('Prix', 'Plus de 150 000'); assert.deepEqual(await names(page), ['SAHEL']);
  await row.getByRole('button', { name: 'Effacer' }).click();
  assert.equal(await row.getByRole('button', { name: 'Effacer' }).count(), 0);
  await tick('Style', 'Luxe'); assert.deepEqual(await names(page), ['ANSE', 'MINUIT', 'SAHEL']);
  await tick('Style', 'Doux'); assert.deepEqual(await names(page), ['ANSE', 'SÈVE', 'VERNIE', 'MINUIT', 'KORA', 'SAHEL']);
  await tick('Style', 'Luxe', 'Doux');
  await tick('Métier', 'Mode'); await tick('Prix', 'Moins de 50 000'); await page.getByText('Aucun template ne correspond.').waitFor();
  await row.getByRole('button', { name: 'Effacer' }).click();
  await tick('Prix', '50 000 à 150 000');
  assert.deepEqual(await names(page), ['MICHOU', 'REGARD', 'SÈVE', 'SOYEUSE', 'VERNIE', 'MINUIT', 'BAOBAB']);
  // the filters add up with the search and the tabs
  await search.fill('awa'); assert.deepEqual(await names(page), ['BAOBAB']);
  await tab('Petits prix').click(); await page.getByText('Aucun template ne correspond.').waitFor();
  await tab('Populaires').click(); await search.fill('');
  await row.getByRole('button', { name: 'Effacer' }).click();
  await page.setViewportSize({ width: 360, height: 800 }); await noOverflow(page, 'filters at 360');
  assert.deepEqual(errors, []); await ctx.close();
});

await test('the filters: « Métier » opens a list in light glass that scrolls (no bar drawn), two trades ticked, « Métier · 2 » in the rainbow, « Effacer »; the keyboard; on a phone the list opens at the bottom', async () => {
  const { ctx, page, errors } = await open(browser, DESK, world());
  await page.goto(`${BASE}/modeles/`);
  await page.getByRole('list', { name: 'Templates' }).locator('article').nth(10).waitFor();
  const row = page.getByRole('group', { name: 'Filtres' });
  await page.evaluate(() => window.scrollTo(0, 300)); await page.waitForTimeout(200);
  await page.screenshot({ path: `${CAPTURES}filtres-fermes-1440.png` });
  // the four buttons are on one row
  const tops = await row.getByRole('button').evaluateAll((b) => b.map((x) => Math.round(x.getBoundingClientRect().top)));
  assert.equal(new Set(tops).size, 1, 'one row');
  const metier = row.getByRole('button', { name: /^Métier/ });
  await metier.click();
  assert.equal(await metier.getAttribute('aria-expanded'), 'true');
  const list = page.getByRole('listbox', { name: 'Métier' });
  assert.equal(await list.getAttribute('aria-multiselectable'), 'true');
  const look = await list.evaluate((el) => { const c = getComputedStyle(el); return { h: el.clientHeight, sh: el.scrollHeight, bar: el.offsetWidth - el.clientWidth, sw: c.scrollbarWidth, blur: c.backdropFilter || c.webkitBackdropFilter, oy: c.overflowY }; });
  assert.ok(look.h <= 322, `at most ~320 px (${look.h})`); assert.ok(look.sh > look.h, 'the list scrolls');
  assert.equal(look.bar, 0, 'no scrollbar drawn'); assert.equal(look.sw, 'none'); assert.match(look.blur, /blur/); assert.equal(look.oy, 'auto');
  // scroll down, tick two trades
  await list.evaluate((el) => { el.scrollTop = el.scrollHeight; }); await page.waitForTimeout(200);
  await list.getByRole('option', { name: 'Streetwear', exact: true }).click();
  await list.getByRole('option', { name: 'Mode', exact: true }).click();
  assert.equal(await list.getByRole('option', { name: 'Mode', exact: true }).getAttribute('aria-selected'), 'true');
  assert.equal(await list.isVisible(), true, 'a choice does not close it');
  assert.deepEqual(await names(page), ['MICHOU', 'BAOBAB']);
  await page.getByText('2 templates').waitFor();
  await page.screenshot({ path: `${CAPTURES}menu-metier-ouvert-1440.png` });
  // a click beside it closes it; the button says what is chosen, in the rainbow
  await page.mouse.click(5, 300);
  await list.waitFor({ state: 'detached' });
  assert.equal(await metier.innerText(), 'Métier · 2');
  assert.match(await metier.evaluate((el) => getComputedStyle(el).backgroundImage), /linear-gradient[\s\S]*linear-gradient/);
  // the keyboard: Enter opens, the arrows move, Space ticks, Escape closes (back on the button)
  await metier.focus(); await page.keyboard.press('Enter');
  await list.waitFor();
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Space');
  assert.equal(await list.locator('[aria-selected="true"]').count(), 3);
  await page.keyboard.press('Escape'); await list.waitFor({ state: 'detached' });
  assert.equal(await metier.evaluate((el) => el === document.activeElement), true);
  assert.equal(await metier.innerText(), 'Métier · 3');
  await row.getByRole('button', { name: 'Effacer' }).click();
  assert.equal(await metier.innerText(), 'Métier');
  assert.equal((await names(page)).length, 11);
  await atWidths(page, 'filters');
  // a phone: the row scrolls sideways (no bar drawn); the list opens full width at the bottom
  await page.setViewportSize(PHONE); await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(300);
  const r = await row.evaluate((el) => { const c = getComputedStyle(el); return { oy: c.overflowX, sw: c.scrollbarWidth, bar: el.offsetHeight - el.clientHeight }; });
  assert.equal(r.oy, 'auto'); assert.equal(r.sw, 'none'); assert.equal(r.bar, 0);
  await page.evaluate(() => { document.querySelector('[aria-label="Filtres"]').scrollIntoView({ block: 'center' }); }); await page.waitForTimeout(200);
  await page.screenshot({ path: `${CAPTURES}filtres-iphone14.png` });
  await metier.click();
  await list.waitFor(); await page.waitForTimeout(400);
  const box = await list.boundingBox();
  assert.ok(box.x <= 13 && box.x + box.width >= PHONE.width - 13, 'full width');
  assert.ok(box.y + box.height >= PHONE.height - 40, 'at the bottom');
  await list.getByRole('option', { name: 'Beauté', exact: true }).click();
  await page.screenshot({ path: `${CAPTURES}menu-metier-iphone14.png` });
  await noOverflow(page, 'menu open on a phone');
  await page.keyboard.press('Escape');
  assert.deepEqual(await names(page), ['KORA']);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('a template’s page: its demo live (computer and phone), its pages, price, designer, « Bientôt disponible », her other templates', async () => {
  const { ctx, page, errors } = await open(browser, DESK, world());
  await page.goto(`${BASE}/modeles/t/eeeeeeee-0000-4000-8000-00000000000a/`);
  await page.getByRole('heading', { level: 1, name: 'KORA' }).waitFor();
  const info = page.getByRole('region', { name: 'Le template' });
  const text = (await info.innerText()).replace(/\s/g, ' ');
  for (const want of ['Beauté · Boutique · Doux', 'Studio Awa', '45 000 FCFA', 'Accueil', 'Catalogue', 'Commande']) assert.ok(text.includes(want), `missing « ${want} »`);
  assert.equal(await page.getByRole('button', { name: 'Bientôt disponible' }).isDisabled(), true);
  await page.frameLocator('iframe[title="Aperçu de KORA"]').locator('body').waitFor();
  assert.deepEqual(await names(page, 'Autres templates de Studio Awa'), ['SAHEL', 'BAOBAB']);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${CAPTURES}template-1440.png` });
  await page.getByRole('button', { name: 'Téléphone' }).click(); await page.waitForTimeout(800);
  await page.screenshot({ path: `${CAPTURES}template-1440-telephone.png` });
  await atWidths(page, 'template page');
  await page.setViewportSize(PHONE); await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(400);
  await page.screenshot({ path: `${CAPTURES}template-iphone14.png` });
  // a template that is not validated has no page
  for (const id of ['eeeeeeee-0000-4000-8000-0000000000c1', 'eeeeeeee-0000-4000-8000-0000000000c3', 'eeeeeeee-0000-4000-8000-0000000000c4']) {
    await page.goto(`${BASE}/modeles/t/${id}/`);
    await page.getByText('Ce template n’est pas dans la galerie.').waitFor();
    await noneHidden(page);
  }
  assert.deepEqual(errors, []); await ctx.close();
});

await test('a designer’s public page: photo, name, short line, country, portfolio, her validated templates only', async () => {
  const { ctx, page, errors } = await open(browser, DESK, world());
  await page.goto(`${BASE}/designers/studio-awa/`);
  await page.getByRole('heading', { level: 1, name: 'Studio Awa' }).waitFor();
  for (const want of ['Sénégal', 'Des sites doux pour les marques de beauté.']) await page.getByText(want).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Portfolio' }).getAttribute('href'), 'https://behance.net/studio-awa');
  assert.equal(await page.locator('header img').count(), 1);
  assert.deepEqual(await names(page, 'Templates de Studio Awa'), ['KORA', 'SAHEL', 'BAOBAB']);
  await noneHidden(page);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${CAPTURES}designer-1440.png` });
  await atWidths(page, 'designer page');
  await page.setViewportSize(PHONE); await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(400);
  await page.screenshot({ path: `${CAPTURES}designer-iphone14.png` });
  // no public page: a profile without a handle, or a handle that does not exist
  await page.goto(`${BASE}/designers/personne/`);
  await page.getByText('Ce designer n’a pas de page.').waitFor();
  // the pages of /designers/ keep their address
  await page.goto(`${BASE}/designers/kit/`);
  await page.getByRole('heading', { level: 1, name: 'Le kit designer' }).waitFor();
  assert.deepEqual(errors, []); await ctx.close();
});

await browser.close();
const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed} / ${results.length} tests passés`);
process.exit(failed ? 1 : 0);
