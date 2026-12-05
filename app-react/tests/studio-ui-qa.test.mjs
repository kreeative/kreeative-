// The Studio's UI clean-up (the owner's « Nettoyage UI » checklist), measured in a real browser against the built
// app: at 1024, 1280, 1440 and 1920 px wide and at the canvas' 50, 100 and 200 % zooms, every thumb, stop, colour
// point and handle is measured inside its container, nothing scrolls sideways, the controls are 28 px and the
// section rows 40 px, the « Remplissage » card stays in the window next to its field, Échap gives the focus back.
// Supabase is answered by this file: nothing is read from or written to the real database, nothing is published.
//   node tests/studio-ui-qa.test.mjs   (BASE=http://localhost:3100 by default; SHOTS_DIR for the pictures, ONLY=<regexp>,
//                                        SHOTS_ONLY=1: the pictures without the checks, to compare before / after)
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { realtimeHub, simulateRealtime } from './realtime-sim.mjs';

const require = createRequire(import.meta.url);
const { PNG } = require('pngjs');
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://localhost:3100';
const SHOTS = process.env.SHOTS_DIR ? `${process.env.SHOTS_DIR.replace(/\/?$/, '/')}` : new URL('./shots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

// the Studio's own document functions, to make the site of this test as the Studio does
const dir = mkdtempSync(join(tmpdir(), 'ui-qa-e2e-'));
for (const f of ['studio/doc.ts', 'fonts.ts']) writeFileSync(join(dir, f.split('/').pop()), readFileSync(new URL(`../src/lib/${f}`, import.meta.url), 'utf8'));
const D = await import(join(dir, 'doc.ts'));

const USER = { id: '11111111-2222-4333-8444-555555555555', aud: 'authenticated', role: 'authenticated', email: 'kelly@jehre.com', created_at: '2026-11-01T10:00:00Z', email_confirmed_at: '2026-11-01T10:00:00Z', user_metadata: { first_name: 'Kelly', has_password: true }, app_metadata: {} };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const session = () => ({ access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'refresh', user: USER });
const SITE = 'aaaaaaaa-1111-4222-8333-444444444444';

/** her site: « Départ », with a free circle of 200 × 200 in the banner, filled with a linear gradient (0 % and 100 %) */
function siteDoc() {
  let d = D.startDoc('Awa Beauté');
  const hero = Object.values(d.nodes).find((n) => n.name === 'Bannière');
  const oval = D.makeNode('vector', d.nodes, { name: 'Cercle', vector: { kind: 'oval' } });
  oval.style = { base: { position: 'absolute', left: 500, top: 60, widthMode: 'fixed', width: 200, heightMode: 'fixed', height: 200, fills: [{ kind: 'linear', angle: 45, stops: [{ c: '#FFD84D', p: 0 }, { c: '#E8467C', p: 100 }] }] } };
  d = D.insertNodes(d, hero.id, [oval]);
  return { doc: d, oval: oval.id };
}
const world = () => {
  const s = siteDoc();
  return { calls: [], ids: s, site: { id: SITE, name: 'Awa Beauté', storeId: 's1', slug: 'awa-beaute', storeName: 'Awa Beauté', customDomain: null, doc: s.doc, publishedDoc: null, publishedAt: null, updatedAt: '2026-12-04T09:00:00.000Z' } };
};

async function open(browser, w, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  await simulateRealtime(ctx, realtimeHub());
  await ctx.addInitScript((s) => { try { window.localStorage.setItem('sb-aezchxfvzfoqlvzchqyk-auth-token', JSON.stringify(s)); } catch { /* the sandboxed frames have no storage */ } }, session());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: body === undefined ? '' : JSON.stringify(body) });
  await ctx.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await ctx.route('https://fonts.gstatic.com/**', (route) => route.fulfill({ status: 404, body: '' }));
  await ctx.route('https://jehre.com/**', (route) => route.fulfill({ status: 404, body: '' }));
  await ctx.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', async (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    if (method === 'OPTIONS') return json(route, 204);
    const body = (() => { try { return JSON.parse(req.postData() ?? '{}'); } catch { return {}; } })();
    const p = url.pathname;
    w.calls.push({ method, path: p, body });
    if (p === '/auth/v1/user') return json(route, 200, USER);
    if (p === '/auth/v1/token') return json(route, 200, session());
    if (p === '/rest/v1/stores') return json(route, 200, []);
    if (p === '/rest/v1/store_promos') return json(route, 200, []);
    if (p === '/functions/v1/bookings') return json(route, 200, { ok: false, code: 'store' });
    const fn = p.startsWith('/rest/v1/rpc/') ? p.slice('/rest/v1/rpc/'.length) : '';
    if (fn === 'studio_me') return json(route, 200, true);
    if (fn === 'studio_get') return json(route, 200, body.p_site === SITE ? w.site : null);
    if (fn === 'studio_save') { w.site.doc = body.p_doc; w.site.updatedAt = new Date(Date.parse(w.site.updatedAt) + 60000).toISOString(); return json(route, 200, { ok: true, updatedAt: w.site.updatedAt }); }
    if (fn === 'studio_versions_list') return json(route, 200, []);
    return json(route, 404, { message: 'not mocked' });
  });
  return { ctx, page, errors };
}

const results = [];
let lastPage = null;
const SHOTS_ONLY = !!process.env.SHOTS_ONLY;
async function test(name, fn) {
  if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) return;
  try { await fn(); results.push(['ok', name]); console.log('  ✓', name); }
  catch (e) { results.push(['FAIL', name]); await lastPage?.screenshot({ path: `${SHOTS}qa-echec-${results.length}.png` }).catch(() => {}); console.log('  ✗', name, '\n   ', String(e.message).split('\n').slice(0, process.env.VERBOSE === 'all' ? 1000 : process.env.VERBOSE ? 12 : 1).join('\n    ')); }
}
/** the checks of a run: all of them are gathered, then said at once (so one run lists every problem) */
function checker() {
  const bad = [];
  const ok = (cond, what) => { if (!cond) bad.push(what); };
  return { ok, bad, done: () => { if (!SHOTS_ONLY && bad.length) throw new Error(`${bad.length} problème(s) :\n${bad.join('\n')}`); } };
}
const until = async (cond, what, ms = 5000) => { const t = Date.now(); while (!(await cond())) { if (Date.now() - t > ms) throw new Error(`waited for ${what}`); await new Promise((r) => setTimeout(r, 30)); } };
const frame = (page, bp = 'base') => page.frameLocator(`iframe[data-bp="${bp}"]`);
const style = (page) => page.locator('aside[aria-label="Style"]');
const tools = (page) => page.getByRole('toolbar', { name: 'Outils' });
const r1 = (n) => Math.round(n * 10) / 10;
const fmt = (r) => `[${r1(r.left)},${r1(r.top)} ${r1(r.width)}×${r1(r.height)}]`;
const inside = (a, b, tol = 0.6) => a.left >= b.left - tol && a.top >= b.top - tol && a.right <= b.right + tol && a.bottom <= b.bottom + tol;
const overlap = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;

const browser = await chromium.launch();
async function openEditor(w, viewport) {
  const o = await open(browser, w, viewport);
  lastPage = o.page;
  await o.page.goto(`${BASE}/studio/${SITE}/`);
  await tools(o.page).waitFor({ timeout: 30000 });
  await frame(o.page).locator(`[data-sid="${w.ids.oval}"]`).waitFor();
  await o.page.waitForTimeout(300);
  return o;
}
/** the circle selected (« Calques »), the canvas at a zoom, centred on it */
async function selectCircle(page, zoom = 1) {
  await page.getByRole('tab', { name: 'Calques' }).click();
  await page.getByRole('tree', { name: 'Calques' }).getByText('Cercle', { exact: true }).first().click();
  await style(page).getByText('Cercle').first().waitFor();
  await tools(page).getByRole('button', { name: 'Zoom', exact: true }).click();
  await page.getByRole('menuitem', { name: `Zoom ${zoom * 100} %` }).click();
  await page.waitForTimeout(500);
}

/* ------------------------------------------------------------------ what is measured */
/** the page, the style panel, the bars: rects in the window's pixels */
async function chrome(page) {
  return page.evaluate(() => {
    const R = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
    const de = document.documentElement;
    const left = document.querySelector('aside[aria-label="Pages et calques"]'), right = document.querySelector('aside[aria-label="Style"]');
    const bar = document.querySelector('header');
    const out = { vw: innerWidth, vh: innerHeight, pageScroll: de.scrollWidth - de.clientWidth, bodyScroll: document.body.scrollWidth - document.body.clientWidth, left: R(left), right: R(right), bar: R(bar) };
    out.rightScroll = right ? right.scrollWidth - right.clientWidth : 0;
    out.leftScroll = left ? left.scrollWidth - left.clientWidth : 0;
    // every visible thing of the style panel (its own box: never past the panel's sides)
    out.outside = [];
    if (right) {
      const pr = right.getBoundingClientRect();
      for (const el of right.querySelectorAll('*')) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || el.closest('[hidden],[inert]')) continue;
        if (r.left < pr.left - 0.6 || r.right > pr.right + 0.6) out.outside.push(`${el.tagName.toLowerCase()}${el.getAttribute('aria-label') ? `[${el.getAttribute('aria-label')}]` : ''} «${(el.textContent ?? '').trim().slice(0, 24)}» ${Math.round(r.left)}–${Math.round(r.right)} (panneau ${Math.round(pr.left)}–${Math.round(pr.right)})`);
      }
      // the section rows: their height, their chevron / « + » (inside the row, inside the panel)
      out.groups = [...right.querySelectorAll('section[aria-label]')].map((s) => {
        const head = s.firstElementChild; const btn = head?.querySelector('button[aria-expanded]');
        const chev = btn?.querySelector('svg'); const tool = head && head.children.length > 1 ? head.lastElementChild : null;
        return { name: s.getAttribute('aria-label'), head: R(head), chev: R(chev), tool: R(tool), title: btn ? getComputedStyle(btn).fontSize + ' ' + getComputedStyle(btn).fontWeight : '' };
      });
      // nothing of it scrolls sideways (a choice among a few too wide for its row)
      out.scrollers = [...right.querySelectorAll('*')].filter((el) => el.getBoundingClientRect().width && el.scrollWidth > el.clientWidth + 0.5 && getComputedStyle(el).overflowX !== 'visible' && getComputedStyle(el).textOverflow !== 'ellipsis' && !el.closest('[class*="label"]')).map((el) => `${el.tagName.toLowerCase()}[${el.getAttribute('aria-label') ?? ''}]`);
      // the size line (« Ordinateur · 1200 px et plus »): whole
      const bp = right.querySelector('p > span');
      out.bpLine = bp ? { text: bp.textContent, clipped: bp.scrollWidth > bp.clientWidth + 0.5, r: R(bp) } : null;
      // the fields: 28 px
      out.fields = [...right.querySelectorAll('input:not([type=checkbox]), button[aria-haspopup="listbox"]')].filter((el) => el.getBoundingClientRect().height).map((el) => ({ name: el.getAttribute('aria-label'), h: (el.closest('[class*="num"]') ?? el).getBoundingClientRect().height }));
    }
    const tb = document.querySelector('[role="toolbar"][aria-label="Outils"]');
    out.toolbar = R(tb); out.toolbarScroll = tb ? tb.scrollWidth - tb.clientWidth : 0;
    out.toolButtons = tb ? [...tb.querySelectorAll('button')].map(R) : [];
    const ctx = document.querySelector('[role="toolbar"][aria-label="Actions rapides"]');
    out.ctx = R(ctx); out.ctxButtons = ctx ? [...ctx.querySelectorAll('button')].map((b) => ({ r: R(b), label: b.getAttribute('aria-label') ?? b.textContent })) : [];
    out.ctxScroll = ctx ? ctx.scrollWidth - ctx.clientWidth : 0;
    return out;
  });
}
/** the canvas zone: between the two panels, under the top bar */
const zone = (c) => ({ left: c.left ? c.left.right : 0, right: c.right ? c.right.left : c.vw, top: c.bar ? c.bar.bottom : 0, bottom: c.vh });

/** the selection's overlay of the frame (handles, rotation, its stem, its size), in the window's pixels */
async function overlay(page, bp = 'base') {
  const ifr = page.locator(`iframe[data-bp="${bp}"]`);
  const fb = await ifr.evaluate((f) => { const r = f.getBoundingClientRect(); return { x: r.left, y: r.top, k: r.width / f.offsetWidth }; });
  const raw = await ifr.contentFrame().locator('body').evaluate(() => {
    const R = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height, bw: parseFloat(getComputedStyle(el).borderTopWidth) || parseFloat((/([\d.]+)px\s+inset/.exec(getComputedStyle(el).boxShadow.replace(/rgb[a]?\([^)]*\)\s*/g, '')) ?? [])[1]) || 0, radius: getComputedStyle(el).borderTopLeftRadius }; };
    const ui = document.getElementById('__studio');
    const handles = {}; ui.querySelectorAll('[data-handle]').forEach((h) => { handles[h.getAttribute('data-handle')] = R(h); });
    const stem = ui.querySelector('[data-stem]'); const size = ui.querySelector('[data-size]');
    const anchors = [...ui.querySelectorAll('[data-anchor],[data-ctl]')].map((a) => { const r = a.getBoundingClientRect(); return { kind: a.hasAttribute('data-anchor') ? 'a' : 'c', w: r.width, h: r.height, sw: parseFloat(a.getAttribute('stroke-width')) }; });
    return { handles, stem: stem ? R(stem) : null, size: size ? R(size) : null, anchors };
  });
  const map = (r) => r && ({ left: fb.x + r.left * fb.k, top: fb.y + r.top * fb.k, width: r.width * fb.k, height: r.height * fb.k, right: fb.x + (r.left + r.width) * fb.k, bottom: fb.y + (r.top + r.height) * fb.k, bw: r.bw * fb.k, radius: r.radius });
  const handles = Object.fromEntries(Object.entries(raw.handles).map(([k, v]) => [k, map(v)]));
  return { k: fb.k, handles, stem: map(raw.stem), size: map(raw.size), anchors: raw.anchors.map((a) => ({ ...a, w: a.w * fb.k, h: a.h * fb.k, sw: a.sw * fb.k })) };
}
const shapeRect = async (page, id) => {
  const ifr = page.locator('iframe[data-bp="base"]');
  const fb = await ifr.evaluate((f) => { const r = f.getBoundingClientRect(); return { x: r.left, y: r.top, k: r.width / f.offsetWidth }; });
  const r = await ifr.contentFrame().locator(`[data-sid="${id}"]`).evaluate((el) => { const b = el.getBoundingClientRect(); return { left: b.left, top: b.top, width: b.width, height: b.height }; });
  return { left: fb.x + r.left * fb.k, top: fb.y + r.top * fb.k, width: r.width * fb.k, height: r.height * fb.k, right: fb.x + (r.left + r.width) * fb.k, bottom: fb.y + (r.top + r.height) * fb.k };
};

/** the « Remplissage » card: its box, its parts */
async function card(page) {
  return page.evaluate(() => {
    const R = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
    const c = document.querySelector('[role="dialog"][aria-label="Remplissage"]');
    if (!c) return null;
    const field = document.querySelector('aside[aria-label="Style"] button[aria-expanded="true"][aria-haspopup="dialog"]');
    const q = (s) => c.querySelector(s);
    const head = c.firstElementChild;
    const seg = c.querySelector('[role="group"][aria-label="Type de remplissage"]');
    const angle = c.querySelector('input[aria-label="Angle du dégradé"]')?.parentElement;
    const stops = [...c.querySelectorAll('[role="group"][aria-label="Arrêts du dégradé"] [role="slider"]')];
    const bar = c.querySelector('[role="group"][aria-label="Arrêts du dégradé"]');
    const sv = c.querySelector('[role="slider"][aria-label$="clarté et intensité"]');
    const hue = c.querySelector('[role="slider"][aria-label$=": teinte"]');
    const alpha = c.querySelector('[role="slider"][aria-label$=": opacité"]');
    const code = c.querySelector('button[aria-label*=": format"]')?.parentElement?.parentElement;
    const cs = getComputedStyle(c);
    const kids = [...c.querySelectorAll('*')].filter((el) => el.getBoundingClientRect().width && !el.closest('[role="slider"]') && el.getAttribute('role') !== 'slider');
    return {
      box: R(c), field: R(field), pad: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map(parseFloat), scroll: c.scrollWidth - c.clientWidth,
      outside: kids.filter((el) => { const r = el.getBoundingClientRect(), b = c.getBoundingClientRect(); return r.left < b.left + 15.5 - (el === head || head.contains(el) ? 0 : 0) || r.right > b.right - 15.5; }).map((el) => `${el.tagName.toLowerCase()} «${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 20)}»`).slice(0, 6),
      head: R(head), title: R(head?.querySelector('b')), close: R(head?.querySelector('button')), titleFont: head ? getComputedStyle(head.querySelector('b')).fontSize : '',
      seg: R(seg), segButtons: seg ? [...seg.querySelectorAll('button')].map((b) => ({ r: R(b), clipped: b.scrollWidth > b.clientWidth + 0.5, text: b.textContent })) : [],
      pill: R(seg?.querySelector('[data-pill]')),
      angle: angle ? { r: R(angle), parts: [...angle.children].map((x) => { const r = x.getBoundingClientRect(); return { cy: r.top + r.height / 2, tag: x.tagName, pos: getComputedStyle(x).position }; }) } : null,
      bar: R(bar), stops: stops.map((s) => ({ ...R(s), bw: getComputedStyle(s).borderTopWidth, on: s.hasAttribute('data-on'), shadow: getComputedStyle(s).boxShadow })),
      sv: R(sv?.parentElement), svThumb: R(sv), hue: R(hue?.parentElement), hueThumb: R(hue), alpha: R(alpha?.parentElement), alphaThumb: R(alpha),
      code: code ? [...code.children].map((x) => ({ r: R(x), label: x.getAttribute('aria-label') ?? x.querySelector('[aria-label]')?.getAttribute('aria-label') })) : [],
      hint: (() => { const h = [...c.querySelectorAll('span')].find((s) => /Cliquez la barre/.test(s.textContent ?? '')); return h ? { r: R(h), lh: getComputedStyle(h).lineHeight, ws: getComputedStyle(h).whiteSpace } : null; })(),
    };
  });
}

/** a thumb pushed to the end of its band with the keyboard (Maj + flèches, then the arrows) */
async function pushKeys(loc, keys, n = 30) { await loc.focus(); for (let i = 0; i < n; i++) for (const k of keys) await loc.press(k); }

/* ------------------------------------------------------------------ the runs */
const SIZES = [{ width: 1024, height: 768 }, { width: 1280, height: 800 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }];

for (const vp of SIZES) {
  await test(`${vp.width} : panneau droit, carte « Remplissage » (dégradé, curseurs, point couleur), barre du bas, poignées aux zooms 50/100/200`, async () => {
    const w = world();
    const { page, ctx, errors } = await openEditor(w, vp);
    const { ok, bad, done } = checker();
    const tag = (s) => `${vp.width} · ${s}`;
    ok(true, '');
    // ---------------------------------------------------------------- the canvas at each zoom: handles, rotation, size, bars
    const widths = [];
    for (const z of [0.5, 1, 2]) {
      await selectCircle(page, z);
      const c = await chrome(page);
      const Z = zone(c);
      ok(c.pageScroll <= 0 && c.bodyScroll <= 0, tag(`zoom ${z * 100} % : la page défile sur le côté (${c.pageScroll})`));
      // the bottom bar: whole, inside the canvas zone with 16 px, never wider than its content
      ok(c.toolbar.left >= Z.left + 15.5 && c.toolbar.right <= Z.right - 15.5, tag(`zoom ${z * 100} % : barre du bas ${fmt(c.toolbar)} hors de la zone du canevas ${Math.round(Z.left)}–${Math.round(Z.right)}`));
      ok(c.toolbarScroll <= 0, tag('barre du bas : contenu rogné'));
      ok(c.toolButtons.every((b) => inside(b, c.toolbar)), tag('barre du bas : une icône coupée'));
      widths.push(Math.round(c.toolbar.width));
      // the bar above the selection: whole, in the canvas zone
      if (c.ctx) {
        ok(c.ctx.left >= Z.left + 7.5 && c.ctx.right <= Z.right - 7.5 && c.ctx.top >= Z.top - 0.5, tag(`zoom ${z * 100} % : barre « Actions rapides » ${fmt(c.ctx)} hors de la zone ${Math.round(Z.left)}–${Math.round(Z.right)}`));
        ok(c.ctxButtons.every((b) => inside(b.r, c.ctx)), tag(`zoom ${z * 100} % : barre « Actions rapides » : un bouton coupé`));
        ok(Math.abs(c.ctx.height - 40) <= 0.6, tag(`barre « Actions rapides » : hauteur ${r1(c.ctx.height)} (40 attendu)`));
        ok(c.ctxButtons.every((b) => Math.abs(b.r.height - 28) <= 0.6), tag(`barre « Actions rapides » : boutons de ${c.ctxButtons.map((b) => r1(b.r.height)).join('/')} px (28 attendu)`));
      }
      // the handles: 8 of them, 8 px on the screen, 1 px edge, centred on the outline, whatever the zoom
      const o = await overlay(page);
      const sr = await shapeRect(page, w.ids.oval);
      const H = o.handles;
      const eight = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
      ok(eight.every((h) => H[h]), tag(`zoom ${z * 100} % : il manque des poignées (${Object.keys(H).join(',')})`));
      for (const h of eight.filter((x) => H[x])) {
        const r = H[h];
        ok(Math.abs(r.width - 8) <= 0.5 && Math.abs(r.height - 8) <= 0.5, tag(`zoom ${z * 100} % : poignée ${h} de ${r1(r.width)}×${r1(r.height)} à l’écran (8 attendu)`));
        ok(Math.abs(r.bw - 1) <= 0.3, tag(`zoom ${z * 100} % : bord de la poignée ${h} de ${r1(r.bw)} px (1 attendu)`));
        const cx = h.includes('w') ? sr.left : h.includes('e') ? sr.right : sr.left + sr.width / 2;
        const cy = h.includes('n') ? sr.top : h.includes('s') ? sr.bottom : sr.top + sr.height / 2;
        ok(Math.abs(r.left + r.width / 2 - cx) <= 0.75 && Math.abs(r.top + r.height / 2 - cy) <= 0.75, tag(`zoom ${z * 100} % : poignée ${h} pas centrée sur le contour`));
      }
      // the rotation: a stem of 24 px from the top of the middle handle, a circle of 10 px; nothing on top of another
      if (H.rot && H.n) {
        ok(!overlap(H.rot, H.n), tag(`zoom ${z * 100} % : la poignée de rotation chevauche la poignée du haut`));
        ok(Math.abs(H.rot.width - 10) <= 0.5, tag(`zoom ${z * 100} % : rotation de ${r1(H.rot.width)} px (10 attendu)`));
        if (o.stem) {
          ok(Math.abs(o.stem.bottom - H.n.top) <= 0.75, tag(`zoom ${z * 100} % : la tige part de ${r1(o.stem.bottom)}, pas du bord de la poignée (${r1(H.n.top)})`));
          ok(Math.abs(o.stem.height - 24) <= 0.75, tag(`zoom ${z * 100} % : tige de ${r1(o.stem.height)} px (24 attendu)`));
          ok(Math.abs(o.stem.top - H.rot.bottom) <= 0.75, tag(`zoom ${z * 100} % : la tige ne touche pas le cercle`));
          // centred, to the pixel: the stem's blue line on the screen sits on the middle handle's and the circle's centre
          const mid = H.n.left + H.n.width / 2;
          ok(Math.abs(H.rot.left + H.rot.width / 2 - mid) <= 0.25, tag(`zoom ${z * 100} % : le cercle de rotation n’est pas centré sur la poignée du haut`));
          const png = PNG.sync.read(await page.screenshot({ clip: { x: H.n.left - 4, y: o.stem.top + o.stem.height / 2 - 2, width: H.n.width + 8, height: 4 } }));
          const cols = []; for (let x = 0; x < png.width; x++) { const i = (Math.floor(png.height / 2) * png.width + x) * 4; const [r, g, b] = [png.data[i], png.data[i + 1], png.data[i + 2]]; if (b > 180 && r < 150 && b - r > 80) cols.push(x); }
          const line = cols.length ? (cols[0] + cols[cols.length - 1] + 1) / 2 / 2 : NaN;   // device px → css px (×2)
          ok(Math.abs(line - (H.n.width / 2 + 4)) <= 0.5, tag(`zoom ${z * 100} % : la tige est à ${r1(line - H.n.width / 2 - 4)} px du centre de la poignée`));
        } else ok(false, tag('la tige de rotation n’est pas marquée (data-stem)'));
      } else ok(false, tag(`zoom ${z * 100} % : pas de poignée de rotation`));
      // its size: centred on the selection, 8 px under it
      if (o.size) {
        ok(Math.abs(o.size.left + o.size.width / 2 - (sr.left + sr.width / 2)) <= 1, tag(`zoom ${z * 100} % : étiquette de taille pas centrée`));
        ok(Math.abs(o.size.top - (sr.bottom + 8)) <= 1 || Math.abs(o.size.bottom - (sr.top - 8)) <= 1, tag(`zoom ${z * 100} % : étiquette de taille à ${r1(o.size.top - sr.bottom)} px du cadre (8 attendu)`));
      } else ok(false, tag('pas d’étiquette de taille (data-size)'));
      if (vp.width === 1280 && z === 1) {
        await page.screenshot({ path: `${SHOTS}poignees-cercle-1280.png`, clip: { x: sr.left - 60, y: sr.top - 70, width: sr.width + 120, height: sr.height + 130 } });
      }
    }
    ok(new Set(widths).size === 1, tag(`la barre du bas change de largeur au zoom (${widths.join(' / ')})`));
    // the selection pushed against the style panel: its bar stays whole, inside the canvas
    {
      const c0 = await chrome(page);
      const sr = await shapeRect(page, w.ids.oval);
      await page.mouse.move(c0.left.right + 40, c0.vh / 2);
      // (in a few steps: one wheel turn moves the canvas by a bounded amount)
      for (let i = 0, cur = sr; i < 10 && cur.right < c0.right.left - 60; i++) {
        await page.mouse.wheel(-Math.min(300, c0.right.left - cur.right + 40), 0);
        await page.waitForTimeout(150);
        cur = await shapeRect(page, w.ids.oval);
      }
      await page.waitForTimeout(400);
      const c = await chrome(page), Z = zone(c), sr2 = await shapeRect(page, w.ids.oval);
      ok(sr2.right > c.right.left - 120, tag(`le cercle n’a pas été poussé contre le panneau (${Math.round(sr2.right)})`));
      ok(!!c.ctx, tag('sélection contre le panneau : pas de barre « Actions rapides »'));
      if (c.ctx) {
        ok(c.ctx.left >= Z.left + 7.5 && c.ctx.right <= Z.right - 7.5, tag(`sélection contre le panneau : barre « Actions rapides » ${fmt(c.ctx)} hors de la zone ${Math.round(Z.left)}–${Math.round(Z.right)}`));
        ok(c.ctxScroll <= 0 && c.ctxButtons.every((b) => inside(b.r, c.ctx)), tag('sélection contre le panneau : un bouton de la barre coupé'));
      }
    }
    if (vp.width === 1024) {
      const c = await chrome(page);
      await page.screenshot({ path: `${SHOTS}barre-bas-1024.png`, clip: { x: 0, y: c.toolbar.top - 20, width: vp.width, height: vp.height - c.toolbar.top + 20 } });
    }
    // « Modifier les points »: its bar whole before, its points the same handle as the others
    await selectCircle(page, 1);
    {
      const c = await chrome(page);
      if (vp.width === 1280) await page.screenshot({ path: `${SHOTS}barre-modifier-points-1280.png`, clip: { x: c.ctx.left - 40, y: c.ctx.top - 16, width: Math.min(vp.width - c.ctx.left + 40, c.ctx.width + 80), height: 72 } }).catch(() => {});
      await page.getByRole('toolbar', { name: 'Actions rapides' }).getByRole('button', { name: 'Modifier les points' }).click();
      await page.waitForTimeout(300);
      const o = await overlay(page);
      const an = o.anchors.filter((a) => a.kind === 'a'), ct = o.anchors.filter((a) => a.kind === 'c');
      ok(an.length >= 4, tag(`« Modifier les points » : ${an.length} points`));
      ok(an.every((a) => Math.abs(a.w - 8) <= 0.6 && Math.abs(a.sw - 1) <= 0.3), tag(`« Modifier les points » : points de ${[...new Set(an.map((a) => `${r1(a.w)}/${r1(a.sw)}`))].join(', ')} (8 px, bord 1 attendu)`));
      ok(ct.every((a) => Math.abs(a.w - 8) <= 0.6 && Math.abs(a.sw - 1) <= 0.3), tag(`« Modifier les points » : leviers de ${[...new Set(ct.map((a) => `${r1(a.w)}/${r1(a.sw)}`))].join(', ')} (8 px, bord 1 attendu)`));
      if (vp.width === 1280) { const sr = await shapeRect(page, w.ids.oval); await page.screenshot({ path: `${SHOTS}modifier-points-cercle-1280.png`, clip: { x: sr.left - 60, y: sr.top - 60, width: sr.width + 120, height: sr.height + 120 } }); }
      await page.keyboard.press('Escape');
      await frame(page).locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
      await page.waitForTimeout(200);
    }

    // ---------------------------------------------------------------- the style panel
    await selectCircle(page, 1);
    const c = await chrome(page);
    ok(c.right.left >= 0 && c.right.right <= c.vw + 0.5, tag(`panneau droit ${fmt(c.right)} hors de la fenêtre (${c.vw})`));
    ok(c.rightScroll <= 0, tag(`panneau droit : barre horizontale (${c.rightScroll})`));
    ok(c.outside.length === 0, tag(`panneau droit : ${c.outside.length} élément(s) dépassent : ${c.outside.slice(0, 4).join(' ; ')}`));
    ok(!c.scrollers.length, tag(`panneau droit : contenu qui défile sur le côté : ${c.scrollers.join(', ')}`));
    ok(c.bpLine && !c.bpLine.clipped, tag(`en-tête de taille coupé : ${c.bpLine?.text}`));
    for (const g of c.groups) {
      ok(Math.abs(g.head.height - 40) <= 0.6, tag(`ligne « ${g.name} » : ${r1(g.head.height)} px (40 attendu)`));
      ok(g.chev && g.chev.right <= c.right.right - 11.5 && g.chev.width > 0, tag(`ligne « ${g.name} » : chevron hors de vue`));
      if (g.tool) ok(g.tool.right <= c.right.right - 11.5 && Math.abs(g.tool.width - 28) <= 0.6, tag(`ligne « ${g.name} » : « + » de ${g.tool && r1(g.tool.width)} px ou hors de vue`));
    }
    ok(new Set(c.groups.map((g) => g.title)).size === 1, tag(`lignes de section de styles différents : ${[...new Set(c.groups.map((g) => g.title))].join(' / ')}`));
    const badFields = c.fields.filter((f) => Math.abs(f.h - 28) > 0.6);
    ok(!badFields.length, tag(`champs pas à 28 px : ${badFields.slice(0, 4).map((f) => `${f.name} ${r1(f.h)}`).join(', ')}`));
    if (vp.width === 1280) await style(page).screenshot({ path: `${SHOTS}panneau-droit-1280.png` });

    // ---------------------------------------------------------------- the « Remplissage » card
    const fills = style(page).locator('section[aria-label="Remplissage"]');
    const fieldBtn = fills.getByRole('button', { name: /^Remplissage 1 : / });
    await fieldBtn.scrollIntoViewIfNeeded();
    await fieldBtn.click();
    const dlg = page.getByRole('dialog', { name: 'Remplissage' });
    await dlg.waitFor();
    await page.waitForTimeout(350);
    let k = await card(page);
    ok(inside(k.box, { left: 8, top: 8, right: vp.width - 8, bottom: vp.height - 8 }), tag(`carte ${fmt(k.box)} hors de la fenêtre (marge 8)`));
    ok(Math.abs(k.box.width - 320) <= 0.6, tag(`carte de ${r1(k.box.width)} px (320 attendu)`));
    ok(k.pad.every((p) => p === 16), tag(`marges intérieures de la carte ${k.pad.join('/')} (16 attendu)`));
    // anchored: beside the panel at 8 px, level with its field (or moved just enough to stay in the window)
    const wantTop = Math.max(8, Math.min(k.field.top, vp.height - k.box.height - 8));
    ok(Math.abs(k.box.right - (c.right.left - 8)) <= 1, tag(`carte pas à 8 px du panneau (${r1(c.right.left - k.box.right)})`));
    ok(Math.abs(k.box.top - wantTop) <= 1, tag(`carte loin de son champ : haut ${r1(k.box.top)}, champ ${r1(k.field.top)}`));
    ok(k.outside.length === 0, tag(`carte : touche le bord : ${k.outside.join(', ')}`));
    ok(k.scroll <= 0, tag('carte : barre horizontale'));
    ok(k.close && Math.abs(k.close.width - 28) <= 0.6 && Math.abs(k.close.height - 28) <= 0.6, tag(`bouton Fermer ${k.close && fmt(k.close)} (28×28 attendu)`));
    ok(k.title && k.close && Math.abs((k.title.top + k.title.height / 2) - (k.close.top + k.close.height / 2)) <= 1, tag('titre et Fermer pas sur la même ligne'));
    ok(k.titleFont === '14px', tag(`titre de la carte en ${k.titleFont} (14 px attendu)`));
    // the kind of fill: 32 px, its choices 24 px, apart, whole
    ok(Math.abs(k.seg.height - 32) <= 0.6, tag(`onglets du remplissage : ${r1(k.seg.height)} px (32 attendu)`));
    ok(k.segButtons.every((b) => Math.abs(b.r.height - 24) <= 0.6), tag(`onglets : ${k.segButtons.map((b) => r1(b.r.height)).join('/')} px (24 attendu)`));
    ok(k.segButtons.every((b) => !b.clipped), tag(`onglets coupés : ${k.segButtons.filter((b) => b.clipped).map((b) => b.text).join(', ')}`));
    ok(k.segButtons.every((b, i) => i === 0 || b.r.left >= k.segButtons[i - 1].r.right - 0.5), tag('onglets qui se chevauchent'));
    ok(k.segButtons.every((b) => b.r.left >= k.seg.left + 3.5 && b.r.right <= k.seg.right - 3.5), tag('onglets contre le bord du contrôle (4 px attendus)'));
    ok(k.pill && k.segButtons.some((b) => Math.abs(b.r.left - k.pill.left) <= 0.6 && Math.abs(b.r.width - k.pill.width) <= 0.6), tag('la pilule ne remplit pas son onglet'));
    // the angle: one 28 px field, its letter, figure and ° on one line, in the flow
    ok(k.angle && Math.abs(k.angle.r.height - 28) <= 0.6, tag(`angle : ${k.angle && r1(k.angle.r.height)} px`));
    ok(k.angle && k.angle.parts.every((p) => Math.abs(p.cy - (k.angle.r.top + k.angle.r.height / 2)) <= 1 && p.pos === 'static'), tag(`angle : lettre, valeur et ° pas alignés (${k.angle?.parts.map((p) => `${p.tag} ${r1(p.cy)} ${p.pos}`).join(', ')})`));
    ok(k.hint && k.hint.ws !== 'nowrap' && k.hint.lh === '16px' && k.hint.r.right <= k.box.right - 15.5, tag(`texte d’aide : interligne ${k.hint?.lh}, ${k.hint?.ws}`));
    // the stops: one look, 16 × 24, a 2 px edge, inside the bar
    ok(k.stops.length === 2, tag(`${k.stops.length} arrêts`));
    ok(k.stops.every((s) => Math.abs(s.width - 16) <= 0.6 && Math.abs(s.height - 24) <= 0.6), tag(`arrêts de ${k.stops.map((s) => `${r1(s.width)}×${r1(s.height)}`).join(', ')} (16×24 attendu)`));
    ok(new Set(k.stops.map((s) => s.bw)).size === 1 && k.stops[0].bw === '2px', tag(`bords des arrêts ${k.stops.map((s) => s.bw).join('/')} (2 px partout)`));
    ok(k.stops.every((s) => inside(s, { left: k.bar.left, right: k.bar.right, top: -1e9, bottom: 1e9 })), tag(`un arrêt sort de la barre ${fmt(k.bar)} : ${k.stops.map(fmt).join(', ')}`));
    ok(Math.abs(k.stops[0].left - k.bar.left) <= 0.6 && Math.abs(k.stops[1].right - k.bar.right) <= 0.6, tag('arrêts à 0 % et 100 % pas au bord de la barre'));
    // the hue and the opacity at both ends, the colour point at the 4 corners: always inside
    const body = dlg;
    const hue = body.getByRole('slider', { name: /: teinte$/ }), alpha = body.getByRole('slider', { name: /: opacité$/ }), sv = body.getByRole('slider', { name: /clarté et intensité$/ });
    // (dragged past both ends with the mouse: the drag goes on, held at the end)
    const pull = async (band, x, y) => {
      const b = band; await page.mouse.move(b.left + b.width / 2, b.top + b.height / 2); await page.mouse.down();
      await page.mouse.move(x, y, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(60);
    };
    for (const [nm, end] of [['teinte', 0], ['teinte', 1], ['opacité', 0], ['opacité', 1]]) {
      k = await card(page);
      const band = nm === 'teinte' ? k.hue : k.alpha;
      await pull(band, end ? band.right + 60 : band.left - 60, band.top + band.height / 2);
      k = await card(page);
      const t = nm === 'teinte' ? k.hueThumb : k.alphaThumb, b = nm === 'teinte' ? k.hue : k.alpha;
      ok(inside(t, b), tag(`pouce ${nm} (${end ? 100 : 0} %) ${fmt(t)} hors de sa piste ${fmt(b)}`));
      ok(Math.abs((end ? t.right : t.left) - (end ? b.right : b.left)) <= 0.6, tag(`pouce ${nm} (${end ? 100 : 0} %) pas au bout de sa piste`));
      ok(Math.abs(t.width - 16) <= 0.6, tag(`pouce ${nm} de ${r1(t.width)} px (16 attendu)`));
      ok(inside(t, k.box), tag(`pouce ${nm} hors de la carte`));
    }
    for (const corner of [['ArrowLeft', 'ArrowUp'], ['ArrowRight', 'ArrowUp'], ['ArrowRight', 'ArrowDown'], ['ArrowLeft', 'ArrowDown']]) {
      k = await card(page);
      await pull(k.sv, corner[0] === 'ArrowLeft' ? k.sv.left - 40 : k.sv.right + 40, corner[1] === 'ArrowUp' ? k.sv.top - 40 : k.sv.bottom + 40);
      // the keyboard after it: held at the corner too
      await pushKeys(sv, corner.map((x) => `Shift+${x}`), 2);
      await page.waitForTimeout(60);
      k = await card(page);
      ok(inside(k.svThumb, k.sv), tag(`point couleur (${corner.join('+')}) ${fmt(k.svThumb)} hors du carré ${fmt(k.sv)}`));
      ok(Math.abs(k.svThumb.width - 16) <= 0.6, tag(`point couleur de ${r1(k.svThumb.width)} px (16 attendu)`));
      const tx = corner[0] === 'ArrowLeft' ? k.sv.left : k.sv.right - 16, ty = corner[1] === 'ArrowUp' ? k.sv.top : k.sv.bottom - 16;
      ok(Math.abs(k.svThumb.left - tx) <= 0.6 && Math.abs(k.svThumb.top - ty) <= 0.6, tag(`point couleur (${corner.join('+')}) pas contre le coin`));
    }
    // the bottom line: HEX, its code, its opacity, the eyedropper: 28 px, one line
    const heights = k.code.map((x) => r1(x.r.height));
    ok(k.code.length >= 3 && heights.every((h) => Math.abs(h - 28) <= 0.6), tag(`ligne du bas : hauteurs ${heights.join('/')} (28 attendu)`));
    ok(k.code.every((x) => Math.abs(x.r.top - k.code[0].r.top) <= 0.6), tag('ligne du bas : pas sur une ligne'));
    const drop = k.code.find((x) => x.label === 'Pipette');
    if (drop) ok(Math.abs(drop.r.width - 28) <= 0.6, tag(`pipette de ${r1(drop.r.width)} px (28×28 attendu)`));
    ok(k.code.every((x, i) => i === 0 || Math.abs(x.r.left - k.code[i - 1].r.right - 8) <= 0.6), tag(`ligne du bas : écarts ${k.code.slice(1).map((x, i) => r1(x.r.left - k.code[i].r.right)).join('/')} (8 attendu)`));
    if (vp.width === 1280) {
      // the bars put back to a middle value (the picture), then the card alone
      k = await card(page); await pull(k.sv, k.sv.left + k.sv.width * .7, k.sv.top + k.sv.height * .2);
      k = await card(page); await pull(k.hue, k.hue.left + k.hue.width * .12, k.hue.top + 8);
      k = await card(page); await pull(k.alpha, k.alpha.right - 4, k.alpha.top + 8);
      await page.waitForTimeout(100);
      k = await card(page);
      await page.screenshot({ path: `${SHOTS}popover-degrade-1280.png`, clip: { x: Math.max(0, k.box.left - 12), y: Math.max(0, k.box.top - 12), width: Math.min(vp.width - Math.max(0, k.box.left - 12), c.right.right - k.box.left + 24), height: Math.min(vp.height - Math.max(0, k.box.top - 12), k.box.height + 24) } });
      await page.screenshot({ path: `${SHOTS}studio-1280-remplissage.png` });
    }
    // Échap: the card closes, the focus goes back to its field
    await page.keyboard.press('Escape');
    await dlg.waitFor({ state: 'detached' });
    ok(await fieldBtn.evaluate((b) => document.activeElement === b), tag('Échap : le focus ne revient pas au champ'));
    // one card at a time: the stroke's colour opened, then the fill's: one dialog only
    await fieldBtn.click(); await dlg.waitFor();
    await page.keyboard.press('Escape'); await dlg.waitFor({ state: 'detached' });

    assert.deepEqual(errors, []);
    if (bad.length) console.log(`    (${vp.width}) ${bad.length} écart(s)`);
    done();
    await ctx.close();
  });
}

await browser.close();
const failed = results.filter((r) => r[0] === 'FAIL');
console.log(`\n${results.length - failed.length} ok, ${failed.length} en échec`);
process.exit(failed.length ? 1 : 0);
