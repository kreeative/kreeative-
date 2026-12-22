// End-to-end checks of the Studio (/studio/ and /studio/<id>/), in a real browser, against the built app.
// Supabase is answered by this file: nothing is read from or written to the real database, nothing is published.
//   node tests/studio.test.mjs            (BASE=http://localhost:3100 by default; SHOTS_DIR to put the pictures elsewhere,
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
    'bbbbbbbb-1111-4222-8333-444444444444': { id: 'bbbbbbbb-1111-4222-8333-444444444444', name: 'Maison Ébène', storeId: 's4', slug: 'maison-ebene', storeName: 'Maison Ébène', customDomain: null, doc: D.blankDoc(), publishedDoc: null, publishedAt: null, updatedAt: '2026-12-03T09:00:00.000Z' },
  },
  versions: [{ id: 'v1', label: 'Avant les soldes', createdAt: ago(48), doc: D.blankDoc() }],
  fiche: FICHE, promos: PROMOS, booking: BOOKING,
  ...over,
});

async function open(browser, viewport, w, { logged = true } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: viewport.width < 1024, isMobile: viewport.width < 768 });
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
    // her store as her dashboard reads it (« Modifier le produit »: whether she may, its row) and writes it
    if (fn === 'my_stores') return json(route, 200, (w.mine ?? ['s1']).map((x) => ({ id: x })));
    if (p === '/rest/v1/store_members') return json(route, 200, []);
    const storeRow = () => ({ id: 's1', slug: 'awa-beaute', fiche: w.fiche, published: true, published_at: ago(500), custom_domain: null, domain_status: null, plan: 'pro', plan_until: null, plan_promo: null, updated_at: w.storeAt ??= '2026-12-01T10:00:00.000Z' });
    if (p === '/rest/v1/stores' && method === 'GET' && (url.searchParams.get('id') ?? '').startsWith('in.')) return json(route, 200, (w.mine ?? ['s1']).includes('s1') && url.searchParams.get('id').includes('s1') ? [storeRow()] : []);
    if (p === '/rest/v1/stores' && method === 'PATCH') {
      (w.storeWrites ??= []).push({ query: url.search, body });
      if (url.searchParams.get('id') !== 'eq.s1' || url.searchParams.get('updated_at') !== `eq.${storeRow().updated_at}`) return json(route, 200, []);
      w.fiche = body.fiche; w.storeAt = new Date(Date.parse(w.storeAt) + 60000).toISOString();
      return json(route, 200, [storeRow()]);
    }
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
  catch (e) { results.push(["FAIL", name]); await lastPage?.screenshot({ path: `${SHOTS}studio-echec-${results.length}.png` }).catch(() => {}); console.log("  ✗", name, "\n   ", String(e.message).split("\n").slice(0, process.env.VERBOSE ? 12 : 1).join("\n    ")); }
}
const until = async (cond, what, ms = 5000) => { const t = Date.now(); while (!(await cond())) { if (Date.now() - t > ms) throw new Error(`waited for ${what}`); await new Promise((r) => setTimeout(r, 40)); } };
const saves = (w) => w.calls.filter((c) => c.path === '/rest/v1/rpc/studio_save');
const frame = (page, bp) => page.frameLocator(`iframe[data-bp="${bp}"]`);
/** a tool kept behind « Formes » in the bottom bar (the stacks, the grids, the shapes, the pen) */
async function shapeTool(page, name) {
  await page.getByRole('toolbar', { name: 'Outils' }).getByRole('button', { name: 'Formes', exact: true }).click();
  await page.getByRole('menu', { name: 'Formes' }).getByRole('menuitem', { name: new RegExp(`^${name} \\(`) }).click();
}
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
/** the site's document as the base has it now */
const savedDocOr = async (w, id = SITE) => w.sites[id].doc;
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

await test('list: her sites (store, online or draft, last change); « Nouveau site » makes « Sans titre » at once (no form; only « which store » when several) and opens it; renamed in the top bar', async () => {
  const w = world();
  const { page, ctx, errors } = await open(browser, DESK, w);
  await page.goto(`${BASE}/studio/`);
  await page.getByRole('heading', { name: 'Sites' }).waitFor({ timeout: 30000 });
  const rows = page.getByRole('navigation', { name: 'Sites' }).getByRole('link');
  // the list may come well after the title (a cold server: the page, then the access check, then the list)
  await until(async () => (await rows.count()) === 2 && /Brouillon/.test(await rows.nth(1).innerText()), 'her two sites listed', 20000);
  assert.match(await rows.nth(0).innerText(), /Awa Beauté[\s\S]*awa-beaute\.store\.jehre\.com[\s\S]*En ligne[\s\S]*Modifié/);
  assert.match(await rows.nth(1).innerText(), /Maison Ébène[\s\S]*Brouillon/);
  assert.equal(await rows.nth(0).getAttribute('href'), `/studio/${SITE}/`);
  await page.screenshot({ path: `${SHOTS}studio-01-liste.png` });
  // two stores without a site: the one question, which store (a store with its site is not offered)
  await page.getByRole('button', { name: 'Nouveau site' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nouveau site' });
  await sheet.getByText('Pour quelle boutique ?').waitFor();
  assert.deepEqual((await sheet.getByRole('group', { name: 'Boutique' }).getByRole('button').allInnerTexts()).map((t) => t.split('\n')[0]), ['Fanta Wax', 'Karité d’Or']);
  assert.equal(await sheet.getByLabel('Nom du site').count(), 0, 'no name asked');
  assert.equal(await sheet.getByRole('group', { name: 'Départ' }).count(), 0, 'no start to choose');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}studio-02-nouveau-site.png` });
  await sheet.getByRole('button', { name: /Fanta Wax/ }).click();
  await page.waitForURL(/\/studio\/cccccccc-1111-4222-8333-444444444441\/$/);
  const c = w.calls.find((x) => x.path === '/rest/v1/rpc/studio_create').body;
  assert.equal(c.p_store, 's2'); assert.equal(c.p_name, 'Sans titre'); assert.equal(c.p_doc.version, 8);
  assert.equal(Object.keys(c.p_doc.nodes).length, 1, 'an empty page: its page only');
  await page.getByRole('toolbar', { name: 'Outils' }).waitFor();
  const name = page.getByLabel('Nom du site');
  assert.equal(await name.inputValue(), 'Sans titre');
  // renamed in the top bar
  await name.fill('Fanta Wax'); await name.press('Enter');
  await until(() => saves(w).some((x) => x.body.p_name === 'Fanta Wax'), 'the new name saved', 6000);
  assert.equal(w.sites['cccccccc-1111-4222-8333-444444444441'].name, 'Fanta Wax');
  // one store without a site: no question at all, the editor opens
  await page.goto(`${BASE}/studio/`);
  await page.getByRole('button', { name: 'Nouveau site' }).click();
  await page.waitForURL(/444444444442\/$/);
  await page.getByRole('toolbar', { name: 'Outils' }).waitFor();
  assert.equal(w.calls.filter((x) => x.path === '/rest/v1/rpc/studio_create')[1].body.p_store, 's3');
  // none left: a short word
  await page.goto(`${BASE}/studio/`);
  await page.getByRole('button', { name: 'Nouveau site' }).click();
  await page.getByRole('dialog', { name: 'Nouveau site' }).getByText('Chaque boutique a déjà son site.').waitFor();
  assert.equal(w.calls.filter((x) => x.path === '/rest/v1/rpc/studio_create').length, 2);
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
  await until(async () => (await frame(page, 'base').locator('#__studio [data-handle]:not([data-handle="rot"])').count()) === 8, 'the eight handles');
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
  await shapeTool(page, 'Stack');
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
  await until(async () => (await frame(page, 'tablet').locator('#__studio [data-handle]:not([data-handle="rot"])').count()) === 8, 'handles on the tablet');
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
  const [pop] = await Promise.all([ctx.waitForEvent('page'), previewTab(page)]);
  await pop.waitForLoadState();
  const pv = pop.frameLocator('iframe[title="Aperçu"]');
  await pv.getByRole('heading', { name: 'Soins naturels' }).waitFor();
  assert.equal(await pop.title(), 'Awa Beauté');
  assert.equal(await pv.locator('[data-sid]').count(), 0);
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
  // no script but what search engines read, and the line that counts her visits (no connector on this page)
  assert.doesNotMatch(html, /data-sid|data-type|<script(?! type="application\/ld\+json"|>try\{if\(window\.parent===window\)navigator\.sendBeacon)/);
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

await test('the shortcuts sheet', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  await page.getByRole('button', { name: 'Raccourcis' }).click();
  const sheet = page.getByRole('dialog', { name: 'Raccourcis' });
  await sheet.getByText('Mettre dans une stack').waitFor();
  await sheet.getByText('Ctrl Maj Z').waitFor();
  assert.deepEqual(errors, []); await ctx.close();
});

/* the Studio on every screen: no sideways scroll, nothing of the top bar over another; the five left tabs in the
   panel; under 1024 px the size being edited fills the screen, a tap chooses and opens « Style » (from the bottom on a
   phone), « Pages et calques » opens over the canvas, a finger moves the canvas */
const boxes = (page) => page.evaluate(() => {
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, w: b.width }; };
  const bar = document.querySelector('header'); const parts = [...bar.children].map((c) => [...c.children].filter((x) => getComputedStyle(x).display !== 'none' && x.getBoundingClientRect().width).map(r));
  const flat = parts.flat().sort((a, b) => a.l - b.l);
  let over = 0; for (let i = 1; i < flat.length; i++) if (flat[i].l < flat[i - 1].r - 1) over++;
  const tabs = [...document.querySelectorAll('[role="tab"][data-tab]')].map(r); const row = document.querySelector('[role="tablist"][aria-label="Panneau de gauche"]');
  return { over, scroll: document.documentElement.scrollWidth - innerWidth, barRight: Math.max(...flat.map((x) => x.r)), vw: innerWidth, tabsIn: row && getComputedStyle(row.closest('aside')).opacity !== '0' ? tabs.every((t) => t.l >= row.getBoundingClientRect().left - 1 && t.r <= row.getBoundingClientRect().right + 1) : null };
});
await test('every screen: 360, 390, 768, 1024, 1280, 1440 px: no sideways scroll, the top bar in one piece, the five tabs seen', async () => {
  for (const [W, H] of [[360, 740], [390, 844], [768, 1024], [1024, 768], [1280, 800], [1440, 900]]) {
    const o = await open(browser, { width: W, height: H }, world());
    await o.page.goto(`${BASE}/studio/${SITE}/`);
    // under 1024 px only the size being edited is shown: the others are there, hidden
    await o.page.locator('iframe[data-bp="base"]').waitFor({ state: 'attached' });
    await o.page.locator('section[data-active] iframe').waitFor();
    await o.page.waitForTimeout(600);
    const b = await boxes(o.page);
    assert.equal(b.scroll, 0, `${W}: scroll`); assert.equal(b.over, 0, `${W}: top bar`); assert.ok(b.barRight <= b.vw, `${W}: bar`);
    if (W >= 1024) assert.equal(b.tabsIn, true, `${W}: tabs`);
    assert.deepEqual(o.errors, []); await o.ctx.close();
  }
});
await test('a phone (390): the phone size fills the screen; a tap chooses and « Style » comes from the bottom; « Pages et calques »; « Plus »; a finger moves the canvas', async () => {
  const o = await open(browser, { width: 390, height: 844 }, world());
  const { page } = o;
  await page.goto(`${BASE}/studio/${SITE}/`);
  await frame(page, 'phone').getByRole('heading').first().waitFor();
  await page.waitForTimeout(500);
  const ph = await page.locator('iframe[data-bp="phone"]').boundingBox();
  assert.ok(ph.x >= 0 && ph.x + ph.width <= 390 && ph.width > 320, `phone frame ${JSON.stringify(ph)}`);
  const style = page.locator('aside[aria-label="Style"]');
  await frame(page, 'phone').getByRole('heading').first().tap();
  await page.waitForTimeout(700);
  const sb = await style.boundingBox();
  assert.ok(sb.y > 300 && Math.round(sb.width) === 390, `style ${JSON.stringify(sb)}`);
  await style.getByText('Position').first().waitFor();
  await page.screenshot({ path: `${SHOTS}studio-telephone-style.png` });
  await page.getByRole('button', { name: 'Pages et calques' }).tap();
  await page.waitForTimeout(600);
  const left = page.locator('aside[aria-label="Pages et calques"]');
  assert.ok((await left.boundingBox()).x >= 0);
  await left.getByRole('tab', { name: 'Ressources' }).waitFor();
  await page.getByRole('button', { name: 'Pages et calques' }).tap();
  await page.locator('header').getByRole('button', { name: 'Plus' }).tap();
  await page.getByRole('menuitem', { name: 'Entrées' }).waitFor();
  await page.keyboard.press('Escape');
  // one finger on the site moves the canvas (it never drags an element)
  const before = await page.locator('[data-world]').getAttribute('style');
  const cdp = await page.context().newCDPSession(page);
  const pt = (x, y) => [{ x, y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(200, 600) });
  for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(200, 600 - i * 30) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(300);
  assert.notEqual(await page.locator('[data-world]').getAttribute('style'), before, 'the canvas moved');
  assert.deepEqual(o.errors, []); await o.ctx.close();
});
await test('« Une taille »: on a computer, the size being edited alone, in big; another size from « Style »; remembered; « Trois tailles » back', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  await page.locator('iframe[data-bp="base"]').waitFor();
  const wide = async (bp) => (await page.locator(`iframe[data-bp="${bp}"]`).boundingBox()).width;
  const before = await wide('base');
  await page.getByRole('button', { name: 'Une taille' }).click();
  await until(async () => (await wide('base')) > before * 1.8, 'the computer size in big');
  assert.equal(await page.locator('iframe[data-bp="phone"]').isVisible(), false, 'the other sizes hidden');
  await page.locator('aside[aria-label="Style"]').getByRole('group', { name: 'Taille d’écran modifiée' }).getByRole('button').nth(2).click();
  await until(async () => (await page.locator('iframe[data-bp="phone"]').isVisible()) && !(await page.locator('iframe[data-bp="base"]').isVisible()), 'the phone size alone');
  await page.screenshot({ path: `${SHOTS}studio-une-taille.png` });
  await page.reload();
  await page.getByRole('button', { name: 'Trois tailles' }).waitFor();
  await page.getByRole('button', { name: 'Trois tailles' }).click();
  await until(async () => (await page.locator('iframe[data-bp="base"]').isVisible()) && (await page.locator('iframe[data-bp="phone"]').isVisible()), 'three sizes again');
  assert.deepEqual(errors, []); await ctx.close();
});
await test('a tablet (820): the tablet size fills the screen; a tap opens « Style » on the side', async () => {
  const o = await open(browser, { width: 820, height: 1180 }, world());
  const { page } = o;
  await page.goto(`${BASE}/studio/${SITE}/`);
  await frame(page, 'tablet').getByRole('heading').first().waitFor();
  await page.waitForTimeout(500);
  const tb = await page.locator('iframe[data-bp="tablet"]').boundingBox();
  assert.ok(tb.x >= 0 && tb.x + tb.width <= 820 && tb.width > 700, `tablet frame ${JSON.stringify(tb)}`);
  await frame(page, 'tablet').getByRole('heading').first().tap();
  await page.waitForTimeout(700);
  const sb = await page.locator('aside[aria-label="Style"]').boundingBox();
  assert.ok(sb.x > 400 && sb.x + sb.width <= 820, `style ${JSON.stringify(sb)}`);
  await page.screenshot({ path: `${SHOTS}studio-tablette-style.png` });
  assert.deepEqual(o.errors, []); await o.ctx.close();
});

/* ------------------------------------------------------------------ chantier 2: « Insérer », the Jehre blocks, guides */
const C2 = process.env.SHOTS_C2 ?? SHOTS;
mkdirSync(C2, { recursive: true });
const insertTab = (page) => page.getByRole('tab', { name: 'Insérer' });
const panel = (page) => page.locator('aside[aria-label="Pages et calques"]');
const style = (page) => page.locator('aside[aria-label="Style"]');
/** the base frame's place on the screen: frame pixels → page pixels */
async function frameMap(page, bp = 'base') {
  const box = await page.locator(`iframe[data-bp="${bp}"]`).boundingBox();
  const k = box.width / ({ base: 1200, tablet: 810, phone: 390 })[bp];
  return { k, at: (x, y) => ({ x: box.x + x * k, y: box.y + y * k }) };
}
const rectIn = (page, sel, bp = 'base') => frame(page, bp).locator(sel).first().evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
/** the canvas at 100 %, this frame point near the top left of the canvas */
async function fitAll(page) { await page.getByRole('toolbar', { name: 'Outils' }).getByRole('button', { name: 'Zoom', exact: true }).click(); await page.getByRole('menuitem', { name: /^Tout voir/ }).click(); }
async function bringTo(page, x, y) {
  await fitAll(page);     // a known start
  await page.waitForTimeout(260);   // a zoom by the menu or a key moves for 200 ms (the motion system)
  await page.keyboard.press('Control+0');
  await page.waitForTimeout(260);
  const m = await frameMap(page);
  const want = m.at(x, y);
  const canvas = await page.locator('[data-tool]').first().boundingBox();
  await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  let dx = want.x - (canvas.x + 40), dy = want.y - (canvas.y + 30);
  while (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {     // in steps (a big wheel step is cut short)
    const sx = Math.max(-300, Math.min(300, dx)), sy = Math.max(-300, Math.min(300, dy));
    await page.mouse.wheel(sx, sy); dx -= sx; dy -= sy;
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(200);
}

await test('« Insérer »: three sections and a search; a product grid shows her real products (the connector in the frame, with her slug)', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  await insertTab(page).click();
  for (const h of ['Éléments', 'Médias', 'Jehre']) await panel(page).getByRole('heading', { name: h }).waitFor();
  await panel(page).getByText('awa-beaute · 4 produits').waitFor();
  for (const t of ['Cadre', 'Bouton', 'Séparateur', 'Icône', 'Vidéo', 'YouTube', 'Google Maps', 'Spotify', 'Grille de produits', 'Panier', 'Réservation', 'Mon rendez-vous', 'Code promo', 'Bouton WhatsApp']) await panel(page).getByRole('button', { name: t, exact: true }).first().waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${C2}c2-01-inserer.png` });
  await panel(page).locator('section[aria-label="Jehre"]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${C2}c2-01b-inserer-jehre.png` });
  // the search: by a word of what it is (accents or not)
  const search = panel(page).getByLabel('Rechercher un élément');
  await search.fill('reseaux');
  await panel(page).getByRole('button', { name: 'Réseaux sociaux' }).waitFor();
  assert.equal(await panel(page).getByRole('button', { name: 'Cadre', exact: true }).count(), 0);
  await search.fill('panier');
  await panel(page).getByRole('button', { name: 'Panier', exact: true }).waitFor();
  await panel(page).getByRole('button', { name: 'Icône sac' }).waitFor();     // the icons too
  await search.fill('zzz');
  await panel(page).getByText('Rien ne correspond.').waitFor();
  await search.fill('');
  // the grid, into the section « À propos » (selected)
  await frame(page, 'base').getByRole('heading', { name: 'À propos' }).click();
  await style(page).locator('b').getByText('Section', { exact: true }).waitFor();
  await panel(page).getByRole('button', { name: 'Grille de produits' }).click();
  const base = frame(page, 'base');
  await base.locator('[data-jeere-product="p1"]').getByText('Beurre de karité').waitFor();
  assert.equal(await base.locator('[data-jeere-product]').count(), 4);
  assert.equal((await base.locator('[data-jeere-product="p2"] [data-jeere-price]').innerText()).replace(/\u00a0/g, ' '), '2 500 FCFA');
  assert.equal(await base.locator('[data-jeere-product="p1"] img').getAttribute('src'), 'https://img.exemple.com/karite.svg');
  // the connector, with her store's address, given her published fiche (her model site's cases left out)
  for (const bp of ['base', 'tablet', 'phone']) assert.equal(await frame(page, bp).locator('script[src="https://jehre.com/connect/jeere-connect.js"]').getAttribute('data-store'), 'awa-beaute');
  await until(async () => (await base.locator('[data-jeere-product="p3"] button').innerText()) === 'Épuisé', 'the connector: a product out of stock');
  assert.equal(await base.locator('[data-jeere-product="p1"] [data-jeere-name]').innerText(), 'Beurre de karité', 'p1 stays p1 (her model\'s case p1 → p3 is not applied)');
  assert.deepEqual(await base.locator('script[src]').evaluateAll((l) => l.map((x) => x.getAttribute('src'))), ['https://jehre.com/connect/jeere-connect.js'], 'no other script than the known one');
  // « Bloc Jehre »
  const insp = style(page);
  await insp.getByRole('button', { name: 'Bloc Jehre' }).waitFor();
  await insp.getByText('awa-beaute · 4 produits').waitFor();
  await insp.getByText('Les produits se gèrent dans le tableau de bord.').waitFor();
  await bringTo(page, 0, (await rectIn(page, '[data-jeere-product="p1"]')).y - 120);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${C2}c2-02-grille-produits.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('« Bloc Jehre »: a category, columns per size, parts shown or not; published with the connector and her products', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  await insertTab(page).click();
  await frame(page, 'base').getByRole('heading', { name: 'À propos' }).click();
  await panel(page).getByRole('button', { name: 'Grille de produits' }).click();
  const base = frame(page, 'base');
  await base.locator('[data-jeere-product="p4"]').waitFor();
  const insp = style(page);
  await insp.getByRole('button', { name: 'Produits : Tous les produits' }).click();
  await page.getByRole('option', { name: 'Une catégorie' }).click();
  await insp.getByRole('button', { name: 'Catégorie : Soins' }).waitFor();
  await until(async () => (await base.locator('[data-jeere-product]').count()) === 3, 'the « Soins » products');
  await insp.getByLabel('Colonnes : Téléphone').fill('1');
  await insp.getByLabel('Colonnes : Téléphone').press('Enter');
  const grid = frame(page, 'phone').locator('[data-type="grid"]').first();
  await until(async () => (await grid.evaluate((g) => getComputedStyle(g).gridTemplateColumns.split(' ').length)) === 1, 'one column on the phone');
  assert.equal(await base.locator('[data-type="grid"]').first().evaluate((g) => getComputedStyle(g).gridTemplateColumns.split(' ').length), 4, 'the desktop keeps 4');
  await insp.getByRole('button', { name: 'Format de la photo' }).first().waitFor({ state: 'detached' }).catch(() => {});
  await insp.getByRole('group', { name: 'Format de la photo' }).getByRole('button', { name: '1:1' }).click();
  await until(async () => (await base.locator('[data-jeere-photo]').first().evaluate((i) => Math.round(i.getBoundingClientRect().width - i.getBoundingClientRect().height))) === 0, 'square photos');
  await insp.getByRole('switch', { name: 'Afficher : Bouton' }).click();
  await until(async () => (await base.locator('[data-jeere-add]').count()) === 0, 'no « Ajouter »');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${C2}c2-03-bloc-jehre.png` });
  // a part of the block: the way back to the block
  await base.locator('[data-jeere-name]').first().dblclick();
  await insp.getByText('Ce texte vient du produit.', { exact: false }).waitFor();
  assert.equal(await base.locator('[contenteditable]').count(), 0, 'a product\'s name is not written on the page');
  await insp.getByRole('button', { name: 'Sélectionner le bloc' }).click();
  await insp.getByText('Grille de produits', { exact: true }).first().waitFor();
  // published: the connector with her slug, her products' markup, the columns in the media queries
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  await page.getByRole('dialog', { name: 'Publier' }).getByRole('button', { name: 'Publier maintenant' }).click();
  await page.getByRole('dialog', { name: 'Publier' }).getByText('Site publié.').waitFor();
  const html = w.calls.find((c) => c.path === '/rest/v1/rpc/studio_publish').body.p_pages['/'];
  assert.match(html, /<script src="https:\/\/jehre\.com\/connect\/jeere-connect\.js" data-store="awa-beaute" defer><\/script>/);
  assert.deepEqual([...html.matchAll(/data-jeere-product="(\w+)"/g)].map((m) => m[1]), ['p1', 'p2', 'p4']);
  assert.match(html, /data-jeere-price data-jeere-amount="7000">7\u00a0000\u00a0FCFA</);
  assert.doesNotMatch(html, /data-jeere-add|data-sid|jeere-booking/);
  assert.equal(w.calls.filter((c) => c.method !== 'GET' && /\/rest\/v1\/(stores|store_promos)/.test(c.path)).length, 0, 'her store is only read');
  assert.deepEqual(errors, []); await ctx.close();
});

await test('booking: the booking script draws her services in the canvas (kept across changes); published with jeere-booking.js', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  await insertTab(page).click();
  await frame(page, 'base').getByRole('heading', { name: 'À propos' }).click();
  await panel(page).getByRole('button', { name: 'Réservation' }).click();
  const base = frame(page, 'base');
  await base.getByText('Choisissez votre prestation').waitFor({ timeout: 8000 });
  await base.getByText('Pose de cils').waitFor();
  assert.equal(await base.locator('script[src="https://jehre.com/connect/jeere-booking.js"]').getAttribute('data-store'), 'awa-beaute');
  // a change elsewhere: the booking steps stay
  await base.locator('h1').dblclick();
  await until(async () => base.locator('h1[contenteditable]').count().then((n) => n === 1), 'writing');
  await page.keyboard.type('Cils & ongles');
  await page.keyboard.press('Enter');
  await base.getByRole('heading', { name: 'Cils & ongles' }).waitFor();
  await page.waitForTimeout(300);
  assert.equal(await base.getByText('Pose de cils').count(), 1, 'still drawn');
  // « Horaires et adresse » and « Prestations »
  await frame(page, 'base').getByRole('heading', { name: 'À propos' }).click();
  await panel(page).getByRole('button', { name: 'Horaires et adresse' }).click();
  await base.locator('[data-jeere-hours] dt', { hasText: 'samedi' }).waitFor({ timeout: 8000 });
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  await page.getByRole('dialog', { name: 'Publier' }).getByRole('button', { name: 'Publier maintenant' }).click();
  await page.getByRole('dialog', { name: 'Publier' }).getByText('Site publié.').waitFor();
  const html = w.calls.find((c) => c.path === '/rest/v1/rpc/studio_publish').body.p_pages['/'];
  assert.match(html, /<script src="https:\/\/jehre\.com\/connect\/jeere-booking\.js" data-store="awa-beaute" defer><\/script>/);
  assert.match(html, /data-jeere-booking>/); assert.match(html, /data-jeere-hours>/); assert.match(html, /data-jeere-address>/);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('media: a YouTube link checked in the panel, its picture in the canvas, an iframe in the preview (with the other blocks)', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  await insertTab(page).click();
  const base = frame(page, 'base');
  await base.getByRole('heading', { name: 'À propos' }).click();
  await panel(page).getByRole('button', { name: 'YouTube' }).click();
  const link = style(page).getByLabel('Lien d’une vidéo YouTube');
  await link.fill('https://www.youtube.example.com/watch?v=dQw4w9WgXcQ');
  await link.press('Enter');
  await style(page).getByText('Lien non reconnu.').waitFor();
  await link.fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await link.press('Enter');
  await style(page).getByText('Lien reconnu.').waitFor();
  await until(async () => (await base.locator('[data-type="embed"] span[style*="i.ytimg.com/vi/dQw4w9WgXcQ"]').count()) === 1, 'the video\'s picture');
  assert.equal(await base.locator('iframe').count(), 0, 'no player in the canvas');
  // Google Maps from an address
  await base.getByRole('heading', { name: 'À propos' }).click();
  await panel(page).getByRole('button', { name: 'Google Maps' }).click();
  await style(page).getByLabel('Adresse, ou lien d’intégration Google Maps').fill('Cocody Riviera 3, Abidjan');
  await style(page).getByLabel('Adresse, ou lien d’intégration Google Maps').press('Enter');
  await style(page).getByText('Lien reconnu.').waitFor();
  // a grid of products, the WhatsApp button and the promo code, for the preview
  await base.getByRole('heading', { name: 'À propos' }).click();
  await panel(page).getByRole('button', { name: 'Grille de produits' }).click();
  await base.locator('[data-jeere-product="p1"]').waitFor();
  await base.getByRole('heading', { name: 'À propos' }).click();
  await panel(page).getByRole('button', { name: 'Bouton WhatsApp' }).click();
  await panel(page).getByRole('button', { name: 'Code promo' }).click();
  await base.getByText('-10 % avec le code BIENVENUE10').waitFor();
  const ytSel = '[data-type="embed"]:has(span[style*="ytimg"])';
  await base.locator(ytSel).dblclick();
  await style(page).getByText('Lien reconnu.').waitFor();
  await page.locator('[data-tool]').first().evaluate((el) => { el.scrollTop = 0; el.scrollLeft = 0; });   // (the click scrolled the canvas box)
  await bringTo(page, 0, (await rectIn(page, ytSel)).y - 60);
  for (let i = 0; i < 4; i++) {      // until the video is near the top of the canvas
    const m = await frameMap(page), r = await rectIn(page, ytSel), at = m.at(r.x, r.y), cv = await page.locator('[data-tool]').first().boundingBox();
    const off = at.y - (cv.y + 140);
    if (Math.abs(off) < 20) break;
    await page.mouse.move(cv.x + cv.width / 2, cv.y + cv.height / 2);
    await page.mouse.wheel(0, Math.max(-300, Math.min(300, off)));
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${C2}c2-05-youtube.png` });
  const [pop] = await Promise.all([ctx.waitForEvent('page'), previewTab(page)]);
  await pop.waitForLoadState();
  await pop.setViewportSize({ width: 1440, height: 900 });
  const pv2 = pop.frameLocator('iframe[title="Aperçu"]');
  await pv2.locator('[data-jeere-product]').first().waitFor();
  assert.equal(await pv2.locator('iframe[src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"]').count(), 1);
  assert.equal(await pv2.locator('iframe[src^="https://www.google.com/maps?q=Cocody%20Riviera%203%2C%20Abidjan"]').count(), 1);
  assert.equal(await pv2.locator('a[href="https://wa.me/2250707070707?text=Bonjour%20!"]').count(), 1);
  await until(async () => (await pv2.locator('[data-jeere-product="p3"] button').innerText()) === 'Épuisé', 'the connector in the preview');
  await pv2.locator('[data-jeere-product="p1"] button').click();
  await until(async () => (await pv2.locator('[data-jeere-product]').count()) === 4, 'her four products');
  await pv2.locator('[data-catalog]').scrollIntoViewIfNeeded();
  await pop.mouse.wheel(0, -200);
  await pop.waitForTimeout(400);
  await pop.screenshot({ path: `${C2}c2-06-apercu-blocs.png` });
  await pop.close();
  assert.deepEqual(errors, []); await ctx.close();
});

await test('canvas: draw a box with a tool (a click still inserts at its default size); guides and snapping while moving; into another container', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const base = frame(page, 'base');
  const tools = page.getByRole('toolbar', { name: 'Outils' });
  /* the frame knows the tool (its cursor) before a press */
  const armed = () => until(async () => (await base.locator('html').evaluate((h) => h.style.cursor)) === 'crosshair', 'the tool in the frame');
  const hero = await rectIn(page, 'section');
  await page.keyboard.press('Control+0');
  await bringTo(page, hero.x + 120, hero.y - 80);
  let m = await frameMap(page);
  // Cadre: drawn on the banner (a stack): in its flow, at the size drawn
  await tools.getByRole('button', { name: 'Cadre', exact: true }).click(); await armed();
  let a = m.at(hero.x + 200, hero.y + 40), b = m.at(hero.x + 200 + 640, hero.y + 40 + 300);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 });
  await until(async () => (await base.locator('#__studio [data-guide="draw"]').count()) === 1, 'the box being drawn');
  await page.mouse.up();
  await until(async () => (await base.locator('[data-type="frame"]').count()) === 1, 'a frame drawn');
  const fr = await rectIn(page, '[data-type="frame"]');
  assert.ok(Math.abs(fr.w - 640) <= 4 && Math.abs(fr.h - 300) <= 4, `the frame drawn at 640 × 300 (${fr.w} × ${fr.h})`);
  // Rectangle: drawn in the frame (free: where it was drawn)
  await shapeTool(page, 'Rectangle'); await armed();
  m = await frameMap(page);
  a = m.at(fr.x + 40, fr.y + 40); b = m.at(fr.x + 40 + 160, fr.y + 40 + 100);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up();
  await until(async () => (await base.locator('[data-type="frame"] > [data-type="rect"]').count()) === 1, 'a rectangle drawn');
  // Rectangle: a click, its default size
  await shapeTool(page, 'Rectangle'); await armed();
  a = m.at(fr.x + 400, fr.y + 120);
  await page.mouse.click(a.x, a.y);
  await until(async () => (await base.locator('[data-type="frame"] > [data-type="rect"]').count()) === 2, 'a rectangle clicked');
  const r1 = await rectIn(page, '[data-type="frame"] > [data-type="rect"]:nth-child(1)'), r2 = await rectIn(page, '[data-type="frame"] > [data-type="rect"]:nth-child(2)');
  assert.ok(Math.abs(r1.x - fr.x - 40) <= 4 && Math.abs(r1.w - 160) <= 4 && Math.abs(r1.h - 100) <= 4, `drawn: 160 × 100 at 40, 40 (${r1.w} × ${r1.h} at ${r1.x - fr.x})`);
  assert.equal(Math.round(r2.w), 120); assert.equal(Math.round(r2.h), 120);
  // move the second one: its left edge comes near the first's (3 px off): it snaps, a blue line shows it
  const grab = m.at(r2.x + 60, r2.y + 60);
  const to = m.at(r1.x + 3 + 60, r2.y + 60 + 20);
  await page.mouse.move(grab.x, grab.y); await page.mouse.down();
  await page.mouse.move(grab.x - 30, grab.y + 5, { steps: 3 });
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await until(async () => (await base.locator('#__studio [data-guide="v"]').count()) >= 1, 'a vertical guide');
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${C2}c2-04-guides.png` });
  assert.equal(await frame(page, 'tablet').locator('#__studio [data-guide]').count(), 0, 'only on the size being edited');
  await page.mouse.up();
  await until(async () => Math.abs((await rectIn(page, '[data-type="frame"] > [data-type="rect"]:nth-child(2)')).x - r1.x) < 0.5, 'snapped to the same left');
  assert.equal(await base.locator('#__studio [data-guide]').count(), 0, 'the guides go when let go');
  // equal gaps: three in a row, the middle one snaps between the two others
  // (into another container) the second rectangle goes from the frame into the header (a stack): in its flow
  const r2b = await rectIn(page, '[data-type="frame"] > [data-type="rect"]:nth-child(2)');
  const hd = await rectIn(page, 'header');
  const g2 = m.at(r2b.x + 20, r2b.y + 20), into = m.at(hd.x + hd.w / 2, hd.y + hd.h / 2);
  await page.mouse.move(g2.x, g2.y); await page.mouse.down();
  await page.mouse.move(into.x, into.y, { steps: 12 });
  await until(async () => (await base.locator('#__studio [data-drop-target]').count()) === 1, 'the container it goes into, outlined');
  assert.equal(await base.locator('#__studio [data-drop-target]').getAttribute('data-drop-target'), await base.locator('header').getAttribute('data-sid'));
  await page.mouse.up();
  await until(async () => (await base.locator('header > [data-type="rect"]').count()) === 1, 'the rectangle in the header');
  assert.equal(await base.locator('header > [data-type="rect"]').evaluate((r) => getComputedStyle(r).position), 'static', 'in its flow (no longer free)');
  assert.equal(await base.locator('[data-type="frame"] > [data-type="rect"]').count(), 1);
  const doc = await (async () => { await page.waitForTimeout(1200); return saves(w).at(-1).body.p_doc; })();
  const header = Object.values(doc.nodes).find((n) => n.tag === 'header');
  const moved = doc.nodes[header.children.find((c) => doc.nodes[c].type === 'rect')];
  assert.equal(moved.style.base.position, undefined); assert.equal(moved.style.base.left, undefined);
  const frameNode = Object.values(doc.nodes).find((n) => n.type === 'frame');
  const first = doc.nodes[frameNode.children[0]];
  assert.equal(first.style.base.position, 'absolute');
  assert.equal(frameNode.style.base.widthMode, 'fixed');
  assert.deepEqual(errors, []); await ctx.close();
});

await test('canvas: equal gaps between siblings are offered while moving', async () => {
  const w = world();
  const doc = D.startDoc('Awa Beauté');
  const root = doc.pages[0].root;
  const f = D.makeNode('frame', doc.nodes, { name: 'Cadre' });
  f.style.base = { ...f.style.base, widthMode: 'fixed', width: 900, height: 300 };
  doc.nodes[f.id] = f; doc.nodes[root].children.splice(1, 0, f.id);
  for (const [x, name] of [[40, 'A'], [400, 'B'], [700, 'C']]) {
    const r = D.makeNode('rect', doc.nodes, { name });
    r.style.base = { ...r.style.base, position: 'absolute', left: x, top: 80 };
    doc.nodes[r.id] = r; f.children.push(r.id);
  }
  w.sites[SITE].doc = doc;
  const { page, ctx, errors } = await openEditor(w);
  const base = frame(page, 'base');
  const m = await frameMap(page);
  const B = await rectIn(page, '[data-type="frame"] > [data-type="rect"]:nth-child(2)');
  // A ends at 160, C starts at 700: B (120 wide) is centred at 370 + gaps of 210; it is let go 6 px off, at 364
  const p0 = m.at(B.x + 60, B.y + 60);
  await page.getByRole('tree', { name: 'Calques' }).getByText('B', { exact: true }).click();
  await until(async () => (await base.locator('#__studio [data-handle]:not([data-handle="rot"])').count()) === 8, 'B selected');
  await page.mouse.move(p0.x, p0.y); await page.mouse.down();
  const p1 = m.at(B.x + 60 - 36 + 10, B.y + 60 + 40);
  await page.mouse.move(p1.x, p1.y, { steps: 6 });
  await page.mouse.move(m.at(B.x + 60 - 36, B.y + 60 + 40).x, m.at(B.x + 60 - 36, B.y + 60 + 40).y, { steps: 2 });
  await until(async () => (await base.locator('#__studio [data-guide="gap"]').count()) === 2, 'the two equal gaps');
  await page.mouse.up();
  const doc2 = await (async () => { await page.waitForTimeout(1200); return saves(w).at(-1).body.p_doc; })();
  const bNode = Object.values(doc2.nodes).find((n) => n.name === 'B');
  assert.equal(bNode.style.base.left, 370);
  assert.deepEqual(errors, []); await ctx.close();
});

/* ------------------------------------------------------------------ chantier 3: pages, links, product pages, settings */
const C3 = process.env.SHOTS_C3 ?? SHOTS;
mkdirSync(C3, { recursive: true });
const pagesTab = (page) => page.getByRole('tab', { name: 'Pages' });
const pageList = (page) => panel(page).getByRole('list', { name: 'Pages' });
const pageRow = (page, title) => pageList(page).locator('li', { has: page.getByRole('button', { name: new RegExp(`^${title}, `) }) });
async function addPageItem(page, item) {
  await panel(page).getByRole('button', { name: 'Ajouter une page' }).click();
  await page.getByRole('menu', { name: 'Ajouter une page' }).getByRole('menuitem', { name: item }).click();
}
async function rowAction(page, title, item) {
  const li = pageRow(page, title);
  await li.hover();
  await li.getByRole('button', { name: `Actions : ${title}` }).click();
  await page.getByRole('menu', { name: `Actions : ${title}` }).getByRole('menuitem', { name: item }).click();
}
async function pick(scope, label, option) {
  await scope.getByRole('button', { name: new RegExp(`^${label} :`) }).click();
  await scope.page().getByRole('listbox', { name: label }).getByRole('option', { name: option }).click();
}
const layer = (page, name) => page.getByRole('tree', { name: 'Calques' }).getByText(name, { exact: true }).first();

await test('« Pages »: add, rename, a checked address, a section on every page (changed everywhere), duplicate, delete; a link to a page and its section', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  await pagesTab(page).click();
  assert.equal(await pageList(page).locator('li').count(), 1);
  assert.match(await pageList(page).locator('li').first().innerText(), /Accueil\s*\//);
  // a new page: empty, open in the canvas
  await addPageItem(page, 'Page vide');
  await until(async () => (await pageList(page).locator('li').count()) === 2, 'the new page');
  assert.match(await pageList(page).locator('li[aria-current="page"]').innerText(), /Nouvelle page\s*\/nouvelle-page\//);
  await until(async () => (await frame(page, 'base').locator('[data-type="page"] > *').count()) === 0, 'an empty page in the canvas');
  // renamed (double click); its address, checked, in its settings
  await pageRow(page, 'Nouvelle page').getByRole('button', { name: /^Nouvelle page, / }).dblclick();
  await panel(page).getByLabel('Nom de la page').fill('À propos');
  await page.keyboard.press('Enter');
  await pageRow(page, 'À propos').waitFor();
  await rowAction(page, 'À propos', 'Réglages de la page');
  const sheet = page.getByRole('dialog', { name: 'Réglages de la page' });
  await sheet.getByLabel('Adresse de la page').fill('panier');
  await sheet.getByLabel('Adresse de la page').press('Enter');
  await sheet.getByText('Cette adresse est réservée.').waitFor();
  await sheet.getByLabel('Adresse de la page').fill('Notre histoire');
  await sheet.getByLabel('Adresse de la page').press('Enter');
  await until(async () => /\/notre-histoire\//.test(await pageRow(page, 'À propos').innerText()), 'the new address');
  await sheet.getByRole('button', { name: 'Fermer' }).click();
  await sheet.waitFor({ state: 'detached' });
  // a section with an anchor on « À propos »
  await insertTab(page).click();
  await panel(page).getByRole('button', { name: 'Texte', exact: true }).first().click();
  await until(async () => frame(page, 'base').locator('[contenteditable]').count().then((n) => n === 1), 'writing');
  await page.keyboard.type('Écrivez-nous sur WhatsApp.');
  await page.keyboard.press('Enter');
  await page.getByRole('tab', { name: 'Calques' }).click();
  await layer(page, 'Section').click();
  await style(page).getByRole('button', { name: 'Section', exact: true }).click();
  await style(page).getByLabel('Ancre de la section').fill('Contact');
  await style(page).getByLabel('Ancre de la section').press('Enter');
  await until(async () => (await frame(page, 'base').locator('#contact').count()) === 1, 'the anchor');
  // the home page's header: on every page
  await pagesTab(page).click();
  await pageRow(page, 'Accueil').click();
  await frame(page, 'base').locator('h1').waitFor();
  await page.getByRole('tab', { name: 'Calques' }).click();
  await layer(page, 'En-tête').click();
  await style(page).getByRole('button', { name: 'Section', exact: true }).click();
  await style(page).getByRole('switch', { name: 'Sur toutes les pages' }).click();
  await style(page).getByText('Sur toutes les pages : modifié ici, modifié partout.').waitFor();
  await page.getByRole('tree', { name: 'Calques' }).getByLabel('Sur toutes les pages').waitFor();
  // on « À propos », the header is there; changed there, it changes on the home page
  await pagesTab(page).click();
  await pageRow(page, 'À propos').click();
  const base = frame(page, 'base');
  await base.locator('header').getByText('Awa Beauté').dblclick();
  await until(async () => base.locator('[contenteditable]').count().then((n) => n === 1), 'writing in the header');
  await page.keyboard.type('Awa Beauté Paris');
  await page.keyboard.press('Enter');
  await base.locator('header').getByText('Awa Beauté Paris').waitFor();
  assert.equal(await base.locator('header ~ section, header + *').count() >= 1, true, 'its own section after the header');
  await pageRow(page, 'Accueil').click();
  await base.locator('header').getByText('Awa Beauté Paris').waitFor();
  // a link: « Contact » of the header → « À propos », its section « contact »
  await page.getByRole('tab', { name: 'Calques' }).click();
  await layer(page, 'Contact').click();
  const lien = style(page).locator('section[aria-label="Lien"]');
  await lien.getByRole('button', { name: /^Type de lien : / }).click();
  await page.getByRole('option', { name: 'Une page' }).click();
  await pick(lien, 'Page du lien', 'À propos');
  await lien.getByRole('button', { name: /^Section du lien :/ }).click();
  await page.getByRole('listbox', { name: 'Section du lien' }).getByRole('option', { name: 'Section · #contact' }).waitFor();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${C3}c3-02-lien.png` });
  await page.getByRole('listbox', { name: 'Section du lien' }).getByRole('option', { name: 'Section · #contact' }).click();
  // duplicate, delete, then a booking page and her products' page
  await pagesTab(page).click();
  await rowAction(page, 'À propos', 'Dupliquer');
  await pageRow(page, 'À propos copie').waitFor();
  assert.match(await pageRow(page, 'À propos copie').innerText(), /\/a-propos-copie\//);
  await rowAction(page, 'À propos copie', 'Supprimer');
  await until(async () => (await pageRow(page, 'À propos copie').count()) === 0, 'deleted');
  assert.equal(await pageRow(page, 'Accueil').getByRole('button', { name: 'Actions : Accueil' }).count(), 1);
  await addPageItem(page, 'Page réservation');
  await pageRow(page, 'Réservation').waitFor();
  await addPageItem(page, 'Page produit');
  await pageRow(page, 'Page produit').waitFor();
  await base.locator('[data-jeere-page] h1').getByText('Beurre de karité').waitFor();
  await pageRow(page, 'À propos').click();
  await base.locator('header').waitFor();
  await panel(page).getByRole('button', { name: 'Ajouter une page' }).click();
  await page.getByRole('menu', { name: 'Ajouter une page' }).waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${C3}c3-01-pages.png` });
  await page.keyboard.press('Escape');
  // saved: the pages, their addresses, the shared header, the link by the page's id
  await page.waitForTimeout(1200);
  const doc = saves(w).at(-1).body.p_doc;
  assert.equal(doc.version, 8);
  assert.deepEqual(doc.pages.map((p) => p.path), ['/', '/notre-histoire/', '/reservation/', '/produits/']);
  const header = Object.values(doc.nodes).find((n) => n.tag === 'header');
  assert.deepEqual(doc.shared, { top: [header.id], bottom: [] });
  for (const p of doc.pages) assert.equal(doc.nodes[p.root].children[0], header.id, p.path);
  const about = doc.pages.find((p) => p.path === '/notre-histoire/');
  assert.equal(doc.nodes[header.children[1]].href, `page:${about.id}#contact`);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('her products\' page: one design, her real product in the canvas (photos, price, quantity); page and site settings; publish every page; the preview\'s links work', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  // a product grid on the home page
  await insertTab(page).click();
  await panel(page).getByRole('button', { name: 'Grille de produits' }).click();
  const base = frame(page, 'base');
  await base.locator('[data-jeere-product="p2"]').getByText('Savon noir').waitFor();
  // « Page produit »: her first product, its three photos (the connector's gallery), her price
  await pagesTab(page).click();
  await addPageItem(page, 'Page produit');
  const card = base.locator('[data-jeere-page]');
  await card.locator('h1').getByText('Beurre de karité').waitFor();
  await card.getByText('7 000 FCFA').waitFor();
  await until(async () => (await card.locator('[data-jeere-gallery] button').count()) === 3, 'her three photos');
  await card.getByRole('button', { name: 'Ajouter au panier' }).waitFor();
  await card.getByRole('button', { name: 'Un de plus' }).waitFor();
  assert.match(await pageList(page).locator('li[aria-current="page"]').innerText(), /Page produit\s*\/produits\/…/);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${C3}c3-03-page-produit.png` });
  // the product shown in the canvas, chosen in its settings
  await style(page).getByRole('button', { name: 'Réglages de la page' }).click();
  let sheet = page.getByRole('dialog', { name: 'Réglages de la page' });
  await pick(sheet, 'Produit montré', 'Savon noir');
  await card.locator('h1').getByText('Savon noir').waitFor();
  await sheet.getByText('awa-beaute.store.jehre.com › produits › p2').waitFor();
  await sheet.getByRole('button', { name: 'Fermer' }).click();
  await sheet.waitFor({ state: 'detached' });
  // the home page's settings: what Google and the networks show
  await pageRow(page, 'Accueil').click();
  await style(page).getByRole('button', { name: 'Réglages de la page' }).click();
  sheet = page.getByRole('dialog', { name: 'Réglages de la page' });
  await sheet.getByLabel('Titre (référencement)').fill('Awa Beauté · Soins naturels à Abidjan');
  await sheet.getByLabel('Titre (référencement)').press('Enter');
  await sheet.getByLabel('Description (référencement)').fill('Beurre de karité, savon noir, huiles : des soins faits main, livrés à Abidjan.');
  await sheet.getByLabel('Titre (référencement)').click();
  await sheet.getByLabel('Aperçu Google').getByText('des soins faits main', { exact: false }).waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${C3}c3-04-reglages-page.png` });
  await sheet.getByRole('button', { name: 'Fermer' }).click();
  await sheet.waitFor({ state: 'detached' });
  await panel(page).getByRole('button', { name: 'Réglages du site' }).click();
  sheet = page.getByRole('dialog', { name: 'Réglages du site' });
  await sheet.getByLabel('Polices Google utilisées').getByText('Poppins').waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${C3}c3-04b-reglages-site.png` });
  await sheet.getByRole('button', { name: 'Fermer' }).click();
  await sheet.waitFor({ state: 'detached' });
  // « Publier »: every page at once, one per product
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  sheet = page.getByRole('dialog', { name: 'Publier' });
  await sheet.getByText('6 pages, dont 4 pages produit.').waitFor();
  await sheet.getByRole('button', { name: 'Publier maintenant' }).click();
  await sheet.getByText('Site publié.').waitFor();
  const pub = w.calls.find((c) => c.path === '/rest/v1/rpc/studio_publish').body;
  assert.deepEqual(Object.keys(pub.p_pages), ['/', '/produits/', '/produits/p1/', '/produits/p2/', '/produits/p3/', '/produits/p4/']);
  const home = pub.p_pages['/'];
  assert.match(home, /<title>Awa Beauté · Soins naturels à Abidjan<\/title><meta name="description" content="Beurre de karité, savon noir, huiles : des soins faits main, livrés à Abidjan\.">/);
  assert.match(home, /<link rel="canonical" href="https:\/\/awa-beaute\.store\.jehre\.com\/">/);
  assert.match(home, /<meta property="og:title" content="Awa Beauté · Soins naturels à Abidjan">/);
  assert.match(home, /"@type":"Store","name":"Awa Beauté","url":"https:\/\/awa-beaute\.store\.jehre\.com\/"/);
  assert.match(home, /<a class="jl" href="\/produits\/p2\/"><img/);
  const p1 = pub.p_pages['/produits/p1/'];
  assert.match(p1, /<title>Beurre de karité · Awa Beauté<\/title>/);
  assert.match(p1, /data-jeere-product="p1" data-jeere-page/);
  assert.match(p1, /"@type":"Product","name":"Beurre de karité","sku":"p1"/);
  assert.match(p1, /<link rel="canonical" href="https:\/\/awa-beaute\.store\.jehre\.com\/produits\/p1\/">/);
  await sheet.getByRole('button', { name: 'Fermer' }).click();
  await sheet.waitFor({ state: 'detached' });
  // « Aperçu »: a click on a product leads to its page
  const [pop] = await Promise.all([ctx.waitForEvent('page'), previewTab(page)]);
  await pop.waitForLoadState();
  await pop.setViewportSize({ width: 1440, height: 900 });
  const pv = () => pop.frameLocator('iframe[title="Aperçu"]');
  await pv().locator('[data-jeere-product="p2"]').getByText('Savon noir').waitFor();
  assert.equal(await pop.title(), 'Awa Beauté · Soins naturels à Abidjan');
  await pv().locator('[data-jeere-product="p1"] [data-jeere-name] a').click();
  await until(async () => (await pop.title()) === 'Beurre de karité · Awa Beauté', 'the product\'s page');
  await pv().locator('[data-jeere-page] h1').getByText('Beurre de karité').waitFor();
  await until(async () => (await pv().locator('[data-jeere-gallery] button').count()) === 3, 'its photos in the preview');
  await pv().getByRole('button', { name: 'Ajouter au panier' }).click();
  await until(async () => (await pv().locator('[data-jeere-page] [data-jeere-count]').innerText()) === '1', 'one in the cart');
  await pop.waitForTimeout(400);
  await pop.screenshot({ path: `${C3}c3-05-apercu-navigation.png` });
  await pop.close();
  assert.deepEqual(errors, []); await ctx.close();
});

/* ------------------------------------------------------------------ chantier 4: effects, components, styles, code */
const C4 = process.env.SHOTS_C4 ?? SHOTS;
mkdirSync(C4, { recursive: true });
const left4 = (page) => page.locator('aside[aria-label="Pages et calques"]');
/** a click in the desktop frame: the first picks the section, the second what is inside */
const pick4 = async (page, loc, times = 1) => { for (let i = 0; i < times; i++) { await loc.click(); await page.waitForTimeout(120); } };
const opt4 = async (page, button, option) => { await page.getByRole('button', { name: button }).click(); await page.getByRole('option', { name: option, exact: true }).click(); };
const num4 = async (page, label, v) => { const i = style(page).getByLabel(label, { exact: true }); await i.fill(String(v)); await i.press('Enter'); };

await test('floating panels: the canvas runs under them, edge to edge; « Tout voir » keeps the frames between them; the canvas pans in the gaps', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const box = (sel) => page.locator(sel).evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, radius: getComputedStyle(el).borderTopLeftRadius }; });
  const L = await box('aside[aria-label="Pages et calques"]'), R = await box('aside[aria-label="Style"]'), C = await box('[data-tool]');
  assert.equal(L.x, 10); assert.equal(L.radius, '14px'); assert.equal(R.right, 1430); assert.equal(R.radius, '14px');
  assert.equal(C.x, 0); assert.equal(C.y, 0); assert.equal(C.w, 1440, 'the canvas under the panels and the bar');
  const B = await box('header');
  assert.equal(B.y, 10); assert.equal(B.x, 10); assert.equal(B.radius, '14px', 'the top bar floats too');
  assert.equal(await page.locator('aside[aria-label="Style"]').evaluate((el) => getComputedStyle(el).scrollbarWidth), 'none', 'no visible scroll bar');
  await until(async () => (await box('iframe[data-bp="base"]')).x >= L.right, 'the desktop frame right of the left panel');
  assert.ok((await box('iframe[data-bp="phone"]')).right <= R.x, 'the phone frame left of the right panel');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${C4}c4-00-panneaux-flottants.png` });
  // the wheel in a gap (between the frames, at the bottom) pans the canvas
  const before = (await box('iframe[data-bp="base"]')).y;
  await page.mouse.move(720, 700); await page.mouse.wheel(0, 200);
  await until(async () => (await box('iframe[data-bp="base"]')).y < before - 50, 'the canvas panned');
  // 1024 px: nothing cut in the panels (labels, values), the effects open
  await page.setViewportSize({ width: 1024, height: 768 });
  await frame(page, 'base').locator('h1').click();
  await page.locator('aside[aria-label="Style"]').getByText('Bannière').waitFor();
  await page.locator('aside[aria-label="Style"]').getByRole('button', { name: 'Effets', exact: true }).click();
  await page.locator('aside[aria-label="Style"]').getByRole('switch', { name: 'Survol' }).click();
  await page.waitForTimeout(300);
  const cut = await page.locator('aside[aria-label="Style"] label, aside[aria-label="Pages et calques"] [role="tab"], header button').evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent));
  assert.deepEqual(cut, [], 'nothing cut off at 1024 px');
  assert.deepEqual(errors, []); await ctx.close();
});

await test('left panel: the tabs float on the canvas above the panel card, each its own little white card (no card behind them); the chosen tab with its name, the others their icon: the five fit; ← →; no scroll bar, nothing spills', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const aside = left4(page), row = aside.getByRole('tablist');
  const cards = () => page.evaluate(() => {
    const a = document.querySelector('aside[aria-label="Pages et calques"]'), [top, body] = [...a.children];
    const r = (el) => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
    const cs = (el) => getComputedStyle(el);
    const row = top.querySelector('[role="tablist"]');
    const bare = (el) => ({ bg: cs(el).backgroundColor, border: cs(el).borderTopWidth, shadow: cs(el).boxShadow });
    return { n: a.children.length, top: r(top), body: r(body), all: r(a), topBare: bare(top), rowBare: row ? bare(row) : null, bodyBg: cs(body).backgroundColor, bodyShadow: cs(body).boxShadow, asideBg: cs(a).backgroundColor, hasRow: !!row, bodyScroll: cs(body).overflowY };
  });
  let c = await cards();
  assert.equal(c.n, 2, 'the row of tabs, then the panel');
  assert.ok(c.hasRow, 'the tabs on top');
  for (const [k, v] of [['row box', c.topBare], ['tablist', c.rowBare]]) assert.deepEqual(v, { bg: 'rgba(0, 0, 0, 0)', border: '0px', shadow: 'none' }, `${k}: no card behind the tabs`);
  assert.equal(c.bodyBg, 'rgb(255, 255, 255)'); assert.notEqual(c.bodyShadow, 'none');
  assert.equal(c.asideBg, 'rgba(0, 0, 0, 0)', 'no third card around them');
  assert.ok(c.body.y - c.top.bottom >= 6, `a gap above the panel (${c.body.y - c.top.bottom})`);
  assert.ok(c.top.h / c.all.h <= 0.12, `the tabs' card is short (${(c.top.h / c.all.h * 100).toFixed(1)} %)`);
  assert.equal(c.bodyScroll, 'auto', 'the panel scrolls on its own');
  // each tab its own little card (white, a hairline edge, a light shadow), 30 px high; the chosen one black with white words (never blue)
  const tabs = await row.getByRole('tab').evaluateAll((els) => els.map((b) => { const s = getComputedStyle(b); return { t: b.getAttribute('aria-label') || b.textContent, h: b.offsetHeight, bg: s.backgroundColor, shadow: s.boxShadow, r: parseFloat(s.borderTopLeftRadius), sel: b.getAttribute('aria-selected'), color: s.color }; }));
  assert.deepEqual(tabs.map((x) => x.t), ['Pages', 'Calques', 'Insérer', 'Ressources', 'CMS']);
  for (const x of tabs) { assert.ok(x.h >= 28 && x.h <= 32, `${x.t}: 28-32 px (${x.h})`); assert.ok(x.r >= 6, `${x.t}: rounded`); }
  for (const x of tabs.filter((y) => y.sel === 'false')) { assert.equal(x.bg, 'rgb(255, 255, 255)', `${x.t}: its own white card`); assert.match(x.shadow, /0px 0px 0px (0\.5|1)px/, `${x.t}: its own hairline edge (${x.shadow})`); }
  // the shadows are not cut: the row leaves room above and below the pills
  const room = await row.evaluate((el) => { const r = el.getBoundingClientRect(), b = el.querySelector('[role="tab"]').getBoundingClientRect(); return { up: b.top - r.top, down: r.bottom - b.bottom }; });
  assert.ok(room.up >= 5 && room.down >= 5, `room for the shadows (${JSON.stringify(room)})`);
  assert.equal(tabs.find((x) => x.sel === 'true').color, 'rgb(255, 255, 255)');
  const pillBg = await row.locator('[data-pill]').evaluate((el) => getComputedStyle(el).backgroundColor);
  assert.equal(pillBg, 'rgb(30, 30, 30)', 'the chosen pill is black');
  const st = () => row.evaluate((el) => ({ x: el.scrollLeft, max: el.scrollWidth - el.clientWidth, l: el.hasAttribute('data-fade-l'), r: el.hasAttribute('data-fade-r'), mask: getComputedStyle(el).maskImage || getComputedStyle(el).webkitMaskImage, bar: el.offsetHeight - el.clientHeight, sw: getComputedStyle(el).scrollbarWidth, snap: getComputedStyle(el).scrollSnapType }));
  let s = await st();
  assert.ok(s.max <= 1, 'the five tabs fit in the panel: nothing to slide');
  assert.equal(s.bar, 0, 'no visible scroll bar'); assert.equal(s.sw, 'none');
  assert.equal(await aside.getByRole('tab', { selected: true }).innerText(), 'Calques', 'the chosen tab shows its name');
  assert.equal(await aside.getByRole('tab', { name: 'Ressources' }).innerText(), '', 'the others their icon');
  await page.screenshot({ path: `${C4}c4-onglets-milieu.png`, clip: { x: 0, y: 0, width: 320, height: 200 } });
  // ← → change the tab (and never move a selection on the canvas)
  await aside.getByRole('tab', { name: 'Ressources' }).click();
  await aside.getByRole('tab', { name: 'Ressources', selected: true }).waitFor();
  assert.equal(await aside.getByRole('tab', { name: 'Ressources' }).innerText(), 'Ressources', 'a tab chosen shows its name');
  await aside.getByRole('tab', { name: 'Ressources' }).focus();
  await page.keyboard.press('ArrowLeft');
  await aside.getByRole('tab', { name: 'Insérer', selected: true }).waitFor();
  await until(async () => (await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))) === 'Insérer', 'the focus follows');
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
  await aside.getByRole('tab', { name: 'Pages', selected: true }).waitFor();
  await page.keyboard.press('ArrowRight');
  await aside.getByRole('tab', { name: 'Calques', selected: true }).waitFor();
  assert.equal(await aside.getByRole('tab', { selected: true }).getAttribute('tabindex'), '0');
  // nothing spills: 1280, 1440, 1920 and a tablet (1024 × 768)
  for (const vp of [{ width: 1280, height: 800 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }, { width: 1024, height: 768 }]) {
    await page.setViewportSize(vp); await page.waitForTimeout(250);
    c = await cards();
    assert.ok(c.top.x >= 0 && c.body.x >= 10 && Math.abs((c.top.x + c.top.right) / 2 - (c.body.x + c.body.right) / 2) < 1, `${vp.width}: the row over the panel`);
    const tb = await row.getByRole('tab').first().boundingBox(), sx = await row.evaluate((el) => el.scrollLeft);
    if (sx < 1) assert.ok(Math.abs(tb.x - c.body.x) < 1, `${vp.width}: the first tab lines up with the panel (${tb.x} / ${c.body.x})`);
    assert.ok(c.body.bottom <= vp.height - 9, `${vp.width}: the panel inside the window`);
    assert.ok(c.top.h / c.all.h <= 0.12, `${vp.width}: the tabs' card short`);
    const cut = await row.getByRole('tab').evaluateAll((els) => els.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent));
    assert.deepEqual(cut, [], `${vp.width}: no word cut in a pill`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${vp.width}: no sideways page scroll`);
  }
  assert.deepEqual(errors, []); await ctx.close();
});

await test('« Pages toutes faites » (Insérer): real thumbnails; a click adds a page really filled, opened and shown on screen at once', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  await insertTab(page).click();
  const ready = panel(page).getByRole('region', { name: 'Pages toutes faites' });
  assert.deepEqual(await ready.getByRole('button').allInnerTexts(), ['Page simple', 'Services', 'Boutique · 3 pages']);
  // each thumbnail is the page's real drawing (the Studio's renderer, her store's name)
  const thumbs = ready.locator('iframe');
  assert.equal(await thumbs.count(), 3);
  await until(async () => (await thumbs.first().evaluate((f) => f.contentDocument?.querySelector('h1')?.textContent ?? '')) === 'Awa Beauté', 'the thumbnail drawn');
  const tb = await thumbs.first().evaluate((f) => { const r = f.getBoundingClientRect(), p = f.parentElement.getBoundingClientRect(); return { w: r.width, pw: p.width }; });
  assert.ok(Math.abs(tb.w - tb.pw) < 1, `scaled to its tile (${JSON.stringify(tb)})`);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${C4}simple-03-pages-toutes-faites.png` });
  const pagesBefore = (await savedDocOr(w)).pages.length;
  await ready.getByRole('button', { name: 'Services', exact: true }).click();
  const d = await savedDoc(w, 1);
  assert.equal(d.pages.length, pagesBefore + 1, 'a new page');
  const added = d.pages.at(-1);
  assert.equal(added.title, 'Accueil'); assert.ok(d.nodes[added.root].children.length >= 6, 'really filled');
  // opened, and on screen: its title inside the window, between the panels
  const base = frame(page, 'base');
  await base.getByRole('heading', { name: 'Comment ça se passe' }).waitFor();
  await page.waitForTimeout(500);
  const L = await panel(page).boundingBox(), R = await style(page).boundingBox();
  const h1 = await base.locator('h1').first().evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const m = await frameMap(page), at = m.at(h1.x, h1.y);
  assert.ok(at.x > L.x + L.width && at.x < R.x && at.y > 60 && at.y < 900, `the new page's title on screen (${Math.round(at.x)}, ${Math.round(at.y)})`);
  const fb = await page.locator('iframe[data-bp="base"]').boundingBox();
  assert.ok(fb.y > 60 && fb.y < 300, `the page's top in view (${Math.round(fb.y)})`);
  await page.screenshot({ path: `${C4}simple-04-page-ajoutee.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('the bottom bar: short (8 buttons besides the zoom); « Formes » holds the stacks, grids, shapes and pen in a glass menu, shows the last one chosen; the keys still work; « Lire les animations » is a play icon, no sparkle', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const bar = page.getByRole('toolbar', { name: 'Outils' });
  const names = await bar.getByRole('button').evaluateAll((els) => els.map((b) => b.getAttribute('aria-label')));
  const tools = names.filter((n) => !/^Zoom|tailles?$/.test(n));
  assert.ok(names.includes('Une taille'), '« Une taille » next to the zoom');
  assert.deepEqual(tools, ['Sélection', 'Main', 'Cadre', 'Texte', 'Image', 'Formes', 'Commentaire', 'Lire les animations']);
  assert.ok(tools.length <= 8);
  for (const gone of ['Rectangle', 'Ovale', 'Polygone', 'Étoile', 'Plume', 'Stack', 'Grille']) assert.equal(await bar.getByRole('button', { name: gone, exact: true }).count(), 0, `${gone} not in the bar`);
  const width = (await bar.boundingBox()).width;
  assert.ok(width < 510, `a short bar (${Math.round(width)} px)`);
  await page.screenshot({ path: `${C4}simple-05-barre-du-bas.png`, clip: { x: 300, y: 780, width: 840, height: 120 } });
  // « Formes »: a glass menu with the seven tools and their keys
  const formes = bar.getByRole('button', { name: 'Formes', exact: true });
  const icon0 = await formes.innerHTML();
  await formes.click();
  const menu = page.getByRole('menu', { name: 'Formes' });
  assert.deepEqual(await menu.getByRole('menuitem').allInnerTexts(), ['Stack (S)', 'Grille (Maj G)', 'Rectangle (R)', 'Ovale (O)', 'Polygone (Maj P)', 'Étoile (Maj S)', 'Plume (P)']);
  assert.match(await menu.evaluate((el) => getComputedStyle(el).backdropFilter), /blur/, 'clear glass');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${C4}simple-06-menu-formes.png`, clip: { x: 300, y: 480, width: 840, height: 420 } });
  await menu.getByRole('menuitem', { name: /^Étoile/ }).click();
  assert.equal(await formes.getAttribute('aria-pressed'), 'true');
  assert.notEqual(await formes.innerHTML(), icon0, 'its icon: the star');
  await page.keyboard.press('Escape');
  assert.equal(await formes.getAttribute('aria-pressed'), 'false');
  assert.notEqual(await formes.innerHTML(), icon0, 'it keeps the last shape');
  // the keys still work
  await page.keyboard.press('o');
  assert.equal(await formes.getAttribute('aria-pressed'), 'true');
  await page.keyboard.press('Escape');
  // « Lire les animations »: a play icon, no sparkle anywhere in the bar
  const play = bar.getByRole('button', { name: 'Lire les animations' });
  assert.equal(await play.getAttribute('title'), 'Lire les animations');
  assert.equal(await bar.evaluate((el) => el.innerHTML.includes('M10.5 3c.6 4.3')), false, 'no sparkle');
  await play.click();
  await bar.getByRole('button', { name: 'Arrêter les animations' }).waitFor();
  await bar.getByRole('button', { name: 'Arrêter les animations' }).click();
  // narrow: the frame, the text and the image join them behind « Plus d’outils »
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.waitForTimeout(300);
  const tb = await bar.boundingBox(), Lp = await panel(page).boundingBox(), Rp = await style(page).boundingBox();
  assert.ok(tb.x >= Lp.x + Lp.width && tb.x + tb.width <= Rp.x, 'the bar between the panels at 1024 px');
  assert.deepEqual(errors, []); await ctx.close();
});

/** a little photo, made by the browser (a real PNG, 600 × 750) */
async function photoFile(page, color = '#C2410C') {
  const b64 = await page.evaluate((c) => { const cv = document.createElement('canvas'); cv.width = 600; cv.height = 750; const x = cv.getContext('2d'); x.fillStyle = '#F3E9DC'; x.fillRect(0, 0, 600, 750); x.fillStyle = c; x.fillRect(150, 200, 300, 350); return cv.toDataURL('image/png').split(',')[1]; }, color);
  return { name: 'nouvelle.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') };
}
/** her shop: a products grid on the home page (the first card's photo, its product) */
function shopWorld() {
  const w = world();
  let doc = D.startDoc('Awa Beauté');
  const root = doc.pages[0].root;
  const made = B.build('products', doc.nodes, { slug: 'awa-beaute', fiche: FICHE, promos: [], serviceCats: [] });
  const nodes = { ...doc.nodes };
  made.forEach((n) => { nodes[n.id] = n; });
  nodes[root] = { ...nodes[root], children: [...nodes[root].children.slice(0, 2), made[0].id, ...nodes[root].children.slice(2)] };
  w.sites[SITE].doc = { ...doc, nodes };
  w.fiche = JSON.parse(JSON.stringify(FICHE));
  return w;
}
const PS = process.env.SHOTS_PRODUIT ?? SHOTS;
mkdirSync(PS, { recursive: true });

await test('« Modifier le produit »: a card\'s photo selected shows it first; the product opens in front of the site; a photo added and cropped, saved (the store\'s fiche written as by her dashboard); the grid shows it; a double click opens it too; « Retour au site »; the photo\'s position in its box', async () => {
  const w = shopWorld();
  const { page, ctx, errors } = await openEditor(w);
  const base = frame(page, 'base');
  const card2 = base.locator('[data-jeere-product="p2"]').first();
  await card2.waitFor();
  // the photo of the second card (Savon noir): a click picks the grid, the next ones go in
  const photo2 = card2.locator('img').first();
  for (let i = 0; i < 4; i++) {
    await photo2.click(); await page.waitForTimeout(150);
    if (await style(page).getByText('La photo vient du produit.').count()) break;
  }
  await style(page).getByText('La photo vient du produit.').waitFor();
  const btn = style(page).getByRole('button', { name: /^Modifier le produit/ });
  await btn.waitFor();
  assert.match(await btn.innerText(), /Savon noir/, 'the product of the card clicked');
  // first in the panel, before the block's own words
  const order = await style(page).evaluate((el) => { const b = [...el.querySelectorAll('button')].find((x) => /Modifier le produit/.test(x.textContent)); const h = [...el.querySelectorAll('p')].find((x) => /Partie du bloc/.test(x.textContent)); return b.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING ? 'first' : 'after'; });
  assert.equal(order, 'first');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${PS}produit-01-inspecteur.png` });
  // the position of the photo in its box (this site only): top
  await style(page).getByRole('group', { name: 'Position de la photo' }).getByRole('button', { name: 'Haut' }).click();
  await until(async () => (await photo2.evaluate((el) => getComputedStyle(el).objectPosition)) === '50% 0%', 'the photo framed at its top');
  const d1 = await savedDoc(w, 1);
  assert.ok(Object.values(d1.nodes).some((n) => n.role === 'photo' && n.style.base?.focusY === 0), 'kept in the site\'s document');
  // « Modifier le produit »: its page, in front of the site
  await btn.click();
  const view = page.getByRole('dialog', { name: 'Produit : Savon noir' });
  await view.waitFor();
  const vb = await view.boundingBox();
  assert.ok(vb.y >= 60 && vb.width >= 1400, 'in front of the canvas and the panels');
  assert.equal(await page.locator('iframe[data-bp="base"]').count(), 1, 'the site stays behind');
  assert.equal(await view.getByLabel('Nom').inputValue(), 'Savon noir');
  assert.equal(await view.getByLabel('Prix').inputValue(), '2500');
  assert.equal(await view.getByLabel('Catégorie').inputValue(), 'Soins');
  assert.equal(await view.getByRole('list', { name: 'Photos du produit' }).getByRole('listitem').count(), 2, 'its photo, and « Ajouter une photo »');
  assert.equal(await view.getByRole('button', { name: 'Enregistrer' }).isDisabled(), true, 'nothing to save yet');
  assert.equal(await view.evaluate((el) => getComputedStyle(el.querySelector('div')).backgroundColor), 'rgb(255, 255, 255)');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${PS}produit-02-fiche.png` });
  // a photo added: the cropping window, then sent to her folder
  await view.getByLabel('Choisir une photo').setInputFiles(await photoFile(page));
  const crop = page.getByRole('dialog', { name: 'Recadrer la photo' });
  await crop.waitFor();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${PS}produit-03-recadreur.png` });
  await crop.getByRole('button', { name: 'Carré' }).click();
  await crop.getByRole('button', { name: 'Appliquer' }).click();
  await crop.waitFor({ state: 'detached' });
  await until(async () => (await view.getByRole('list', { name: 'Photos du produit' }).locator('img').count()) === 2, 'the new photo in the list');
  const uploads = w.calls.filter((c) => c.method === 'POST' && c.path.startsWith('/storage/v1/object/store-media/'));
  assert.ok(uploads.length >= 1 && uploads.every((c) => c.path.includes(`/${USER.id}/`)), 'sent to her folder of store-media');
  // made the main one, cropped again
  await view.getByRole('button', { name: 'Principale' }).click();
  await view.getByRole('button', { name: 'Recadrer' }).click();
  await crop.waitFor();
  await crop.getByRole('button', { name: 'Appliquer' }).click();
  await crop.waitFor({ state: 'detached' });
  await view.getByLabel('Prix').fill('2800');
  await view.getByRole('button', { name: 'Enregistrer' }).click();
  await until(() => (w.storeWrites ?? []).length === 1, 'the product written');
  const wr = w.storeWrites[0];
  assert.match(wr.query, /id=eq\.s1/); assert.match(wr.query, /updated_at=eq\./, 'guarded as by her dashboard');
  const saved = wr.body.fiche.products.find((x) => x.id === 'p2');
  assert.equal(saved.price, 2800);
  assert.equal(saved.images.length, 2); assert.match(saved.images[0], /store-media\/.+\.webp$/); assert.equal(saved.image, saved.images[0]);
  assert.equal(saved.images[1], 'https://img.exemple.com/savon.svg');
  assert.equal(wr.body.fiche.products.length, 4, 'the other products kept');
  assert.equal(wr.body.fiche.store.name, 'Awa Beauté', 'the rest of the fiche kept');
  await until(() => view.getByRole('button', { name: 'Enregistrer' }).isDisabled(), 'saved: nothing left to save');
  // « Retour au site »: the grid behind shows the new photo and price
  await view.getByRole('button', { name: 'Retour au site' }).click();
  await view.waitFor({ state: 'detached' });
  await until(async () => /store-media/.test(await base.locator('[data-jeere-product="p2"] img').first().getAttribute('src') ?? ''), 'the card shows the new photo');
  await until(async () => /2\s?800/.test(await base.locator('[data-jeere-product="p2"]').first().innerText()), 'the card shows the new price');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${PS}produit-04-grille.png` });
  // a double click on a card's photo opens its product
  await base.locator('[data-jeere-product="p1"] img').first().dblclick();
  await page.getByRole('dialog', { name: 'Produit : Beurre de karité' }).waitFor();
  assert.equal(await page.getByRole('dialog', { name: 'Produit : Beurre de karité' }).getByRole('list', { name: 'Photos du produit' }).locator('img').count(), 3);
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Produit : Beurre de karité' }).waitFor({ state: 'detached' });
  // the CMS's « Produits »: a product opens the same page
  await page.getByRole('tab', { name: 'CMS' }).click();
  await panel(page).getByRole('button', { name: /Produits/ }).click();
  const cms = page.getByRole('dialog', { name: 'Produits' });
  await cms.getByText('Cliquez un produit pour le modifier.').waitFor();
  await cms.getByRole('button', { name: 'Baume à lèvres' }).click();
  await page.getByRole('dialog', { name: 'Produit : Baume à lèvres' }).waitFor();
  await page.getByRole('dialog', { name: 'Produit : Baume à lèvres' }).getByRole('button', { name: 'Retour au site' }).click();
  assert.deepEqual(errors, []); await ctx.close();
});

await test('« Modifier le produit »: not hers to change (not one of her stores): the button says where products are changed; a double click opens nothing', async () => {
  const w = shopWorld();
  w.mine = [];
  const { page, ctx, errors } = await openEditor(w);
  const base = frame(page, 'base');
  const photo = base.locator('[data-jeere-product="p1"] img').first();
  await photo.waitFor();
  for (let i = 0; i < 4; i++) {
    await photo.click(); await page.waitForTimeout(150);
    if (await style(page).getByText('La photo vient du produit.').count()) break;
  }
  await style(page).getByText('Les produits se modifient dans le tableau de bord de la boutique.').waitFor();
  assert.equal(await style(page).getByRole('button', { name: /^Modifier le produit/ }).count(), 0);
  await photo.dblclick();
  await page.waitForTimeout(400);
  assert.equal(await page.getByRole('dialog', { name: /^Produit :/ }).count(), 0);
  assert.equal((w.storeWrites ?? []).length, 0);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('effects: appear, hover, press, loop, scroll in « Effets »; the canvas shows the final state until « Lire les animations »; published as CSS and one tiny script, never hiding content', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const base = frame(page, 'base');
  await pick4(page, base.locator('h1'));                                   // the hero
  await style(page).getByText('Bannière').waitFor();
  await style(page).getByRole('button', { name: 'Effets', exact: true }).click();
  await opt4(page, 'Apparition : Aucune', 'Vers le haut');
  await num4(page, 'Durée de l’apparition', 700);
  await num4(page, 'Décaler les enfants', 120);
  await style(page).getByRole('switch', { name: 'Survol' }).click();
  await num4(page, 'Échelle au survol', 105);
  await num4(page, 'Ombre au survol', 30);
  await style(page).getByRole('switch', { name: 'Appui' }).click();
  await num4(page, 'Vitesse de parallaxe', 20);
  await opt4(page, 'Effet lié au défilement : Aucun', 'Fondu');
  // the phone: no appear (a dot: changed for this size)
  await style(page).getByRole('button', { name: 'Téléphone' }).click();
  await opt4(page, 'Apparition : Vers le haut', 'Aucune');
  assert.ok(await style(page).locator('label[title="Apparition : changé pour cette taille"]').count() >= 1, 'a dot on the phone');
  await style(page).getByRole('button', { name: 'Ordinateur' }).click();
  // the final state: nothing hidden, nothing marked
  assert.equal(await base.locator('[data-fx]').count(), 0);
  assert.equal(await base.locator('html').evaluate((h) => h.classList.contains('fx-on')), false);
  await style(page).getByRole('button', { name: 'Effets', exact: true }).evaluate((b) => b.scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${C4}c4-01-effets.png` });
  // « Lire les animations »: the frames play them; a hover shows its look
  await page.getByRole('button', { name: 'Lire les animations' }).click();
  await until(async () => base.locator('html').evaluate((h) => h.classList.contains('fx-on')), 'fx-on in the frame');
  await until(async () => (await base.locator('[data-fx~="a"].fx-in').count()) >= 2, 'the children came in');
  const hero = base.locator('section').first();
  await page.keyboard.press('Control+0');                                   // 100 %: the hover is seen
  await page.waitForTimeout(900);
  await hero.hover();
  await until(async () => /matrix\(1\.05, 0, 0, 1\.05/.test(await hero.evaluate((el) => getComputedStyle(el).transform)), 'the hover look', 3000);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${C4}c4-02-survol.png` });
  await page.mouse.move(5, 5);
  await page.keyboard.press('Shift+1');
  await page.getByRole('button', { name: 'Arrêter les animations' }).click();
  await until(async () => !(await base.locator('html').evaluate((h) => h.classList.contains('fx-on'))), 'back to the final state');
  // a loop on the title (the same at every size)
  await pick4(page, base.locator('h1'));
  await style(page).getByText('Titre', { exact: true }).waitFor();
  await style(page).getByRole('button', { name: 'Effets', exact: true }).click();
  await opt4(page, 'Boucle : Aucune', 'Flotter');
  await page.waitForTimeout(1200);
  const doc = saves(w).at(-1).body.p_doc;
  assert.equal(doc.version, 8);
  const heroN = Object.values(doc.nodes).find((n) => n.name === 'Bannière'), title = Object.values(doc.nodes).find((n) => n.tag === 'h1');
  assert.deepEqual(heroN.style.base.appear, { kind: 'up', dur: 700 });
  assert.equal(heroN.style.base.stagger, 120);
  assert.deepEqual(heroN.style.base.hover, { scale: 105, shadow: 30 });
  assert.deepEqual(heroN.style.base.press, { scale: 97 });
  assert.deepEqual(heroN.style.base.scroll, { parallax: 20, kind: 'fade' });
  assert.equal(heroN.style.phone.appear.kind, 'none');
  assert.deepEqual(title.style.base.loop, { kind: 'float' });
  // published: pure CSS and the tiny script
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  await page.getByRole('dialog', { name: 'Publier' }).getByRole('button', { name: 'Publier maintenant' }).click();
  await page.getByText('Site publié.').waitFor();
  const html = w.calls.find((c) => c.path === '/rest/v1/rpc/studio_publish').body.p_pages['/'];
  assert.match(html, /<script>\(function\(\)\{var w=window/);
  assert.match(html, /@media \(prefers-reduced-motion: no-preference\)/);
  assert.match(html, /animation:fx-float/);
  assert.doesNotMatch(html, /data-sid/);
  // the page itself, in a real browser: no JS, reduced motion, and the normal case (an element below the fold)
  const show = async (opts, h = 300) => {
    const c = await browser.newContext({ viewport: { width: 1200, height: h }, ...opts });
    await c.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    const p = await c.newPage(); await p.setContent(html, { waitUntil: 'load' });
    return { c, p };
  };
  const op = (p, sel) => p.locator(sel).evaluate((el) => getComputedStyle(el).opacity);
  let v = await show({ javaScriptEnabled: false });
  assert.equal(await v.p.locator('html').evaluate((h) => h.className), '');
  assert.equal(await op(v.p, 'h1'), '1', 'no JS: shown'); await v.c.close();
  v = await show({ reducedMotion: 'reduce' });
  assert.equal(await op(v.p, 'h1'), '1', 'reduced motion: shown at once');
  assert.equal(await v.p.locator('h1').evaluate((el) => getComputedStyle(el).animationName), 'none', 'reduced motion: no loop'); await v.c.close();
  v = await show({ reducedMotion: 'no-preference' }, 900);
  await until(async () => (await op(v.p, 'h1')) === '1' && (await v.p.locator('h1').evaluate((el) => el.classList.contains('fx-done'))), 'the title came in', 4000);
  assert.equal(await v.p.locator('h1').evaluate((el) => getComputedStyle(el).animationName), 'fx-float');
  await v.c.close();
  assert.deepEqual(errors, []); await ctx.close();
});

await test('components: « Créer un composant » (Ctrl Alt K), instances from « Ressources », an override, the primary edited (every instance follows), « Détacher »', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const base = frame(page, 'base');
  await pick4(page, base.getByRole('heading', { name: 'À propos' }));       // the section
  await style(page).locator('b').getByText('Section', { exact: true }).waitFor();
  await page.keyboard.press('Control+Alt+k');
  const res = left4(page).getByRole('region', { name: 'Composants' });
  await res.getByText('1 instance').waitFor();
  await style(page).getByText('Instance', { exact: true }).waitFor();
  assert.equal(await style(page).getByRole('region', { name: 'Mise en page' }).count(), 0, 'its style comes from the component');
  // a second instance
  await res.getByRole('button', { name: 'Insérer Section' }).click();
  await res.getByText('2 instances').waitFor();
  await until(async () => (await base.getByRole('heading', { name: 'À propos' }).count()) === 2, 'two instances on the page');
  // its own text (an override)
  const second = base.getByRole('heading', { name: 'À propos' }).nth(1);
  await pick4(page, second, 2);
  await style(page).getByText('Partie du composant. Texte, image, lien et visibilité : propres à cette instance.').waitFor();
  const t = style(page).getByLabel('Texte de cette instance');
  await t.fill('Nos soins'); await t.press('Tab');
  await base.getByRole('heading', { name: 'Nos soins' }).waitFor();
  // the primary: its title bigger; every instance follows, the override stays
  await style(page).getByRole('button', { name: 'Modifier', exact: true }).click();
  const bar = page.getByRole('region', { name: 'Composant en cours' });
  await bar.getByText('Section').waitFor();
  await until(async () => (await base.locator('h2').count()) === 1, 'the primary alone in the canvas');
  await pick4(page, base.locator('h2'));
  await style(page).getByLabel('Taille du texte', { exact: true }).waitFor();
  await num4(page, 'Taille du texte', 44);
  await bar.getByRole('button', { name: 'Survol' }).click();
  await style(page).getByRole('button', { name: 'Effets', exact: true }).click();
  await style(page).getByRole('switch', { name: 'Survol' }).click();
  await until(async () => /matrix\(1\.03/.test(await base.locator('section').first().evaluate((el) => getComputedStyle(el).transform)), 'the « Survol » variant shown');
  await bar.getByRole('button', { name: 'Terminer' }).click();
  await until(async () => (await base.locator('h2').count()) === 2, 'back to the page');
  for (const i of [0, 1]) assert.equal(await base.locator('h2').nth(i).evaluate((h) => getComputedStyle(h).fontSize), '44px');
  assert.equal(await base.locator('h2').nth(0).innerText(), 'À propos');
  assert.equal(await base.locator('h2').nth(1).innerText(), 'Nos soins');
  // the instance selected, « Ressources » open
  await pick4(page, base.locator('h2').nth(1));
  await style(page).getByRole('region', { name: 'Composant' }).waitFor();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${C4}c4-03-composants.png` });
  await page.waitForTimeout(1200);
  let doc = saves(w).at(-1).body.p_doc;
  const comp = Object.values(doc.components)[0];
  assert.equal(comp.name, 'Section');
  const insts = Object.values(doc.nodes).filter((n) => n.instance?.of === comp.id);
  assert.equal(insts.length, 2);
  assert.ok(Object.values(doc.nodes).some((n) => n.over?.text === 'Nos soins'));
  // « Détacher »
  await style(page).getByRole('button', { name: 'Détacher', exact: true }).click();
  await res.getByText('1 instance').waitFor();
  await style(page).getByRole('button', { name: 'Mise en page', exact: true }).waitFor();
  await page.waitForTimeout(1200);
  doc = saves(w).at(-1).body.p_doc;
  assert.equal(Object.values(doc.nodes).filter((n) => n.instance).length, 1);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('text styles and colours: a style made from a text, a colour token used by it and by a text; changed in « Ressources », changed everywhere; « Détacher le style »', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const base = frame(page, 'base');
  await left4(page).getByRole('tab', { name: 'Ressources' }).click();
  // a colour
  await left4(page).getByRole('button', { name: 'Nouvelle couleur' }).click();
  let sheet = page.getByRole('dialog', { name: 'Couleur' });
  const nm = sheet.getByLabel('Nom de la couleur'); await nm.fill('Cacao'); await nm.press('Enter');
  await sheet.getByLabel('Valeur de la couleur : code').fill('7A4B2A'); await sheet.getByLabel('Valeur de la couleur : code').press('Enter');
  await left4(page).getByText('#7A4B2A').waitFor();
  await sheet.getByRole('button', { name: 'Fermer' }).click(); await sheet.waitFor({ state: 'detached' });
  // the title: a style made from it, and the colour
  await pick4(page, base.locator('h1'), 2);
  await style(page).getByText('Titre', { exact: true }).waitFor();
  await opt4(page, 'Style de texte : Aucun', 'Nouveau style depuis ce texte');
  await left4(page).getByText('Titre 1').waitFor();
  await until(async () => /ts-[a-z0-9]{6}/.test(await base.locator('h1').getAttribute('class')), 'the style\'s class');
  await style(page).getByRole('button', { name: /^Couleur du texte : / }).click();
  await page.getByRole('dialog', { name: 'Couleur du texte' }).getByRole('button', { name: 'Couleur du texte : Cacao' }).click();
  await style(page).getByLabel('Couleur du texte : Cacao').waitFor();
  await until(async () => (await base.locator('h1').evaluate((h) => getComputedStyle(h).color)) === 'rgb(122, 75, 42)', 'the token\'s colour');
  // the style changed: every size
  await left4(page).getByRole('button', { name: /Titre 1/ }).click();
  sheet = page.getByRole('dialog', { name: 'Style de texte' });
  const sz = sheet.getByLabel('Taille du style : Ordinateur'); await sz.fill('72'); await sz.press('Enter');
  await until(async () => (await base.locator('h1').evaluate((h) => getComputedStyle(h).fontSize)) === '72px', 'the style\'s new size');
  assert.equal(await frame(page, 'phone').locator('h1').evaluate((h) => getComputedStyle(h).fontSize), '38px', 'the phone keeps its size');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${C4}c4-04-styles-couleurs.png` });
  await sheet.getByRole('button', { name: 'Fermer' }).click(); await sheet.waitFor({ state: 'detached' });
  // the colour changed: everywhere
  await left4(page).getByRole('button', { name: /Cacao/ }).click();
  sheet = page.getByRole('dialog', { name: 'Couleur' });
  await sheet.getByLabel('Valeur de la couleur : code').fill('2A5B7A'); await sheet.getByLabel('Valeur de la couleur : code').press('Enter');
  await until(async () => (await base.locator('h1').evaluate((h) => getComputedStyle(h).color)) === 'rgb(42, 91, 122)', 'the token changed everywhere');
  await sheet.getByRole('button', { name: 'Fermer' }).click(); await sheet.waitFor({ state: 'detached' });
  await page.waitForTimeout(1200);
  let doc = saves(w).at(-1).body.p_doc;
  const tok = doc.colors[0], ts = doc.textStyles[0];
  assert.deepEqual([tok.name, tok.value], ['Cacao', '#2A5B7A']);
  const h1 = Object.values(doc.nodes).find((n) => n.tag === 'h1');
  assert.equal(h1.textStyle, ts.id); assert.equal(h1.style.base.color, `token:${tok.id}`); assert.equal(ts.size, 72);
  // « Détacher le style »: its values are the text's own
  await style(page).getByRole('button', { name: 'Détacher le style' }).click();
  await until(async () => !/ts-/.test(await base.locator('h1').getAttribute('class')), 'no class of the style');
  assert.equal(await base.locator('h1').evaluate((h) => getComputedStyle(h).fontSize), '72px');
  await page.waitForTimeout(1200);
  doc = saves(w).at(-1).body.p_doc;
  assert.equal(Object.values(doc.nodes).find((n) => n.tag === 'h1').style.base.size, 72);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('code: an element\'s HTML and CSS (read only); « Code personnalisé »: CSS made safe, tracking IDs checked, no JavaScript; the published preview', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const base = frame(page, 'base');
  await pick4(page, base.locator('h1'));
  await style(page).getByText('Bannière').waitFor();
  await style(page).getByRole('button', { name: 'Code', exact: true }).click();
  await style(page).getByRole('button', { name: 'Voir le code' }).click();
  const sheet = page.getByRole('dialog', { name: 'Code' });
  const html = sheet.getByLabel('HTML généré'), css = sheet.getByLabel('CSS généré');
  assert.match(await html.inputValue(), /^<section class="n[a-z0-9]{6}">\n  <h1 class="n[a-z0-9]{6}">Awa Beauté<\/h1>/);
  assert.match(await css.inputValue(), /^\.n[a-z0-9]{6} \{\n  display: flex;/);
  assert.equal(await html.getAttribute('readonly'), '');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${C4}c4-05-code.png` });
  await sheet.getByRole('button', { name: 'Fermer' }).click(); await sheet.waitFor({ state: 'detached' });
  // « Réglages du site › Code personnalisé »
  await left4(page).getByRole('tab', { name: 'Pages' }).click();
  await left4(page).getByRole('button', { name: 'Réglages du site' }).click();
  const site = page.getByRole('dialog', { name: 'Réglages du site' });
  const box = site.getByLabel('CSS personnalisé');
  await box.fill('.fx-test{color:red}</style><script>alert(1)</script>@import url("http://evil.test/a.css");');
  await site.getByLabel('Identifiant Google Analytics 4').click();
  await site.getByText('Retiré : <script>, </style>, @import.').waitFor();
  const ga = site.getByLabel('Identifiant Google Analytics 4');
  await ga.fill('UA-1234'); await ga.press('Enter');
  await site.getByText('Format attendu : G-XXXXXXXXXX.').waitFor();
  await ga.fill('g-ab12cd34ef'); await ga.press('Enter');
  const meta = site.getByLabel('Identifiant Meta Pixel'); await meta.fill('123456789012345'); await meta.press('Enter');
  await until(async () => (await site.getByLabel('Identifiant Google Analytics 4').inputValue()) === 'G-AB12CD34EF', 'the ID kept');
  await site.getByRole('button', { name: 'Fermer' }).click(); await site.waitFor({ state: 'detached' });
  await page.waitForTimeout(1200);
  const doc = saves(w).at(-1).body.p_doc;
  assert.equal(doc.code.ga4, 'G-AB12CD34EF'); assert.equal(doc.code.metaPixel, '123456789012345');
  assert.doesNotMatch(doc.code.css, /<|script|evil/); assert.match(doc.code.css, /\.fx-test\{color:red\}/);
  // published: the snippets from the IDs, the safe CSS; never in the preview
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  await page.getByRole('dialog', { name: 'Publier' }).getByRole('button', { name: 'Publier maintenant' }).click();
  await page.getByText('Site publié.').waitFor();
  const pub = w.calls.find((c) => c.path === '/rest/v1/rpc/studio_publish').body.p_pages['/'];
  assert.match(pub, /googletagmanager\.com\/gtag\/js\?id=G-AB12CD34EF/);
  assert.match(pub, /fbq\('init','123456789012345'\)/);
  assert.doesNotMatch(pub, /alert\(1\)|evil\.test/);
  await page.getByRole('button', { name: 'Fermer' }).click();
  // the preview: the page as published (with its effects), without the tracking
  await pick4(page, base.locator('h1'));
  await page.keyboard.press('Escape');
  await style(page).getByText('Bannière').waitFor();
  await style(page).getByRole('button', { name: 'Effets', exact: true }).click();
  await opt4(page, 'Apparition : Aucune', 'Fondu');
  await num4(page, 'Décaler les enfants', 150);
  await style(page).getByRole('switch', { name: 'Survol' }).click();
  const [pop] = await Promise.all([ctx.waitForEvent('page'), previewTab(page)]);
  await pop.waitForLoadState();
  await pop.setViewportSize({ width: 1440, height: 900 });
  const pv = pop.frameLocator('iframe[title="Aperçu"]');
  await pv.locator('h1').waitFor();
  assert.equal(await pv.locator('html').evaluate((h) => h.classList.contains('fx-on')), true);
  assert.equal(await pv.locator('script[src*="googletagmanager"]').count(), 0, 'no tracking in the preview');
  await until(async () => (await pv.locator('h1').evaluate((el) => getComputedStyle(el).opacity)) === '1', 'the title came in');
  await pop.waitForTimeout(900);
  await pop.screenshot({ path: `${C4}c4-06-apercu.png` });
  await pop.close();
  assert.deepEqual(errors, []); await ctx.close();
});

/* ------------------------------------------------------------------ chantier 5: the canvas and the style panel complete */
const C5 = process.env.SHOTS_C5 ?? SHOTS;
mkdirSync(C5, { recursive: true });
const zoomMenu = async (page, item) => { await page.getByRole('toolbar', { name: 'Outils' }).getByRole('button', { name: 'Zoom', exact: true }).click(); await page.getByRole('menuitem', { name: item }).click(); };
/** a point of an element of the desktop frame, on the screen */
async function onScreen(page, loc, fx = 0.5, fy = 0.5, bp = 'base') {
  const r = await loc.evaluate((el) => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; });
  const m = await frameMap(page, bp);
  return m.at(r.x + r.w * fx, r.y + r.h * fy);
}
async function dragScreen(page, from, to, steps = 12) { await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps }); await page.mouse.up(); }
const lastDoc = async (page, w) => { await page.waitForTimeout(1200); return saves(w).at(-1).body.p_doc; };
/** a real picture, drawn in the frame and dropped there as a file from the computer (a DataTransfer, as a drop gives) */
const dropPicture = (loc, name = 'karite.png') => loc.evaluate(async (el, nm) => {
  const c = document.createElement('canvas'); c.width = 48; c.height = 36;
  const g = c.getContext('2d'); g.fillStyle = '#C9A27E'; g.fillRect(0, 0, 48, 36); g.fillStyle = '#5C3A24'; g.fillRect(12, 10, 24, 18);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  const dt = new DataTransfer(); dt.items.add(new File([blob], nm, { type: 'image/png' }));
  const b = el.getBoundingClientRect(), at = { clientX: b.left + 30, clientY: b.top + 30, bubbles: true, cancelable: true, dataTransfer: dt };
  el.dispatchEvent(new DragEvent('dragover', at)); el.dispatchEvent(new DragEvent('drop', at));
}, name);

await test('canvas: rulers (on and off), guides dragged out of them and back, the distances with Alt, the rotation handle, Alt and Maj on a handle', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const base = frame(page, 'base');
  await zoomMenu(page, /Afficher les règles/);
  const rx = page.locator('[data-ruler="x"]'), ry = page.locator('[data-ruler="y"]');
  await rx.waitFor(); await ry.waitFor();
  // a guide out of each ruler; one taken back into its ruler is gone
  const bx = await rx.boundingBox(), by = await ry.boundingBox();
  await dragScreen(page, { x: bx.x + 300, y: bx.y + 10 }, { x: bx.x + 300, y: bx.y + 260 });
  await dragScreen(page, { x: by.x + 10, y: by.y + 200 }, { x: by.x + 340, y: by.y + 200 });
  await until(async () => (await page.locator('[data-guide-y]').count()) === 1 && (await page.locator('[data-guide-x]').count()) === 1, 'two guides');
  await dragScreen(page, { x: by.x + 10, y: by.y + 200 }, { x: by.x + 520, y: by.y + 200 });
  assert.equal(await page.locator('[data-guide-x]').count(), 2);
  const g2 = await page.locator('[data-guide-x]').nth(1).boundingBox();
  await dragScreen(page, { x: g2.x + 3, y: g2.y + 300 }, { x: by.x + 10, y: g2.y + 300 });
  await until(async () => (await page.locator('[data-guide-x]').count()) === 1, 'the guide dragged back is gone');
  // kept in the site's document (finitions: they survive a reload, for everyone on the site)
  await until(() => { const l = saves(w); const g = l.length ? l[l.length - 1].body.p_doc.guides : null; return !!g && g.y.length === 1 && g.x.length === 1; }, 'the guides saved with the site', 6000);
  // the title, and the distances to its parent with Alt
  await pick4(page, base.locator('h1'), 2);
  await style(page).getByText('Titre', { exact: true }).waitFor();
  await page.keyboard.down('Alt');
  await until(async () => (await base.locator('#__studio [data-dist]').count()) >= 3, 'the distances to its parent');
  const dists = await base.locator('#__studio [data-dist]').evaluateAll((els) => els.map((x) => Number(x.getAttribute('data-dist'))));
  assert.ok(dists.every((d) => d > 0));
  // pointing another element: the distance to it
  await base.getByText('Une phrase qui dit ce que vous faites.').hover();
  await until(async () => (await base.locator('#__studio [data-dist]').count()) === 1, 'the distance to the element pointed');
  assert.equal(await base.locator('#__studio [data-dist]').getAttribute('data-dist'), String(Math.round(await base.locator('h1 + p').evaluate((p) => p.getBoundingClientRect().top - p.previousElementSibling.getBoundingClientRect().bottom))));
  await base.locator('h1').hover();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${C5}c5-01-regles-reperes-distances.png` });
  await page.keyboard.up('Alt');
  await until(async () => (await base.locator('#__studio [data-dist]').count()) === 0, 'no distances without Alt');
  // the rotation handle, above the title: a quarter turn, by 15° with Maj
  const rot = base.locator('#__studio [data-handle="rot"]');
  await rot.waitFor({ state: 'attached' });
  const from = await onScreen(page, rot), center = await onScreen(page, base.locator('h1'));
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.keyboard.down('Shift');
  await page.mouse.move(center.x + 300, center.y, { steps: 10 });
  await page.keyboard.up('Shift');
  await page.mouse.up();
  await page.waitForTimeout(600);
  assert.equal(await base.locator('h1').evaluate((h) => getComputedStyle(h).rotate), '90deg', 'turned a quarter (Maj: by 15°)');
  let doc = await lastDoc(page, w);
  assert.equal(Object.values(doc.nodes).find((n) => n.tag === 'h1').style.base.rotate, 90);
  await page.keyboard.press('Control+z');
  await until(async () => (await base.locator('h1').evaluate((h) => getComputedStyle(h).rotate)) === 'none', 'undone');
  // a free rectangle: Maj keeps its proportions, Alt grows it from its centre
  await page.getByRole('toolbar', { name: 'Outils' }).getByRole('button', { name: 'Cadre', exact: true }).click();
  await base.locator('footer').click({ position: { x: 600, y: 20 } });
  await until(async () => (await base.locator('[data-type="frame"]').count()) === 1, 'a frame');
  await shapeTool(page, 'Rectangle');
  await base.locator('[data-type="frame"]').click({ position: { x: 60, y: 40 } });
  const rect = base.locator('[data-type="rect"]');
  await rect.waitFor();
  const r0 = await rect.evaluate((el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, w: b.width, h: b.height }; });
  const se = await onScreen(page, base.locator('#__studio [data-handle="se"]'));
  await page.mouse.move(se.x, se.y); await page.mouse.down(); await page.keyboard.down('Alt');
  const m = await frameMap(page);
  await page.mouse.move(se.x + 20 * m.k, se.y + 10 * m.k, { steps: 6 });
  await page.keyboard.up('Alt'); await page.mouse.up();
  const box1 = () => rect.evaluate((el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, w: b.width, h: b.height }; });
  // Alt: from its centre (twice the move), its centre stays (once the page is drawn again from the document)
  await until(async () => { const b = await box1(); return Math.round(b.w) === Math.round(r0.w + 40) && Math.abs(b.l + b.w / 2 - (r0.l + r0.w / 2)) <= 1; }, 'Alt: from its centre, its centre kept');
  await page.waitForTimeout(400);
  const r1 = await box1();
  assert.ok(Math.abs(r1.l + r1.w / 2 - (r0.l + r0.w / 2)) <= 1, 'its centre stayed');
  const e2 = await onScreen(page, base.locator('#__studio [data-handle="e"]'));
  await page.mouse.move(e2.x, e2.y); await page.mouse.down(); await page.keyboard.down('Shift');
  await page.mouse.move(e2.x + 40 * m.k, e2.y, { steps: 6 });
  await page.keyboard.up('Shift'); await page.mouse.up();
  await until(async () => { const b = await rect.evaluate((el) => el.getBoundingClientRect()); return Math.abs(b.width / b.height - r1.w / r1.h) < 0.02 && b.width > r1.w + 30; }, 'Maj: its proportions kept');
  assert.deepEqual(errors, []); await ctx.close();
});

await test('canvas: the right-click menu (Dupliquer, Renommer, Arrière-plan, Couper, Coller, Créer un composant), the bar above the selection, a rectangle drawn on the grey canvas selects, Maj 2 zooms to it', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const base = frame(page, 'base');
  const sections = () => base.locator('section').count();
  const n0 = await sections();
  await base.getByRole('heading', { name: 'À propos' }).click({ button: 'right' });
  const menu = page.getByRole('menu', { name: 'Menu de l’élément' });
  await menu.waitFor();
  for (const item of ['Couper', 'Copier', 'Coller', 'Dupliquer', 'Supprimer', 'Grouper dans une stack', 'Créer un composant', 'Premier plan', 'Arrière-plan', 'Ajouter un lien', 'Renommer']) await menu.getByRole('menuitem', { name: item }).waitFor();
  await style(page).locator('b').getByText('Section', { exact: true }).waitFor();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${C5}c5-02-menu-contextuel.png` });
  await menu.getByRole('menuitem', { name: 'Dupliquer' }).click();
  await until(async () => (await sections()) === n0 + 1, 'a copy');
  // « Renommer »: its layer, ready to be written
  await page.mouse.click(5, 450);
  await base.getByRole('heading', { name: 'À propos' }).first().click({ button: 'right' });
  await menu.getByRole('menuitem', { name: 'Renommer' }).click();
  const nm = page.getByLabel('Nom du calque');
  await nm.waitFor(); await nm.fill('Notre histoire'); await nm.press('Enter');
  await page.getByRole('tree', { name: 'Calques' }).getByText('Notre histoire').waitFor();
  // « Arrière-plan »: first of the page
  await page.mouse.click(5, 450);
  await base.getByRole('heading', { name: 'À propos' }).first().click({ button: 'right' });
  await menu.getByRole('menuitem', { name: 'Arrière-plan' }).click();
  let doc = await lastDoc(page, w);
  const root = doc.nodes[doc.pages[0].root];
  assert.equal(doc.nodes[root.children[0]].name, 'Notre histoire');
  // « Couper » then Ctrl V (pasted at the end)
  await page.mouse.click(5, 450);
  await base.getByRole('heading', { name: 'À propos' }).first().click({ button: 'right' });
  await menu.getByRole('menuitem', { name: 'Couper' }).click();
  await until(async () => (await sections()) === n0, 'cut');
  await base.locator('footer').click({ button: 'right' });
  await menu.getByRole('menuitem', { name: 'Coller' }).click();
  await until(async () => (await sections()) === n0 + 1, 'pasted');
  // the bar above the selection: by type
  await pick4(page, base.locator('h1'), 2);
  const bar = page.getByRole('toolbar', { name: 'Actions rapides' });
  await bar.getByRole('button', { name: 'Modifier le texte' }).waitFor();
  await bar.getByRole('button', { name: 'Ajouter un lien' }).click();
  await style(page).locator('section[aria-label="Lien"]').getByRole('button', { name: /^Type de lien : / }).waitFor();
  await bar.getByRole('button', { name: 'Créer un composant' }).click();
  await left4(page).getByRole('tab', { name: 'Ressources', selected: true }).waitFor();
  // a rectangle drawn on the grey canvas, over the header's two texts
  await page.keyboard.press('Escape');
  await page.mouse.click(5, 450);   // nothing selected
  const m = await frameMap(page);
  await dragScreen(page, m.at(-40, 12), m.at(1240, 64));
  await style(page).getByText('2 éléments').waitFor();
  const names = await style(page).locator('b').first().innerText();
  assert.equal(names, '2 éléments');
  // Maj 2: zoom to the selection
  await page.keyboard.press('Shift+2');
  await until(async () => (await page.getByRole('toolbar', { name: 'Outils' }).getByRole('button', { name: 'Zoom', exact: true }).innerText()) !== `${Math.round(m.k * 100)} %`, 'zoomed to the selection');
  const z = parseInt(await page.getByRole('toolbar', { name: 'Outils' }).getByRole('button', { name: 'Zoom', exact: true }).innerText(), 10);
  assert.ok(z > Math.round(m.k * 100), 'closer');
  await zoomMenu(page, /^Zoom 100 %/);
  await page.getByRole('toolbar', { name: 'Outils' }).getByRole('button', { name: 'Zoom', exact: true }).getByText('100 %').waitFor();
  assert.deepEqual(errors, []); await ctx.close();
});

await test('vectors: an oval and a star drawn with their tools, a path with the pen (corners, a curve, closed), then its points edited (moved, one added, a corner made a curve); inline SVG published', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const base = frame(page, 'base');
  const tools = page.getByRole('toolbar', { name: 'Outils' });
  // an oval drawn in the hero (a box), a star clicked in the section
  await shapeTool(page, 'Ovale');
  const hero = base.locator('section').first();
  await dragScreen(page, await onScreen(page, hero, 0.06, 0.2), await onScreen(page, hero, 0.16, 0.6));
  await until(async () => (await base.locator('[data-type="vector"] svg.vx path').count()) === 1, 'an oval');
  assert.match(await base.locator('[data-type="vector"] path').getAttribute('d'), /^M50 0A50 50/);
  await shapeTool(page, 'Étoile');
  await base.getByRole('heading', { name: 'À propos' }).click();
  await until(async () => (await base.locator('[data-type="vector"]').count()) === 2, 'a star');
  await style(page).getByRole('button', { name: /^Forme : Étoile/ }).waitFor();
  await num4(page, 'Nombre de branches', 7);
  await until(async () => ((await base.locator('[data-type="vector"]').nth(1).locator('path').getAttribute('d')).match(/L/g) ?? []).length === 13, 'seven points');
  // the pen: three points (the second dragged: a curve), back on the first: closed
  await page.keyboard.press('Escape');
  await shapeTool(page, 'Plume');
  const p1 = await onScreen(page, hero, 0.6, 0.25), p2 = await onScreen(page, hero, 0.75, 0.75), p3 = await onScreen(page, hero, 0.9, 0.25);
  await page.mouse.click(p1.x, p1.y);
  await page.mouse.move(p2.x, p2.y); await page.mouse.down(); await page.mouse.move(p2.x + 40, p2.y, { steps: 5 }); await page.mouse.up();
  await page.mouse.click(p3.x, p3.y);
  await until(async () => (await base.locator('#__studio [data-pen]').getAttribute('data-pen')) === '3', 'three points drawn');
  await page.mouse.click(p1.x, p1.y);
  await until(async () => (await base.locator('[data-type="vector"]').count()) === 3, 'the path');
  let doc = await lastDoc(page, w);
  const path = Object.values(doc.nodes).find((n) => n.vector?.kind === 'path');
  assert.equal(path.vector.closed, true); assert.equal(path.vector.pts.length, 3);
  assert.ok(path.vector.pts[1].ox !== undefined && path.vector.pts[1].ix !== undefined, 'the dragged point is a curve');
  assert.ok(path.vector.pts[0].ox === undefined, 'a click: a corner');
  assert.equal(path.style.base.position, 'absolute');
  const pv = base.locator(`[data-sid="${path.id}"] path`);
  assert.match(await pv.getAttribute('d'), /^M[\d. ]+L?C[\d. ]+.*Z$/);
  // its points: double click; one moved, one added on a segment, a corner made a curve (Alt), Entrée
  await page.keyboard.press('Control+0');
  await page.waitForTimeout(300);
  await base.locator(`[data-sid="${path.id}"]`).dblclick();
  await until(async () => (await base.locator('#__studio [data-anchor]').count()) === 3, 'its anchors');
  const a0 = await onScreen(page, base.locator('#__studio [data-anchor="0"]'));
  await dragScreen(page, a0, { x: a0.x - 30, y: a0.y - 20 }, 6);
  const a2 = await onScreen(page, base.locator('#__studio [data-anchor="2"]'));
  const a0b = await onScreen(page, base.locator('#__studio [data-anchor="0"]'));
  await page.mouse.click((a0b.x + a2.x) / 2, (a0b.y + a2.y) / 2);   // on the top segment (a straight line)
  await until(async () => (await base.locator('#__studio [data-anchor]').count()) === 4, 'a point added');
  await page.keyboard.down('Alt');
  await base.locator('#__studio [data-anchor="0"]').click({ force: true });
  await page.keyboard.up('Alt');
  await until(async () => (await base.locator('#__studio [data-ctl]').count()) >= 3, 'a corner made a curve (its handles)');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${C5}c5-03-plume-points.png` });
  await page.keyboard.press('Enter');
  await until(async () => (await base.locator('#__studio [data-anchor]').count()) === 0, 'done');
  doc = await lastDoc(page, w);
  const p2d = doc.nodes[path.id];
  assert.equal(p2d.vector.pts.length, 4); assert.ok(p2d.vector.pts[0].ox !== undefined);
  assert.ok(p2d.vector.pts.every((p) => p.x >= -0.01 && p.x <= 100.01 && p.y >= -0.01 && p.y <= 100.01), 'its box follows its points');
  // published: inline SVG, no editor attribute
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  await page.getByRole('dialog', { name: 'Publier' }).getByRole('button', { name: 'Publier maintenant' }).click();
  await page.getByText('Site publié.').waitFor();
  const html = w.calls.find((c) => c.path === '/rest/v1/rpc/studio_publish').body.p_pages['/'];
  assert.equal((html.match(/<svg class="vx" viewBox="0 0 100 100" preserveAspectRatio="none"/g) ?? []).length, 3);
  assert.doesNotMatch(html, /data-pts|data-sid/);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('style panel: a linear gradient (stops dragged, one added), two fills stacked, a stroke per side, an inner and an outer shadow; rich text in place (bold, a list); Lien e-mail in a new tab', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const base = frame(page, 'base');
  await pick4(page, base.locator('h1'));                                   // the hero
  await style(page).getByText('Bannière').waitFor();
  const fills = style(page).locator('section[aria-label="Remplissage"]');
  await fills.getByRole('button', { name: /^Remplissage 1 : #F5F5F3/ }).click();
  const pop = page.getByRole('dialog', { name: 'Remplissage' });
  await pop.getByRole('group', { name: 'Type de remplissage' }).getByRole('button', { name: 'Linéaire' }).click();
  const bar = pop.getByRole('group', { name: 'Arrêts du dégradé' });
  await bar.waitFor();
  const bb = await bar.boundingBox();
  const s1 = await pop.getByRole('slider', { name: 'Arrêt 2', exact: true }).boundingBox();
  await dragScreen(page, { x: s1.x + s1.width / 2, y: s1.y + s1.height / 2 }, { x: bb.x + bb.width * 0.7, y: s1.y + s1.height / 2 }, 6);
  await page.mouse.click(bb.x + bb.width * 0.35, bb.y + bb.height / 2);       // a new stop
  await pop.getByRole('slider', { name: 'Arrêt 3', exact: true }).waitFor();
  const code = pop.getByLabel('Arrêt 3 : code');
  await code.fill('E8467C'); await code.press('Enter');
  const ang = pop.getByLabel('Angle du dégradé'); await ang.fill('135'); await ang.press('Enter');
  await until(async () => /linear-gradient\(135deg/.test(await base.locator('section').first().evaluate((el) => getComputedStyle(el).backgroundImage)), 'the gradient on the page');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${C5}c5-04-degrade.png` });
  await page.keyboard.press('Escape');
  await pop.waitFor({ state: 'detached' });
  await fills.getByRole('button', { name: 'Ajouter un remplissage' }).click();
  await page.getByRole('dialog', { name: 'Remplissage' }).waitFor();
  await page.keyboard.press('Escape');
  await fills.getByRole('button', { name: 'Descendre le remplissage 1' }).click();
  // the stroke: per side
  const st = style(page).locator('section[aria-label="Contour"]');
  await st.getByRole('button', { name: 'Contour', exact: true }).click();
  await st.getByRole('switch', { name: 'Épaisseur par côté' }).click();
  const bot = st.getByLabel('Contour bas'); await bot.fill('4'); await bot.press('Enter');
  // two shadows: an outer, an inner one
  const fx = style(page).locator('section[aria-label="Effets"]');
  await fx.getByRole('button', { name: 'Effets', exact: true }).click();
  await fx.getByRole('button', { name: 'Ajouter une ombre' }).click();
  await fx.getByRole('button', { name: 'Ajouter une ombre' }).click();
  await fx.getByRole('group', { name: 'Type de l’ombre 2' }).getByRole('button', { name: 'Intérieure' }).click();
  await until(async () => /inset/.test(await base.locator('section').first().evaluate((el) => getComputedStyle(el).boxShadow)), 'the inner shadow');
  assert.equal(await base.locator('section').first().evaluate((el) => getComputedStyle(el).borderBottomWidth), '4px');
  let doc = await lastDoc(page, w);
  const heroN = Object.values(doc.nodes).find((n) => n.name === 'Bannière');
  const f0 = heroN.style.base.fills;
  assert.equal(f0.length, 2); assert.equal(f0[0].kind, 'linear'); assert.equal(f0[1].kind, 'solid', 'the new fill moved under the gradient'); assert.equal(f0[0].angle, 135);
  assert.equal(f0[0].stops.length, 3); assert.ok(f0[0].stops.some((s) => s.c === '#E8467C'));
  assert.ok(f0[0].stops.some((s) => s.p >= 65 && s.p <= 75), 'the stop dragged');
  assert.equal(heroN.style.base.fill, undefined, 'the old colour gave way to the fills');
  assert.deepEqual(heroN.style.base.stroke.sides, [1, 1, 4, 1]);
  assert.equal(heroN.style.base.shadows.length, 2); assert.equal(heroN.style.base.shadows[1].inset, true);
  // rich text in place: a part in bold, then a list
  const para = base.getByText('Racontez votre histoire en quelques lignes.');
  await para.dblclick();
  await until(async () => base.locator('[contenteditable]').count().then((n) => n === 1), 'writing');
  await page.keyboard.press('End'); await page.keyboard.press('ArrowLeft');
  await page.keyboard.down('Shift'); for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowLeft'); await page.keyboard.up('Shift');
  const tb = page.getByRole('toolbar', { name: 'Actions rapides' });
  await tb.getByRole('button', { name: 'Gras' }).click();
  await until(async () => (await base.locator('[contenteditable] b, [contenteditable] strong').count()) === 1, 'bold');
  await tb.getByRole('button', { name: 'Terminer' }).click();
  await until(async () => (await base.locator('[contenteditable]').count()) === 0, 'done writing');
  doc = await lastDoc(page, w);
  const t = Object.values(doc.nodes).find((n) => n.text === 'Racontez votre histoire en quelques lignes.');
  assert.deepEqual(t.rich, [{ k: 'p', s: [{ t: 'Racontez votre histoire en quelques ' }, { t: 'lignes', b: true }, { t: '.' }] }]);
  await base.locator('p.rt strong').waitFor();
  // Lien: an e-mail, in a new tab
  await pick4(page, base.getByRole('heading', { name: 'À propos' }), 2);
  const lien = style(page).locator('section[aria-label="Lien"]');
  await lien.getByRole('button', { name: 'Lien', exact: true }).click();
  await lien.getByRole('button', { name: /^Type de lien : / }).click();
  await page.getByRole('option', { name: 'Un e-mail' }).click();
  const em = lien.getByLabel('Adresse e-mail du lien'); await em.fill('bonjour@awa.com'); await em.press('Enter');
  await lien.getByRole('switch', { name: 'Nouvel onglet' }).click();
  doc = await lastDoc(page, w);
  const h2 = Object.values(doc.nodes).find((n) => n.text === 'À propos');
  assert.equal(h2.href, 'mailto:bonjour@awa.com'); assert.equal(h2.newTab, true);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('overlays: « Contact » opens the « À propos » section as a panel (slide, dim); in the published page it opens, Échap closes it, a click outside too', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const base = frame(page, 'base');
  await pick4(page, base.locator('header').getByText('Contact'), 2);
  await style(page).getByText('Contact', { exact: true }).first().waitFor();
  const ov = style(page).locator('section[aria-label="Superpositions"]');
  await ov.getByRole('button', { name: 'Superpositions', exact: true }).click();
  await ov.getByRole('button', { name: /^Superposition à ouvrir :/ }).click();
  await page.getByRole('option', { name: 'Section', exact: true }).click();
  await ov.getByRole('group', { name: 'Type de superposition' }).getByRole('button', { name: 'Panneau' }).click();
  await ov.getByRole('group', { name: 'Animation de la superposition' }).getByRole('button', { name: 'Glissé' }).click();
  await until(async () => (await base.locator('[data-ov-target]').count()) === 1, 'the overlay marked in the canvas');
  await ov.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${C5}c5-05a-superposition-panneau.png` });
  // the link the header had: a page section, gone (an overlay instead)
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  await page.getByRole('dialog', { name: 'Publier' }).getByRole('button', { name: 'Publier maintenant' }).click();
  await page.getByText('Site publié.').waitFor();
  const html = w.calls.find((c) => c.path === '/rest/v1/rpc/studio_publish').body.p_pages['/'];
  assert.match(html, /popover="auto" role="dialog"/);
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await c.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  const p = await c.newPage();
  await p.setContent(html, { waitUntil: 'load' });
  const panelEl = p.locator('section[popover]');
  const open = () => panelEl.evaluate((el) => el.matches(':popover-open'));
  assert.equal(await open(), false); assert.equal(await panelEl.isVisible(), false, 'hidden until opened');
  await p.getByText('Contact', { exact: true }).click();
  await until(open, 'opened by a click');
  await panelEl.getByText('Racontez votre histoire en quelques lignes.').waitFor();
  await p.waitForTimeout(600);                          // its way in (a slide) is over
  const box = await panelEl.boundingBox();
  const vw = await p.evaluate(() => document.documentElement.clientWidth);
  assert.ok(Math.abs(box.x + box.width - vw) <= 1, `a panel on the right (${JSON.stringify(box)}, ${vw})`);
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${C5}c5-05b-superposition-ouverte.png` });
  await p.keyboard.press('Escape');
  await until(async () => !(await open()), 'Échap closes it');
  await p.getByText('Contact', { exact: true }).focus();
  await p.keyboard.press('Enter');
  await until(open, 'the keyboard opens it too');
  await p.mouse.click(40, 400);
  await until(async () => !(await open()), 'a click outside closes it');
  await c.close();
  assert.deepEqual(errors, []); await ctx.close();
});

await test('accessibility warnings live (low contrast, an image without its words); a picture dropped from the computer (its upload, an image where dropped), « Médias » (used, dragged onto the canvas, deleted with its warning)', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const base = frame(page, 'base');
  const para = base.getByText('Racontez votre histoire en quelques lignes.');
  await pick4(page, para, 2);
  await style(page).getByText('Texte', { exact: true }).first().waitFor();
  await style(page).getByRole('button', { name: /^Couleur du texte : / }).click();
  const code = page.getByLabel('Couleur du texte : code'); await code.fill('C8C8C8'); await code.press('Enter');
  await page.keyboard.press('Escape');
  const a11y = style(page).locator('section[aria-label="Accessibilité"]');
  await a11y.getByRole('button', { name: 'Accessibilité', exact: true }).click();
  await a11y.getByText(/^Contraste faible : 1,7:1/).waitFor();
  // a picture from the computer, dropped on the hero: sent to her folder, an image there
  const before = await base.locator('img').count();
  await dropPicture(base.locator('section').first());
  await until(async () => (await base.locator('img').count()) === before + 1, 'the dropped picture', 8000);
  const up = w.calls.filter((x) => x.path.startsWith('/storage/v1/object/store-media/'));
  assert.equal(up.length, 1);
  assert.match(up[0].path, new RegExp(`^/storage/v1/object/store-media/${USER.id}/[0-9a-f]{20}-48\\.webp$`));
  assert.equal(up[0].method, 'POST');
  assert.match(up[0].type, /^(image\/webp|multipart\/form-data)/);
  const src = await base.locator('img').last().getAttribute('src');
  assert.match(src, /^https:\/\/aezchxfvzfoqlvzchqyk\.supabase\.co\/storage\/v1\/object\/public\/store-media\//);
  await style(page).getByText('Image', { exact: true }).first().waitFor();
  const a11y2 = style(page).locator('section[aria-label="Accessibilité"]');
  await a11y2.getByText('Image sans texte alternatif.').waitFor();
  await a11y2.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${C5}c5-06-accessibilite.png` });
  await a11y2.getByLabel('Texte alternatif').fill('Un pot de karité'); await a11y2.getByLabel('Texte alternatif').press('Enter');
  await a11y2.getByText('Rien à signaler.').waitFor();
  // « Médias »: the picture, its weight, where used; dragged onto the footer (the canvas makes an image there)
  await left4(page).getByRole('tab', { name: 'Ressources' }).click();
  const media = left4(page).locator('section[aria-label="Médias"]');
  await media.getByText('karite.png').waitFor();
  await media.getByText(/utilisé 1 fois/).waitFor();
  await base.locator('footer').evaluate((el, u) => {
    const dt = new DataTransfer(); dt.setData('application/x-jehre-media', u);
    const b = el.getBoundingClientRect(), at = { clientX: b.left + 300, clientY: b.top + 20, bubbles: true, cancelable: true, dataTransfer: dt };
    el.dispatchEvent(new DragEvent('dragover', at)); el.dispatchEvent(new DragEvent('drop', at));
  }, src);
  await until(async () => (await base.locator('footer img').count()) === 1, 'the media placed in the footer');
  await media.getByText(/utilisé 2 fois/).waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${C5}c5-07-medias.png` });
  // deleted: « utilisé ailleurs » first
  await media.getByRole('button', { name: 'Menu du média karite.png' }).click();
  await page.getByRole('menuitem', { name: 'Supprimer' }).click();
  const ask = media.getByRole('alertdialog', { name: 'Utilisé ailleurs' });
  await ask.getByText('Utilisé ailleurs (2 fois). Il disparaîtra de ces endroits.').waitFor();
  await ask.getByRole('button', { name: 'Supprimer' }).click();
  await media.getByText('Glissez des images, des vidéos ou des PDF ici.').waitFor();
  const doc = await lastDoc(page, w);
  assert.equal(doc.media, undefined);
  assert.equal(Object.values(doc.nodes).filter((n) => n.type === 'image' && n.src === src).length, 0);
  assert.deepEqual(errors, []); await ctx.close();
});

/* ------------------------------------------------------------------ chantier 6: insert complete */
const C6 = process.env.SHOTS_C6 ?? SHOTS;
mkdirSync(C6, { recursive: true });
const STORE_DATA = { slug: 'awa-beaute', fiche: FICHE, promos: [{ code: 'BIENVENUE10', kind: 'percent', value: 10, endsAt: null }], serviceCats: ['Cils', 'Ongles'] };
/** a site with the interactive blocks, made as « Insérer » makes them (a form with WhatsApp, tabs, an accordion, a carousel, a counter) */
function widgetDoc() {
  let doc = D.startDoc('Awa Beauté');
  const sec = Object.values(doc.nodes).find((n) => n.name === 'Section');
  const put = (id) => { const made = B.build(id, doc.nodes, STORE_DATA); doc = D.insertNodes(doc, sec.id, made); return made[0]; };
  const form = put('form');
  doc = D.updateNode(doc, form.id, { widget: { ...doc.nodes[form.id].widget, wa: true, waText: 'Bonjour Awa !' } });
  const tabs = put('tabs'), acc = put('accordion'), car = put('carousel'), cnt = put('counter');
  doc = D.updateNode(doc, car.id, { widget: { ...doc.nodes[car.id].widget, auto: 2 } });
  doc = D.setStyle(doc, [car.id], 'base', { maxW: 720 });
  return { doc, ids: { form: form.id, tabs: tabs.id, acc: acc.id, car: car.id, cnt: cnt.id } };
}
const rpcCalls = (w, fn) => w.calls.filter((c) => c.path === `/rest/v1/rpc/${fn}`);

await test('« Insérer »: the sections (drawn small), the interactive blocks; a section after the selected one; a form and its settings (a field added, « Envoyé », WhatsApp)', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  await insertTab(page).click();
  for (const h of ['Éléments', 'Interactifs', 'Médias', 'Sections', 'Jehre']) await panel(page).getByRole('heading', { name: h }).waitFor();
  for (const t of ['Formulaire', 'Onglets', 'Accordéon', 'Carrousel', 'Compteur', 'Réseaux sociaux', 'Espace', 'Calendly', 'Intégration', 'Héros centré', 'Produits en vedette', 'Nos prestations', 'Témoignages', 'FAQ', 'Galerie', 'Contact', 'Newsletter', 'Pied de page', 'Bandeau promo', 'À propos', 'Chiffres'])
    await panel(page).getByRole('button', { name: t, exact: true }).first().waitFor();
  await panel(page).locator('section[aria-label="Sections"]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${C6}c6-01-inserer-sections.png` });
  // « FAQ »: after the selected section (the hero), on the page
  const base = frame(page, 'base');
  await base.getByRole('heading', { name: 'Awa Beauté', level: 1 }).click();
  await panel(page).getByRole('button', { name: 'FAQ', exact: true }).click();
  await base.getByText('Questions fréquentes').waitFor();
  await base.getByText('Comment passer commande ?').waitFor();
  assert.equal(await base.getByText('Choisissez vos articles, ajoutez-les au panier, puis payez en quelques secondes.').isVisible(), true, 'the first answer is open');
  assert.equal(await base.getByText('Indiquez ici vos délais et les villes livrées.').isVisible(), false, 'the others closed');
  // a question selected: the canvas opens it
  await bringTo(page, 0, (await rectIn(page, '[data-wa]')).y - 120);
  await pick4(page, base.getByText('Quels sont les délais de livraison ?'), 4);
  await until(() => base.getByText('Indiquez ici vos délais et les villes livrées.').isVisible(), 'the selected question opens in the canvas');
  let saved = await savedDoc(w, 1);
  const root = saved.nodes[saved.pages[0].root];
  const faq = Object.values(saved.nodes).find((n) => n.tag === 'section' && n.name === 'FAQ');
  assert.equal(root.children.indexOf(faq.id), root.children.indexOf(Object.values(saved.nodes).find((n) => n.name === 'Bannière').id) + 1, 'just after the hero');
  // a form, into « À propos » (the canvas seen whole again: nothing under the panels)
  await fitAll(page); await page.waitForTimeout(300);
  await base.getByRole('heading', { name: 'À propos' }).click();
  await panel(page).getByRole('button', { name: 'Formulaire', exact: true }).click();
  await base.locator('[data-wf] label', { hasText: 'E-mail' }).waitFor();
  const insp = style(page);
  await insp.locator('b').getByText('Formulaire', { exact: true }).waitFor();
  const champs = insp.locator('section[aria-label="Champs"]');
  for (const f of ['Nom *', 'E-mail *', 'Téléphone', 'Message *']) await champs.getByRole('button', { name: new RegExp(`^${f.replace('*', '\\*')}`) }).waitFor();
  await champs.getByRole('button', { name: 'Ajouter un champ' }).click();
  await page.getByRole('menu', { name: 'Ajouter un champ' }).getByRole('menuitem', { name: 'Liste' }).click();
  await champs.getByLabel('Libellé du champ').waitFor();
  await champs.getByRole('switch', { name: 'Champ obligatoire' }).click();
  await base.locator('[data-wf] select').waitFor();
  await base.locator('[data-wf] label', { hasText: 'Sujet' }).getByText('*').waitFor();
  await insp.getByRole('switch', { name: 'Ouvrir WhatsApp' }).click();
  await insp.getByText('Vers +2250707070707, avec les réponses.').waitFor();
  await insp.getByRole('group', { name: 'Aperçu du formulaire' }).getByRole('button', { name: 'Envoyé' }).click();
  await base.getByText('Merci ! Votre message est bien arrivé.').waitFor();
  assert.equal(await base.locator('[data-wf] [data-fields]').isVisible(), false, '« Envoyé »: the fields give way to the message');
  await insp.getByRole('group', { name: 'Aperçu du formulaire' }).getByRole('button', { name: 'Champs' }).click();
  await base.locator('[data-wf] [data-fields]').waitFor();
  await bringTo(page, (await rectIn(page, '[data-wf]')).x - 420, (await rectIn(page, '[data-wf]')).y - 160);
  await insp.locator('section[aria-label="Champs"]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${C6}c6-02-formulaire-reglages.png` });
  // saved as data: its fields, its sending
  await until(async () => { const d = saves(w).at(-1)?.body.p_doc; return d && Object.values(d.nodes).some((n) => n.widget?.kind === 'form' && n.widget.wa && n.widget.fields.length === 5); }, 'the form saved', 6000);
  const f = Object.values(saves(w).at(-1).body.p_doc.nodes).find((n) => n.widget?.kind === 'form').widget;
  assert.deepEqual(f.fields.map((x) => [x.kind, !!x.required]), [['text', true], ['email', true], ['tel', false], ['textarea', true], ['select', true]]);
  assert.equal(f.mail, true);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('the published page: tabs (click, ← → Début), the accordion (one open, Entrée), the carousel (arrows, dots, ← →, autoplay), the counter; the form checked, sent (its call), WhatsApp opened, the honeypot', async () => {
  const { doc, ids } = widgetDoc();
  const w = world();
  w.sites[SITE].doc = doc;
  const { page, ctx, errors } = await openEditor(w);
  // the form's address (simulated, world): what the page sends is kept in w.sent
  w.sent = [];
  const sent = w.sent;
  await ctx.route('https://wa.me/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>WhatsApp</p>' }));
  const [pop] = await Promise.all([ctx.waitForEvent('page'), previewTab(page)]);
  await pop.waitForLoadState();
  await pop.setViewportSize({ width: 1440, height: 900 });
  const pv = pop.frameLocator('iframe[title="Aperçu"]');
  // tabs
  const tabs = pv.getByRole('tab');
  await tabs.first().waitFor();
  assert.equal(await tabs.count(), 3);
  assert.equal(await pv.getByText('Le contenu du deuxième onglet.').isVisible(), false, 'one panel at a time');
  await tabs.nth(1).click();
  await pv.getByText('Le contenu du deuxième onglet.').waitFor();
  assert.equal(await pv.getByText('Le contenu du premier onglet.').isVisible(), false);
  assert.equal(await tabs.nth(1).getAttribute('aria-selected'), 'true');
  await pop.keyboard.press('ArrowRight');
  await until(async () => (await tabs.nth(2).getAttribute('aria-selected')) === 'true', '→: the next tab');
  assert.equal(await tabs.nth(2).evaluate((el) => el === document.activeElement), true, 'the focus follows');
  await pv.getByText('Le contenu du troisième onglet.').waitFor();
  await pop.keyboard.press('Home');
  await until(async () => (await tabs.nth(0).getAttribute('aria-selected')) === 'true', 'Début: the first tab');
  // the accordion: native, one open at a time, by the keyboard too
  const q = (t) => pv.locator('summary', { hasText: t });
  await q('Quels sont les délais de livraison ?').click();
  await pv.getByText('Indiquez ici vos délais et les villes livrées.').waitFor();
  await until(async () => !(await pv.getByText('Choisissez vos articles, ajoutez-les au panier, puis payez en quelques secondes.').isVisible()), 'the first one closes');
  await q('Quels moyens de paiement acceptez-vous ?').focus();
  await pop.keyboard.press('Enter');
  await pv.getByText('Indiquez ici les moyens de paiement acceptés.').waitFor();
  // the carousel: arrows, dots, the keyboard; it moves by itself (2 s) unless hovered
  const car = pv.locator('[data-wc]');
  const track = car.locator('[data-track]');
  const dots = car.locator('[data-dots] button');
  assert.equal(await dots.count(), 4, 'one dot per slide');
  await car.scrollIntoViewIfNeeded();
  await car.hover();
  await car.getByRole('button', { name: 'Suivant' }).click();
  await until(async () => (await dots.nth(1).getAttribute('aria-current')) === 'true', 'Suivant: the second slide');
  await dots.nth(3).click();
  await until(async () => (await dots.nth(3).getAttribute('aria-current')) === 'true', 'a dot: its slide');
  await track.focus();
  await pop.keyboard.press('ArrowLeft');
  await until(async () => (await dots.nth(2).getAttribute('aria-current')) === 'true', '←: the slide before');
  await car.getByRole('button', { name: 'Précédent' }).click();
  await until(async () => (await dots.nth(1).getAttribute('aria-current')) === 'true', 'Précédent');
  await pop.mouse.move(5, 5);
  await track.evaluate(() => document.activeElement?.blur());
  await until(async () => (await dots.nth(2).getAttribute('aria-current')) === 'true', 'autoplay: on by itself, 2 s later', 5000);
  // the counter counts up to its number
  const cnt = pv.locator('[data-count]');
  await cnt.scrollIntoViewIfNeeded();
  await until(async () => (await cnt.innerText()) === '100+', 'the counter ends on its number', 4000);
  await tabs.first().scrollIntoViewIfNeeded();
  await pop.waitForTimeout(500);
  await pop.screenshot({ path: `${C6}c6-04a-apercu-onglets-accordeon.png` });
  await car.scrollIntoViewIfNeeded();
  await pop.mouse.wheel(0, -120);
  await pop.waitForTimeout(400);
  await pop.screenshot({ path: `${C6}c6-04b-apercu-carrousel.png` });
  // the form: checked first (nothing sent), then sent
  const form = pv.locator('form[data-wf]');
  await form.scrollIntoViewIfNeeded();
  await form.getByRole('button', { name: 'Envoyer' }).click();
  await form.getByText('À remplir.').first().waitFor();
  assert.equal(await form.getByLabel(/^Nom/).evaluate((el) => el === document.activeElement), true, 'the first field to fill gets the focus');
  assert.equal(await form.getByLabel(/^Nom/).getAttribute('aria-invalid'), 'true');
  await form.getByLabel(/^E-mail/).fill('pas-une-adresse');
  await form.getByRole('button', { name: 'Envoyer' }).click();
  await form.getByText('E-mail invalide.').waitFor();
  await pop.waitForTimeout(400);
  await pop.screenshot({ path: `${C6}c6-04c-apercu-formulaire-erreurs.png` });
  assert.equal(sent.length, 0, 'nothing sent while a field is wrong');
  await form.getByLabel(/^Nom/).fill('Fatou');
  await form.getByLabel(/^E-mail/).fill('fatou@exemple.com');
  await form.getByLabel(/^Message/).fill('Bonjour, avez-vous du karité ?');
  const [wa] = await Promise.all([ctx.waitForEvent('page'), form.getByRole('button', { name: 'Envoyer' }).click()]);
  await form.getByText('Merci ! Votre message est bien arrivé.').waitFor();
  assert.equal(await form.locator('[data-fields]').isVisible(), false);
  assert.equal(sent.length, 1);
  assert.deepEqual(Object.keys(sent[0].body).sort(), ['p_data', 'p_files', 'p_form', 'p_hp', 'p_name', 'p_page', 'p_site']);
  assert.equal(sent[0].body.p_site, SITE); assert.equal(sent[0].body.p_form, ids.form); assert.equal(sent[0].body.p_name, 'Contact'); assert.equal(sent[0].body.p_page, '/');
  assert.deepEqual(sent[0].body.p_data, { Nom: 'Fatou', 'E-mail': 'fatou@exemple.com', Message: 'Bonjour, avez-vous du karité ?' });
  assert.deepEqual(sent[0].body.p_files, []); assert.equal(sent[0].body.p_hp, '');
  assert.match(sent[0].headers.apikey, /^sb_publishable_/);
  await wa.waitForLoadState();
  assert.equal(wa.url(), 'https://wa.me/2250707070707?text=' + encodeURIComponent('Bonjour Awa !\nNom : Fatou\nE-mail : fatou@exemple.com\nMessage : Bonjour, avez-vous du karité ?'));
  await wa.close();
  assert.equal(w.calls.filter((c) => c.path.startsWith('/functions/v1/studio-forms')).length, 1, 'the e-mail to the store asked once (« Recevoir par e-mail » is on)');
  await pop.close();
  // the honeypot: a robot fills it; the page says « Merci » and sends nothing
  const html = R.renderPage(doc, { title: 'Awa', data: { ...STORE_DATA, fiche: { ...FICHE, store: { ...FICHE.store, whatsapp: '' } } }, site: SITE });
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await c.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  const bot = [];
  await c.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', (r) => { bot.push(r.request().url()); return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true}' }); });
  await c.route('https://img.exemple.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: productSvg(new URL(route.request().url()).pathname) }));
  const p = await c.newPage();
  await p.setContent(html, { waitUntil: 'load' });
  await p.getByLabel(/^Nom/).fill('Robot'); await p.getByLabel(/^E-mail/).fill('robot@spam.com'); await p.getByLabel(/^Message/).fill('Achetez');
  await p.locator('.wf-hp').evaluate((el) => { el.value = 'http://spam.example'; });
  await p.getByRole('button', { name: 'Envoyer' }).click();
  await p.getByText('Merci ! Votre message est bien arrivé.').waitFor();
  await p.waitForTimeout(300);
  assert.equal(bot.filter((u) => u.includes('studio_form_submit')).length, 0, 'the honeypot: nothing sent');
  await c.close();
  // with reduced motion: the carousel never moves by itself, the counter shows its number at once
  const r = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  await r.route('https://fonts.googleapis.com/**', (x) => x.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await r.route('https://img.exemple.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: productSvg(new URL(route.request().url()).pathname) }));
  const rp = await r.newPage();
  await rp.setContent(html, { waitUntil: 'load' });
  await rp.locator('[data-wc]').scrollIntoViewIfNeeded();
  await rp.mouse.move(2, 2);
  await rp.waitForTimeout(2600);
  assert.equal(await rp.locator('[data-track]').evaluate((el) => el.scrollLeft), 0, 'no autoplay with reduced motion');
  assert.equal(await rp.locator('[data-count]').innerText(), '100+');
  await r.close();
  assert.deepEqual(errors, []); await ctx.close();
});

await test('« Entrées »: what the forms received (newest first), one opened, deleted, exported; a phone view of the published form', async () => {
  const w = world();
  const { doc } = widgetDoc();
  w.sites[SITE].doc = doc;
  const fid = Object.values(doc.nodes).find((n) => n.widget?.kind === 'form').id;
  w.entries = [
    { id: 'e2', form: fid, name: 'Contact', page: '/', data: { Nom: 'Fatou', 'E-mail': 'fatou@exemple.com', Message: 'Bonjour, avez-vous du karité ?' }, files: [], createdAt: ago(1) },
    { id: 'e1', form: 'news01', name: 'Newsletter', page: '/', data: { 'E-mail': 'aicha@exemple.com' }, files: [], createdAt: ago(30) },
  ];
  const { page, ctx, errors } = await openEditor(w);
  await page.getByRole('button', { name: 'Entrées' }).click();
  const sheet = page.getByRole('dialog', { name: 'Entrées' });
  const list = sheet.getByRole('list', { name: 'Entrées' });
  await list.getByText('Fatou').waitFor();
  assert.equal(rpcCalls(w, 'studio_form_entries').at(-1).body.p_site, SITE);
  assert.equal(await list.getByRole('listitem').count(), 2);
  assert.match(await list.getByRole('listitem').first().innerText(), /Fatou[\s\S]*Contact · Accueil/);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${C6}c6-03a-entrees.png` });
  // the forms, one by one
  await pick(sheet, 'Formulaire', 'Newsletter');
  await until(async () => (await list.getByRole('listitem').count()) === 1, 'one form');
  await pick(sheet, 'Formulaire', 'Tous les formulaires');
  // exported
  const [dl] = await Promise.all([page.waitForEvent('download'), sheet.getByRole('button', { name: 'Exporter' }).click()]);
  const csv = readFileSync(await dl.path(), 'utf8');
  assert.match(dl.suggestedFilename(), /^entrees-\d{4}-\d{2}-\d{2}\.csv$/);
  assert.match(csv, /^﻿Date;Formulaire;Page;Nom;E-mail;Message;Fichiers\r\n/);
  assert.match(csv, /;Contact;\/;Fatou;fatou@exemple\.com;Bonjour, avez-vous du karité \?;/);
  // opened, then deleted
  await list.getByText('Fatou').click();
  await sheet.getByText('Bonjour, avez-vous du karité ?').waitFor();
  await sheet.getByText('fatou@exemple.com').waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${C6}c6-03b-entree-ouverte.png` });
  await sheet.getByRole('button', { name: 'Supprimer' }).click();
  await sheet.getByRole('button', { name: 'Confirmer' }).click();
  await sheet.getByText('Entrée supprimée.').waitFor();
  assert.deepEqual(rpcCalls(w, 'studio_form_entries_delete').at(-1).body.p_ids, ['e2']);
  assert.equal(await list.getByRole('listitem').count(), 1);
  // from the form's own settings too
  await sheet.getByRole('button', { name: 'Fermer' }).first().click();
  await pick4(page, frame(page, 'base').locator('[data-wf] [data-fields]'), 2);
  await style(page).getByRole('button', { name: 'Voir les entrées' }).click();
  await page.getByRole('dialog', { name: 'Entrées' }).getByText('aicha@exemple.com').waitFor();
  await page.keyboard.press('Escape');
  // the published form on a phone
  const html = R.renderPage(doc, { title: 'Awa', data: STORE_DATA, site: SITE });
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await c.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await c.route('https://img.exemple.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: productSvg(new URL(route.request().url()).pathname) }));
  const p = await c.newPage();
  await p.setContent(html, { waitUntil: 'load' });
  await p.locator('form[data-wf]').scrollIntoViewIfNeeded();
  const fw = await p.locator('form[data-wf] input[type="email"]').boundingBox();
  assert.ok(fw.x >= 16 && fw.x + fw.width <= 390 - 16, `the fields fit the phone (${JSON.stringify(fw)})`);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= 390), true, 'no sideways scroll');
  assert.equal(await p.locator('form[data-wf] input[type="email"]').evaluate((el) => parseFloat(getComputedStyle(el).fontSize) >= 16), true, '16 px: no zoom on a phone');
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${C6}c6-06a-telephone-formulaire.png` });
  // a swipe on the carousel
  const track = p.locator('[data-track]');
  await track.scrollIntoViewIfNeeded();
  await track.evaluate((el) => el.scrollTo({ left: el.clientWidth, behavior: 'instant' }));
  await until(async () => (await p.locator('[data-dots] button').nth(1).getAttribute('aria-current')) === 'true', 'a swipe: the dots follow');
  await p.screenshot({ path: `${C6}c6-06b-telephone-carrousel.png` });
  await c.close();
  assert.deepEqual(errors, []); await ctx.close();
});

await test('« Boutique · 3 pages » (Insérer › Pages toutes faites): three pages bound to her store (her products, her code, her services, her networks), a header and a footer on each; its links lead to its pages', async () => {
  const w = world();
  w.sites[SITE].doc = D.blankDoc();
  const { page, ctx, errors } = await openEditor(w);
  await insertTab(page).click();
  const ready = panel(page).getByRole('region', { name: 'Pages toutes faites' });
  await ready.getByRole('button', { name: 'Boutique · 3 pages' }).waitFor();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${C6}c6-05a-exemple-de-site.png` });
  await ready.getByRole('button', { name: 'Boutique · 3 pages' }).click();
  const doc = await savedDoc(w, 1);
  assert.equal(doc.version, 8);
  assert.deepEqual(doc.pages.map((p) => p.title), ['Accueil', 'Boutique', 'Contact']);
  const all = Object.values(doc.nodes);
  assert.ok(all.some((n) => n.block?.kind === 'promo' && n.block.promo === 'BIENVENUE10'), 'her code');
  assert.ok(all.some((n) => n.block?.kind === 'services') && all.some((n) => n.block?.kind === 'booking'), 'her services');
  assert.ok(all.some((n) => n.widget?.kind === 'links' && n.widget.links.some((l) => l.kind === 'instagram' && l.url === 'awa.beaute')), 'her networks');
  assert.ok(all.some((n) => n.src === 'https://img.exemple.com/karite.svg'), 'her photos');
  const base = frame(page, 'base');
  await base.locator('[data-jeere-product="p1"]').first().waitFor();
  await base.getByText('Questions fréquentes').waitFor();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${C6}c6-05b-exemple-accueil.png` });
  await page.getByRole('tab', { name: 'Pages' }).click();
  await panel(page).getByRole('button', { name: /^Contact/ }).first().click();
  await base.getByText('Nous contacter').waitFor();
  await base.locator('[data-wf]').waitFor();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${C6}c6-05c-exemple-contact.png` });
  // its links: Boutique, then Contact, in the preview
  const [pop] = await Promise.all([ctx.waitForEvent('page'), previewTab(page)]);
  await pop.waitForLoadState();
  await pop.setViewportSize({ width: 390, height: 844 });
  const pv = pop.frameLocator('iframe[title="Aperçu"]');
  await pv.locator('form[data-wf]').first().waitFor();
  await pv.locator('header a[href="/boutique/"]').click();
  await until(async () => /Boutique/.test(await pop.title()), 'Boutique opens', 8000);
  await pv.getByRole('heading', { name: 'La boutique', level: 1 }).waitFor();
  await pv.locator('[data-jeere-product="p4"]').waitFor();
  await pop.waitForTimeout(500);
  await pop.screenshot({ path: `${C6}c6-06c-telephone-boutique.png` });
  await pop.close();
  assert.deepEqual(errors, []); await ctx.close();
});

/* ------------------------------------------------------------------ chantier 7: the CMS */
const C7 = process.env.SHOTS_C7 ?? SHOTS;
mkdirSync(C7, { recursive: true });
const cmsTab = (page) => page.getByRole('tab', { name: 'CMS' });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAYAAAC09K7GAAAAFklEQVR42mN89+7dfwYGBgYmBhgAACjOBP9wGAo1AAAAAElFTkSuQmCC', 'base64');
/** her site with a collection « Journal » (a choice, a price, a date), three published items and a draft */
function cmsSeed(n = 0) {
  let doc = D.startDoc('Awa Beauté');
  let r = CM.addCollection(doc, 'Journal'); doc = r.doc; const j = r.id;
  const add = (kind, name) => { const x = CM.addField(doc, j, kind, name); doc = x.doc; return x.id; };
  const rub = add('choice', 'Rubrique'), prix = add('number', 'Prix'), date = add('date', 'Date');
  doc = CM.updateField(doc, j, rub, { options: ['Soins', 'Cheveux', 'Conseils'] });
  doc = CM.updateField(doc, j, prix, { money: true });
  const list = n ? Array.from({ length: n }, (_, i) => [`Recette ${i + 1}`, 'Soins', 1000 + i, '2026-11-01', `Résumé ${i + 1}`, false])
    : [['Le karité, mode d’emploi', 'Soins', 1500, '2026-11-02', 'Nourrir la peau et les cheveux, sans rien ajouter.', false],
      ['Cheveux crépus : la routine', 'Cheveux', 3000, '2026-11-20', 'Laver, hydrater, sceller : trois gestes simples.', false],
      ['Savon noir, vrai ou faux', 'Soins', 500, '2026-10-05', 'Comment reconnaître un vrai savon noir.', false],
      ['Brouillon caché', 'Soins', 9000, '2026-12-01', 'Pas encore prêt.', true]];
  const imgs = ['karite.svg', 'savon.svg', 'coco.svg', 'baume.svg'];
  for (const [i, [title, r1, p, d, res, draft]] of list.entries()) {
    const x = CM.addItem(doc, j, { title }); doc = x.doc;
    doc = CM.updateItem(doc, j, x.id, { draft, values: { [rub]: r1, [prix]: p, [date]: d, resume: res, image: `https://img.exemple.com/${imgs[i % 4]}`, contenu: [{ k: 'p', s: [{ t: res }, { t: ' Un texte plus long.', b: true }] }] } });
  }
  return { doc, j, rub, prix, date };
}

await test('CMS: a collection made in « CMS » (its name, its fields), its items in a full panel (the editor of an item, draft or published, a picture, rich text), the table (sort, search, filter), delete with « Annuler », duplicate, CSV out and in (columns mapped)', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  await cmsTab(page).click();
  await panel(page).getByText('Articles, recettes, réalisations…', { exact: false }).waitFor();
  await panel(page).getByRole('heading', { name: 'Jehre' }).waitFor();
  await panel(page).getByRole('button', { name: 'Nouvelle collection' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('heading', { name: 'Articles' }).waitFor();
  // its fields: renamed, a choice (its options), a number (a price)
  await sheet.getByRole('group', { name: 'Vue de la collection' }).getByRole('button', { name: 'Champs' }).click();
  await sheet.getByLabel('Nom de la collection').fill('Journal');
  await sheet.getByLabel('Nom de la collection').press('Enter');
  await sheet.getByRole('heading', { name: 'Journal' }).waitFor();
  for (const t of ['Choix', 'Nombre']) {
    await sheet.getByRole('button', { name: 'Ajouter un champ' }).click();
    await page.getByRole('menu', { name: 'Ajouter un champ' }).getByRole('menuitem', { name: t, exact: true }).click();
  }
  await sheet.getByLabel('Choix de Choix').fill('Soins, Cheveux, Conseils');
  await sheet.getByLabel('Choix de Choix').press('Enter');
  await sheet.getByLabel('Nom du champ Choix').fill('Rubrique'); await sheet.getByLabel('Nom du champ Choix').press('Enter');
  await sheet.getByLabel('Nom du champ Nombre').fill('Prix'); await sheet.getByLabel('Nom du champ Nombre').press('Enter');
  await sheet.getByRole('switch', { name: 'Prix : un prix' }).click();
  await sheet.getByRole('button', { name: 'Supprimer Titre' }).isDisabled();
  assert.equal(await sheet.getByRole('button', { name: 'Supprimer Titre' }).isDisabled(), true, 'the title stays');
  // two items, each in its full editor
  await sheet.getByRole('group', { name: 'Vue de la collection' }).getByRole('button', { name: 'Éléments' }).click();
  for (const [title, rub, prix, res] of [['Le karité, mode d’emploi', 'Soins', '1500', 'Nourrir la peau.'], ['Cheveux crépus : la routine', 'Cheveux', '3000', 'Trois gestes simples.']]) {
    await sheet.getByRole('button', { name: 'Nouvel élément' }).click();
    await sheet.getByRole('button', { name: 'Tous les éléments' }).waitFor();
    await sheet.getByLabel('Titre', { exact: true }).fill(title); await sheet.getByLabel('Titre', { exact: true }).press('Enter');
    await sheet.getByLabel('Résumé', { exact: true }).fill(res); await sheet.getByLabel('Résumé', { exact: true }).press('Enter');
    await sheet.getByRole('button', { name: /^Rubrique \(choix\)/ }).click();
    await page.getByRole('option', { name: rub }).click();
    await sheet.getByLabel('Prix (nombre)').fill(prix); await sheet.getByLabel('Prix (nombre)').press('Enter');
    await sheet.getByRole('heading', { name: title }).waitFor();
    if (rub === 'Soins') {
      await sheet.getByLabel('Image (image)').setInputFiles({ name: 'karite.png', mimeType: 'image/png', buffer: PNG });
      await until(async () => (await sheet.locator('img[src*="store-media"]').count()) === 1, 'her picture, sent');
      const rich = sheet.getByRole('textbox', { name: 'Contenu (texte riche)' });
      await rich.click(); await page.keyboard.type('Un beurre ');
      await page.keyboard.press('Control+b'); await page.keyboard.type('pur'); await page.keyboard.press('Control+b');
      await sheet.getByLabel('Adresse de l’élément').click();
      await sheet.getByRole('group', { name: 'État de l’élément' }).getByRole('button', { name: 'Publié' }).click();
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${C7}c7-02-element.png` });
    }
    await sheet.getByRole('button', { name: 'Tous les éléments' }).click();
  }
  const table = sheet.getByRole('table', { name: 'Éléments de Journal' });
  await table.waitFor();
  // (the first cell of a row: its title; a handle to reorder comes before it when the order is hers)
  const titles = async () => (await table.locator('tbody tr').evaluateAll((rs) => rs.map((r) => [...r.cells].find((c) => !c.querySelector('[aria-label^="Déplacer"]'))?.innerText ?? ''))).map((x) => x.trim());
  assert.deepEqual(await titles(), ['Le karité, mode d’emploi', 'Cheveux crépus : la routine']);
  await table.getByRole('row').nth(2).getByText('Brouillon').waitFor();
  // sorted by price (most first), searched, filtered
  await table.getByRole('button', { name: /^Prix/ }).click(); await table.getByRole('button', { name: /^Prix/ }).click();
  assert.equal(await table.locator('th[aria-sort="descending"]').innerText().then((t) => t.trim().startsWith('Prix')), true);
  assert.deepEqual(await titles(), ['Cheveux crépus : la routine', 'Le karité, mode d’emploi']);
  await table.getByRole('row').nth(1).getByText(/3\s000\sFCFA/).waitFor();
  await sheet.getByLabel('Rechercher dans la collection').fill('gestes');
  await until(async () => (await titles()).join() === 'Cheveux crépus : la routine', 'the search');
  await sheet.getByLabel('Rechercher dans la collection').fill('');
  await sheet.getByRole('button', { name: /^Filtre/ }).click();
  await page.getByRole('option', { name: 'Rubrique : Soins' }).click();
  await until(async () => (await titles()).join() === 'Le karité, mode d’emploi', 'the filter');
  await sheet.getByRole('button', { name: /^Filtre/ }).click();
  await page.getByRole('option', { name: 'Tous' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${C7}c7-01-cms-table.png` });
  // duplicate, then delete the copy (« Annuler » brings it back), then delete it for good
  await table.getByRole('button', { name: 'Actions : Le karité, mode d’emploi' }).click();
  await page.getByRole('menuitem', { name: 'Dupliquer' }).click();
  await table.getByText('Le karité, mode d’emploi (copie)').waitFor();
  await table.getByRole('button', { name: 'Actions : Le karité, mode d’emploi (copie)' }).click();
  await page.getByRole('menuitem', { name: 'Supprimer' }).click();
  await page.getByText('« Le karité, mode d’emploi (copie) » supprimé.').waitFor();
  await until(async () => (await table.getByText('Le karité, mode d’emploi (copie)').count()) === 0, 'deleted');
  await page.getByRole('button', { name: 'Annuler la suppression' }).evaluate((b) => b.click());
  await table.getByText('Le karité, mode d’emploi (copie)').waitFor();
  await table.getByRole('button', { name: 'Actions : Le karité, mode d’emploi (copie)' }).click();
  await page.getByRole('menuitem', { name: 'Supprimer' }).click();
  await until(async () => (await table.getByText('(copie)').count()) === 0, 'deleted again');
  // CSV out
  const [dl] = await Promise.all([page.waitForEvent('download'), sheet.getByRole('button', { name: 'Exporter' }).click()]);
  assert.equal(dl.suggestedFilename(), 'journal.csv');
  const csv = readFileSync(await dl.path(), 'utf8');
  assert.match(csv, /^﻿Adresse;Statut;Titre;Image;Résumé;Contenu;Rubrique;Prix\r\n/);
  assert.match(csv, /le-karite-mode-d-emploi;publié;Le karité, mode d’emploi;https:\/\/[^;]+;Nourrir la peau\.;Un beurre pur;Soins;1500/);
  // CSV in: her own sheet, its columns mapped (one left out), a new item and the price of another changed
  const own = 'Nom;Prix;Rubrique;Note\r\nSavon noir, vrai ou faux;500;Soins;à revoir\r\n';
  await sheet.getByLabel('Choisir un fichier CSV').setInputFiles({ name: 'mes-articles.csv', mimeType: 'text/csv', buffer: Buffer.from(own) });
  await sheet.getByText('1 ligne. Choisissez le champ de chaque colonne.').waitFor();
  assert.equal(await sheet.getByRole('button', { name: 'Champ de la colonne Prix : Prix' }).count(), 1, 'found by its name');
  assert.equal(await sheet.getByRole('button', { name: 'Champ de la colonne Note : Ignorer' }).count(), 1);
  await sheet.getByRole('button', { name: 'Champ de la colonne Nom : Ignorer' }).click();
  await page.getByRole('option', { name: 'Titre' }).click();
  await sheet.getByRole('button', { name: 'Importer 1 ligne' }).click();
  await sheet.getByText('1 élément ajouté.').waitFor();
  await table.getByText('Savon noir, vrai ou faux').waitFor();
  // saved as data of the site
  await until(async () => { const d = saves(w).at(-1)?.body.p_doc; return d?.cms?.[0]?.items.length === 3; }, 'the collection saved', 8000);
  const d = saves(w).at(-1).body.p_doc;
  assert.equal(d.version, 8);
  const c = d.cms[0];
  assert.equal(c.name, 'Journal'); assert.deepEqual(c.fields.map((f) => [f.name, f.kind]), [['Titre', 'text'], ['Image', 'image'], ['Résumé', 'text'], ['Contenu', 'rich'], ['Rubrique', 'choice'], ['Prix', 'number']]);
  const k = c.items.find((x) => x.slug === 'le-karite-mode-d-emploi');
  assert.equal(k.draft, undefined, 'published'); assert.match(k.values.image, /store-media/);
  assert.deepEqual(k.values.contenu, [{ k: 'p', s: [{ t: 'Un beurre ' }, { t: 'pur', b: true }] }]);
  assert.equal(c.items.find((x) => x.slug === 'cheveux-crepus-la-routine').draft, true);
  assert.equal(c.items.find((x) => x.slug === 'savon-noir-vrai-ou-faux').values[c.fields[5].id], 500);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('CMS: Jehre\'s collections — her products, services and active codes, read only, « Modifier dans le tableau de bord »', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  await cmsTab(page).click();
  await panel(page).getByRole('button', { name: /^Produits/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Produits' });
  const table = sheet.getByRole('table', { name: 'Éléments de Produits' });
  await table.getByText('Beurre de karité').waitFor();
  assert.deepEqual((await table.locator('tbody tr td:first-child').allInnerTexts()).map((x) => x.trim()), ['Beurre de karité', 'Savon noir', 'Huile de coco', 'Baume à lèvres']);
  await table.getByRole('row').nth(1).getByText(/7\s000\sFCFA/).waitFor();
  await table.getByRole('row').nth(3).getByText('Non').waitFor();      // « En stock »: her coconut oil is out
  const link = sheet.getByRole('link', { name: 'Modifier dans le tableau de bord' });
  assert.equal(await link.getAttribute('href'), '/admin/produits/'); assert.equal(await link.getAttribute('target'), '_blank');
  for (const b of ['Nouvel élément', 'Importer']) assert.equal(await sheet.getByRole('button', { name: b }).count(), 0, `no « ${b} »`);
  assert.equal(await table.getByRole('button', { name: /^Actions/ }).count(), 0, 'no item is changed here');
  await sheet.getByRole('button', { name: /^Filtre/ }).click();
  await page.getByRole('option', { name: 'Catégorie : Soins' }).click();
  await until(async () => (await table.locator('tbody tr').count()) === 3, 'her « Soins »');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${C7}c7-06-produits-jehre.png` });
  await sheet.getByRole('button', { name: 'Fermer' }).click();
  await sheet.waitFor({ state: 'detached' });
  await panel(page).getByRole('button', { name: /^Prestations/ }).click();
  await page.getByRole('dialog', { name: 'Prestations' }).getByText('Pose de cils').waitFor();
  await page.getByRole('dialog', { name: 'Prestations' }).getByText('1 h 30').waitFor();
  await page.getByRole('dialog', { name: 'Prestations' }).getByRole('button', { name: 'Fermer' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await panel(page).getByRole('button', { name: /^Codes promo/ }).click();
  await page.getByRole('dialog', { name: 'Codes promo' }).getByText('BIENVENUE10').waitFor();
  assert.equal(w.calls.filter((c) => c.method !== 'GET' && /\/rest\/v1\/(stores|store_promos)/.test(c.path)).length, 0, 'her store is only read');
  assert.deepEqual(errors, []); await ctx.close();
});

await test('CMS: a « Liste CMS » on the canvas (sorted, filtered, limited, its card bound: « relier à un champ »), a « Page de collection » (/journal/:slug, its SEO), seen in the preview (the next item), published with a page per published item and its sitemap', async () => {
  const w = world();
  const seed = cmsSeed();
  w.sites[SITE].doc = seed.doc;
  const { page, ctx, errors } = await openEditor(w);
  const base = frame(page, 'base');
  await base.getByRole('heading', { name: 'À propos' }).click();
  await insertTab(page).click();
  await panel(page).getByRole('heading', { name: 'CMS' }).waitFor();
  await panel(page).getByRole('button', { name: 'Liste CMS' }).click();
  await until(async () => (await base.locator('[data-cms-item]').count()) === 3, 'a card per published item (no draft)');
  const insp = style(page);
  await insp.getByRole('button', { name: 'Collection de la liste : Journal' }).waitFor();
  // sorted by price (most first), « Soins » only, two at most
  await insp.getByRole('button', { name: 'Trier par : Son ordre' }).click();
  await page.getByRole('option', { name: 'Prix' }).click();
  await insp.getByRole('group', { name: 'Sens du tri' }).getByRole('button', { name: 'Décroissant' }).click();
  await until(async () => (await base.locator('[data-cms-item] h3').allInnerTexts()).join('|') === 'Cheveux crépus : la routine|Le karité, mode d’emploi|Savon noir, vrai ou faux', 'sorted');
  await insp.getByRole('button', { name: 'Ajouter un filtre' }).click();
  await insp.getByRole('button', { name: 'Filtre 1 : champ : Titre' }).click();
  await page.getByRole('option', { name: 'Rubrique' }).click();
  await insp.getByRole('button', { name: /^Filtre 1 : valeur/ }).click();
  await page.getByRole('option', { name: 'Soins' }).click();
  await until(async () => (await base.locator('[data-cms-item] h3').allInnerTexts()).join('|') === 'Le karité, mode d’emploi|Savon noir, vrai ou faux', 'filtered');
  await insp.getByLabel('Nombre d’éléments').fill('1'); await insp.getByLabel('Nombre d’éléments').press('Enter');
  await until(async () => (await base.locator('[data-cms-item]').count()) === 1, 'limited');
  await insp.getByLabel('Nombre d’éléments').fill(''); await insp.getByLabel('Nombre d’éléments').press('Enter');
  await until(async () => (await base.locator('[data-cms-item]').count()) === 2, 'all of them again');
  await bringTo(page, -330, (await rectIn(page, '[data-cms]')).y - 160);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${C7}c7-04-liste-canvas.png` });
  // its card: a text bound to a field (« relier à un champ »), not written in place
  await pick4(page, base.locator('[data-cms-item] h3').first(), 2);
  const bind = insp.getByRole('button', { name: 'Relier le texte à un champ : Titre' });
  await bind.waitFor();
  await base.locator('[data-cms-item] h3').first().dblclick();
  assert.equal(await base.locator('[contenteditable="true"]').count(), 0, 'a bound text is not written on the page');
  await bind.click();
  await page.getByRole('listbox', { name: 'Relier le texte à un champ' }).getByRole('option', { name: 'Résumé' }).waitFor();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${C7}c7-03-relier-champ.png` });
  await page.getByRole('option', { name: 'Résumé' }).click();
  await until(async () => (await base.locator('[data-cms-item] h3').first().innerText()) === 'Nourrir la peau et les cheveux, sans rien ajouter.', 'bound to « Résumé »');
  await insp.getByRole('button', { name: 'Relier le texte à un champ : Résumé' }).click();
  await page.getByRole('option', { name: 'Titre' }).click();
  // the picture of the card: bound to « Image »
  await pick4(page, base.locator('[data-cms-item] img').first(), 2);
  await insp.getByRole('button', { name: 'Relier l’image à un champ : Image' }).waitFor();
  // « Page de collection »: made from the collection's panel; its items' address
  await cmsTab(page).click();
  await panel(page).getByRole('button', { name: /^Journal/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Journal' });
  await sheet.getByRole('group', { name: 'Vue de la collection' }).getByRole('button', { name: 'Champs' }).click();
  await sheet.getByRole('button', { name: 'Créer la page de collection' }).click();
  await base.getByRole('heading', { name: 'Le karité, mode d’emploi', level: 1 }).waitFor();
  await base.getByText('Cheveux crépus : la routine').waitFor();      // the next item
  await pagesTab(page).click();
  await panel(page).getByRole('button', { name: 'Journal, /journal/:slug' }).waitFor();
  // its card now leads to the item's page; the « Réglages de la page »: the item shown, the SEO from its fields
  await panel(page).getByRole('button', { name: 'Actions : Journal' }).click();
  await page.getByRole('menuitem', { name: 'Réglages de la page' }).click();
  const ps = page.getByRole('dialog', { name: 'Réglages de la page' });
  await ps.getByText('Une page par élément publié : /journal/:slug').waitFor();
  await ps.getByRole('button', { name: 'Élément montré : Le karité, mode d’emploi' }).click();
  await page.getByRole('option', { name: 'Cheveux crépus : la routine' }).click();
  await ps.getByLabel('Aperçu Google').getByText('Cheveux crépus : la routine · Awa Beauté').waitFor();
  await ps.getByLabel('Aperçu Google').getByText('Laver, hydrater, sceller : trois gestes simples.').waitFor();
  await ps.getByRole('button', { name: 'Fermer' }).click();
  await base.getByRole('heading', { name: 'Cheveux crépus : la routine', level: 1 }).waitFor();
  // « Aperçu »: the item's page; its « next » link opens the next item
  const [pop] = await Promise.all([ctx.waitForEvent('page'), previewTab(page)]);
  await pop.waitForLoadState();
  await until(async () => /Cheveux crépus : la routine · Awa Beauté/.test(await pop.title()), 'its title');
  const pv = pop.frameLocator('iframe[title="Aperçu"]');
  await pv.getByRole('heading', { name: 'Cheveux crépus : la routine', level: 1 }).waitFor();
  await pv.locator('nav a[href="/journal/savon-noir-vrai-ou-faux/"]').waitFor();
  await pop.waitForTimeout(500);
  await pop.screenshot({ path: `${C7}c7-05-page-element-apercu.png` });
  await pv.locator('nav a[href="/journal/savon-noir-vrai-ou-faux/"]').click();
  await until(async () => /Savon noir, vrai ou faux/.test(await pop.title()), 'the next item', 8000);
  await pv.getByRole('heading', { name: 'Savon noir, vrai ou faux', level: 1 }).waitFor();
  await pop.close();
  // published: a page per published item (never the draft), each with its own <head>, the list linking to them
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  const pub = page.getByRole('dialog', { name: 'Publier' });
  await pub.getByText(/3 pages de collection/).waitFor();
  await pub.getByText(/Plan du site : \d+ adresses\./).waitFor();
  await pub.getByRole('button', { name: 'Publier maintenant' }).click();
  await pub.getByText('Site publié.').waitFor();
  const pages = w.calls.find((c) => c.path === '/rest/v1/rpc/studio_publish').body.p_pages;
  assert.deepEqual(Object.keys(pages).filter((k) => k.startsWith('/journal/')).sort(), ['/journal/cheveux-crepus-la-routine/', '/journal/le-karite-mode-d-emploi/', '/journal/savon-noir-vrai-ou-faux/']);
  assert.match(pages['/journal/le-karite-mode-d-emploi/'], /<title>Le karité, mode d’emploi · Awa Beauté<\/title>/);
  assert.match(pages['/journal/le-karite-mode-d-emploi/'], /<meta property="og:image" content="https:\/\/img\.exemple\.com\/karite\.svg">/);
  assert.match(pages['/journal/le-karite-mode-d-emploi/'], /<link rel="canonical" href="https:\/\/awa-beaute\.store\.jehre\.com\/journal\/le-karite-mode-d-emploi\/">/);
  assert.match(pages['/'], /<a class="n\w+" data-cms-item="" href="\/journal\/le-karite-mode-d-emploi\/">/);
  assert.doesNotMatch(JSON.stringify(pages), /Brouillon caché|data-sid/);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('CMS: over 40 pages, « Publier » says which collection overflows and how many items keep no page; never more than 40 sent', async () => {
  const w = world();
  const seed = cmsSeed(45);
  const c = seed.doc.cms[0];
  w.sites[SITE].doc = D.addPage(seed.doc, { title: 'Journal', root: B.cmsPageNodes(seed.doc.nodes, c), kind: 'cms', coll: seed.j }).doc;
  const { page, ctx, errors } = await openEditor(w);
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  const pub = page.getByRole('dialog', { name: 'Publier' });
  await pub.getByText('Des pages ne seront pas publiées.').waitFor();
  await pub.getByText('« Journal » : 6 éléments sans page (40 pages au plus).').waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${C7}c7-07-limite-40-pages.png` });
  await pub.getByRole('button', { name: 'Publier quand même' }).click();
  await pub.getByText('Site publié.').waitFor();
  const pages = w.calls.find((x) => x.path === '/rest/v1/rpc/studio_publish').body.p_pages;
  assert.equal(Object.keys(pages).length, 40);
  assert.deepEqual(errors, []); await ctx.close();
});

/* ------------------------------------------------------------------ chantier 8: preview, publish, settings, languages, statistics */
const C8 = process.env.SHOTS_C8 ?? SHOTS;
mkdirSync(C8, { recursive: true });
const I8 = await import(join(dir, 'i18n.ts'));
/** a site of three pages: a link to « Contact », an image without words, a form */
function c8Doc() {
  let doc = D.addPage(D.startDoc('Awa Beauté'), { title: 'Contact' }).doc;
  doc = D.addPage(doc, { title: 'À propos', from: 'accueil' }).doc;
  const home = doc.pages[0].root;
  const hero = Object.values(doc.nodes).find((n) => n.name === 'Bannière');
  const go = D.makeNode('text', doc.nodes, { name: 'Lien contact', text: 'Nous écrire', href: 'page:contact' });
  const img = D.makeNode('image', { ...doc.nodes, [go.id]: 1 }, { name: 'Photo du karité', src: 'https://img.exemple.com/karite.svg', alt: '' });
  img.style.base = { ...img.style.base, widthMode: 'fixed', width: 420, height: 260 };
  doc = D.insertNodes(D.insertNodes(doc, hero.id, [go]), home, [img], 2);
  return { doc, go: go.id, img: img.id };
}
const pv8 = (page) => page.getByRole('region', { name: 'Aperçu du site' });

await test('preview bar: the chrome slides away, the page comes in; its page, its sizes (and a width of her own), « Actualiser », a tab of Jehre, a QR code for her phone; closing plays it back', async () => {
  const w = world(); w.sites[SITE].doc = c8Doc().doc;
  const { page, ctx, errors } = await openEditor(w);
  await page.getByRole('button', { name: 'Aperçu', exact: true }).click();
  const bar = pv8(page);
  await bar.waitFor();
  await until(async () => (await page.locator('header').first().evaluate((el) => getComputedStyle(el).opacity)) === '0', 'the top bar slid away');
  assert.equal(await page.locator('aside[aria-label="Style"]').evaluate((el) => el.hasAttribute('inert')), true, 'the panels cannot be reached');
  const pv = bar.frameLocator('iframe[title="Aperçu"]');
  await pv.getByRole('heading', { name: 'Awa Beauté', level: 1 }).waitFor();
  assert.equal(await pv.locator('[data-sid]').count(), 0, 'the page as published');
  const width = () => bar.locator('iframe[title="Aperçu"]').evaluate((el) => el.parentElement.offsetWidth);
  assert.equal(await width(), 1200);
  // a link of the page leads to its page (the picker follows)
  await pv.getByRole('link', { name: 'Nous écrire' }).click();
  await until(async () => (await bar.getByRole('button', { name: /^Page :/ }).getAttribute('aria-label')) === 'Page : Contact', 'Contact opened');
  // the page picker
  await pick(bar, 'Page', 'À propos');
  await pv.getByRole('heading', { name: 'Awa Beauté', level: 1 }).waitFor();
  // the sizes, a width of her own
  await bar.getByRole('button', { name: 'Tablette', exact: true }).click();
  await until(async () => (await width()) === 810, 'the tablet');
  await bar.getByRole('button', { name: 'Téléphone', exact: true }).click();
  await until(async () => (await width()) === 390, 'the phone');
  await bar.getByRole('button', { name: 'Libre' }).click();
  const num = bar.getByLabel('Largeur', { exact: true }); await num.fill('600'); await num.press('Enter');
  await until(async () => (await width()) === 600, 'her own width');
  await bar.getByRole('button', { name: 'Ordinateur', exact: true }).click();
  // « Actualiser »: the page drawn again (a fresh frame)
  await bar.locator('iframe[title="Aperçu"]').evaluate((el) => { el.dataset.old = '1'; });
  await bar.getByRole('button', { name: 'Actualiser' }).click();
  await until(async () => (await bar.locator('iframe[title="Aperçu"][data-old]').count()) === 0, 'a fresh frame');
  // « Sur mon téléphone »: a QR code of this page of Jehre
  await bar.getByRole('button', { name: 'Sur mon téléphone' }).click();
  const qr = bar.getByRole('dialog', { name: 'Ouvrir sur mon téléphone' });
  await qr.getByRole('img', { name: 'Code QR de l’aperçu' }).waitFor();
  assert.match(await qr.getByRole('img').getAttribute('src'), /^data:image\/svg\+xml/);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${C8}c8-01-apercu.png` });
  await page.keyboard.press('Escape');
  await qr.waitFor({ state: 'detached' });
  // « Nouvel onglet »: a page of Jehre, this very page (the editor's document, not saved yet)
  const [tab] = await Promise.all([ctx.waitForEvent('page'), bar.getByRole('button', { name: 'Nouvel onglet' }).click()]);
  await tab.waitForLoadState();
  assert.match(tab.url(), new RegExp(`/studio/${SITE}/apercu/\\?p=%2Fa-propos%2F$`));
  await tab.frameLocator('iframe[title="Aperçu"]').getByRole('heading', { name: 'Awa Beauté', level: 1 }).waitFor();
  await until(async () => (await tab.title()) === 'À propos · Awa Beauté', 'the tab\'s title');
  await tab.close();
  // closing: the bar goes up, the chrome comes back
  await bar.getByRole('button', { name: 'Fermer', exact: true }).click();
  await bar.waitFor({ state: 'detached' });
  await until(async () => (await page.locator('header').first().evaluate((el) => getComputedStyle(el).opacity)) === '1', 'the top bar back');
  assert.equal(await page.locator('aside[aria-label="Style"]').evaluate((el) => el.hasAttribute('inert')), false);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('preview tab opened from her phone (no editor behind it): her saved draft, after she signs in', async () => {
  const w = world(); w.sites[SITE].doc = c8Doc().doc;
  const { page, ctx, errors } = await open(browser, { width: 390, height: 844 }, w);
  await page.goto(`${BASE}/studio/${SITE}/apercu/?p=${encodeURIComponent('/a-propos/')}`);
  await until(async () => (await page.title()) === 'À propos · Awa Beauté', 'the draft\'s page', 8000);
  await page.frameLocator('iframe[title="Aperçu"]').locator('h1').first().waitFor();
  assert.ok(w.calls.some((c) => c.path === '/rest/v1/rpc/studio_get'));
  assert.deepEqual(errors, []); await ctx.close();
  const a = await open(browser, { width: 390, height: 844 }, world(), { logged: false });
  await a.page.goto(`${BASE}/studio/${SITE}/apercu/`);
  await a.page.getByText('Connectez-vous avec votre compte Jehre.').waitFor();
  await a.ctx.close();
});

await test('publish panel: her address, the warnings (« Voir » selects the element on its page), the rainbow bar, the history (who, « Voir », « Revenir à cette version »), « Dépublier »', async () => {
  const w = world();
  const s = c8Doc();
  let doc = s.doc;
  // a form that only keeps its answers, a loop of redirections
  const f = B.build('form', doc.nodes); f[0].widget = { ...f[0].widget, mail: false };
  doc = D.insertNodes(doc, doc.pages.find((p) => p.id === 'contact').root, f);
  doc = D.setSettings(doc, { redirects: [{ id: 'r1', from: '/ancien/', to: '/vieux/', code: 301 }, { id: 'r2', from: '/vieux/', to: '/ancien/', code: 301 }] });
  w.sites[SITE].doc = doc;
  // an older publication, by someone else of the team
  const older = D.startDoc('Awa Beauté');
  older.nodes[Object.values(older.nodes).find((n) => n.tag === 'h1').id].text = 'Ancienne version';
  w.versions.push({ id: 'vp', label: 'Publié', createdAt: ago(72), by: 'aya@jehre.com', doc: older });
  const { page, ctx, errors } = await openEditor(w);
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Publier' });
  await sheet.getByText('awa-beaute.store.jehre.com').waitFor();
  await sheet.getByText('En ligne', { exact: true }).waitFor();
  const warns = sheet.getByRole('region', { name: 'Avant de publier' });
  await warns.getByText('Image « Photo du karité » sans texte alternatif.').waitFor();
  await warns.getByText(/^Formulaire « Contact » : réponses seulement dans Entrées\.$/).waitFor();
  await warns.getByText('2 redirections en boucle.').waitFor();
  await warns.getByText('Page « Contact » : pas de description.').waitFor();
  const hist = sheet.getByRole('region', { name: 'Historique' });
  await hist.getByText('aya@jehre.com').waitFor();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${C8}c8-02-publier-alertes.png` });
  // « Voir »: the image selected, on its page
  await warns.getByRole('button', { name: 'Voir : Image « Photo du karité » sans texte alternatif.' }).click();
  await sheet.waitFor({ state: 'detached' });
  await style(page).locator('b').getByText('Photo du karité', { exact: true }).waitFor();
  // a page deleted: its link is said
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  await page.getByRole('dialog', { name: 'Publier' }).getByRole('region', { name: 'Avant de publier' }).getByText('Image « Photo du karité » sans texte alternatif.').waitFor();
  // publish: the rainbow bar fills, then « Site publié. »
  await page.getByRole('dialog', { name: 'Publier' }).getByRole('button', { name: 'Publier maintenant' }).click();
  await until(async () => Number(await sheet.getByRole('progressbar', { name: 'Publication' }).getAttribute('aria-valuenow')) > 0, 'the bar moves');
  await sheet.getByText('Site publié.').waitFor();
  assert.equal(await sheet.getByRole('progressbar', { name: 'Publication' }).getAttribute('aria-valuenow'), '100');
  assert.match(await sheet.locator('[role="progressbar"] i').evaluate((el) => getComputedStyle(el).backgroundImage), /linear-gradient/, 'the rainbow');
  await hist.getByText('Dernière').waitFor();
  await until(async () => (await hist.locator('li').count()) === 2, 'two publications');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${C8}c8-03-historique.png` });
  // « Voir » an older one: the preview bar with that version
  await hist.locator('li', { hasText: 'aya@jehre.com' }).getByRole('button', { name: 'Voir' }).click();
  const bar = pv8(page);
  await bar.frameLocator('iframe[title="Aperçu"]').getByRole('heading', { name: 'Ancienne version' }).waitFor();
  await bar.getByText(/^Publié le /).waitFor();
  await bar.getByRole('button', { name: 'Fermer', exact: true }).click();
  await bar.waitFor({ state: 'detached' });
  await frame(page, 'base').getByRole('heading', { name: 'Awa Beauté', level: 1 }).waitFor();
  // « Revenir à cette version »: the draft becomes it (then she publishes); Ctrl Z brings hers back
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  await hist.locator('li', { hasText: 'aya@jehre.com' }).getByRole('button', { name: 'Revenir à cette version' }).click();
  await hist.getByText('Version remise en brouillon. Publiez pour la mettre en ligne.').waitFor();
  await frame(page, 'base').getByRole('heading', { name: 'Ancienne version' }).waitFor();
  // « Dépublier »: asked in the panel, then done
  await sheet.getByRole('button', { name: 'Dépublier' }).click();
  await sheet.getByText('Le modèle de la boutique revient à son adresse.').waitFor();
  await sheet.getByRole('group', { name: 'Dépublier' }).getByRole('button', { name: 'Dépublier' }).click();
  await sheet.getByText('Brouillon', { exact: true }).waitFor();
  assert.ok(w.calls.some((c) => c.path === '/rest/v1/rpc/studio_unpublish'));
  await sheet.getByRole('button', { name: 'Fermer' }).click(); await sheet.waitFor({ state: 'detached' });
  await page.keyboard.press('Control+z');
  await frame(page, 'base').getByRole('heading', { name: 'Awa Beauté', level: 1 }).waitFor();
  assert.deepEqual(errors, []); await ctx.close();
});

await test('site settings: Général, Domaine (from her dashboard), Redirections (a beginning with *, a loop said), Référencement (title template, noindex, canonical), Réseaux, Formulaires; published as set', async () => {
  const w = world({ domain: { domain: 'awabeaute.com', status: 'pending' } }); w.sites[SITE].doc = c8Doc().doc;
  const { page, ctx, errors } = await openEditor(w);
  await panel(page).getByRole('tab', { name: 'Pages' }).click();
  await panel(page).getByRole('button', { name: 'Réglages du site' }).click();
  const sheet = page.getByRole('dialog', { name: 'Réglages du site' });
  const nav = sheet.getByRole('navigation', { name: 'Sections des réglages' });
  for (const s of ['Général', 'Domaine', 'Redirections', 'Référencement', 'Réseaux', 'Langues', 'Formulaires', 'Code']) await nav.getByRole('button', { name: s }).waitFor();
  // Domaine: her address, her domain as her dashboard has it, the way to it
  const dom = sheet.getByRole('region', { name: 'Domaine' });
  await dom.getByText('awa-beaute.store.jehre.com').waitFor();
  await dom.getByText('awabeaute.com').waitFor(); await dom.getByText('En attente').waitFor();
  assert.equal(await dom.getByRole('link', { name: 'Gérer le domaine' }).getAttribute('href'), '/admin/domaine/');
  // Redirections
  await nav.getByRole('button', { name: 'Redirections' }).click();
  const red = sheet.getByRole('region', { name: 'Redirections' });
  const addRule = async (from, to) => {
    await red.getByRole('button', { name: 'Ajouter une redirection' }).click();
    const n = await red.locator('li').count();
    const a = red.getByLabel(`Départ ${n}`, { exact: true }); await a.fill(from); await a.press('Enter');
    const b = red.getByLabel(`Arrivée ${n}`, { exact: true }); await b.fill(to); await b.press('Enter');
    return n;
  };
  await addRule('blog/*', '/journal/*');
  await addRule('/ancienne-boutique', '/boutique/');
  const n3 = await addRule('/journal/*', '/blog/*');
  await red.getByText('Ces redirections tournent en rond.').first().waitFor();
  assert.equal(await red.getByText('Ces redirections tournent en rond.').count(), 2, 'both rules of the loop');
  await red.getByRole('group', { name: 'Code 2' }).getByRole('button', { name: '302' }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${C8}c8-04-redirections.png` });
  await red.getByRole('button', { name: `Supprimer la redirection ${n3}` }).click();
  await until(async () => (await red.getByText('Ces redirections tournent en rond.').count()) === 0, 'the loop gone');
  // Référencement
  await nav.getByRole('button', { name: 'Référencement' }).click();
  const seo = sheet.getByRole('region', { name: 'Référencement' });
  const tpl = seo.getByLabel('Modèle du titre'); await tpl.fill('%s — Awa Beauté'); await tpl.press('Enter');
  await seo.getByText('%s : le nom de la page. Exemple : À propos — Awa Beauté').waitFor();
  const dsc = seo.getByLabel('Description par défaut'); await dsc.fill('Soins naturels faits main.'); await seo.getByLabel('Adresse principale').click();
  const can = seo.getByLabel('Adresse principale'); await can.fill('http://awa'); await can.press('Enter');
  await seo.getByText('Une adresse comme https://www.monsite.com').waitFor();
  await can.fill('https://www.awabeaute.com'); await can.press('Enter');
  await seo.getByRole('switch', { name: 'Ne pas référencer le site' }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${C8}c8-05-referencement.png` });
  // Réseaux, Formulaires
  const soc = sheet.getByRole('region', { name: 'Réseaux' });
  const ig = soc.getByLabel('Instagram du site'); await ig.fill('awa.beaute'); await ig.press('Enter');
  await sheet.getByRole('region', { name: 'Formulaires' }).getByRole('switch', { name: 'Nouveaux formulaires : ouvrir WhatsApp' }).click();
  // Général: the site's name
  await nav.getByRole('button', { name: 'Général' }).click();
  const nm = sheet.getByRole('region', { name: 'Général' }).getByLabel('Nom du site'); await nm.fill('Awa Beauté Dakar'); await nm.press('Enter');
  await sheet.getByRole('button', { name: 'Fermer' }).click(); await sheet.waitFor({ state: 'detached' });
  assert.equal(await page.getByLabel('Nom du site').inputValue(), 'Awa Beauté Dakar');
  await page.waitForTimeout(1200);
  const saved = saves(w).at(-1).body.p_doc;
  assert.deepEqual(saved.redirects.map((r) => [r.from, r.to, r.code]), [['/blog/*', '/journal/*', 301], ['/ancienne-boutique/', '/boutique/', 302]]);
  assert.deepEqual(saved.seo, { template: '%s — Awa Beauté', description: 'Soins naturels faits main.', canonical: 'https://www.awabeaute.com', noindex: true });
  assert.deepEqual(saved.social, [{ kind: 'instagram', url: 'awa.beaute' }]);
  assert.deepEqual(saved.forms, { wa: true });
  // published: the title from the template, noindex everywhere, the canonical address, no sitemap
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  const pub = page.getByRole('dialog', { name: 'Publier' });
  await pub.getByText('Plan du site : 0 adresse.').waitFor();
  await pub.getByRole('button', { name: 'Publier maintenant' }).click();
  await pub.getByText('Site publié.').waitFor();
  const p = w.calls.find((c) => c.path === '/rest/v1/rpc/studio_publish').body;
  assert.match(p.p_pages['/contact/'], /<title>Contact — Awa Beauté<\/title><meta name="description" content="Soins naturels faits main\."><meta name="robots" content="noindex"><link rel="canonical" href="https:\/\/www\.awabeaute\.com\/contact\/">/);
  assert.deepEqual(p.p_doc.redirects.length, 2);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('languages: English added, the canvas in English (what is missing marked), a text written in place goes to the translation, « Traductions », the « Langue » block, /en/ published with hreflang', async () => {
  const w = world(); w.sites[SITE].doc = c8Doc().doc;
  const { page, ctx, errors } = await openEditor(w);
  // Réglages du site › Langues: English
  await panel(page).getByRole('tab', { name: 'Pages' }).click();
  await panel(page).getByRole('button', { name: 'Réglages du site' }).click();
  let sheet = page.getByRole('dialog', { name: 'Réglages du site' });
  const langs = sheet.getByRole('region', { name: 'Langues' });
  await pick(langs, 'Ajouter une langue', 'English');
  await langs.getByText(/^\/en\/ · 0 \/ \d+ traduits$/).waitFor();
  const other = langs.getByLabel('Code d’une autre langue'); await other.fill('EN!'); await other.press('Enter');
  await langs.getByText('Un code comme en, wo ou pt-BR.').waitFor();
  await other.fill('wo'); await other.press('Enter');
  await langs.getByText('Wolof').waitFor();
  await sheet.getByRole('button', { name: 'Fermer' }).click(); await sheet.waitFor({ state: 'detached' });
  // the « Langue » block on the page
  await panel(page).getByRole('tab', { name: 'Insérer' }).click();
  await panel(page).getByRole('button', { name: 'Langue', exact: true }).click();
  await frame(page, 'base').getByText('English', { exact: true }).waitFor();
  // the canvas in English: every text still to translate is marked
  await pick(page.locator('header'), 'Langue du canevas', /^English/);
  const h1 = frame(page, 'base').locator('h1');
  await until(async () => /dashed/.test(await h1.evaluate((el) => getComputedStyle(el).outlineStyle)), 'the title marked');
  await page.locator('header').getByText(/\d+ à traduire/).waitFor();
  // written in place: the English words, the French ones kept
  await h1.dblclick();
  await until(async () => (await frame(page, 'base').locator('h1[contenteditable]').count()) === 1, 'the title open for writing');
  await page.keyboard.type('Natural care');
  await page.keyboard.press('Enter');
  await frame(page, 'base').getByRole('heading', { name: 'Natural care' }).waitFor();
  await until(async () => !/dashed/.test(await frame(page, 'base').locator('h1').evaluate((el) => getComputedStyle(el).outlineStyle)), 'no longer marked');
  // « Traductions »: the page's texts beside their words in English
  await page.locator('header').getByRole('button', { name: /à traduire/ }).click();
  sheet = page.getByRole('dialog', { name: 'Traductions' });
  const list = sheet.getByRole('list', { name: 'Textes de la page' });
  await list.getByText('Une phrase qui dit ce que vous faites.').waitFor();
  const sub = list.getByLabel('Sous-titre : traduction'); await sub.fill('A sentence about what you do.'); await sub.press('Enter');
  const pname = sheet.getByLabel('Nom de la page : traduction'); await pname.fill('Home'); await pname.press('Enter');
  await sheet.getByRole('group', { name: 'Afficher' }).getByRole('button', { name: 'À traduire' }).click();
  await until(async () => (await list.getByText('Une phrase qui dit ce que vous faites.').count()) === 0, 'only what is left');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${C8}c8-06-langues.png` });
  await sheet.getByRole('button', { name: 'Fermer' }).click(); await sheet.waitFor({ state: 'detached' });
  await frame(page, 'base').getByText('A sentence about what you do.').waitFor();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${C8}c8-06b-canevas-anglais.png` });
  // back to French: her words untouched
  await pick(page.locator('header'), 'Langue du canevas', 'Français');
  await frame(page, 'base').getByRole('heading', { name: 'Awa Beauté', level: 1 }).waitFor();
  await page.waitForTimeout(1200);
  const saved = saves(w).at(-1).body.p_doc;
  const h1Id = Object.values(saved.nodes).find((n) => n.tag === 'h1').id;
  assert.equal(saved.nodes[h1Id].text, 'Awa Beauté');
  assert.equal(saved.tr.en.nodes[h1Id], 'Natural care');
  assert.deepEqual(saved.tr.en.pages, { accueil: { title: 'Home' } });
  // published: /en/… and /wo/…, lang, hreflang, the block's links
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  const pub = page.getByRole('dialog', { name: 'Publier' });
  await pub.getByText(/en 3 langues\./).waitFor();
  await pub.getByRole('button', { name: 'Publier maintenant' }).click();
  await pub.getByText('Site publié.').waitFor();
  const pages = w.calls.find((c) => c.path === '/rest/v1/rpc/studio_publish').body.p_pages;
  assert.deepEqual(Object.keys(pages).sort(), ['/', '/a-propos/', '/contact/', '/en/', '/en/a-propos/', '/en/contact/', '/wo/', '/wo/a-propos/', '/wo/contact/']);
  assert.match(pages['/en/'], /^<!doctype html><html lang="en">/);
  assert.match(pages['/en/'], /<h1 class="n\w+">Natural care<\/h1>/);
  assert.ok(pages['/wo/'].includes('>Awa Beauté</h1>'), 'Wolof not translated: the French words');
  assert.ok(pages['/en/'].includes('<link rel="alternate" hreflang="en" href="https://awa-beaute.store.jehre.com/en/">'));
  assert.ok(pages['/'].includes('<link rel="alternate" hreflang="x-default" href="https://awa-beaute.store.jehre.com/">'));
  assert.match(pages['/en/'], /<a class="wlg" href="\/en\/" hreflang="en" lang="en" aria-current="page">English<\/a>/);
  assert.match(pages['/en/'], /<a href="\/en\/contact\/">Nous écrire<\/a>/);
  assert.deepEqual(errors, []); await ctx.close();
});

/** her visits (simulated): each day of the period, a few more on Saturdays */
function visits(days) {
  const out = [];
  for (let i = days - 1; i >= 0; i--) { const d = new Date(Date.now() - i * 864e5); if (i % 9 === 4) continue; out.push({ d: d.toISOString().slice(0, 10), n: 4 + ((i * 7) % 11) + (d.getUTCDay() === 6 ? 9 : 0) }); }
  return out;
}
await test('statistics: her visits by day (the logo\'s rainbow), her pages, the countries, a period of 7, 30 or 90 days; what is not counted yet said; an empty period', async () => {
  const w = world();
  w.stats = (n) => { const days = visits(Math.min(30, n)); return { ok: true, kept: 30, total: days.reduce((k, x) => k + x.n, 0), days, pages: [{ path: '/', n: 180 }, { path: '/boutique/', n: 96 }, { path: '/contact/', n: 31 }], countries: [{ country: 'CI', n: 140 }, { country: 'SN', n: 88 }, { country: 'ML', n: 23 }, { country: 'BF', n: 12 }], sources: [], devices: [] }; };
  const { page, ctx, errors } = await openEditor(w);
  await page.getByRole('button', { name: 'Statistiques' }).click();
  const sheet = page.getByRole('dialog', { name: 'Statistiques' });
  const chart = sheet.getByRole('figure', { name: 'Visites par jour' });
  await chart.waitFor();
  assert.equal(await chart.locator('svg rect[fill="url(#chart-rb)"]').count(), 30, 'one bar a day, empty days included');
  await sheet.getByRole('region', { name: 'Pages' }).getByText('/boutique/').waitFor();
  await sheet.getByRole('region', { name: 'Pays' }).getByText('Sénégal').waitFor();
  await sheet.getByRole('region', { name: 'Provenance' }).getByText('Pas encore mesurée.').waitFor();
  await sheet.getByRole('region', { name: 'Appareils' }).getByText('Pas encore mesurés.').waitFor();
  await page.waitForTimeout(400);
  const box = await chart.locator('svg').boundingBox();
  await page.mouse.move(box.x + box.width - 4, box.y + box.height / 2, { steps: 4 });
  await chart.getByText(/ : \d+ visites?$/).waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${C8}c8-07-statistiques.png` });
  await sheet.getByRole('group', { name: 'Période' }).getByRole('button', { name: '7 jours' }).click();
  await until(async () => (await chart.locator('svg rect[fill="url(#chart-rb)"]').count()) === 7, 'seven days');
  await sheet.getByRole('group', { name: 'Période' }).getByRole('button', { name: '90 jours' }).click();
  await sheet.getByText('Les visites sont gardées 30 jours.').waitFor();
  assert.deepEqual(w.statsAsked, [30, 7, 90]);
  await sheet.getByRole('button', { name: 'Fermer' }).click(); await sheet.waitFor({ state: 'detached' });
  // nothing yet
  w.stats = null;
  await page.getByRole('button', { name: 'Statistiques' }).click();
  await sheet.getByText('Aucune visite sur cette période.').waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${C8}c8-08-statistiques-vide.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await browser.close();
const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed} / ${results.length} tests passés`);
process.exit(failed ? 1 : 0);
