// The motion system (the owner's spec of 4 Dec 2026), checked in a real browser against the built app: the tokens,
// « reduce motion » turned into fades, ONE selection pill, menus that close with their animation on every path, a
// loading button that keeps its width, nothing longer than 400 ms in the editor, a drag that stays 1:1.
// Supabase is answered by this file: nothing is read from or written to the real database, nothing is published.
//   node tests/motion.test.mjs     (BASE=http://localhost:3100 by default; SHOTS_DIR, VIDEO_DIR for the pictures and the film)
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

// the Studio's own document functions, to make the site of this test as the Studio does
const dir = mkdtempSync(join(tmpdir(), 'motion-e2e-'));
for (const f of ['studio/doc.ts', 'fonts.ts']) writeFileSync(join(dir, f.split('/').pop()), readFileSync(new URL(`../src/lib/${f}`, import.meta.url), 'utf8'));
const D = await import(join(dir, 'doc.ts'));

const USER = { id: '11111111-2222-4333-8444-555555555555', aud: 'authenticated', role: 'authenticated', email: 'kelly@jehre.com', created_at: '2026-11-01T10:00:00Z', email_confirmed_at: '2026-11-01T10:00:00Z', user_metadata: { first_name: 'Kelly', has_password: true }, app_metadata: {} };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const session = () => ({ access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'refresh', user: USER });
const SITE = 'aaaaaaaa-1111-4222-8333-444444444444';

/** her site: « Départ », with a free frame at the top of the page holding a free square (to drag) */
function siteDoc() {
  let d = D.startDoc('Awa Beauté');
  const root = d.pages[0].root;
  const frame = D.makeNode('frame', d.nodes, { name: 'Zone libre' });
  frame.style = { base: { widthMode: 'fixed', width: 600, heightMode: 'fixed', height: 400, fill: '#F3E9DC' } };
  d = D.insertNodes(d, root, [frame], 0);
  const sq = D.makeNode('rect', d.nodes, { name: 'Carré' });
  sq.style = { base: { position: 'absolute', left: 40, top: 40, widthMode: 'fixed', width: 120, heightMode: 'fixed', height: 120, fill: '#8A5A3B' } };
  d = D.insertNodes(d, frame.id, [sq]);
  return { doc: d, frame: frame.id, square: sq.id };
}

const world = () => {
  const s = siteDoc();
  return {
    calls: [], ids: s, hold: { save: 0, publish: 0 },
    site: { id: SITE, name: 'Awa Beauté', storeId: 's1', slug: 'awa-beaute', storeName: 'Awa Beauté', customDomain: null, doc: s.doc, publishedDoc: null, publishedAt: null, updatedAt: '2026-12-04T09:00:00.000Z' },
  };
};

async function open(browser, w, { reducedMotion = 'no-preference', video } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: video ? 1 : 2, reducedMotion, ...(video ? { recordVideo: { dir: video, size: { width: 1440, height: 900 } } } : {}) });
  // the live room (chantier 9): answered here, alone (nothing reaches the real service)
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
    if (fn === 'studio_version_save') { await new Promise((r) => setTimeout(r, w.hold.save)); return json(route, 200, 'v1'); }
    if (fn === 'studio_publish') { await new Promise((r) => setTimeout(r, w.hold.publish)); return json(route, 200, { ok: true, publishedAt: new Date().toISOString() }); }
    return json(route, 404, { message: 'not mocked' });
  });
  return { ctx, page, errors };
}

const results = [];
let lastPage = null;
async function test(name, fn) {
  if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) return;
  try { await fn(); results.push(['ok', name]); console.log('  ✓', name); }
  catch (e) { results.push(['FAIL', name]); await lastPage?.screenshot({ path: `${SHOTS}motion-echec-${results.length}.png` }).catch(() => {}); console.log('  ✗', name, '\n   ', String(e.message).split('\n').slice(0, process.env.VERBOSE ? 12 : 1).join('\n    ')); }
}
const until = async (cond, what, ms = 5000) => { const t = Date.now(); while (!(await cond())) { if (Date.now() - t > ms) throw new Error(`waited for ${what}`); await new Promise((r) => setTimeout(r, 30)); } };
const frame = (page, bp = 'base') => page.frameLocator(`iframe[data-bp="${bp}"]`);

const browser = await chromium.launch();
async function openEditor(w, opts) {
  const o = await open(browser, w, opts);
  lastPage = o.page;
  await o.page.goto(`${BASE}/studio/${SITE}/`);
  await o.page.getByRole('toolbar', { name: 'Outils' }).waitFor({ timeout: 30000 });
  await frame(o.page).locator(`[data-sid="${w.ids.square}"]`).waitFor();
  await o.page.waitForTimeout(300);
  return o;
}
const tools = (page) => page.getByRole('toolbar', { name: 'Outils' });
const zoomBtn = (page) => tools(page).getByRole('button', { name: 'Zoom', exact: true });
/** a portal menu of the Studio (by its label), whatever its state (open or playing its way out) */
const menuEl = (page, label) => page.locator(`body > [aria-label="${label}"]`);

await test('tokens: the durations, the easings and the three springs are CSS variables of the app', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  // (the built CSS may write 120ms as .12s)
  const t = await page.evaluate(() => { const cs = getComputedStyle(document.documentElement); const ms = (v) => (/^[\d.]+s$/.test(v) ? `${Math.round(parseFloat(v) * 1000)}ms` : v); return Object.fromEntries(['--dur-instant', '--dur-fast', '--dur-base', '--dur-panel', '--dur-modal', '--dur-page', '--ease-out', '--ease-in-out', '--ease-in', '--ease-press', '--spring-snappy', '--spring-soft', '--spring-bouncy', '--m-k'].map((k) => [k, ms(cs.getPropertyValue(k).trim())])); });
  assert.deepEqual([t['--dur-instant'], t['--dur-fast'], t['--dur-base'], t['--dur-panel'], t['--dur-modal'], t['--dur-page']], ['80ms', '120ms', '180ms', '240ms', '280ms', '320ms']);
  assert.match(t['--ease-out'], /cubic-bezier\(\s*\.22,\s*1,\s*\.36,\s*1\s*\)/);
  assert.match(t['--ease-in-out'], /cubic-bezier\(\s*\.65,\s*0,\s*\.35,\s*1\s*\)/);
  assert.match(t['--ease-in'], /cubic-bezier\(\s*\.55,\s*0,\s*1,\s*\.45\s*\)/);
  assert.match(t['--ease-press'], /cubic-bezier\(\s*\.34,\s*1\.56,\s*\.64,\s*1\s*\)/);
  for (const k of ['--spring-snappy', '--spring-soft', '--spring-bouncy']) assert.match(t[k], /^linear\(0, .*, 1\)$/, k);
  assert.equal(t['--m-k'], '1');
  assert.deepEqual(errors, []); await ctx.close();
});

await test('reduce motion: every movement becomes a 120 ms fade (a menu only fades, no scale, no travel)', async () => {
  // a menu half way through its opening: travel and scale normally, only opacity with « reduce motion »
  const sample = async (page) => {
    await zoomBtn(page).click();
    const m = menuEl(page, 'Zoom');
    await m.waitFor();
    return m.evaluate((el) => {
      const a = el.getAnimations()[0];
      a.pause(); a.currentTime = Number(a.effect.getTiming().duration) * 0.4;
      const cs = getComputedStyle(el);
      const d = getComputedStyle(document.documentElement).getPropertyValue('--dur-panel').trim();
      return { duration: a.effect.getTiming().duration, transform: cs.transform, opacity: Number(cs.opacity), dur: /^[\d.]+s$/.test(d) ? `${Math.round(parseFloat(d) * 1000)}ms` : d };
    });
  };
  const w = world();
  const a = await openEditor(w);
  const normal = await sample(a.page);
  assert.equal(normal.duration, 180, 'a menu opens in 180 ms');
  assert.notEqual(normal.transform, 'none', 'it moves');
  assert.ok(normal.opacity < 1);
  await a.ctx.close();
  const w2 = world();
  const b = await openEditor(w2, { reducedMotion: 'reduce' });
  const less = await sample(b.page);
  assert.equal(less.duration, 120, 'a 120 ms fade');
  assert.ok(less.transform === 'none' || less.transform === 'matrix(1, 0, 0, 1, 0, 0)', `no travel, no scale (${less.transform})`);
  assert.ok(less.opacity > 0 && less.opacity < 1, 'it fades');
  assert.equal(less.dur, '120ms');
  await b.page.keyboard.press('Escape');
  // the canvas frames too: a selection's box only fades (no scale)
  await frame(b.page).locator(`[data-sid="${w2.ids.square}"]`).click();
  const boxAnim = await frame(b.page).locator('#__studio > div').first().evaluate((el) => {
    const a = el.getAnimations()[0]; if (!a) return null;
    a.pause(); a.currentTime = 40;
    return { transform: getComputedStyle(el).transform, opacity: Number(getComputedStyle(el).opacity) };
  });
  if (boxAnim) assert.ok(boxAnim.transform === 'none' && boxAnim.opacity < 1, `the box only fades (${JSON.stringify(boxAnim)})`);
  assert.deepEqual(b.errors, []); await b.ctx.close();
});

await test('the tools: ONE pill slides between them; 4 fast clicks end on the right tool, never two pills, never a blink', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const bar = tools(page);
  assert.equal(await bar.locator('[data-pill]').count(), 1);
  // sample the pill on every frame while clicking fast
  await page.evaluate(() => {
    const bar = document.querySelector('[role="toolbar"][aria-label="Outils"]');
    window.__pill = { counts: new Set(), minOpacity: 1, stop: false };
    const tick = () => { const ps = bar.querySelectorAll('[data-pill]'); window.__pill.counts.add(ps.length); ps.forEach((p) => { window.__pill.minOpacity = Math.min(window.__pill.minOpacity, Number(getComputedStyle(p).opacity)); }); if (!window.__pill.stop) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  for (const name of ['Cadre', 'Texte', 'Image', 'Main']) await bar.getByRole('button', { name, exact: true }).click({ delay: 0 });
  await page.waitForTimeout(450);
  const s = await page.evaluate(() => { window.__pill.stop = true; return { counts: [...window.__pill.counts], min: window.__pill.minOpacity }; });
  assert.deepEqual(s.counts, [1], 'always one pill');
  assert.equal(s.min, 1, 'it never blinks');
  const where = async () => page.evaluate(() => {
    const bar = document.querySelector('[role="toolbar"][aria-label="Outils"]');
    const p = bar.querySelector('[data-pill]').getBoundingClientRect(), on = bar.querySelector('[data-tool-btn][aria-pressed="true"]');
    const r = on.getBoundingClientRect();
    return { tool: on.getAttribute('aria-label'), dx: Math.abs(p.left - r.left), dy: Math.abs(p.top - r.top), dw: Math.abs(p.width - r.width) };
  });
  let at = await where();
  assert.equal(at.tool, 'Main');
  assert.ok(at.dx < 1 && at.dy < 1 && at.dw < 1, `the pill on « Main » (${JSON.stringify(at)})`);
  // a shape by its key: the pill goes to « Formes », which shows that shape
  await page.keyboard.press('o');
  await page.waitForTimeout(450);
  at = await where();
  assert.equal(at.tool, 'Formes'); assert.ok(at.dx < 1 && at.dw < 1, 'the pill on « Formes »');
  // the keyboard moves the same pill
  await page.keyboard.press('Escape');
  await page.waitForTimeout(450);
  at = await where();
  assert.equal(at.tool, 'Sélection'); assert.ok(at.dx < 1, 'back on « Sélection »');
  assert.equal(await bar.locator('[data-pill]').count(), 1);
  // « Pages · Calques · Insérer · Ressources »: one pill too (the left panel's tabs; the right one has its own)
  const tabs = page.getByRole('complementary', { name: 'Pages et calques' }).getByRole('tablist');
  assert.equal(await tabs.locator('[data-pill]').count(), 1);
  await tabs.getByRole('tab', { name: 'Insérer' }).click();
  await page.waitForTimeout(450);
  const t = await tabs.evaluate((el) => { const p = el.querySelector('[data-pill]').getBoundingClientRect(), r = el.querySelector('[aria-selected="true"]').getBoundingClientRect(); return Math.abs(p.left - r.left) + Math.abs(p.width - r.width); });
  assert.ok(t < 1, 'the tab pill under « Insérer »');
  assert.deepEqual(errors, []); await ctx.close();
});

await test('menus close with their animation on every path: Échap, a click outside, a choice; the context menu too', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const closingThen = async (label, how, what) => {
    const m = menuEl(page, label);
    await m.waitFor();
    await page.waitForTimeout(220);
    await how();
    // just after: still there, playing its way out (no role any more: the keyboard is free), then gone
    const s = await m.evaluate((el) => ({ closing: el.hasAttribute('data-closing'), role: el.getAttribute('role'), anim: el.getAnimations().map((a) => a.animationName) }));
    assert.equal(s.closing, true, `${what}: it plays its way out`);
    assert.equal(s.role, null, `${what}: no longer a menu for the keyboard`);
    assert.ok(s.anim.includes('m-pop-out'), `${what}: the closing animation (${s.anim})`);
    await until(async () => (await m.count()) === 0, `${what}: gone`, 1000);
  };
  await zoomBtn(page).click();
  await closingThen('Zoom', () => page.keyboard.press('Escape'), 'Échap');
  await zoomBtn(page).click();
  await closingThen('Zoom', () => page.mouse.click(1000, 760), 'a click outside');
  // a click in the canvas' frames closes it too
  await zoomBtn(page).click();
  await closingThen('Zoom', () => frame(page).locator(`[data-sid="${w.ids.square}"]`).click(), 'a click in the canvas');
  await zoomBtn(page).click();
  await closingThen('Zoom', () => page.getByRole('menuitem', { name: 'Zoom 50 %' }).click(), 'a choice');
  // a menu grows from its trigger: its origin is at the trigger's middle
  await zoomBtn(page).click();
  const o = await menuEl(page, 'Zoom').evaluate((el) => getComputedStyle(el).transformOrigin);
  assert.match(o, /px/, 'a transform origin at the trigger');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  // the right-click menu
  const sq = frame(page).locator(`[data-sid="${w.ids.square}"]`);
  await sq.click({ button: 'right' });
  await closingThen('Menu de l’élément', () => page.keyboard.press('Escape'), 'the context menu, Échap');
  // the house list of the style panel
  await sq.click();
  assert.deepEqual(errors, []); await ctx.close();
});

await test('loading buttons keep their width (the words fade, a spinner in their place); then a check', async () => {
  const w = world();
  w.hold.save = 700; w.hold.publish = 700;
  const { page, ctx, errors } = await openEditor(w);
  // the kit's button (« Versions » › « Enregistrer »)
  await page.getByRole('button', { name: 'Versions' }).click();
  const save = page.getByRole('dialog', { name: 'Versions' }).getByRole('button', { name: 'Enregistrer' });
  await save.waitFor();
  await page.waitForTimeout(300);
  const w0 = (await save.boundingBox()).width;
  await save.click();
  await until(async () => (await save.getAttribute('aria-busy')) === 'true', 'busy');
  const w1 = (await save.boundingBox()).width;
  assert.ok(Math.abs(w1 - w0) < 0.5, `the same width (${w0} → ${w1})`);
  await until(async () => (await save.getAttribute('aria-busy')) === null, 'done', 3000);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  // the app's button (« Publier » › « Publier maintenant »): busy, the same width, then its check
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  const go = page.getByRole('dialog', { name: 'Publier' }).getByRole('button', { name: 'Publier maintenant' });
  await go.waitFor();
  await page.waitForTimeout(300);
  const g0 = await go.boundingBox();
  await go.click();
  await until(async () => (await go.getAttribute('aria-busy')) === 'true', 'publishing');
  const g1 = await go.boundingBox();
  assert.ok(Math.abs(g1.width - g0.width) < 0.5 && Math.abs(g1.height - g0.height) < 0.5, `the same size (${g0.width} → ${g1.width})`);
  await until(async () => (await go.getAttribute('data-state')) === 'done', 'its check', 3000);
  assert.equal(await go.locator('svg path').count() >= 1, true);
  const g2 = await go.boundingBox();
  assert.ok(Math.abs(g2.width - g0.width) < 0.5, 'the same width with its check');
  await page.getByText('Site publié.').waitFor({ timeout: 3000 });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('the editor: no transition or animation longer than 400 ms (loops aside), panels and menus open', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  await frame(page).locator(`[data-sid="${w.ids.square}"]`).click();
  await zoomBtn(page).click();
  await menuEl(page, 'Zoom').waitFor();
  const longest = async () => page.evaluate(() => {
    const ms = (v) => v.split(',').map((x) => { x = x.trim(); return x.endsWith('ms') ? parseFloat(x) : parseFloat(x) * 1000; });
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el);
      const t = ms(cs.transitionDuration), d = ms(cs.transitionDelay);
      t.forEach((v, i) => { if (v + Math.max(0, d[i % d.length] || 0) > 400) out.push(`${el.className || el.tagName} transition ${v}ms`); });
      if (cs.animationName !== 'none') {
        const ad = ms(cs.animationDuration), it = cs.animationIterationCount.split(',');
        ad.forEach((v, i) => { if (v > 400 && (it[i % it.length] || '').trim() !== 'infinite') out.push(`${el.className || el.tagName} animation ${cs.animationName} ${v}ms`); });
      }
    }
    for (const a of document.getAnimations()) { const tm = a.effect?.getTiming(); if (tm && tm.iterations !== Infinity && Number(tm.duration) + Number(tm.delay || 0) > 400) out.push(`waapi ${a.animationName ?? ''} ${tm.duration}ms`); }
    return out;
  });
  let bad = await longest();
  assert.deepEqual(bad, [], 'nothing above 400 ms');
  // the frames' overlay too
  const inFrame = await frame(page).locator('html').evaluate(() => document.getAnimations().filter((a) => { const t = a.effect.getTiming(); return t.iterations !== Infinity && Number(t.duration) > 400; }).length);
  assert.equal(inFrame, 0);
  await page.keyboard.press('Escape');
  // a sheet
  await page.getByRole('button', { name: 'Raccourcis' }).click();
  await page.getByRole('dialog', { name: 'Raccourcis' }).waitFor();
  bad = await longest();
  assert.deepEqual(bad, [], 'nothing above 400 ms, a sheet open');
  assert.deepEqual(errors, []); await ctx.close();
});

await test('a drag on the canvas is 1:1: the element stays under the pointer at every step, with a lift shadow', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  await page.keyboard.press('Control+0');          // 100 %: one screen pixel is one pixel of the page
  await page.waitForTimeout(300);
  const base = frame(page);
  const sq = base.locator(`[data-sid="${w.ids.square}"]`);
  const box = await page.locator('iframe[data-bp="base"]').boundingBox();
  const k = box.width / 1200;
  const rect = async () => sq.evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  // select it (the frame first, then the square inside)
  await sq.click(); await sq.click();
  await until(async () => (await base.locator('#__studio [data-handle]').count()) >= 8, 'the square selected');
  const r0 = await rect();
  const start = { x: box.x + (r0.x + 30) * k, y: box.y + (r0.y + 30) * k };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  const steps = [[10, 2], [20, 5], [31, 9], [42, 13], [55, 17], [63, 20]];
  for (const [dx, dy] of steps) {
    await page.mouse.move(start.x + dx * k, start.y + dy * k);
    const r = await rect();
    const snapped = await base.locator('#__studio [data-guide="v"], #__studio [data-guide="h"]').count();
    const ex = r.x - r0.x - dx, ey = r.y - r0.y - dy;
    if (!snapped) assert.ok(Math.abs(ex) <= 1 && Math.abs(ey) <= 1, `under the pointer at +${dx}, +${dy} (off by ${ex.toFixed(1)}, ${ey.toFixed(1)})`);
    else assert.ok(Math.abs(ex) <= 7 && Math.abs(ey) <= 7, 'a snap moves it by a few pixels at most');
  }
  assert.equal(await base.locator('[data-lift]').count(), 1, 'a shadow under it while it moves');
  await page.mouse.up();
  await until(async () => (await base.locator('[data-lift]').count()) === 0, 'the shadow goes', 1000);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('a section of the style panel folds: its height moves, its chevron turns, then it is gone', async () => {
  const w = world();
  const { page, ctx, errors } = await openEditor(w);
  const sq = frame(page).locator(`[data-sid="${w.ids.square}"]`);
  await sq.click(); await sq.click();
  const panel = page.locator('aside[aria-label="Style"]');
  const head = panel.getByRole('button', { name: 'Position', exact: true });
  await head.waitFor();
  await page.waitForTimeout(400);     // the panel of the second click (the square) is the one measured, not the first one's
  const group = panel.locator('section[aria-label="Position"]');
  const h0 = (await group.boundingBox()).height;
  await head.click();
  // its content fades first, then its height goes: some heights in between are seen
  const seen = [];
  for (let i = 0; i < 12; i++) { seen.push((await group.boundingBox()).height); await page.waitForTimeout(20); }
  assert.ok(seen.some((h) => h < h0 - 10 && h > 50), `heights in between (${h0} → ${seen.map(Math.round).join(', ')})`);
  await page.waitForTimeout(300);
  const h1 = (await group.boundingBox()).height;
  assert.ok(h1 < 60, `folded (${h1})`);
  assert.equal(await head.getAttribute('aria-expanded'), 'false');
  await head.click();
  await page.waitForTimeout(350);
  const h2 = (await group.boundingBox()).height;
  assert.ok(Math.abs(h2 - h0) < 2, 'open again, the same height');
  assert.deepEqual(errors, []); await ctx.close();
});

/* the evidence: two pictures and a short film (rapid tool switching with the pill, a menu opening and closing, a
   section folding) */
if (process.env.VIDEO_DIR) await test('evidence: pictures and a film', async () => {
  const out = process.env.VIDEO_DIR;
  mkdirSync(out, { recursive: true });
  const w = world();
  const { page, ctx } = await openEditor(w, { video: out });
  await page.waitForTimeout(500);
  const bar = tools(page);
  for (const name of ['Cadre', 'Stack', 'Texte', 'Rectangle', 'Ovale', 'Étoile', 'Sélection']) { await bar.getByRole('button', { name, exact: true }).click(); await page.waitForTimeout(90); }
  await page.waitForTimeout(400);
  for (const name of ['Plume', 'Main', 'Sélection']) { await bar.getByRole('button', { name, exact: true }).click(); await page.waitForTimeout(260); }
  await page.screenshot({ path: join(out, 'motion-01-outils-pastille.png') });
  await zoomBtn(page).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(out, 'motion-02-menu-ouvert.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  const sq = frame(page).locator(`[data-sid="${w.ids.square}"]`);
  await sq.click(); await sq.click();
  await page.waitForTimeout(500);
  const head = page.locator('aside[aria-label="Style"]').getByRole('button', { name: 'Position', exact: true });
  await head.click(); await page.waitForTimeout(600);
  await head.click(); await page.waitForTimeout(600);
  await page.getByRole('complementary', { name: 'Pages et calques' }).getByRole('tablist').getByRole('tab', { name: 'Pages' }).click(); await page.waitForTimeout(300);
  await page.getByRole('complementary', { name: 'Pages et calques' }).getByRole('tablist').getByRole('tab', { name: 'Calques' }).click(); await page.waitForTimeout(500);
  const v = page.video();
  await ctx.close();
  if (v) { const p = await v.path(); writeFileSync(join(out, 'motion.webm'), readFileSync(p)); }
});

await browser.close();
const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed} / ${results.length} tests passés`);
process.exit(failed ? 1 : 0);
