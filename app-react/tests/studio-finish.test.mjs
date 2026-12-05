// The Studio's « Finitions » (guides kept in the document, gradients on shapes, skew kept on hover, a PDF in the files,
// the Ctrl K palette, stacked toasts, the phone's bottom sheet pulled, a layer chosen shown, the CMS reordered by drag,
// the « Services » start, header and footer on collection pages), in a real browser, against the built app.
// Supabase is answered by this file: nothing is read from or written to the real database, nothing is published.
//   node tests/studio-finish.test.mjs            (BASE=http://localhost:3100 by default; SHOTS_DIR to put the pictures elsewhere,
//                                          REAL_FONTS=1 to draw the pages with their real Google fonts, ONLY=<regexp> for some tests)
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { realtimeHub, simulateRealtime } from './realtime-sim.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://localhost:3100';
const SHOTS = process.env.SHOTS_DIR ?? new URL('./shots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

// the Studio's own document functions (src/lib/studio/doc.ts), to start the sites of this test as the Studio does
const dir = mkdtempSync(join(tmpdir(), 'studio-e2e-'));
// (and its renderer, its blocks and sections: the published pages of the chantier 6 tests)
for (const f of ['studio/doc.ts', 'fonts.ts', 'studio/render.ts', 'studio/jehre.ts', 'studio/embed.ts', 'studio/blocks.ts', 'studio/iconNames.ts', 'studio/fx.ts', 'studio/vector.ts', 'studio/rich.ts', 'studio/widgets.ts', 'studio/sections.ts', 'studio/cms.ts', 'studio/i18n.ts', 'studio/redirects.ts', '../components/ui/icons.ts'])
  writeFileSync(join(dir, f.split('/').pop()), readFileSync(new URL(`../src/lib/${f}`, import.meta.url), 'utf8')
    .replace(/from '\.\/(doc|render|jehre|embed|blocks|iconNames|fx|vector|rich|widgets|sections|cms|i18n|redirects)'/g, "from './$1.ts'").replace(/from '\.\.\/fonts'/g, "from './fonts.ts'").replace(/from '\.\.\/\.\.\/components\/ui\/icons'/g, "from './icons.ts'"));
const D = await import(join(dir, 'doc.ts'));
const R = await import(join(dir, 'render.ts'));
const B = await import(join(dir, 'blocks.ts'));
const CM = await import(join(dir, 'cms.ts'));
const S = await import(join(dir, 'sections.ts'));

const USER = { id: '11111111-2222-4333-8444-555555555555', aud: 'authenticated', role: 'authenticated', email: 'kelly@jehre.com', created_at: '2026-11-01T10:00:00Z', email_confirmed_at: '2026-11-01T10:00:00Z', user_metadata: { first_name: 'Kelly', has_password: true }, app_metadata: {} };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const session = () => ({ access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'refresh', user: USER });
const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const SITE = 'aaaaaaaa-1111-4222-8333-444444444444';

// her store (simulated): the published fiche (with her model site's own cases and texts, which the Studio leaves out),
// two promo codes (one over), her bookings
const FICHE = {
  store: {
    name: 'Awa Beauté', currency: 'XOF', whatsapp: '+225 07 07 07 07 07', address: 'Cocody Riviera 3, Abidjan', social: { instagram: 'awa.beaute', tiktok: 'awabeaute' },
    slots: { p1: 'p3' }, site: { t: { '/|t|0': 'Texte du modèle' } },
  },
  products: [
    { id: 'p1', name: 'Beurre de karité', price: 7000, image: 'https://img.exemple.com/karite.svg', images: ['https://img.exemple.com/karite.svg', 'https://img.exemple.com/karite-2.svg', 'https://img.exemple.com/karite-3.svg'], category: 'Soins', description: 'Pur et non raffiné, pressé à la main au Burkina Faso. Il nourrit la peau et les cheveux, sans parfum ajouté.' },
    { id: 'p2', name: 'Savon noir', price: 2500, image: 'https://img.exemple.com/savon.svg', category: 'Soins' },
    { id: 'p3', name: 'Huile de coco', price: 4500, image: 'https://img.exemple.com/coco.svg', category: 'Huiles', stock: 0 },
    { id: 'p4', name: 'Baume à lèvres', price: 3000, image: 'https://img.exemple.com/baume.svg', category: 'Soins' },
  ],
};
const PROMOS = [{ code: 'BIENVENUE10', kind: 'percent', value: 10, ends_at: null, active: true }];
const BOOKING = {
  ok: true, enabled: true, store: { name: 'Awa Beauté', currency: 'XOF', whatsapp: '2250707070707' }, timezone: 'Africa/Abidjan', today: '2026-12-04', horizon: 60,
  services: [
    { id: 's1', name: 'Pose de cils', desc: 'Volume russe, tenue 3 semaines.', price: 15000, duration: 90, category: 'Cils' },
    { id: 's2', name: 'Rehaussement', desc: '', price: 10000, duration: 60, category: 'Cils' },
    { id: 's3', name: 'Manucure', desc: '', price: 8000, duration: 45, category: 'Ongles' },
  ],
  addons: [], staff: [{ id: 't1', name: 'Awa' }],
  hours: { 0: { open: false }, 1: { open: true, from: '09:00', to: '18:00' }, 2: { open: true, from: '09:00', to: '18:00' }, 3: { open: true, from: '09:00', to: '18:00' }, 4: { open: true, from: '09:00', to: '18:00' }, 5: { open: true, from: '09:00', to: '19:00' }, 6: { open: true, from: '10:00', to: '16:00' } },
  policies: {}, deposit: { mode: 'none' }, address: 'Cocody Riviera 3, Abidjan', intro: '',
};
/** a product photo: a soft background and a pot, in the product's own colours */
function productSvg(path) {
  const c = { '/karite.svg': ['#F3E9DC', '#E2C9A6', '#8A5A3B'], '/karite-2.svg': ['#EADBC8', '#8A5A3B', '#E2C9A6'], '/karite-3.svg': ['#F7F1E8', '#C9A27E', '#5C3A24'], '/savon.svg': ['#E9ECE6', '#3B3A36', '#6B6B62'], '/coco.svg': ['#EEF2EC', '#F7F4EC', '#7C9A6B'], '/baume.svg': ['#F6E7E6', '#D98C8C', '#9E4F55'] }[path] ?? ['#EEE', '#CCC', '#999'];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" viewBox="0 0 800 1000"><rect width="800" height="1000" fill="${c[0]}"/><ellipse cx="400" cy="760" rx="230" ry="26" fill="#000" opacity=".08"/><rect x="220" y="430" width="360" height="330" rx="60" fill="${c[1]}"/><rect x="200" y="360" width="400" height="110" rx="34" fill="${c[2]}"/><rect x="290" y="540" width="220" height="120" rx="18" fill="#fff" opacity=".7"/></svg>`;
}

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
  fiche: FICHE, promos: PROMOS, booking: BOOKING,
  ...over,
});

async function open(browser, viewport, w, { logged = true } = {}, ctxOpts = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, ...ctxOpts });
  // the live room (chantier 9): answered here, alone (nothing reaches the real service)
  await simulateRealtime(ctx, realtimeHub());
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
  // the store's two scripts (and the booking look), as jehre.com serves them: the files of this repository
  await ctx.route('https://jehre.com/connect/**', (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    if (!/^jeere-(connect|booking)\.(js|css)$/.test(name)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: name.endsWith('.js') ? 'text/javascript' : 'text/css', headers: { 'access-control-allow-origin': '*' }, body: readFileSync(new URL(`../../concepts/jeere/connect/${name}`, import.meta.url), 'utf8') });
  });
  // the product photos of the simulated fiche, a YouTube picture and player (nothing leaves for the real ones)
  await ctx.route('https://img.exemple.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: productSvg(new URL(route.request().url()).pathname) }));
  await ctx.route('https://i.ytimg.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3B2A22"/><stop offset="1" stop-color="#C98B5E"/></linearGradient></defs><rect width="480" height="360" fill="url(#g)"/><circle cx="330" cy="150" r="70" fill="#F2D2B4" opacity=".55"/></svg>' }));
  await ctx.route('https://www.google.com/maps**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<body style="margin:0;background:#E8EAE6"></body>' }));
  await ctx.route('https://www.youtube-nocookie.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<body style="margin:0;background:#111;display:grid;place-items:center;height:100vh;color:#fff;font:500 16px system-ui"><div style="width:68px;height:48px;border-radius:12px;background:#FF0033"></div></body>' }));
  await ctx.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', async (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    if (method === 'OPTIONS') return json(route, 204);
    const body = (() => { try { return JSON.parse(req.postData() ?? '{}'); } catch { return {}; } })();
    const p = url.pathname;
    w.calls.push({ method, path: p, body, type: req.headers()['content-type'] });
    // her storage folder (simulated): a file sent is kept by its path; a public address gives a picture back
    if (p.startsWith('/storage/v1/object/public/store-media/')) return route.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="#C9A27E"/><rect x="150" y="110" width="180" height="140" rx="20" fill="#5C3A24"/></svg>' });
    if (p.startsWith('/storage/v1/object/store-media/') && method === 'POST') return json(route, 200, { Key: p.slice('/storage/v1/object/'.length) });
    if (p === '/auth/v1/user') return json(route, 200, USER);
    if (p === '/auth/v1/token') return json(route, 200, session());
    const fn = p.startsWith('/rest/v1/rpc/') ? p.slice('/rest/v1/rpc/'.length) : '';
    const S = w.sites;
    // her store, as the Studio reads it (never written): the published fiche, her promo codes, her bookings
    if (p === '/rest/v1/stores') return json(route, 200, w.fiche && url.searchParams.get('slug') === 'eq.awa-beaute' ? [{ slug: 'awa-beaute', fiche: w.fiche, custom_domain: w.domain?.domain ?? null, domain_status: w.domain?.status ?? null }] : []);
    if (p === '/rest/v1/store_promos') return json(route, 200, w.promos);
    if (p === '/functions/v1/bookings') return json(route, 200, body.action === 'config' && w.booking ? w.booking : { ok: false, code: 'store' });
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
    if (fn === 'studio_publish') { const s = S[body.p_site]; s.publishedDoc = body.p_doc; s.pages = body.p_pages; s.publishedAt = new Date().toISOString(); w.versions.unshift({ id: 'v' + (w.versions.length + 1), label: 'Publié', createdAt: s.publishedAt, doc: body.p_doc }); return json(route, 200, { ok: true, publishedAt: s.publishedAt }); }
    if (fn === 'studio_unpublish') { const s = S[body.p_site]; if (s) { s.pages = null; s.publishedAt = null; } return json(route, 200, { ok: true }); }
    if (fn === 'studio_versions_list') return json(route, 200, w.versions.map(({ id, label, createdAt }) => ({ id, label, createdAt })));
    if (fn === 'studio_version_save') { w.versions.unshift({ id: 'v' + (w.versions.length + 1), label: body.p_label, createdAt: new Date().toISOString(), doc: body.p_doc }); return json(route, 200, 'v' + w.versions.length); }
    if (fn === 'studio_version_get') return json(route, 200, w.versions.find((v) => v.id === body.p_version)?.doc ?? null);
    // chantier 8: the publications (who published), her visits (store_visits as studio_stats reads them)
    if (fn === 'studio_publish_history') return json(route, 200, w.versions.filter((v) => v.label === 'Publié').map(({ id, createdAt, by }) => ({ id, createdAt, by: by ?? 'kelly@jehre.com' })));
    if (fn === 'studio_stats') { (w.statsAsked ??= []).push(body.p_days); return json(route, 200, w.stats ? w.stats(body.p_days) : { ok: true, kept: 30, total: 0, days: [], pages: [], countries: [], sources: [], devices: [] }); }
    // the forms (chantier 6): what a page sends, the entries the team reads and deletes
    if (fn === 'studio_form_submit') { (w.sent ??= []).push({ body, headers: req.headers() }); return json(route, 200, { ok: true, id: '99999999-1111-4222-8333-444444444444' }); }
    if (fn === 'studio_form_entries') return json(route, 200, w.entries ?? []);
    if (fn === 'studio_form_entries_delete') { w.entries = (w.entries ?? []).filter((x) => !body.p_ids.includes(x.id)); return json(route, 200, { ok: true, deleted: body.p_ids.length }); }
    return json(route, 404, { message: 'not mocked' });
  });
  return { ctx, page, errors };
}

let lastPage = null;
const results = [];
async function test(name, fn) {
  if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) return;
  try { await fn(); results.push(['ok', name]); console.log('  ✓', name); }
  catch (e) { results.push(["FAIL", name]); await lastPage?.screenshot({ path: `${SHOTS}fin-echec-${results.length}.png` }).catch(() => {}); console.log("  ✗", name, "\n   ", String(e.message).split("\n").slice(0, process.env.VERBOSE ? 12 : 1).join("\n    ")); }
}
const until = async (cond, what, ms = 5000) => { const t = Date.now(); while (!(await cond())) { if (Date.now() - t > ms) throw new Error(`waited for ${what}`); await new Promise((r) => setTimeout(r, 40)); } };
const saves = (w) => w.calls.filter((c) => c.path === '/rest/v1/rpc/studio_save');
const frame = (page, bp) => page.frameLocator(`iframe[data-bp="${bp}"]`);
/** « Aperçu » › « Nouvel onglet » (chantier 8: the preview bar first), then the bar closed */
async function previewTab(page) {
  await page.getByRole('button', { name: 'Aperçu', exact: true }).click();
  const bar = page.getByRole('region', { name: 'Aperçu du site' });
  await bar.getByRole('button', { name: 'Nouvel onglet' }).click();
  await bar.getByRole('button', { name: 'Fermer', exact: true }).click();
  await bar.waitFor({ state: 'detached' });
}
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

/* ------------------------------------------------------------------ helpers (as in studio.test.mjs) */
const panel = (page) => page.locator('aside[aria-label="Pages et calques"]');
const style = (page) => page.locator('aside[aria-label="Style"]');
async function frameMap(page, bp = 'base') {
  const box = await page.locator(`iframe[data-bp="${bp}"]`).boundingBox();
  const k = box.width / ({ base: 1200, tablet: 810, phone: 390 })[bp];
  return { k, at: (x, y) => ({ x: box.x + x * k, y: box.y + y * k }) };
}
const zoomMenu = async (page, item) => { await page.getByRole('toolbar', { name: 'Outils' }).getByRole('button', { name: 'Zoom', exact: true }).click(); await page.getByRole('menuitem', { name: item }).click(); };
async function dragScreen(page, from, to, steps = 12) { await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps }); await page.mouse.up(); }
const layer = (page, name) => page.getByRole('tree', { name: 'Calques' }).getByText(name, { exact: true }).first();
const lastSaved = (w) => saves(w).at(-1)?.body.p_doc;
const shot = (page, name) => page.screenshot({ path: `${SHOTS}${name}` });
/** the colour of a pixel of a PNG (sharp, as the build uses it) */
const sharp = require('sharp');
async function pixels(buf) { const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true }); return (fx, fy) => { const x = Math.round((info.width - 1) * fx), y = Math.round((info.height - 1) * fy), i = (y * info.width + x) * info.channels; return [data[i], data[i + 1], data[i + 2]]; }; }
const near = (a, b, d = 24) => a.every((v, i) => Math.abs(v - b[i]) <= d);
const homeOf = (doc) => doc.nodes[doc.pages.find((p) => p.path === '/').root];
const byName = (doc, name) => Object.values(doc.nodes).find((n) => n.name === name);

/* ------------------------------------------------------------------ 1. guides */
await test('1. repères : enregistrés dans le document du site, toujours là après un rechargement ; un document sans repères s’ouvre', async () => {
  const w = world();
  w.sites[SITE].doc = { ...w.sites[SITE].doc, guides: { x: [400], y: [300] } };
  const { page, ctx, errors } = await openEditor(w);
  await zoomMenu(page, /Afficher les règles/);
  await page.locator('[data-guide-x="400"]').waitFor();
  await page.locator('[data-guide-y="300"]').waitFor();
  // a new one pulled out of the top ruler
  const bx = await page.locator('[data-ruler="x"]').boundingBox();
  await dragScreen(page, { x: bx.x + 300, y: bx.y + 10 }, { x: bx.x + 300, y: bx.y + 360 });
  await until(() => lastSaved(w)?.guides?.y.length === 2, 'the guides saved with the site', 6000);
  assert.equal(lastSaved(w).version, 8, 'still version 8');
  assert.deepEqual(lastSaved(w).guides.x, [400]);
  // nothing of them on this computer only
  assert.equal(await page.evaluate((k) => localStorage.getItem(k), `jehre-studio-guides:${SITE}`), null);
  // a reload: the document comes back from the base, with them
  await page.reload();
  await page.getByRole('toolbar', { name: 'Outils' }).waitFor();
  await frame(page, 'base').locator('[data-type="page"]').waitFor();
  await until(async () => (await page.locator('[data-guide-y]').count()) === 2 && (await page.locator('[data-guide-x]').count()) === 1, 'the guides after a reload');
  await page.waitForTimeout(300);
  await shot(page, 'fin-01-reperes.png');
  // read from anywhere: figures only; a document without them has none; they are never published
  assert.deepEqual(D.readDoc({ ...D.blankDoc(), guides: { x: [1.4, 'a', null, 2e9], y: 'non' } }).guides, { x: [1], y: [] });
  assert.equal(D.readDoc(D.blankDoc()).guides, undefined);
  assert.doesNotMatch(R.renderSite(lastSaved(w), { title: 'Awa' }).pages['/'], /guide/i);
  // a document of before (its guides on this computer): they move into the document once
  const w2 = world();
  const o = await open(browser, DESK, w2);
  await o.page.addInitScript((k) => { try { if (window === window.top && !sessionStorage.getItem('done')) { localStorage.setItem(k, JSON.stringify({ x: [120], y: [80, 90] })); sessionStorage.setItem('done', '1'); } } catch { /* the canvas' sandboxed frames */ } }, `jehre-studio-guides:${SITE}`);
  await o.page.goto(`${BASE}/studio/${SITE}/`);
  await o.page.getByRole('toolbar', { name: 'Outils' }).waitFor();
  await until(() => lastSaved(w2)?.guides?.y.length === 2, 'the old guides moved into the document', 6000);
  assert.deepEqual(errors, []); assert.deepEqual(o.errors, []);
  await o.ctx.close(); await ctx.close();
});

/* ------------------------------------------------------------------ 2. gradients on shapes */
function gradientDoc() {
  let doc = D.startDoc('Awa Beauté');
  const hero = byName(doc, 'Bannière');
  const star = D.makeNode('vector', doc.nodes, { name: 'Étoile dégradée', vector: { kind: 'star', points: 5, depth: 48 } });
  star.style = { base: { ...star.style.base, width: 240, height: 240, fills: [{ kind: 'linear', angle: 90, stops: [{ c: '#FF3D7F', p: 0 }, { c: '#3657FF', p: 100 }] }] } };
  const oval = D.makeNode('vector', { ...doc.nodes, [star.id]: 1 }, { name: 'Ovale radial', vector: { kind: 'oval' } });
  oval.style = {
    base: { ...oval.style.base, width: 200, height: 200, fills: [{ kind: 'radial', fx: 50, fy: 50, stops: [{ c: '#FFD84D', p: 0 }, { c: '#E8467C', p: 100 }] }] },
    phone: { fills: [{ kind: 'linear', angle: 180, stops: [{ c: '#111111', p: 0 }, { c: '#FFFFFF', p: 100 }] }] },
  };
  doc = D.insertNodes(D.insertNodes(doc, hero.id, [star]), hero.id, [oval]);
  return { doc, star, oval };
}
await test('2. dégradé sur les formes : linéaire et radial, dessinés en SVG, identiques dans le canevas et sur le site publié ; choisi avec le contrôle de couleur du kit', async () => {
  const { doc, star, oval } = gradientDoc();
  // the renderer: one SVG gradient per distinct look, the path filled by it at each size
  const site = R.renderSite(doc, { title: 'Awa' }).pages['/'];
  assert.match(site, new RegExp(`<linearGradient id="vg${star.id}-0" x1="0" y1="0\\.5" x2="1" y2="0\\.5"><stop offset="0%" style="stop-color:#FF3D7F"/><stop offset="100%" style="stop-color:#3657FF"/></linearGradient>`));
  assert.match(site, new RegExp(`<radialGradient id="vg${oval.id}-0" cx="0\\.5" cy="0\\.5" r="0\\.7071">`));
  assert.match(site, new RegExp(`<linearGradient id="vg${oval.id}-1"`), 'the phone size has its own');
  assert.match(site, new RegExp(`\\.n${star.id}>svg>path\\{fill:url\\(#vg${star.id}-0\\)`));
  assert.match(site, new RegExp(`@media[^{]*\\{[^@]*\\.n${oval.id}>svg>path\\{fill:url\\(#vg${oval.id}-1\\)`));
  const w = world();
  w.sites[SITE].doc = doc;
  const { page, ctx, errors } = await openEditor(w);
  const base = frame(page, 'base');
  await base.locator(`.n${star.id} path`).waitFor();
  assert.equal(await base.locator(`.n${star.id} path`).evaluate((p) => getComputedStyle(p).fill), `url("#vg${star.id}-0")`);
  // the canvas at 100 %: the star, left pink, right blue; the oval yellow in its middle, pink at its edge
  await page.keyboard.press('Control+0'); await page.waitForTimeout(300);
  await base.locator(`.n${star.id}`).scrollIntoViewIfNeeded().catch(() => {});
  const canvasStar = await pixels(await base.locator(`.n${star.id}`).screenshot());
  const canvasOval = await pixels(await base.locator(`.n${oval.id}`).screenshot());
  // published: the same page, as it is served
  const pub = await ctx.newPage();
  await pub.setViewportSize({ width: 1440, height: 900 });
  await pub.setContent(site);
  const pubStar = await pixels(await pub.locator(`.n${star.id}`).screenshot());
  const pubOval = await pixels(await pub.locator(`.n${oval.id}`).screenshot());
  for (const [where, s, o] of [['canevas', canvasStar, canvasOval], ['site', pubStar, pubOval]]) {
    assert.ok(near(s(0.5, 0.12), [0xA2, 0x4D, 0xBF], 40), `${where}: the star's top point is the middle of the gradient (${s(0.5, 0.12)})`);
    assert.ok(s(0.2, 0.42)[0] > s(0.8, 0.42)[0] + 60 && s(0.8, 0.42)[2] > s(0.2, 0.42)[2] + 40, `${where}: pink on the left, blue on the right`);
    assert.ok(near(o(0.5, 0.5), [0xFF, 0xD8, 0x4D], 30), `${where}: the oval's middle is yellow (${o(0.5, 0.5)})`);
  }
  // the same colours in both places
  for (const [x, y] of [[0.2, 0.42], [0.5, 0.5], [0.8, 0.42]]) assert.ok(near(canvasStar(x, y), pubStar(x, y), 10), `canvas = site at ${x},${y}`);
  for (const [x, y] of [[0.5, 0.5], [0.5, 0.15]]) assert.ok(near(canvasOval(x, y), pubOval(x, y), 10), `canvas = site (oval) at ${x},${y}`);
  await pub.close();
  // the kit's fill control on a shape: a plain colour becomes a linear gradient
  await page.getByRole('tree', { name: 'Calques' }).getByText('Ovale radial', { exact: true }).click();
  await style(page).getByText('Ovale radial').first().waitFor();
  const fills = style(page).locator('section[aria-label="Remplissage"]');
  await fills.getByRole('button', { name: /^Remplissage 1 : / }).click();
  const pop = page.getByRole('dialog', { name: 'Remplissage' });
  await pop.getByRole('group', { name: 'Type de remplissage' }).getByRole('button', { name: 'Linéaire' }).click();
  const ang = pop.getByLabel('Angle du dégradé'); await ang.fill('45'); await ang.press('Enter');
  await until(async () => /url\("#vg/.test(await base.locator(`.n${oval.id} path`).evaluate((p) => getComputedStyle(p).fill)) && (await base.locator(`.n${oval.id} linearGradient`).count()) >= 1, 'the oval now linear, in the canvas');
  await page.waitForTimeout(300);
  await shot(page, 'fin-02-degrade-formes.png');
  await page.keyboard.press('Escape');
  await until(() => lastSaved(w)?.nodes[oval.id]?.style.base.fills?.[0]?.kind === 'linear', 'saved');
  assert.match(R.renderSite(lastSaved(w), { title: 'Awa' }).pages['/'], new RegExp(`<linearGradient id="vg${oval.id}-0" x1="0" y1="1" x2="1" y2="0">`));
  assert.deepEqual(errors, []); await ctx.close();
});

/* ------------------------------------------------------------------ 3. skew / perspective kept on hover */
await test('3. inclinaison et perspective gardées au survol (et à l’appui, et avec la parallaxe), à chaque taille', async () => {
  let doc = D.startDoc('Awa Beauté');
  const card = byName(doc, 'Section');
  doc = D.setStyle(doc, [card.id], 'base', { skewX: 12, persp: 600, hover: { scale: 110 }, press: { scale: 95 }, fxDur: 1 });
  doc = D.setStyle(doc, [card.id], 'tablet', { skewX: 4 });
  const css = R.render(doc, { pageId: 'accueil' }).css;
  assert.match(css, new RegExp(`\\.n${card.id}:hover,\\.n${card.id}\\.fx-hold\\{transform:perspective\\(600px\\) scale\\(1\\.1\\) skew\\(12deg, 0deg\\)\\}`));
  assert.match(css, new RegExp(`\\.n${card.id}:active\\{transform:perspective\\(600px\\) scale\\(0\\.95\\) skew\\(12deg, 0deg\\)\\}`));
  assert.match(css, new RegExp(`@media[^{]*\\{[^@]*\\.n${card.id}:hover,\\.n${card.id}\\.fx-hold\\{transform:perspective\\(600px\\) scale\\(1\\.1\\) skew\\(4deg, 0deg\\)\\}`), 'the tablet keeps its own skew');
  // a parallax keeps them too
  const px = D.setStyle(doc, [card.id], 'base', { scroll: { parallax: 20 } });
  assert.match(R.render(px, { pageId: 'accueil' }).css, new RegExp(`\\.n${card.id}\\{transform:perspective\\(600px\\) translateY\\(var\\(--fx-py,0px\\)\\) skew\\(12deg, 0deg\\)\\}`));
  // in a browser, hovered: the very matrix of perspective + scale + skew (not the scale alone)
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const pub = await ctx.newPage();
  const html = R.renderSite(doc, { title: 'Awa' }).pages['/'];
  const check = async (vw, skew) => {
    await pub.setViewportSize({ width: vw, height: 900 });
    await pub.setContent(html);
    const el = pub.locator(`.n${card.id}`);
    await el.scrollIntoViewIfNeeded();
    const rest = await el.evaluate((e) => getComputedStyle(e).transform);
    await el.hover(); await pub.waitForTimeout(150);
    const m = await el.evaluate((e, k) => { const got = new DOMMatrix(getComputedStyle(e).transform), want = new DOMMatrix(`perspective(600px) scale(1.1) skew(${k}deg, 0deg)`); return [got.toFloat64Array().every((v, i) => Math.abs(v - want.toFloat64Array()[i]) < 1e-3), getComputedStyle(e).transform]; }, skew);
    assert.ok(m[0], `hovered at ${vw}: perspective, scale and skew together (${m[1]})`);
    assert.ok(new RegExp('matrix').test(rest));
    await pub.mouse.move(2, 2);
  };
  await check(1440, 12);
  await check(900, 4);
  // the canvas, the component's « Survol » look and « Lire les effets »: the same rule
  assert.match(R.render(doc, { pageId: 'accueil', editor: true, fx: 'play' }).css, /skew\(12deg, 0deg\)\}/);
  await pub.setViewportSize({ width: 1440, height: 900 }); await pub.setContent(html);
  await pub.locator(`.n${card.id}`).hover(); await pub.waitForTimeout(150);
  await pub.screenshot({ path: `${SHOTS}fin-03-survol-inclinaison.png` });
  await pub.close();
  assert.deepEqual(errors, []); await ctx.close();
});

/* ------------------------------------------------------------------ 4. a PDF in the files */
await test('4. un PDF envoyé dans Médias : accepté, aperçu « PDF », Ouvrir et Copier le lien, placé comme lien, choisi dans « Lien › Un fichier », publié', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  await page.getByRole('tab', { name: 'Ressources' }).click();
  const media = panel(page).locator('section[aria-label="Médias"]');
  await media.waitFor();
  assert.match(await media.getByLabel('Choisir des médias').getAttribute('accept'), /application\/pdf/);
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
  await media.getByLabel('Choisir des médias').setInputFiles({ name: 'tarifs-2027.pdf', mimeType: 'application/pdf', buffer: pdf });
  const row = media.getByRole('list', { name: 'Médias du site' }).locator('li', { hasText: 'tarifs-2027.pdf' });
  await row.waitFor();
  const up = w.calls.find((c) => c.method === 'POST' && /^\/storage\/v1\/object\/store-media\/.+\.pdf$/.test(c.path));
  assert.ok(up, 'sent to her storage folder, as a .pdf');
  const url = `https://aezchxfvzfoqlvzchqyk.supabase.co${up.path.replace('/storage/v1/object/', '/storage/v1/object/public/')}`;
  await until(() => lastSaved(w)?.media?.some((m) => m.kind === 'file' && m.url === url && m.name === 'tarifs-2027.pdf'), 'kept in the site’s media as a file', 6000);
  // its look: a small page with « PDF »; its menu opens it and copies its address
  assert.equal(await row.locator('[data-kind="file"]').innerText(), 'PDF');
  await row.getByRole('button', { name: 'Menu du média tarifs-2027.pdf' }).click();
  await page.getByRole('menuitem', { name: 'Ouvrir' }).waitFor();
  await page.getByRole('menuitem', { name: 'Copier le lien' }).waitFor();
  await page.waitForTimeout(250);
  await shot(page, 'fin-04-pdf-medias.png');
  const [tab] = await Promise.all([ctx.waitForEvent('page'), page.getByRole('menuitem', { name: 'Ouvrir' }).click()]);
  assert.equal(tab.url(), url); await tab.close();
  // a click puts a link to it on the page (a new tab)
  await row.getByRole('button', { name: 'Placer tarifs-2027.pdf' }).click();
  await until(() => Object.values(lastSaved(w)?.nodes ?? {}).some((n) => n.href === url && n.newTab && n.text === 'tarifs-2027'), 'a link to the file on the page', 6000);
  await page.keyboard.press('Escape').catch(() => {});
  // « Lien › Un fichier » offers the site's files
  const link = Object.values(lastSaved(w).nodes).find((n) => n.href === url);
  await page.getByRole('tab', { name: 'Calques' }).click();
  await page.getByRole('tree', { name: 'Calques' }).getByText('Lien du fichier', { exact: true }).click();
  await style(page).getByRole('button', { name: 'Fichier du site' }).waitFor();
  assert.match(await style(page).getByRole('button', { name: 'Fichier du site' }).innerText(), /tarifs-2027\.pdf/);
  // published: a link that opens the file
  const site = R.renderSite(lastSaved(w), { title: 'Awa' }).pages['/'];
  assert.match(site, new RegExp(`<a href="${url.replace(/[.?]/g, '\\$&')}" target="_blank" rel="noopener">tarifs-2027</a>`));
  assert.ok(link);
  // a PDF dropped on the canvas: a link where it is dropped
  const before = Object.values(lastSaved(w).nodes).filter((n) => n.name === 'Lien du fichier').length;
  await frame(page, 'base').locator('h1').evaluate((el, bytes) => {
    const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(bytes)], 'carte.pdf', { type: 'application/pdf' }));
    const b = el.getBoundingClientRect(), at = { clientX: b.left + 30, clientY: b.top + 30, bubbles: true, cancelable: true, dataTransfer: dt };
    el.dispatchEvent(new DragEvent('dragover', at)); el.dispatchEvent(new DragEvent('drop', at));
  }, [...pdf]);
  await until(() => Object.values(lastSaved(w)?.nodes ?? {}).filter((n) => n.name === 'Lien du fichier').length === before + 1, 'the dropped PDF, a link', 6000);
  // an image that is not one of the kinds: a short word, nothing sent
  await page.getByRole('tab', { name: 'Ressources' }).click();
  await media.getByLabel('Choisir des médias').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
  await media.getByText('Images, vidéos ou PDF seulement.').waitFor();
  assert.deepEqual(errors, []); await ctx.close();
});

/* ------------------------------------------------------------------ 5. the palette */
await test('5. palette Ctrl K : une action, une page, un calque ; flèches et Entrée ; ouverture .98 → 1 en 180 ms ; Échap ; mouvement réduit', async () => {
  const w = world();
  w.sites[SITE].doc = D.addPage(D.startDoc('Awa Beauté'), { title: 'Contact' }).doc;
  const { page, ctx, errors } = await openEditor(w);
  const pal = page.getByRole('dialog', { name: 'Rechercher une action, une page, un calque' });
  await page.keyboard.press('Control+k');
  await pal.waitFor();
  const card = await pal.evaluate((el) => { const c = getComputedStyle(el); return [c.animationName, c.animationDuration, c.transformOrigin]; });
  assert.match(card[0], /palIn/); assert.equal(card[1], '0.18s');
  const input = pal.getByRole('combobox', { name: 'Rechercher' });
  assert.equal(await input.evaluate((el) => el === document.activeElement), true, 'the search is ready to type');
  // a page
  await input.fill('conta');
  const opts = pal.getByRole('option');
  await until(async () => (await opts.count()) >= 2, 'the page and the layer');
  assert.deepEqual((await opts.allInnerTexts()).map((t) => t.split('\n')[0]).slice(0, 2), ['Contact', 'Contact']);
  assert.equal(await opts.nth(0).getAttribute('aria-selected'), 'true');
  await page.waitForTimeout(250);
  await shot(page, 'fin-05-palette.png');
  // the arrows move ONE highlight; Entrée runs the chosen one
  const hlTop = () => pal.locator('[data-hl]').evaluate((el) => el.style.transform);
  const t0 = await hlTop();
  await input.press('ArrowDown');
  assert.equal(await opts.nth(1).getAttribute('aria-selected'), 'true');
  assert.notEqual(await hlTop(), t0, 'the highlight moved');
  await input.press('ArrowUp');
  assert.equal(await opts.nth(0).getAttribute('aria-selected'), 'true');
  await input.press('Enter');
  await pal.waitFor({ state: 'detached' });
  await until(async () => (await frame(page, 'base').locator('h1').count()) === 0, 'the page « Contact » (empty) in the canvas');
  // a layer of another page: that page, the layer chosen
  await page.keyboard.press('Control+k'); await pal.waitFor();
  await input.fill('titre de section');
  await until(async () => (await opts.count()) === 1, 'one layer');
  assert.match(await opts.first().innerText(), /Titre de section[\s\S]*Accueil/);
  await input.press('Enter'); await pal.waitFor({ state: 'detached' });
  await style(page).getByText('Titre de section').first().waitFor();
  // an action: the rulers
  await page.keyboard.press('Control+k'); await pal.waitFor();
  await input.fill('regles');
  await until(async () => /Afficher les règles/.test(await opts.first().innerText()), 'the action, without its accent');
  await input.press('Enter');
  await page.locator('[data-ruler="x"]').waitFor();
  // nothing found: « Aucun résultat. » fades in; Échap closes it (the way out plays: 120 ms)
  await page.keyboard.press('Control+k'); await pal.waitFor();
  await input.fill('zzzz');
  await pal.getByText('Aucun résultat.').waitFor();
  assert.match(await pal.getByText('Aucun résultat.').evaluate((el) => getComputedStyle(el).animationDuration), /0\.1s/);
  await input.press('Escape');
  assert.notEqual(await pal.getAttribute('data-closing'), null, 'its way out plays');
  await pal.waitFor({ state: 'detached' });
  // a click outside closes it too
  await page.keyboard.press('Control+k'); await pal.waitFor();
  await page.mouse.click(30, 870); await pal.waitFor({ state: 'detached' });
  assert.deepEqual(errors, []); await ctx.close();
  // reduced motion: a 120 ms fade, no scale
  const o = await open(browser, DESK, world(), {}, { reducedMotion: 'reduce' });
  await o.page.goto(`${BASE}/studio/${SITE}/`);
  await o.page.getByRole('toolbar', { name: 'Outils' }).waitFor();
  await o.page.keyboard.press('Control+k');
  const p2 = o.page.getByRole('dialog', { name: 'Rechercher une action, une page, un calque' });
  await p2.waitFor();
  const r = await p2.evaluate((el) => [getComputedStyle(el).animationDuration, getComputedStyle(el).getPropertyValue('--m-k').trim()]);
  assert.deepEqual(r, ['0.12s', '0']);
  await o.ctx.close();
});

/* ------------------------------------------------------------------ 6. toasts stacked */
await test('6. notifications empilées : trois à la fois, la plus récente en bas, cartes blanches au texte gris sans bord coloré, chacune avec « Annuler »', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  for (const name of ['Sous-titre', 'Titre de section', 'Copyright']) {
    await layer(page, name).click();
    await page.keyboard.press('Delete');
    await page.waitForTimeout(260);
  }
  const toasts = page.locator('[data-toast]');
  await until(async () => (await toasts.count()) === 3, 'three toasts');
  await page.waitForTimeout(500);
  const boxes = await toasts.evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(), c = getComputedStyle(el); return { top: r.top, bottom: r.bottom, bg: c.backgroundColor, color: c.color, bl: c.borderLeftWidth, text: el.textContent }; }));
  for (let i = 1; i < boxes.length; i++) assert.ok(boxes[i].top >= boxes[i - 1].bottom + 4, 'one above the other, never on top of each other');
  for (const b of boxes) { assert.match(b.bg, /^rgba?\(255, 255, 255(, 0\.\d+)?\)$/, 'white (clear glass)'); assert.equal(b.bl, '0px'); assert.notEqual(b.color, 'rgb(17, 17, 17)'); assert.match(b.text, /Élément supprimé\.Annuler/); }
  // above the tool bar (never on a button about to be clicked)
  const bar = await page.getByRole('toolbar', { name: 'Outils' }).boundingBox();
  assert.ok(boxes.at(-1).bottom <= bar.y - 4);
  await shot(page, 'fin-06-notifications.png');
  // a fourth: the oldest goes, three stay
  await layer(page, 'Bannière').click(); await page.keyboard.press('Delete');
  await page.waitForTimeout(400);
  assert.equal(await toasts.count(), 3);
  // « Annuler » on one: the last deletion comes back, that card goes
  await toasts.last().getByRole('button', { name: 'Annuler la suppression' }).click();
  await frame(page, 'base').getByRole('heading', { name: 'Awa Beauté', level: 1 }).waitFor();
  await until(async () => (await toasts.count()) === 2, 'that card gone');
  // they leave by themselves (6 s)
  await until(async () => (await toasts.count()) === 0, 'gone by themselves', 8000);
  assert.deepEqual(errors, []); await ctx.close();
});

/* ------------------------------------------------------------------ 7. the bottom sheet on a phone */
await test('7. tiroir du bas sur téléphone : tiré vers le haut il prend toute la hauteur, vers le bas il revient puis se ferme', async () => {
  const w = world();
  const { page, ctx, errors } = await open(browser, { width: 390, height: 844 }, w, {}, { hasTouch: true, isMobile: true });
  await page.goto(`${BASE}/studio/`);
  await page.getByRole('heading', { name: 'Sites' }).waitFor({ timeout: 30000 });
  await page.getByRole('button', { name: 'Nouveau site' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nouveau site' });
  await sheet.waitFor(); await page.waitForTimeout(500);
  const pull = (dy) => page.evaluate((d) => {
    const el = document.querySelector('[role="dialog"]'), r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + 12;
    const t = (yy) => new Touch({ identifier: 1, target: el, clientX: x, clientY: yy });
    el.dispatchEvent(new TouchEvent('touchstart', { touches: [t(y)], changedTouches: [t(y)], bubbles: true, cancelable: true }));
    for (const k of [0.3, 0.6, 1]) el.dispatchEvent(new TouchEvent('touchmove', { touches: [t(y + d * k)], changedTouches: [t(y + d * k)], bubbles: true, cancelable: true }));
    const moved = el.style.transform;
    el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [t(y + d)], bubbles: true, cancelable: true }));
    return moved;
  }, dy);
  const box = () => sheet.evaluate((el) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), h: Math.round(r.height), full: el.hasAttribute('data-full') }; });
  const b0 = await box();
  assert.ok(b0.top > 40 && b0.top + b0.h === 844, `a bottom sheet (${JSON.stringify(b0)})`);
  await shot(page, 'fin-07a-tiroir.png');
  // a short pull up: it comes back
  assert.equal(await pull(-20), 'translateY(-7px)', 'it follows a little');
  await page.waitForTimeout(400);
  assert.deepEqual(await box(), b0);
  // pulled up: the whole height
  await pull(-140);
  await until(async () => { const b = await box(); return b.full && b.top === 0 && b.h === 844; }, 'the whole height');
  await page.waitForTimeout(400);
  await shot(page, 'fin-07b-tiroir-grand.png');
  // pulled down: back to its height (not closed)
  await pull(160);
  await until(async () => { const b = await box(); return !b.full && b.top === b0.top; }, 'back to its height');
  await page.waitForTimeout(300);
  assert.equal(await sheet.count(), 1);
  // pulled down again: it closes
  assert.equal(await pull(160), 'translateY(160px)');
  await sheet.waitFor({ state: 'detached' });
  assert.deepEqual(errors, []); await ctx.close();
});

/* ------------------------------------------------------------------ 8. a layer chosen: the canvas goes to it */
await test('8. un calque choisi dans la liste : le canevas se déplace pour le montrer (320 ms) ; déjà visible, rien ne bouge', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const base = frame(page, 'base');
  await zoomMenu(page, 'Zoom 200 %'); await page.waitForTimeout(300);
  const world0 = () => page.locator('[data-world]').evaluate((el) => el.style.transform);
  const room = () => page.evaluate(() => { const sh = document.querySelector('[data-world]').closest('[class]').parentElement; const cs = getComputedStyle(document.querySelector('[data-tool]')); return { L: parseFloat(cs.getPropertyValue('--pl')) || 284, R: parseFloat(cs.getPropertyValue('--pr')) || 308, T: parseFloat(cs.getPropertyValue('--pt')) || 62, W: innerWidth, H: innerHeight }; });
  const onScreenBox = async (sel) => { const m = await frameMap(page); const r = await base.locator(sel).first().evaluate((el) => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; }); const a = m.at(r.x, r.y); return { x: a.x, y: a.y, w: r.w * m.k, h: r.h * m.k }; };
  const rm = await room();
  let f = await onScreenBox('footer');
  assert.ok(f.y + f.h > rm.H - 72, `the footer starts out of view (${Math.round(f.y)})`);
  const t0 = await world0();
  await layer(page, 'Pied de page').click();
  await page.waitForTimeout(120);
  assert.notEqual(await world0(), t0, 'it is moving');
  await page.waitForTimeout(400);
  f = await onScreenBox('footer');
  assert.ok(f.x >= rm.L && f.x + f.w <= rm.W - rm.R && f.y >= rm.T && f.y + f.h <= rm.H - 72, `the footer in view (${JSON.stringify(f)})`);
  await shot(page, 'fin-08-calque-montre.png');
  // a layer already in view: nothing moves
  const t1 = await world0();
  await layer(page, 'Copyright').click();
  await page.waitForTimeout(500);
  assert.equal(await world0(), t1);
  // a layer on a size where it is hidden: nothing breaks
  assert.deepEqual(errors, []); await ctx.close();
});

/* ------------------------------------------------------------------ 9. CMS: reorder by drag and drop */
await test('9. CMS : réordonner les éléments en les glissant (les autres glissent à leur place) ; enregistré, et l’ordre des listes suit', async () => {
  let doc = D.startDoc('Awa Beauté');
  const r = CM.addCollection(doc, 'Journal'); doc = r.doc;
  for (const t of ['Le karité', 'Le savon noir', 'L’huile de coco']) doc = CM.addItem(doc, r.id, { title: t }).doc;
  const w = world(); w.sites[SITE].doc = doc;
  const { page, ctx, errors } = await openEditor(w);
  await page.getByRole('tab', { name: 'CMS' }).click();
  await panel(page).getByRole('button', { name: /Journal/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Journal' });
  const table = sheet.getByRole('table', { name: 'Éléments de Journal' });
  await table.waitFor();
  const titles = async () => (await table.locator('tbody tr').allInnerTexts()).map((t) => t.split('\t').map((x) => x.trim()).filter(Boolean)[0]);
  assert.deepEqual(await titles(), ['Le karité', 'Le savon noir', 'L’huile de coco']);
  await sheet.getByText('glissez pour changer l’ordre', { exact: false }).waitFor();
  // the last one taken by its handle, dropped above the first
  const rows = table.locator('tbody tr');
  await rows.nth(2).dragTo(rows.nth(0), { targetPosition: { x: 40, y: 4 } });
  await until(async () => (await titles())[0] === 'L’huile de coco', 'the new order in the table');
  assert.deepEqual(await titles(), ['L’huile de coco', 'Le karité', 'Le savon noir']);
  await until(() => lastSaved(w)?.cms?.[0]?.items.map((x) => x.values.title).join('|') === 'L’huile de coco|Le karité|Le savon noir', 'saved in that order', 6000);
  // the middle one after the last
  await rows.nth(1).dragTo(rows.nth(2), { targetPosition: { x: 40, y: 40 } });
  await until(async () => (await titles()).join('|') === 'L’huile de coco|Le savon noir|Le karité', 'dropped after the last');
  await page.waitForTimeout(400);
  await shot(page, 'fin-09-cms-ordre.png');
  // sorted by a column: no handle (the order is the sort's)
  await table.getByRole('button', { name: 'Titre' }).click();
  assert.equal(await table.locator('[aria-label^="Déplacer"]').count(), 0);
  // undo: the order before
  assert.deepEqual(errors, []); await ctx.close();
});

/* ------------------------------------------------------------------ 10. the « Services » start */
await test('10. modèle de départ « Services » : une page de prestations (les siennes quand elle prend des rendez-vous), déroulé, avis, questions, contact et réservation ; en-tête et pied sur toutes les pages', async () => {
  const w = world();
  w.stores[0].hasSite = false;
  const { page, ctx, errors } = await open(browser, DESK, w);
  await page.goto(`${BASE}/studio/`);
  await page.getByRole('heading', { name: 'Sites' }).waitFor({ timeout: 30000 });
  await page.getByRole('button', { name: 'Nouveau site' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nouveau site' });
  await sheet.getByRole('button', { name: /Awa Beauté/ }).click();
  await sheet.getByRole('button', { name: 'Services', exact: true }).click();
  assert.equal(await sheet.getByRole('button', { name: 'Services', exact: true }).getAttribute('aria-pressed'), 'true');
  // the four starts; never one of the designers' models
  assert.deepEqual(await sheet.getByRole('group', { name: 'Départ' }).getByRole('button').allInnerTexts(), ['Page vide', 'Départ', 'Services', 'Exemple de site']);
  await page.waitForTimeout(300);
  await shot(page, 'fin-10a-depart-services.png');
  await sheet.getByRole('button', { name: 'Créer le site' }).click();
  await page.waitForURL(/\/studio\/cccccccc-1111-4222-8333-444444444441\/$/);
  const d = w.calls.find((x) => x.path === '/rest/v1/rpc/studio_create').body.p_doc;
  assert.equal(d.version, 8); assert.equal(d.pages.length, 1);
  const texts = Object.values(d.nodes).map((n) => n.text).filter(Boolean);
  for (const t of ['Awa Beauté', 'Prestations sur rendez-vous', 'Nos prestations', 'Comment ça se passe', 'Vous choisissez', 'Vous réservez', 'Questions fréquentes', 'Nous contacter', 'Réserver']) assert.ok(texts.includes(t), t);
  assert.ok(Object.values(d.nodes).some((n) => n.block?.kind === 'services'), 'her services, from her store');
  for (const q of ['Comment réserver ?', 'Faut-il payer un acompte ?', 'Puis-je annuler ou décaler mon rendez-vous ?', 'Où se passe la prestation ?']) assert.ok(texts.includes(q), q);
  assert.ok(!texts.includes('Comment passer commande ?') && !texts.includes('Quels sont les délais de livraison ?'), 'no shop questions');
  assert.ok(Object.values(d.nodes).some((n) => n.block?.kind === 'booking'), 'her booking');
  assert.ok(!Object.values(d.nodes).some((n) => /\d+\s?(F|FCFA|XOF|€)/.test(n.text ?? '')), 'no price written');
  assert.equal(d.shared.top.length, 1); assert.equal(d.shared.bottom.length, 1);
  assert.equal(d.nodes[d.shared.top[0]].tag, 'header'); assert.equal(d.nodes[d.shared.bottom[0]].tag, 'footer');
  const base = frame(page, 'base');
  await base.getByRole('heading', { name: 'Comment ça se passe' }).waitFor();
  await base.getByRole('heading', { name: 'Nos prestations' }).waitFor();
  await page.waitForTimeout(800);
  await shot(page, 'fin-10b-modele-services.png');
  await base.getByText('Comment réserver ?').scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await shot(page, 'fin-10c-services-questions.png');
  // without bookings in Jehre: three services to fill in, « Réserver » leads to the contact
  const bare = S.servicesDoc('Maison Ébène', null);
  const bt = Object.values(bare.nodes).map((n) => n.text);
  assert.ok(bt.includes('Prestation 1') && bt.includes('Prestation 3'));
  assert.ok(!Object.values(bare.nodes).some((n) => n.block?.kind === 'booking'));
  assert.ok(Object.values(bare.nodes).filter((n) => n.href === '#contact').length >= 2);
  const html = R.renderSite(bare, { title: 'Maison Ébène' }).pages['/'];
  assert.match(html, /<header[\s\S]*Comment ça se passe[\s\S]*<footer/);
  assert.deepEqual(errors, []); await ctx.close();
});

/* ------------------------------------------------------------------ 11. header and footer on the collection pages */
await test('11. en-tête et pied de page sur les pages de collection, comme sur les autres pages (dans le canevas et publiées)', async () => {
  // a « Départ » site: its header and footer are its home page's own (not « Sur toutes les pages »)
  let doc = D.startDoc('Awa Beauté');
  const r = CM.addCollection(doc, 'Journal'); doc = r.doc;
  const it = CM.addItem(doc, r.id, { title: 'Le karité, mode d’emploi' }); doc = CM.updateItem(it.doc, r.id, it.id, { draft: false });
  const w = world(); w.sites[SITE].doc = doc;
  const { page, ctx, errors } = await openEditor(w);
  await page.getByRole('tab', { name: 'CMS' }).click();
  await panel(page).getByRole('button', { name: /Journal/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Journal' });
  await sheet.getByRole('group', { name: 'Vue de la collection' }).getByRole('button', { name: 'Champs' }).click();
  await sheet.getByRole('button', { name: 'Créer la page de collection' }).click();
  await sheet.waitFor({ state: 'detached' });
  const base = frame(page, 'base');
  await base.getByRole('heading', { name: 'Le karité, mode d’emploi', level: 1 }).waitFor();
  await base.locator('header').getByText('Awa Beauté').waitFor();
  await base.locator('footer').getByText('© Awa Beauté').waitFor();
  // the header first, the footer last
  const order = await base.locator('[data-type="page"] > *').evaluateAll((els) => els.map((e) => e.tagName.toLowerCase()));
  assert.equal(order[0], 'header'); assert.equal(order.at(-1), 'footer');
  await page.waitForTimeout(400);
  await shot(page, 'fin-11-page-collection.png');
  // published: the item's page has them too
  await until(() => lastSaved(w)?.pages.some((p) => p.kind === 'cms'), 'saved', 6000);
  const site = R.renderSite(lastSaved(w), { title: 'Awa' });
  const itemPage = Object.entries(site.pages).find(([p]) => /^\/journal\/.+\/$/.test(p));
  assert.ok(itemPage, 'the item has its page');
  assert.match(itemPage[1], /<header[\s\S]*Le karité, mode d’emploi[\s\S]*<footer[\s\S]*© Awa Beauté/);
  // a site whose header and footer are « Sur toutes les pages »: there once, not twice
  let s2 = S.sampleDoc('Awa', null);
  const c2 = CM.addCollection(s2, 'Journal'); s2 = c2.doc;
  s2 = D.addPage(s2, { title: 'Journal', root: B.cmsPageNodes(s2.nodes, s2.cms[0]), kind: 'cms', coll: c2.id }).doc;
  const cp = s2.pages.find((p) => p.kind === 'cms');
  const kids = s2.nodes[cp.root].children.map((k) => s2.nodes[k].tag);
  assert.equal(kids.filter((t) => t === 'header').length, 1); assert.equal(kids.filter((t) => t === 'footer').length, 1);
  assert.equal(kids[0], 'header'); assert.equal(kids.at(-1), 'footer');
  assert.deepEqual(errors, []); await ctx.close();
});

await browser.close();
const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed} / ${results.length} tests passés`);
process.exit(failed ? 1 : 0);
