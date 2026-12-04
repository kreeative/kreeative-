// End-to-end checks of the Studio (/studio/ and /studio/<id>/), in a real browser, against the built app.
// Supabase is answered by this file: nothing is read from or written to the real database, nothing is published.
//   node tests/studio.test.mjs            (BASE=http://localhost:3100 by default; SHOTS_DIR to put the pictures elsewhere,
//                                          REAL_FONTS=1 to draw the pages with their real Google fonts, ONLY=<regexp> for some tests)
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://localhost:3100';
const SHOTS = process.env.SHOTS_DIR ?? new URL('./shots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

// the Studio's own document functions (src/lib/studio/doc.ts), to start the sites of this test as the Studio does
const dir = mkdtempSync(join(tmpdir(), 'studio-e2e-'));
for (const f of ['studio/doc.ts', 'fonts.ts']) writeFileSync(join(dir, f.split('/').pop()), readFileSync(new URL(`../src/lib/${f}`, import.meta.url), 'utf8'));
const D = await import(join(dir, 'doc.ts'));

const USER = { id: '11111111-2222-4333-8444-555555555555', aud: 'authenticated', role: 'authenticated', email: 'kelly@jehre.com', created_at: '2026-11-01T10:00:00Z', email_confirmed_at: '2026-11-01T10:00:00Z', user_metadata: { first_name: 'Kelly', has_password: true }, app_metadata: {} };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const session = () => ({ access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'refresh', user: USER });
const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const SITE = 'aaaaaaaa-1111-4222-8333-444444444444';

const world = (over = {}) => ({
  member: true, calls: [], conflict: false, n: 0,
  stores: [
    { id: 's1', slug: 'awa-beaute', name: 'Awa Beauté', published: true, hasSite: true },
    { id: 's2', slug: 'fanta-wax', name: 'Fanta Wax', published: true, hasSite: false },
    { id: 's3', slug: 'karite-dor', name: 'Karité d’Or', published: false, hasSite: false },
  ],
  sites: {
    [SITE]: { id: SITE, name: 'Awa Beauté', storeId: 's1', slug: 'awa-beaute', storeName: 'Awa Beauté', customDomain: null, doc: D.startDoc('Awa Beauté'), publishedDoc: null, publishedAt: ago(30), updatedAt: '2026-12-04T09:00:00.000Z' },
    'bbbbbbbb-1111-4222-8333-444444444444': { id: 'bbbbbbbb-1111-4222-8333-444444444444', name: 'Maison Ébène', storeId: 's4', slug: 'maison-ebene', storeName: 'Maison Ébène', customDomain: null, doc: D.blankDoc(), publishedDoc: null, publishedAt: null, updatedAt: ago(26) },
  },
  versions: [{ id: 'v1', label: 'Avant les soldes', createdAt: ago(48), doc: D.blankDoc() }],
  ...over,
});

async function open(browser, viewport, w, { logged = true } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  if (logged) await ctx.addInitScript((s) => { try { window.localStorage.setItem('sb-aezchxfvzfoqlvzchqyk-auth-token', JSON.stringify(s)); } catch { /* the sandboxed frames of the canvas have no storage */ } }, session());
  const page = await ctx.newPage();
  lastPage = page;
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: body === undefined ? '' : JSON.stringify(body) });
  // the Google fonts of the drawn page: an empty stylesheet (no request leaves for Google)
  // (REAL_FONTS=1: the real ones, for pictures shown to people)
  if (!process.env.REAL_FONTS) {
    await ctx.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await ctx.route('https://fonts.gstatic.com/**', (route) => route.fulfill({ status: 404, body: '' }));
  }
  await ctx.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', async (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    if (method === 'OPTIONS') return json(route, 204);
    const body = (() => { try { return JSON.parse(req.postData() ?? '{}'); } catch { return {}; } })();
    const p = url.pathname;
    w.calls.push({ method, path: p, body });
    if (p === '/auth/v1/user') return json(route, 200, USER);
    if (p === '/auth/v1/token') return json(route, 200, session());
    const fn = p.startsWith('/rest/v1/rpc/') ? p.slice('/rest/v1/rpc/'.length) : '';
    const S = w.sites;
    if (fn === 'studio_me') return json(route, 200, w.member);
    if (!w.member && fn.startsWith('studio_')) return json(route, 400, { code: 'P0001', message: 'studio' });
    if (fn === 'studio_list') return json(route, 200, Object.values(S).map(({ id, name, storeId, slug, storeName, publishedAt, updatedAt }) => ({ id, name, storeId, slug, storeName, publishedAt, updatedAt })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    if (fn === 'studio_stores') return json(route, 200, w.stores);
    if (fn === 'studio_create') {
      const id = 'cccccccc-1111-4222-8333-44444444444' + (++w.n);
      const st = w.stores.find((x) => x.id === body.p_store);
      S[id] = { id, name: body.p_name, storeId: body.p_store, slug: st.slug, storeName: st.name, customDomain: null, doc: body.p_doc, publishedDoc: null, publishedAt: null, updatedAt: new Date().toISOString() };
      st.hasSite = true;
      return json(route, 200, id);
    }
    if (fn === 'studio_get') return json(route, 200, S[body.p_site] ?? null);
    if (fn === 'studio_save') {
      const s = S[body.p_site];
      if (!s) return json(route, 200, { ok: false, reason: 'missing' });
      if (w.conflict || (body.p_base && body.p_base !== s.updatedAt)) return json(route, 200, { ok: false, reason: 'conflict', updatedAt: s.updatedAt });
      s.doc = body.p_doc; if (body.p_name) s.name = body.p_name;
      s.updatedAt = new Date(Date.parse(s.updatedAt) + 60000).toISOString();
      return json(route, 200, { ok: true, updatedAt: s.updatedAt });
    }
    if (fn === 'studio_publish') { const s = S[body.p_site]; s.publishedDoc = body.p_doc; s.pages = body.p_pages; s.publishedAt = new Date().toISOString(); return json(route, 200, { ok: true, publishedAt: s.publishedAt }); }
    if (fn === 'studio_unpublish') return json(route, 200, { ok: true });
    if (fn === 'studio_versions_list') return json(route, 200, w.versions.map(({ id, label, createdAt }) => ({ id, label, createdAt })));
    if (fn === 'studio_version_save') { w.versions.unshift({ id: 'v' + (w.versions.length + 1), label: body.p_label, createdAt: new Date().toISOString(), doc: body.p_doc }); return json(route, 200, 'v' + w.versions.length); }
    if (fn === 'studio_version_get') return json(route, 200, w.versions.find((v) => v.id === body.p_version)?.doc ?? null);
    return json(route, 404, { message: 'not mocked' });
  });
  return { ctx, page, errors };
}

let lastPage = null;
const results = [];
async function test(name, fn) {
  if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) return;
  try { await fn(); results.push(['ok', name]); console.log('  ✓', name); }
  catch (e) { results.push(["FAIL", name]); await lastPage?.screenshot({ path: `${SHOTS}studio-echec-${results.length}.png` }).catch(() => {}); console.log("  ✗", name, "\n   ", String(e.message).split("\n").slice(0, process.env.VERBOSE ? 12 : 1).join("\n    ")); }
}
const until = async (cond, what, ms = 5000) => { const t = Date.now(); while (!(await cond())) { if (Date.now() - t > ms) throw new Error(`waited for ${what}`); await new Promise((r) => setTimeout(r, 40)); } };
const saves = (w) => w.calls.filter((c) => c.path === '/rest/v1/rpc/studio_save');
const frame = (page, bp) => page.frameLocator(`iframe[data-bp="${bp}"]`);
const DESK = { width: 1440, height: 900 };

const browser = await chromium.launch();

async function openEditor(w, id = SITE) {
  const o = await open(browser, DESK, w);
  await o.page.goto(`${BASE}/studio/${id}/`);
  await o.page.getByRole('toolbar', { name: 'Outils' }).waitFor();
  await frame(o.page, 'base').locator('[data-type="page"]').waitFor();
  return o;
}
/** the document as last saved (autosave: 800 ms after the last change) */
async function savedDoc(w, n) { await until(() => saves(w).length >= n, `save n°${n}`, 6000); return saves(w)[n - 1].body.p_doc; }
const textNode = (doc, text) => Object.values(doc.nodes).find((x) => x.text === text);

await test('access: logged out, she is asked to sign in; a Jehre account outside the team is turned away', async () => {
  const a = await open(browser, DESK, world(), { logged: false });
  await a.page.goto(`${BASE}/studio/`);
  await a.page.getByText('Connectez-vous avec votre compte Jehre.').waitFor();
  assert.equal(await a.page.getByRole('link', { name: 'Se connecter' }).getAttribute('href'), '/compte/#connexion');
  await a.ctx.close();
  const w = world({ member: false });
  const { page, ctx, errors } = await open(browser, DESK, w);
  await page.goto(`${BASE}/studio/`);
  await page.getByText('Cet espace est réservé à l’équipe Jehre.').waitFor();
  assert.equal(w.calls.filter((c) => c.path === '/rest/v1/rpc/studio_list').length, 0, 'nothing of the Studio is asked');
  await page.goto(`${BASE}/studio/${SITE}/`);
  await page.getByText('Cet espace est réservé à l’équipe Jehre.').waitFor();
  assert.equal(w.calls.filter((c) => c.path === '/rest/v1/rpc/studio_get').length, 0);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('list: her sites (store, online or draft, last change); « Nouveau site » makes one from « Départ » and opens it', async () => {
  const w = world();
  const { page, ctx, errors } = await open(browser, DESK, w);
  await page.goto(`${BASE}/studio/`);
  await page.getByRole('heading', { name: 'Sites' }).waitFor();
  const rows = page.getByRole('navigation', { name: 'Sites' }).getByRole('link');
  assert.equal(await rows.count(), 2);
  assert.match(await rows.nth(0).innerText(), /Awa Beauté[\s\S]*awa-beaute\.store\.jehre\.com[\s\S]*En ligne[\s\S]*Modifié/);
  assert.match(await rows.nth(1).innerText(), /Maison Ébène[\s\S]*Brouillon/);
  assert.equal(await rows.nth(0).getAttribute('href'), `/studio/${SITE}/`);
  await page.screenshot({ path: `${SHOTS}studio-01-liste.png` });
  await page.getByRole('button', { name: 'Nouveau site' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nouveau site' });
  await sheet.getByText('Fanta Wax').waitFor();
  assert.equal(await sheet.getByRole('button', { name: /Awa Beauté/ }).isDisabled(), true, 'a store that has a site already cannot be chosen');
  await sheet.getByText('A déjà un site').waitFor();
  await sheet.getByRole('button', { name: 'Créer le site' }).click();
  await sheet.getByText('Choisissez une boutique.').waitFor();
  await sheet.getByRole('button', { name: /Fanta Wax/ }).click();
  assert.equal(await sheet.getByLabel('Nom du site').inputValue(), 'Fanta Wax');
  assert.equal(await sheet.getByRole('button', { name: 'Départ', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}studio-02-nouveau-site.png` });
  await sheet.getByRole('button', { name: 'Créer le site' }).click();
  await page.waitForURL(/\/studio\/cccccccc-1111-4222-8333-444444444441\/$/);
  const c = w.calls.find((x) => x.path === '/rest/v1/rpc/studio_create').body;
  assert.equal(c.p_store, 's2'); assert.equal(c.p_name, 'Fanta Wax'); assert.equal(c.p_doc.version, 1);
  assert.ok(Object.values(c.p_doc.nodes).some((n) => n.tag === 'header'), 'the start has a header');
  assert.ok(Object.values(c.p_doc.nodes).some((n) => n.tag === 'h1' && n.text === 'Fanta Wax'));
  await frame(page, 'base').getByRole('heading', { name: 'Fanta Wax', level: 1 }).waitFor();
  // « Page vide » too
  await page.goto(`${BASE}/studio/`);
  await page.getByRole('button', { name: 'Nouveau site' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Karité d’Or/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Page vide' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Créer le site' }).click();
  await page.waitForURL(/444444444442\/$/);
  const c2 = w.calls.filter((x) => x.path === '/rest/v1/rpc/studio_create')[1].body;
  assert.equal(Object.keys(c2.p_doc.nodes).length, 1, 'an empty page: its page only');
  assert.deepEqual(errors, []); await ctx.close();
});

await test('editor: three sizes side by side; a text selected on Desktop shows the blue frame and the style panel', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  for (const bp of ['base', 'tablet', 'phone']) await frame(page, bp).getByRole('heading', { name: 'Awa Beauté', level: 1 }).waitFor();
  assert.equal(await page.locator('iframe[data-bp="base"]').getAttribute('sandbox'), 'allow-scripts', 'the page runs apart from the editor');
  assert.equal(await page.locator('iframe[data-bp="phone"]').evaluate((f) => f.style.width), '390px');
  assert.equal(await frame(page, 'phone').locator('h1').evaluate((h) => getComputedStyle(h).fontSize), '38px');
  assert.equal(await frame(page, 'tablet').locator('h1').evaluate((h) => getComputedStyle(h).fontSize), '52px');
  // a first click picks the section, a second one the text inside
  await frame(page, 'base').locator('h1').click();
  await page.locator('aside[aria-label="Style"]').getByText('Bannière').waitFor();
  await frame(page, 'base').locator('h1').click();
  await page.locator('aside[aria-label="Style"]').getByText('Titre', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Police : Celle du parent' }).waitFor();
  assert.equal(await page.getByLabel('Taille du texte').inputValue(), '64');
  await until(async () => (await frame(page, 'base').locator('#__studio [data-handle]').count()) === 8, 'the eight handles');
  assert.equal(await frame(page, 'phone').locator('#__studio [data-handle]').count(), 0, 'handles only on the size being edited');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}studio-03-editeur-texte.png` });
  // the house list, never the browser's
  assert.equal(await page.locator('aside[aria-label="Style"] select').count(), 0);
  await page.getByRole('button', { name: /^Balise : / }).click();
  await page.getByRole('option', { name: 'Titre 2 (h2)' }).click();
  await frame(page, 'base').getByRole('heading', { name: 'Awa Beauté', level: 2 }).waitFor();
  assert.deepEqual(errors, []); await ctx.close();
});

await test('editor: a text is written in place (double click), kept on Entrée, everywhere, and saved', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  await frame(page, 'base').locator('h1').dblclick();
  await until(async () => frame(page, 'base').locator('h1[contenteditable]').count().then((n) => n === 1), 'the text open for writing');
  await page.keyboard.type('Bonjour Abidjan');
  await page.keyboard.press('Enter');
  for (const bp of ['base', 'tablet', 'phone']) await frame(page, bp).getByRole('heading', { name: 'Bonjour Abidjan', level: 1 }).waitFor();
  const doc = await savedDoc(w, 1);
  assert.ok(textNode(doc, 'Bonjour Abidjan'), 'the new words are saved');
  const s = saves(w)[0].body;
  assert.equal(s.p_site, SITE); assert.equal(s.p_name, 'Awa Beauté'); assert.equal(s.p_base, '2026-12-04T09:00:00.000Z', 'saved only over what was read');
  await page.getByRole('status').filter({ hasText: 'Enregistré' }).waitFor();
  assert.deepEqual(errors, []); await ctx.close();
});

await test('editor: insert a frame, a stack, a text and an image with the tools (and their keys)', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const base = frame(page, 'base');
  const count = (t) => base.locator(`[data-type="${t}"]`).count();
  const stacks = await count('stack');
  // Stack: into the section clicked
  await page.getByRole('toolbar', { name: 'Outils' }).getByRole('button', { name: 'Stack', exact: true }).click();
  await base.getByRole('heading', { name: 'À propos' }).click();
  await until(async () => (await count('stack')) === stacks + 1, 'a new stack');
  assert.equal(await page.getByRole('toolbar', { name: 'Outils' }).getByRole('button', { name: 'Sélection', exact: true }).getAttribute('aria-pressed'), 'true', 'back to the selection tool');
  // Cadre (F), placed where clicked
  await base.locator('h1').click();       // focus in the page: the keys go through the frame
  await page.keyboard.press('f');
  await until(async () => (await page.getByRole('toolbar', { name: 'Outils' }).getByRole('button', { name: 'Cadre', exact: true }).getAttribute('aria-pressed')) === 'true', 'F: the frame tool');
  await base.locator('footer').click({ position: { x: 300, y: 20 } });
  await until(async () => (await count('frame')) === 1, 'a new frame');
  // Texte (T) inside the frame: free, where clicked, and open for writing
  await page.keyboard.press('Escape');
  await page.getByRole('toolbar', { name: 'Outils' }).getByRole('button', { name: 'Texte', exact: true }).click();
  await base.locator('[data-type="frame"]').click({ position: { x: 30, y: 40 } });
  await until(async () => base.locator('[data-type="frame"] p[contenteditable]').count().then((n) => n === 1), 'the new text open');
  await page.keyboard.type('Nouveautés');
  await page.keyboard.press('Enter');
  await base.locator('[data-type="frame"] p', { hasText: 'Nouveautés' }).waitFor();
  await until(async () => (await base.locator('[data-type="frame"] p').evaluate((p) => getComputedStyle(p).position)) === 'absolute', 'the text placed freely in the frame');
  // Image (Maj I) into the hero
  await page.getByRole('toolbar', { name: 'Outils' }).getByRole('button', { name: 'Image', exact: true }).click();
  await base.locator('h1').click();
  await until(async () => (await count('image')) === 1, 'a new image');
  await page.getByLabel('Adresse de l’image').fill('https://images.exemple.com/karite.jpg');
  await page.getByLabel('Texte alternatif').fill('Un pot de karité');
  await page.getByLabel('Texte alternatif').press('Enter');
  await base.locator('img[alt="Un pot de karité"]').waitFor({ state: 'attached' });
  const doc = await (async () => { await page.waitForTimeout(1200); return saves(w).at(-1).body.p_doc; })();
  const types = Object.values(doc.nodes).map((n) => n.type);
  assert.ok(types.includes('frame') && types.includes('image'));
  assert.ok(Object.values(doc.nodes).some((n) => n.type === 'image' && n.src === 'https://images.exemple.com/karite.jpg' && n.alt === 'Un pot de karité'));
  await page.screenshot({ path: `${SHOTS}studio-04-insertion.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('editor: a size is changed for the phone only (a dot), then « Réinitialiser »; undo and redo', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const h1 = (bp) => frame(page, bp).locator('h1').evaluate((h) => getComputedStyle(h).fontSize);
  await frame(page, 'base').locator('h1').click();
  await frame(page, 'base').locator('h1').click();
  await page.getByRole('group', { name: 'Taille d’écran modifiée' }).getByRole('button', { name: 'Tablette' }).click();
  await page.getByLabel('Taille du texte').fill('44');
  await page.getByLabel('Taille du texte').press('Enter');
  await until(async () => (await h1('tablet')) === '44px', 'the tablet title at 44 px');
  assert.equal(await h1('base'), '64px', 'the desktop does not change');
  assert.equal(await h1('phone'), '38px', 'the phone keeps its own size');
  await page.locator('aside[aria-label="Style"] [aria-label="changé pour cette taille"]').first().waitFor();
  await until(async () => (await frame(page, 'tablet').locator('#__studio [data-handle]').count()) === 8, 'handles on the tablet');
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${SHOTS}studio-05-tablette.png` });
  const doc = await savedDoc(w, 1);
  const t = Object.values(doc.nodes).find((n) => n.tag === 'h1');
  assert.deepEqual(t.style.tablet, { size: 44 }); assert.equal(t.style.base.size, 64);
  // « Réinitialiser » on the phone: its own sizes go, the tablet's come back
  await page.getByRole('group', { name: 'Taille d’écran modifiée' }).getByRole('button', { name: 'Téléphone' }).click();
  await page.getByRole('button', { name: 'Réinitialiser' }).click();
  await until(async () => (await h1('phone')) === '44px', 'the phone follows the tablet');
  // undo, redo (Ctrl Z, Ctrl Maj Z)
  await page.getByRole('button', { name: 'Annuler' }).click();
  await until(async () => (await h1('phone')) === '38px', 'undone');
  await page.keyboard.press('Control+z');
  await until(async () => (await h1('tablet')) === '52px', 'undone twice');
  await page.keyboard.press('Control+Shift+z');
  await until(async () => (await h1('tablet')) === '44px', 'redone');
  assert.equal(await page.getByRole('button', { name: 'Rétablir' }).isDisabled(), false);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('editor: « Calques »: reorder by dragging, rename, hide; Ctrl D, Suppr and ] in the page', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const tree = page.getByRole('tree', { name: 'Calques' });
  const order = () => frame(page, 'base').locator('[data-type="page"] > *').evaluateAll((l) => l.map((x) => x.tagName.toLowerCase() + ':' + (x.querySelector('h1,h2')?.textContent ?? '')));
  assert.deepEqual((await order()).map((x) => x.split(':')[0]), ['header', 'section', 'section', 'footer']);
  const row = (name) => tree.locator('[draggable]').filter({ has: page.locator('span', { hasText: new RegExp(`^${name}$`) }) }).first();
  // the section « À propos » dragged above the banner
  const target = await row('Bannière').boundingBox();
  await row('Section').dragTo(row('Bannière'), { targetPosition: { x: 40, y: 3 } });
  await until(async () => (await order())[1] === 'section:À propos', 'the section moved up');
  assert.ok(target);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}studio-06-calques.png` });
  // rename by a double click
  await row('Section').locator('span', { hasText: /^Section$/ }).dblclick();
  await tree.getByLabel('Nom du calque').fill('À propos');
  await tree.getByLabel('Nom du calque').press('Enter');
  await row('À propos').waitFor();
  // hide with the eye: gone from the page, kept in the tree
  await row('Pied de page').hover();
  await tree.getByRole('button', { name: 'Masquer Pied de page' }).click();
  await until(async () => (await frame(page, 'base').locator('footer').count()) === 0, 'the footer hidden');
  const doc = await (async () => { await page.waitForTimeout(1200); return saves(w).at(-1).body.p_doc; })();
  const root = doc.nodes[doc.pages[0].root];
  assert.equal(doc.nodes[root.children[1]].name, 'À propos');
  assert.equal(Object.values(doc.nodes).find((n) => n.tag === 'footer').hidden, true);
  // keys on the canvas: Ctrl D, Suppr, ]
  await frame(page, 'base').locator('header').click({ position: { x: 120, y: 4 } });
  await page.locator('aside[aria-label="Style"]').getByText('En-tête', { exact: true }).waitFor();
  await page.keyboard.press('Control+d');
  await until(async () => (await frame(page, 'base').locator('header').count()) === 2, 'duplicated');
  await page.keyboard.press('Delete');
  await until(async () => (await frame(page, 'base').locator('header').count()) === 1, 'deleted');
  await frame(page, 'base').locator('header').click({ position: { x: 120, y: 4 } });
  await page.locator('aside[aria-label="Style"]').getByText('En-tête', { exact: true }).waitFor();
  await page.keyboard.press(']');
  await until(async () => (await order())[0].startsWith('section'), 'the header one step down');
  assert.deepEqual(errors, []); await ctx.close();
});

await test('autosave: a change made elsewhere is never overwritten (« Ce site a été modifié ailleurs. »)', async () => {
  const w = world({ conflict: true });
  const { page, ctx, errors } = await openEditor(w);
  await frame(page, 'base').locator('h1').dblclick();
  await until(async () => frame(page, 'base').locator('h1[contenteditable]').count().then((n) => n === 1), 'writing');
  await page.keyboard.type('Ailleurs');
  await page.keyboard.press('Enter');
  await page.getByText('Ce site a été modifié ailleurs.').waitFor();
  await page.getByRole('button', { name: 'Recharger' }).waitFor();
  assert.equal(w.sites[SITE].doc.nodes[Object.values(w.sites[SITE].doc.nodes).find((n) => n.tag === 'h1').id].text, 'Awa Beauté', 'nothing written');
  const n = saves(w).length;
  await page.waitForTimeout(1500);
  assert.equal(saves(w).length, n, 'it does not try again by itself');
  await page.screenshot({ path: `${SHOTS}studio-07-conflit.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('publish: her address, the sentence, then the full page (text, media queries, no editor attribute); preview and versions', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  await frame(page, 'base').locator('h1').dblclick();
  await until(async () => frame(page, 'base').locator('h1[contenteditable]').count().then((n) => n === 1), 'writing');
  await page.keyboard.type('Soins naturels');
  await page.keyboard.press('Enter');
  await frame(page, 'base').getByRole('heading', { name: 'Soins naturels' }).waitFor();
  // « Aperçu »: the drawn page in a new tab
  const [pop] = await Promise.all([ctx.waitForEvent('page'), page.getByRole('button', { name: 'Aperçu' }).click()]);
  await pop.waitForLoadState();
  await pop.getByRole('heading', { name: 'Soins naturels' }).waitFor();
  assert.equal(await pop.title(), 'Awa Beauté');
  assert.equal(await pop.locator('[data-sid]').count(), 0);
  await pop.setViewportSize({ width: 1440, height: 900 });
  await pop.screenshot({ path: `${SHOTS}studio-09-apercu.png` });
  await pop.close();
  // « Publier »
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Publier' });
  await sheet.getByText('awa-beaute.store.jehre.com').waitFor();
  await sheet.getByText('Ce site remplacera le modèle de la boutique à son adresse.').waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}studio-08-publier.png` });
  await sheet.getByRole('button', { name: 'Publier maintenant' }).click();
  await sheet.getByText('Site publié.').waitFor();
  assert.equal(await sheet.getByRole('link', { name: 'Voir le site' }).getAttribute('href'), 'https://awa-beaute.store.jehre.com/');
  const pub = w.calls.find((c) => c.path === '/rest/v1/rpc/studio_publish').body;
  assert.equal(pub.p_site, SITE);
  assert.deepEqual(Object.keys(pub.p_pages), ['/']);
  const html = pub.p_pages['/'];
  assert.match(html, /^<!doctype html><html lang="fr">/);
  assert.match(html, /<title>Awa Beauté<\/title>/);
  assert.match(html, /<h1 class="n\w+">Soins naturels<\/h1>/);
  assert.match(html, /@media \(max-width: 1199px\)\{/);
  assert.match(html, /@media \(max-width: 809px\)\{/);
  assert.doesNotMatch(html, /data-sid|data-type|<script/);
  assert.ok(textNode(pub.p_doc, 'Soins naturels'));
  await sheet.getByRole('button', { name: 'Fermer' }).click();
  await sheet.waitFor({ state: 'detached' });
  // « Versions »: save one, restore the older one
  await page.getByRole('button', { name: 'Versions' }).click();
  const vs = page.getByRole('dialog', { name: 'Versions' });
  await vs.getByText('Avant les soldes').waitFor();
  await vs.getByLabel('Nom de la version').fill('Lancement');
  await vs.getByRole('button', { name: 'Enregistrer' }).click();
  await vs.getByText('Version enregistrée.').waitFor();
  const v = w.calls.find((c) => c.path === '/rest/v1/rpc/studio_version_save').body;
  assert.equal(v.p_label, 'Lancement'); assert.ok(textNode(v.p_doc, 'Soins naturels'));
  await vs.getByText('Lancement').waitFor();
  await vs.locator('li', { hasText: 'Avant les soldes' }).getByRole('button', { name: 'Restaurer' }).click();
  await until(async () => (await frame(page, 'base').locator('h1').count()) === 0, 'the older version (an empty page)');
  await page.keyboard.press('Control+z');
  await frame(page, 'base').getByRole('heading', { name: 'Soins naturels' }).waitFor();
  assert.deepEqual(errors, []); await ctx.close();
});

await test('the shortcuts sheet; under 1024 px, one short screen', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  await page.getByRole('button', { name: 'Raccourcis' }).click();
  const sheet = page.getByRole('dialog', { name: 'Raccourcis' });
  await sheet.getByText('Mettre dans une stack').waitFor();
  await sheet.getByText('Ctrl Maj Z').waitFor();
  await ctx.close();
  const o = await open(browser, { width: 820, height: 1000 }, world());
  await o.page.goto(`${BASE}/studio/${SITE}/`);
  await o.page.getByText('Le Studio s’utilise sur ordinateur.').waitFor();
  assert.equal(await o.page.locator('iframe').count(), 0);
  assert.deepEqual([...errors, ...o.errors], []); await o.ctx.close();
});

await browser.close();
const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed} / ${results.length} tests passés`);
process.exit(failed ? 1 : 0);
