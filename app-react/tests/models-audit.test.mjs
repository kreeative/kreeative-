// The audit of the 7 designer models (SÈVE, SOYEUSE, MICHOU, ANSE; REGARD, VERNIE, MINUIT) and of DÉPART (the free
// model « Partir de zéro », read from this repository: concepts/jeere/connect/depart/), every page, with stores
// that make them work hard: a long name and a short one, a city of another country (Yaoundé, +237) and no city at
// all, a light background and two dark ones she chose (#750E41, #0B0B0B) with outlined buttons of the same colour,
// her sizes of text on a title and a button, products with and without a description, a category, a photo (and the
// products option on the booking models); phone 360 and 390 px, computer 1440 px. Each problem already seen at a
// real client is measured (tests/audit-probe.mjs), never looked at: the model's name, city or sample words on her
// store; words against the screen's edge or cut; her name stuck to its line or to the menu; a button's words against
// its outline, an invisible button; words that cannot be read; her size that does not apply on a phone; a scroll bar
// in Jehre's frames; a page that fails, a JavaScript error, a broken picture, a dead link, a cart that does not
// work; in the editor, a page of the model missing from its list, a text or a photo that cannot be picked.
// What the model draws itself (measured the same way on the model's own page) is told apart: it is the designer's
// drawing, listed (AUDIT_REPORT) but not a failure here; what her store brings is a failure.
//   node tests/models-audit.test.mjs              (npm run build first; ports 3189 and 3190)
//   AUDIT_REPORT=<file.json> SHOTS_DIR=<dir> …     the whole list of what was measured, and the screenshots
//   LIVE=1 node tests/models-audit.test.mjs        read only: the real published stores on *.store.jehre.com
// The built app is started here with JEERE_SB_URL pointing at a stand-in Supabase served by this file: nothing real
// is read or written. The models' pages are read on kreeative.xyz (as the live site does); the connector is this
// repository's.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { probe } from './audit-probe.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const APP = new URL('..', import.meta.url).pathname;
const SHOTS = process.env.SHOTS_DIR ?? new URL('./shots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
// CONNECT_FILE=<path>: another connector (an older one, to see a problem before its fix)
const CONNECT = readFileSync(process.env.CONNECT_FILE || new URL('../../concepts/jeere/connect/jeere-connect.js', import.meta.url), 'utf8');
const BOOKING = readFileSync(new URL('../../concepts/jeere/connect/jeere-booking.js', import.meta.url), 'utf8');
const MODELS_TS = readFileSync(new URL('../src/lib/models.ts', import.meta.url), 'utf8');
const PRODUCT_TS = readFileSync(new URL('../src/lib/productPage.ts', import.meta.url), 'utf8');
const PORT = 3189, SB_PORT = 3190, BASE = `http://localhost:${PORT}`;
const LIVE = !!process.env.LIVE;
const KX = 'https://kreeative.xyz/concepts/';
const CONNECT_DIR = new URL('../../concepts/jeere/connect/', import.meta.url).pathname;
// where a model's pages are read: kreeative.xyz; DÉPART from this repository, served by the stand-in below (as
// jehre.com/connect/depart/ will serve it)
const SITE = (m) => (m === 'depart' ? `http://localhost:${SB_PORT}/connect/depart/` : KX + m + '/');
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml' };
const connectFile = (pathname) => { const f = CONNECT_DIR + pathname.replace(/^\/connect\//, '').replace(/\/$/, '/index.html'); return existsSync(f) ? { status: 200, contentType: TYPES[f.split('.').pop()] || 'application/octet-stream', body: readFileSync(f) } : { status: 404, contentType: 'text/plain', body: 'not found' }; };

const ALL = { seve: 'SÈVE', soyeuse: 'SOYEUSE', michou: 'MICHOU', anse: 'ANSE', regard: 'REGARD', vernie: 'VERNIE', minuit: 'MINUIT', depart: 'DÉPART' };
// ONLY=seve,minuit: a few models only (while looking into one)
const NAMES = Object.fromEntries(Object.entries(ALL).filter(([m]) => !process.env.ONLY || process.env.ONLY.split(',').includes(m)));
const RDV = { regard: 1, vernie: 1, minuit: 1 };
// the editor's pages and the product page of each model, as the app lists them (lib/models.ts, lib/productPage.ts)
const PAGES = {}, TPL = {};
for (const m of Object.keys(ALL)) {
  const line = (new RegExp('^\\s*' + m + ": \\[(.*)\\],?$", 'm').exec(MODELS_TS.slice(MODELS_TS.indexOf('MODEL_PAGES'))) || [])[1] || '';
  PAGES[m] = [...line.matchAll(/path: '([^']*)'/g)].map((x) => x[1]);
  TPL[m] = (new RegExp(m + ": '([^']+)'").exec(PRODUCT_TS) || [])[1] || '';
}

/* ------------------------------------------------------------------ the stores that make the models work hard */
const PHOTO = 'https://photos.audit.test/produit.png';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const PRODUCTS = [
  { id: 'a1', name: 'Claudia Wig', price: 30000, category: 'Perruque', description: 'Raw replica hair, coupe carré.\n- Taille 18', image: PHOTO },
  { id: 'a2', name: 'Bulk Body Wave Brésilien', price: 45000, category: '', description: '', image: PHOTO },
  { id: 'a3', name: 'Gel', price: 3500, category: 'Soins', description: 'Pot de 250 ml.', image: null },
  { id: 'a4', name: 'Kit complet entretien des cheveux naturels', price: 12500, category: '', description: '', image: null },
];
const LONG = 'BOUTIQUE LONGUENOM.CI', SHORT = 'AWA';
const CASES = {
  // a long name, from Yaoundé (+237), her light background with outlined buttons of the same colour
  l: { name: LONG, city: 'Yaoundé', whatsapp: '+237 6 99 00 11 22', b: { bg: '#FFFFFF', btnBg: '#FFFFFF', btnText: '#FFFFFF', btnStyle: 'outline', shape: 'pill' } },
  // a short name, Yaoundé, her dark red background, outlined buttons of that red (the incident of EMAHAIRBOSS.CM)
  d: { name: SHORT, city: 'Yaoundé', whatsapp: '+237 6 99 00 11 22', b: { bg: '#750E41', btnBg: '#750E41', btnText: '#111111', btnStyle: 'outline', shape: 'pill' } },
  // near black, no city given
  n: { name: 'MAISON NOIRE', city: '', whatsapp: '', b: { bg: '#0B0B0B', btnBg: '#0B0B0B', btnText: '#0B0B0B', btnStyle: 'outline', shape: 'square' } },
};
const STORES = {};
const fiche = (m, c, extra = {}) => ({
  version: 3,
  store: { name: c.name, city: c.city, whatsapp: c.whatsapp, model: m, site: { b: c.b, ...(RDV[m] ? { a: { '/': [{ id: 'prod01', type: 'products', after: 1, title: 'La boutique' }] } } : {}), ...extra } },
  payments: { wave: true, orange: true, cod: true },
  sections: [{ id: 's7', type: 'delivery', enabled: true, settings: { title: 'Livraison', text: '', zones: [{ name: 'Bastos', fee: 1500 }] } }],
  products: PRODUCTS.map((p) => ({ ...p })),
});
for (const m of Object.keys(NAMES)) for (const [k, c] of Object.entries(CASES)) STORES[`${k}-${m}`] = fiche(m, c);
const modelOf = (slug) => (STORES[slug] ? STORES[slug].store.model : null);
const row = (slug) => ({ id: 'id-' + slug, slug, fiche: STORES[slug], show_badge: true, published: true, published_at: '2026-11-01T10:00:00Z', custom_domain: null, domain_status: 'none', updated_at: '2026-11-01T10:00:00Z' });

/* ------------------------------------------------------------------ the stand-in Supabase, the app */
let sb, app;
if (!LIVE) {
  sb = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const url = new URL(req.url, 'http://x');
      const b = (() => { try { return JSON.parse(body || '{}'); } catch { return {}; } })();
      const send = (status, data, type = 'application/json') => { res.writeHead(status, { 'content-type': type }); res.end(type === 'application/json' ? JSON.stringify(data) : data); };
      // Jehre's frame (the editor, the dashboard's preview): the model's page itself, given her store by message
      if (url.pathname === '/cadre/') return send(200, `<!doctype html><meta charset="utf-8"><body style="margin:0"><iframe id="f" style="width:${url.searchParams.get('w') || 390}px;height:800px;border:0" src="${url.searchParams.get('u')}"></iframe><script>window.__msgs=[];addEventListener('message',function(e){window.__msgs.push(e.data)});</script>`, 'text/html');
      if (url.pathname.startsWith('/connect/')) { const f = connectFile(url.pathname); res.writeHead(f.status, { 'content-type': f.contentType }); return res.end(f.body); }
      if (url.pathname === '/rest/v1/stores') { const slug = (url.searchParams.get('slug') || '').replace(/^eq\./, ''); return send(200, STORES[slug] ? [row(slug)] : []); }
      if (url.pathname === '/rest/v1/rpc/studio_published') return send(200, false);
      if (url.pathname === '/rest/v1/rpc/store_model') return send(200, modelOf(b.p_slug));
      if (url.pathname.startsWith('/rest/v1/rpc/')) return send(200, null);
      send(404, {});
    });
  });
  await new Promise((r) => sb.listen(SB_PORT, r));
  app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], { cwd: APP, env: { ...process.env, JEERE_SB_URL: `http://127.0.0.1:${SB_PORT}`, JEERE_DEPART_URL: `http://127.0.0.1:${SB_PORT}/connect/depart/` }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('the app did not start (run npm run build first)')), 30000);
    app.stdout.on('data', (d) => { if (/Ready|started/i.test(String(d))) { clearTimeout(t); resolve(); } });
    app.on('exit', (c) => reject(new Error('the app stopped: ' + c)));
  });
}

// SERVE=1: the app and the stand-in Supabase only, to look at a page by hand (stopped with Ctrl C)
if (process.env.SERVE) { for (const m of Object.keys(ALL)) STORES[m] = { version: 3, store: { name: ALL[m], city: 'Abidjan', model: m }, products: [] }; console.log('prêt :', BASE); await new Promise(() => {}); }
const results = [];
async function test(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('  ✓', name); }
  catch (e) { results.push(['FAIL', name]); console.log('  ✗', name, '\n   ', String(e.message).split('\n').slice(0, 14).join('\n    ')); }
}
const browser = await chromium.launch();
const REPORT = { found: [], model: [], live: [], editor: [] };

async function context(viewport) {
  const mobile = viewport.width < 600;
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
  // the real stores are only read: the visit counter and the advertising pixels are never told of these visits
  if (LIVE) {
    await ctx.addInitScript(() => { try { navigator.sendBeacon = () => true; } catch { /* kept */ } });
    await ctx.route('https://jehre.com/api/**', (route) => route.fulfill({ status: 204, body: '' }));
    await ctx.route(/facebook\.(com|net)|googletagmanager|google-analytics|analytics\.tiktok|snapchat|doubleclick/, (route) => route.abort());
    return ctx;
  }
  await ctx.route('https://jehre.com/connect/**', (route) => route.fulfill(connectFile(new URL(route.request().url()).pathname)));
  await ctx.route(/\/connect\/jeere-(connect|booking)\.js/, (route) => route.fulfill({ status: 200, contentType: 'application/javascript', body: /booking/.test(route.request().url()) ? BOOKING : CONNECT }));
  await ctx.route('https://jehre.com/api/**', (route) => route.fulfill({ status: 204, body: '' }));
  // Jehre's cart (tested in store-cart / shop-option): reached, never loaded here
  await ctx.route('https://jehre.com/b/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Panier Jehre</title>' }));
  await ctx.route('https://photos.audit.test/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await ctx.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' }));
  await ctx.route(/^https:\/\/[a-z0-9-]+\.store\.jehre\.com\//, async (route) => {
    const u = new URL(route.request().url());
    const r = await fetch(`${BASE}/vitrine${u.pathname}${u.search ? u.search + '&' : '?'}hote=${u.hostname}`, { redirect: 'manual' });
    if (r.status >= 300 && r.status < 400) return route.fulfill({ status: r.status, headers: { location: new URL(r.headers.get('location'), u).href } });
    route.fulfill({ status: r.status, contentType: r.headers.get('content-type') || 'text/html', body: await r.text() });
  });
  return ctx;
}
const settle = async (page) => { await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(1200); };
// the whole page seen once, so that pictures loaded lazily are asked for, then back to the top
async function scrollThrough(page) {
  await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.8) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } scrollTo(0, 0); });
  await page.waitForTimeout(500);
}
async function pool(items, n, fn) { const q = items.slice(); await Promise.all(Array.from({ length: n }, async () => { while (q.length) { const it = q.shift(); await fn(it); } })); }

/* ------------------------------------------------------------------ the model's own words: what must never be on her store */
const SAMPLES = {};
async function samplesOf(m) {
  if (SAMPLES[m]) return SAMPLES[m];
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  const html = await (await fetch(SITE(m))).text();
  await page.goto(SITE(m), { waitUntil: 'domcontentloaded' });
  const demo = await page.evaluate(() => [...document.querySelectorAll('[data-jeere-product]')].map((el) => ({ id: el.getAttribute('data-jeere-product'), name: (el.querySelector('[data-jeere-name]') || {}).textContent || '', price: parseInt(((el.querySelector('[data-jeere-price]') || {}).textContent || '0').replace(/\D/g, ''), 10) || 0 })).filter((x, i, l) => x.id && l.findIndex((y) => y.id === x.id) === i));
  const paths = [...new Set([...html.matchAll(/href="(?:\.\.\/)*(produits\/[a-z0-9-]+\/)"/g)].map((x) => x[1]))];
  const per = [], names = new Set();
  for (const p of paths) {
    await page.goto(SITE(m) + p, { waitUntil: 'domcontentloaded' });
    const got = await page.evaluate(() => {
      const all = [...document.querySelectorAll('[data-jeere-product]')];
      const main = all.find((el) => !(el.parentElement && el.parentElement.querySelectorAll(':scope > [data-jeere-product]').length > 1));
      const own = main ? [...main.querySelectorAll('p, li, dd, span, h2, h3, small')].filter((el) => !el.closest('[data-jeere-price], details') && !el.children.length).map((el) => el.textContent.replace(/\s+/g, ' ').trim()).filter((t) => t.length >= 14) : [];
      return { own, names: [...document.querySelectorAll('[data-jeere-name]')].map((el) => el.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean) };
    });
    per.push(got.own); got.names.forEach((n) => names.add(n));
  }
  await ctx.close();
  // a text of one product page only (not the model's words on every product page: « Livraison… »)
  const count = {}; per.forEach((l) => new Set(l).forEach((t) => { count[t] = (count[t] || 0) + 1; }));
  // the model's own store, as the founder's stores show it (its address is the model's name): the model's drawing
  STORES[m] = { version: 3, store: { name: ALL[m], city: 'Abidjan', model: m }, products: demo.map((x) => ({ ...x, name: x.name.trim(), category: '', description: '' })) };
  SAMPLES[m] = { words: Object.keys(count).filter((t) => count[t] === 1 && per.length > 1), names: [...names].filter((n) => n.length >= 4), products: paths };
  return SAMPLES[m];
}

/* What stays as the model draws it until the owner decides (listed in the audit's report):
   - ANSE: the caption of the home page's big photo names the model's bag (« Citrine », « Cuir lisse · Beurre »); it is
     a text she changes in the editor, not one of her products. */
const KNOWN = { anse: ['Citrine', 'Cuir lisse · Beurre'] };

/* ------------------------------------------------------------------ one page measured */
const BUG = { 'nom-modele': 1, 'ville-modele': 1, 'exemple-produit': 1, large: 1, 'image-cassee': 1, 'bouton-invisible': 1 };
const baseCache = {};
async function measure(url, vw, o, extra = {}) {
  const ctx = await context({ width: vw, height: vw > 600 ? 900 : 800 });
  const page = await ctx.newPage();
  const errors = [], failed = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => { if (msg.type() === 'error' && !/Failed to load resource|favicon|ERR_|net::/.test(msg.text())) errors.push(msg.text()); });
  const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch((e) => ({ status: () => 0, err: e }));
  await settle(page);
  await scrollThrough(page);
  // measured at rest: no fade half-way (the models reveal their sections as they come into view)
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation-duration:0s!important;animation-delay:0s!important}' }).catch(() => {});
  await page.waitForTimeout(150);
  const r = await page.evaluate(probe, o).catch((e) => ({ issues: [{ kind: 'page', sig: 'page', text: String(e.message).slice(0, 80) }] }));
  r.status = resp.status(); r.errors = errors; r.url = page.url();
  if (extra.links) r.links = await page.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => a.href).filter((h) => /^https?:/.test(h) && !/#/.test(h.replace(location.href, ''))));
  if (extra.shot) await page.screenshot({ path: extra.shot });
  if (extra.then) r.then = await extra.then(page);
  await ctx.close();
  return r;
}
// the model's own page, measured the same way: its drawing
async function baseline(m, path, vw) {
  const k = m + path + vw;
  if (!baseCache[k]) baseCache[k] = samplesOf(m).then(() => measure(`https://${m}.store.jehre.com/${path}`, vw, { modelName: '', city: '' }));
  return baseCache[k];
}
const okLinks = {};
async function linkAlive(m, href) {
  const u = new URL(href);
  if (!/\.store\.jehre\.com$/.test(u.hostname)) return true;
  const p = u.pathname.replace(/^\//, '');
  if (/^(panier|paiement|confirmation)\//.test(p)) return true;
  const k = m + '/' + p;
  if (!(k in okLinks)) okLinks[k] = fetch(SITE(m) + p, { method: 'HEAD' }).then((r) => r.ok).catch(() => false);
  return okLinks[k];
}

/* ------------------------------------------------------------------ 9. the editor's list of pages: every page of the model */
await test('chaque page de chaque modèle (lue sur kreeative.xyz) est dans la liste des pages de l’éditeur', async () => {
  const missing = [];
  for (const m of Object.keys(NAMES)) {
    const seen = new Set(['']), q = [''];
    while (q.length) {
      const p = q.shift();
      const t = await (await fetch(SITE(m) + p)).text();
      for (const [, h] of t.matchAll(/href="([^"#?]*)/g)) {
        if (/^(https?:|mailto|tel|\/\/|\/)/.test(h) || /\.[a-z0-9]{2,5}$/i.test(h)) continue;
        const abs = new URL(h, SITE(m) + p).href; if (!abs.startsWith(SITE(m))) continue;
        const rel = abs.slice(SITE(m).length);
        if (!seen.has(rel)) { seen.add(rel); if (!rel.startsWith('produits/')) q.push(rel); }
      }
    }
    for (const p of seen) {
      if (p.startsWith('produits/') || (TPL[m] && p === TPL[m])) { if (!TPL[m]) missing.push(`${NAMES[m]} : pages produit sans page « Produit »`); continue; }
      if (!PAGES[m].includes(p)) missing.push(`${NAMES[m]} : ${p || 'accueil'}`);
    }
  }
  assert.deepEqual([...new Set(missing)], []);
});

/* ------------------------------------------------------------------ her store, each model, each page, each case */
const JOBS = [];
for (const m of Object.keys(NAMES)) {
  const pages = PAGES[m].filter((p) => p !== TPL[m]);
  const prod = TPL[m] ? [`${TPL[m]}?p=a1`, `${TPL[m]}?p=a2`, `${TPL[m]}?p=a3`] : [];
  for (const p of [...pages, ...prod]) {
    JOBS.push({ m, k: 'l', p, vw: 360 }, { m, k: 'l', p, vw: 390 }, { m, k: 'l', p, vw: 1440 }, { m, k: 'd', p, vw: 360 }, { m, k: 'n', p, vw: 390 });
  }
}
const FOUND = {};
if (!LIVE) {
  await test(`ses boutiques sur les 8 modèles : ${JOBS.length} pages mesurées (3 boutiques, 360 / 390 / 1440 px)`, async () => {
    await pool(JOBS, 6, async (j) => {
      const c = CASES[j.k], s = await samplesOf(j.m), slug = `${j.k}-${j.m}`, path = j.p.replace(/\?.*$/, '');
      const shot = j.vw === 360 && j.k !== 'n' ? `${SHOTS}audit-${slug}-${(path || 'accueil').replace(/\//g, '-').replace(/-$/, '')}${j.p.includes('?') ? '-' + j.p.split('=')[1] : ''}.png` : null;
      const r = await measure(`https://${slug}.store.jehre.com/${j.p}`, j.vw, { modelName: NAMES[j.m], name: c.name, city: c.city, samples: [...s.words, ...s.names].filter((t) => !(KNOWN[j.m] || []).includes(t)) }, { links: j.vw === 390, shot });
      const base = await baseline(j.m, path, j.vw);
      const drawn = new Set((base.issues || []).map((x) => x.sig));
      const where = `${NAMES[j.m]} ${slug} /${j.p} ${j.vw}px`;
      if (r.status !== 200) (FOUND[where] ||= []).push({ kind: 'page', text: 'statut ' + r.status });
      for (const e of r.errors) (FOUND[where] ||= []).push({ kind: 'erreur-js', text: e.slice(0, 160) });
      for (const x of r.issues) {
        const hers = BUG[x.kind] || !drawn.has(x.sig);
        (hers ? (FOUND[where] ||= []) : REPORT.model).push({ ...x, where });
      }
      for (const h of r.links || []) if (!(await linkAlive(j.m, h))) (FOUND[where] ||= []).push({ kind: 'lien-mort', text: h });
    });
    REPORT.found = FOUND;
    const lines = Object.entries(FOUND).flatMap(([w, l]) => l.map((x) => `${w} · ${x.kind} · ${x.text} ${x.detail ? JSON.stringify(x.detail) : ''}`));
    assert.deepEqual(lines, [], lines.length + ' problèmes');
  });

  /* ---------------------------------------------------------------- 6, 7, 9 and the city: inside Jehre's frames */
  for (const m of Object.keys(NAMES)) {
    await test(`${NAMES[m]} dans l’éditeur et l’aperçu : sa ville et son pays (pas Abidjan), son nom, toutes les pages listées ; chaque texte et chaque photo se choisit ; ses tailles s’appliquent sur téléphone ; aucune barre de défilement`, async () => {
      const ctx = await context({ width: 1000, height: 900 });
      const page = await ctx.newPage();
      const errors = []; page.on('pageerror', (e) => errors.push(e.message));
      const probs = [];
      const f0 = STORES[`l-${m}`];
      for (const p of [...PAGES[m], ...(TPL[m] ? [TPL[m]] : [])]) {
        for (const edit of p === '' ? [true, false] : [true]) {
          // « Produit » shows her first product (the editor adds ?p=)
          await page.goto(`http://localhost:${SB_PORT}/cadre/?w=390&u=${encodeURIComponent(SITE(m) + p + (p && p === TPL[m] ? '?p=a1' : ''))}`);
          await page.waitForFunction(() => window.__msgs.some((x) => x && x.jeereConnect === 'ready'), null, { timeout: 20000 });
          const frame = page.frames().find((f) => f.url().startsWith(SITE(m)));
          const send = (fi) => page.evaluate(([f, e, st, key]) => { window.__msgs = []; document.getElementById('f').contentWindow.postMessage({ jeerePreview: key, fiche: f, edit: e, store: st }, '*'); }, [fi, edit, `l-${m}`, m]);
          await send(f0);
          if (edit) await page.waitForFunction(() => window.__msgs.some((x) => x && x.jeereMap), null, { timeout: 15000 });
          await page.waitForTimeout(700);
          const here = `${NAMES[m]} /${p} (${edit ? 'éditeur' : 'aperçu'})`;
          const r = await frame.evaluate(probe, { modelName: NAMES[m], name: LONG, city: 'Yaoundé' });
          for (const x of r.issues) if (x.kind === 'ville-modele' || x.kind === 'nom-modele') probs.push(`${here} · ${x.kind} · ${x.text}`);
          const bar = await frame.evaluate(() => innerWidth - document.documentElement.clientWidth);
          if (bar) probs.push(`${here} · barre de défilement ${bar} px`);
          if (!edit) continue;
          // every text and photo she sees can be picked (what a product card or Jehre writes is chosen elsewhere)
          const loose = await frame.evaluate(() => {
            const vis = (el) => { for (let n = el; n && n !== document.documentElement; n = n.parentElement) { const c = getComputedStyle(n); if (c.display === 'none' || c.visibility === 'hidden') return false; } const b = el.getBoundingClientRect(); return b.width > 1 && b.height > 1; };
            const own = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim());
            const JEHRE = '[data-jeere-shop-name], [data-jeere-page-name], [data-jeere-page-desc], [data-jeere-name], [data-jeere-price], [data-jeere-pickable], [data-jeere-product], [data-jeere-added], [data-jeere-lines], [data-jeere-services], [data-jeere-booking], [data-jeere-appointment], [data-jeere-count], [data-jeere-total], [data-jeere-social], .jb, [data-jeere-note], [data-jeere-gallery], label.paiement, [data-pay], form, dialog, [role="dialog"], [aria-hidden="true"], #panier, .panier, select, option, script, style, noscript, [data-jeere-logo-img]';
            // « Modèle par Kreeative » (and the model's notes signed by Kreeative) is never edited, by rule
            const t = [...document.body.querySelectorAll('*')].filter((el) => own(el) && vis(el) && !el.closest(JEHRE) && !/Kreeative|kreeative\.xyz|^\s*Jehre\s*$/.test(el.textContent) && el.tagName !== 'SUP').map((el) => el.textContent.replace(/\s+/g, ' ').trim().slice(0, 50));
            const i = [...document.images].filter((im) => vis(im) && !im.closest(JEHRE)).map((im) => im.alt || im.src.split('/').pop());
            return [...t.map((x) => 'texte « ' + x + ' »'), ...i.map((x) => 'photo ' + x)];
          });
          for (const x of loose) probs.push(`${here} · ne se choisit pas : ${x}`);
          if (p !== '') continue;
          // her size on a title (smaller) and on a button (larger): applied on the phone, room kept in the button
          const map = await page.evaluate(() => window.__msgs.find((x) => x && x.jeereMap).jeereMap.items);
          // (not her name: it is fitted to its place on a phone, whatever its size)
          const title = map.find((x) => x.kind === 't' && /^h[1-3]$/i.test(x.tag) && x.size >= 22 && x.text.length < 40 && x.text !== LONG);
          const btn = map.find((x) => x.kind === 't' && x.fill !== undefined && x.size > 0 && x.text !== LONG);
          if (!title || !btn) { probs.push(`${here} · pas de titre ou de bouton dans la liste de l’éditeur`); continue; }
          const ts = Math.round(title.size * 0.7), bs = Math.round(btn.size + 4);
          const f1 = structuredClone(f0); f1.store.site.x = { [title.key]: { size: ts }, [btn.key]: { size: bs } };
          await send(f1);
          await page.waitForTimeout(900);
          const got = await frame.evaluate(([tt, bt]) => {
            const find = (t) => [...document.querySelectorAll('h1,h2,h3,a,button,span,p,small,li,label')].find((el) => el.textContent.replace(/\s+/g, '') === t.replace(/\s+/g, ''));
            const a = find(tt), b = find(bt);
            const room = (el) => { const rg = document.createRange(); rg.selectNodeContents(el); const w = rg.getBoundingClientRect(), x = el.getBoundingClientRect(); return [w.left - x.left, x.right - w.right, w.top - x.top, x.bottom - w.bottom].map(Math.round); };
            return { t: a ? parseFloat(getComputedStyle(a).fontSize) : 0, b: b ? parseFloat(getComputedStyle(b).fontSize) : 0, room: b ? room(b) : [] };
          }, [title.text, btn.text]);
          if (Math.round(got.t) !== ts) probs.push(`${here} · taille du titre « ${title.text} » : ${got.t} px au lieu de ${ts}`);
          if (Math.round(got.b) !== bs) probs.push(`${here} · taille du bouton « ${btn.text} » : ${got.b} px au lieu de ${bs}`);
          await page.screenshot({ path: `${SHOTS}audit-editeur-${m}.png` });
        }
      }
      REPORT.editor.push(...probs);
      assert.deepEqual([...probs, ...errors], []);
      await ctx.close();
    });
  }

  /* ---------------------------------------------------------------- 8. the cart and the order */
  for (const m of Object.keys(NAMES)) {
    await test(`${NAMES[m]} : « Ajouter » met son produit au panier, la commande s’ouvre chez elle sur Jehre${RDV[m] ? ' (option produits)' : ''}`, async () => {
      const ctx = await context({ width: 390, height: 844 });
      const page = await ctx.newPage();
      const errors = []; page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`https://l-${m}.store.jehre.com/${TPL[m] ? TPL[m] + '?p=a1' : ''}`);
      await settle(page);
      // MICHOU asks for a size first (its own button, which adds to her cart once a size is chosen)
      const sized = !RDV[m] && !(await page.locator('main [data-jeere-add]').count());
      if (sized) await page.locator('button.size').first().click();
      const add = page.locator(RDV[m] ? '[data-jeere-added="prod01"] [data-jeere-add="a1"]' : sized ? '.pdp__add' : 'main [data-jeere-add]').first();
      await add.waitFor({ timeout: 10000 });
      await add.click();
      if (RDV[m]) await page.waitForURL(/jehre\.com\/b\//, { timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(800);
      const cart = await page.evaluate(() => { try { return window.JeereConnect.cart(); } catch { return null; } }).catch(() => null);
      const at = page.url();
      if (!/jehre\.com\/b\/l-/.test(at)) {
        assert.ok(cart && cart.count >= 1, 'le produit est dans le panier: ' + JSON.stringify(cart));
        assert.ok(cart.lines.some((l) => l.name === 'Claudia Wig'), 'son produit, pas celui du modèle');
        assert.match(cart.url, new RegExp(`^https://jehre\\.com/b/l-${m}/`), 'la commande va chez elle');
      } else assert.match(at, new RegExp(`jehre\\.com/b/l-${m}/panier`));
      assert.deepEqual(errors, []);
      await ctx.close();
    });
  }
}

/* ------------------------------------------------------------------ LIVE: the real stores, read only */
if (LIVE) {
  await test('les vraies boutiques publiées (lecture seule, iPhone 14)', async () => {
    // every published store on a model (the founder's own model stores too), and the sites made for a client
    const stores = (process.env.LIVE_STORES || 'emahairboss-cm:soyeuse,sleekslayhair-studio:minuit,rhorho:michou,seve:seve,soyeuse:soyeuse,michou:michou,anse:anse,regard:regard,vernie:vernie,minuit:minuit,lyzma:,sonia-luxury-hair:').split(',').map((x) => x.split(':'));
    const jobs = [], fiches = {};
    for (const [slug, m] of stores) {
      // her store as her page carries it (window.__JEHRE_STORE__): her name, her city, her products
      const html = await (await fetch(`https://${slug}.store.jehre.com/`)).text().catch(() => '');
      let f = null; try { f = JSON.parse((/window\.__JEHRE_STORE__=(\{[\s\S]*?\});<\/script>/.exec(html) || [])[1] || 'null'); } catch { f = null; }
      const st = (f && f.fiche && f.fiche.store) || {};
      fiches[slug] = { name: String(st.name || ''), city: String(st.city || '').split(',')[0].trim() };
      const prods = ((f && f.fiche && f.fiche.products) || []).map((x) => x && x.id).filter((x) => typeof x === 'string').slice(0, 2);
      for (const p of m ? [...PAGES[m], ...(TPL[m] ? [TPL[m]] : [])] : ['']) {
        if (m && p === TPL[m]) { for (const id of prods) jobs.push({ slug, m, p: `${p}?p=${id}` }); continue; }
        jobs.push({ slug, m, p });
      }
    }
    await pool(jobs, 4, async (j) => {
      const f = fiches[j.slug] || {};
      const own = j.slug === j.m;
      const r = await measure(`https://${j.slug}.store.jehre.com/${j.p}`, 390, { modelName: own || !j.m ? '' : ALL[j.m], name: f.name || '', city: f.city || '' }, { links: true, shot: `${SHOTS}live-${j.slug}-${(j.p.replace(/\?.*/, '') || 'accueil').replace(/\//g, '-').replace(/-$/, '')}${j.p.includes('?') ? '-' + j.p.split('=')[1] : ''}.png` });
      const drawn = new Set();   // (the model's own page cannot be served here: every problem is listed)
      const where = `${j.slug} /${j.p}`;
      if (r.status !== 200) REPORT.live.push({ where, kind: 'page', text: 'statut ' + r.status });
      for (const e of r.errors) REPORT.live.push({ where, kind: 'erreur-js', text: e.slice(0, 160) });
      for (const x of r.issues) REPORT.live.push({ where, ...x, model: !BUG[x.kind] && drawn.has(x.sig) });
      for (const h of r.links || []) if (!(await linkAlive(j.m, h))) REPORT.live.push({ where, kind: 'lien-mort', text: h });
    });
  });
}

/* ---------------------------------------------------------------- a city typed as code never runs (editor and preview) */
await test('Sécurité : une ville écrite comme du code (<img onerror>, « $& ») reste du texte dans l’éditeur et l’aperçu, sur les 8 modèles', async () => {
  const ctx = await context({ width: 1000, height: 900 });
  const page = await ctx.newPage();
  const probs = [];
  const EVIL = '<img src=x onerror="window.__pwned=1">$&$1';
  for (const m of Object.keys(NAMES)) {
    for (const edit of [false, true]) {
      await page.goto(`http://localhost:${SB_PORT}/cadre/?w=390&u=${encodeURIComponent(SITE(m))}`);
      await page.waitForFunction(() => window.__msgs.some((x) => x && x.jeereConnect === 'ready'), null, { timeout: 20000 });
      const frame = page.frames().find((f) => f.url().startsWith(SITE(m)));
      const f0 = structuredClone(STORES[`l-${m}`]); f0.store.city = EVIL;
      // sent twice: the second time the model's texts are put back from what was kept (where the city was written)
      for (let i = 0; i < 2; i++) { await page.evaluate(([f, e, st, key]) => { window.__msgs = []; document.getElementById('f').contentWindow.postMessage({ jeerePreview: key, fiche: f, edit: e, store: st }, '*'); }, [f0, edit, `l-${m}`, m]); await page.waitForTimeout(600); }
      const r = await frame.evaluate(() => ({ pwned: !!window.__pwned, imgs: [...document.querySelectorAll('img')].filter((im) => im.getAttribute('src') === 'x').length }));
      if (r.pwned || r.imgs) probs.push(`${NAMES[m]} (${edit ? 'éditeur' : 'aperçu'}) : code exécuté ou balise ajoutée`);
    }
  }
  await ctx.close();
  assert.deepEqual(probs, []);
});

if (process.env.AUDIT_REPORT) writeFileSync(process.env.AUDIT_REPORT, JSON.stringify(REPORT, null, 1));
await browser.close();
if (app) app.kill();
if (sb) sb.close();
const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed} / ${results.length} tests passés`);
process.exit(failed ? 1 : 0);
