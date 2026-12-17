// Her store on a designer model, on a phone: her name in place of the model's (SOYEUSE draws its name in ornamental
// letters), fitted to the screen with a margin, never cut; the connector loaded from jehre.com; outlined buttons with
// room around their words; a size she gives a text applies on a phone too; no scroll bar inside Jehre's frames.
// The built app is started here (port 3197) with JEERE_SB_URL pointing at a stand-in Supabase served by this file
// (port 3198): nothing real is read or written. The model's page itself is read on kreeative.xyz (as the live site does).
//   node tests/brand-fit.test.mjs        (npm run build first)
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
const CONNECT = readFileSync(new URL('../../concepts/jeere/connect/jeere-connect.js', import.meta.url), 'utf8');
const PORT = 3197, SB_PORT = 3198;
const BASE = `http://localhost:${PORT}`;

const LONG = 'EMAHAIRBOSS.CM', SHORT = 'AWA';
// the newsletter shown (a seller's is hidden until she shows it): its button is measured below
const brandSite = { b: { bg: '#750E41', btnBg: '#750E41', shape: 'pill', btnText: '#111111', btnStyle: 'outline' }, h: { '*news': 'show' } };
const fiche = (name, site = brandSite) => ({ version: 3, store: { name, model: 'soyeuse', city: 'Yaoundé', site }, products: [] });
const STORES = { 'ema-test': fiche(LONG), 'awa-test': fiche(SHORT, {}) };
// every designer model, with a long name: her name everywhere the model wrote its own (never the model's)
const MODELS = { seve: 'SÈVE', soyeuse: 'SOYEUSE', michou: 'MICHOU', anse: 'ANSE', regard: 'REGARD', vernie: 'VERNIE', minuit: 'MINUIT' };
const LONGNAME = 'BOUTIQUE LONGUENOM.CI';
for (const m of Object.keys(MODELS)) STORES['m-' + m] = { version: 3, store: { name: LONGNAME, model: m, city: 'Abidjan' }, products: [] };
// her product on a model's product page: her description (her own line breaks), her category; the model's samples go
const MY_DESC = 'Raw replica hair, coupe carré body wave.\n- Taille 18\n- 210g';
const PAGES = { seve: ['gel-vanille', 'p1'], soyeuse: ['tissage-ondule', 'p1'], anse: ['citrine', 'p1'], michou: ['tshirt-racing', 'p4'] };
for (const [m, [, id]] of Object.entries(PAGES)) {
  STORES['d-' + m] = { version: 3, store: { name: 'EMA', model: m, city: 'Yaoundé' }, products: [{ id, name: 'Claudia Wig', price: 30000, category: 'Perruque', description: MY_DESC }] };
  STORES['e-' + m] = { version: 3, store: { name: 'EMA', model: m, city: 'Yaoundé' }, products: [{ id, name: 'Claudia Wig', price: 30000, category: '', description: '' }] };
}
const modelOf = (slug) => (slug && /^[mde]-/.test(slug) ? slug.slice(2) : STORES[slug] ? 'soyeuse' : null);
const row = (slug) => ({ id: 'id-' + slug, slug, fiche: STORES[slug], show_badge: true, published: true, published_at: '2026-11-01T10:00:00Z', custom_domain: null, domain_status: 'none', updated_at: '2026-11-01T10:00:00Z' });

const sb = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const url = new URL(req.url, 'http://x');
    const b = (() => { try { return JSON.parse(body || '{}'); } catch { return {}; } })();
    const send = (status, data, type = 'application/json') => { res.writeHead(status, { 'content-type': type }); res.end(type === 'application/json' ? JSON.stringify(data) : data); };
    // the editor's frame: her site in a phone-wide window, given her store as the editor gives it
    if (url.pathname === '/cadre/') return send(200, `<!doctype html><meta charset="utf-8"><body style="margin:0"><iframe id="f" style="width:${url.searchParams.get('w') || 390}px;height:800px;border:0" src="https://${url.searchParams.get('s')}.store.jehre.com/"></iframe><script>window.__msgs=[];addEventListener('message',function(e){window.__msgs.push(e.data)});</script>`, 'text/html');
    if (url.pathname === '/rest/v1/stores') {
      const slug = (url.searchParams.get('slug') || '').replace(/^eq\./, '');
      return send(200, STORES[slug] ? [row(slug)] : []);
    }
    if (url.pathname === '/rest/v1/rpc/studio_published') return send(200, false);
    if (url.pathname === '/rest/v1/rpc/store_model') return send(200, modelOf(b.p_slug));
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
  try { await fn(); results.push(['ok', name]); console.log('  ✓', name); }
  catch (e) { results.push(['FAIL', name]); console.log('  ✗', name, '\n   ', String(e.message).split('\n').slice(0, 6).join('\n    ')); }
}
const browser = await chromium.launch();

/** A context where <slug>.store.jehre.com is answered by the app (/vitrine/), the connector by this repository's. */
async function context(viewport, mobile = true) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile });
  const loaded = [];
  await ctx.route(/\/connect\/jeere-(connect|booking)\.js/, (route) => {
    const u = route.request().url(); loaded.push(u);
    if (!u.startsWith('https://jehre.com/')) return route.fulfill({ status: 404, body: '' });
    if (/booking/.test(u)) return route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
    route.fulfill({ status: 200, contentType: 'application/javascript', body: CONNECT });
  });
  await ctx.route('https://jehre.com/api/**', (route) => route.fulfill({ status: 204, body: '' }));
  await ctx.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await ctx.route(/^https:\/\/[a-z0-9-]+\.store\.jehre\.com\//, async (route) => {
    const u = new URL(route.request().url());
    const r = await fetch(`${BASE}/vitrine${u.pathname}?hote=${u.hostname}`, { redirect: 'manual' });
    route.fulfill({ status: r.status, contentType: r.headers.get('content-type') || 'text/html', body: await r.text() });
  });
  return { ctx, loaded };
}
// what the words take on the screen (not their box): left and right gaps to the screen's edges
const gaps = (frame, sel) => frame.evaluate((s) => [...document.querySelectorAll(s)].map((el) => {
  const rg = document.createRange(); rg.selectNodeContents(el); const r = rg.getBoundingClientRect(), vw = window.top === window.self ? Math.min(innerWidth, screen.width) : innerWidth;
  return { text: el.textContent.trim(), left: r.left, right: vw - r.right, fs: parseFloat(getComputedStyle(el).fontSize), sw: document.documentElement.scrollWidth, vw };
}), sel);
// the room between a button's words and its outline
const room = (frame, text) => frame.evaluate((t) => {
  const el = [...document.querySelectorAll('button, a')].find((x) => x.textContent.trim().toLowerCase() === t.toLowerCase());
  const rg = document.createRange(); rg.selectNodeContents(el); const w = rg.getBoundingClientRect(), b = el.getBoundingClientRect();
  return { l: w.left - b.left, r: b.right - w.right, t: w.top - b.top, b: b.bottom - w.bottom, fs: parseFloat(getComputedStyle(el).fontSize), right: innerWidth - b.right };
}, text);
const settle = async (page) => { await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(1200); };

for (const w of [390, 360]) {
  await test(`SOYEUSE at ${w} px: her name in the header, the banner and the footer, inside the screen with 16 px on each side; the connector from jehre.com`, async () => {
    const { ctx, loaded } = await context({ width: w, height: 844 });
    const page = await ctx.newPage();
    await page.goto('https://ema-test.store.jehre.com/');
    await settle(page);
    const html = await page.content();
    assert.doesNotMatch(html, /[-]/, 'no ornamental letter left: the model’s name is gone');
    assert.ok(loaded.length && loaded.every((u) => u.startsWith('https://jehre.com/connect/')), 'the connector comes from jehre.com: ' + loaded.join(', '));
    const all = [...await gaps(page, '.head .logo__mark'), ...await gaps(page, '.hero__brand'), ...await gaps(page, '.foot .logo__mark')];
    assert.equal(all.length, 3);
    for (const g of all) {
      assert.equal(g.text, LONG);
      assert.ok(g.left >= 15.5 && g.right >= 15.5, `${g.text} too close to the edge: ${Math.round(g.left)} / ${Math.round(g.right)} px`);
      assert.ok(g.fs >= 18, 'still readable');
      assert.equal(g.sw, w, 'the page is not wider than the screen');
    }
    // the newsletter's button: its words never touch its outline, nor the button the screen's edge
    const s = await room(page, "S'inscrire");
    assert.ok(s.l >= 9.5 && s.r >= 9.5 && s.t >= 5 && s.b >= 5, 'room in the button: ' + JSON.stringify(s));
    assert.ok(s.right >= 15.5, 'the button is not against the edge');
    // her dark background: the model's dark words on it are made readable (« Par » of « Par catégorie »)
    const dark = await page.evaluate(() => { const h = [...document.querySelectorAll('h2')].find((x) => /cat[ée]gorie/i.test(x.textContent)); return h ? getComputedStyle(h).color : ''; });
    assert.equal(dark, 'rgb(255, 255, 255)');
    await page.screenshot({ path: `${SHOTS}brand-fit-${w}-haut.png` });
    await page.evaluate(() => document.querySelector('.foot').scrollIntoView());
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}brand-fit-${w}-pied.png` });
    await ctx.close();
  });
}


for (const [m, NAME] of Object.entries(MODELS)) {
  await test(`${NAME} at 360 px: the store's name replaces the model's in the header, the banner and the footer, never cut, never wider than the screen`, async () => {
    const { ctx, loaded } = await context({ width: 360, height: 800 });
    const page = await ctx.newPage();
    await page.goto(`https://m-${m}.store.jehre.com/`);
    await settle(page);
    assert.ok(loaded.length && loaded.every((u) => u.startsWith('https://jehre.com/connect/')), 'the connector comes from jehre.com');
    const r = await page.evaluate(([name, model]) => {
      const vis = (el) => { const c = getComputedStyle(el); const b = el.getBoundingClientRect(); return c.display !== 'none' && c.visibility !== 'hidden' && b.width > 0 && b.height > 0; };
      const zones = [...document.querySelectorAll('header, footer, .hero, [class*="hero"], .logo, .logo__mark, .brand, [class*="brand"]')].filter(vis);
      const text = zones.map((z) => z.innerText).join(' \n ');
      // the model's name as a name (in capitals); SÈVE also wrote its logo in small letters (« sève »). A word of a
      // sentence (« votre regard ») is not her shop's name and stays.
      const re = new RegExp('(^|[^\\p{L}])' + model + '(?![\\p{L}])', model === 'SÈVE' ? 'iu' : 'u');
      const named = [...document.querySelectorAll('body *')].filter((el) => vis(el) && el.children.length === 0 && el.textContent.trim().toUpperCase() === name);
      const edges = named.map((el) => { const rg = document.createRange(); rg.selectNodeContents(el); const b = rg.getBoundingClientRect(); return { left: b.left, right: innerWidth - b.right }; });
      return { modelSeen: re.test(text), nameSeen: named.length, pua: /[-]/.test(document.body.innerText), sw: document.documentElement.scrollWidth, vw: innerWidth, edges };
    }, [LONGNAME, NAME]);
    assert.equal(r.pua, false, 'no ornamental letter of the model left');
    assert.equal(r.modelSeen, false, `${NAME} still shown in the header, banner or footer`);
    assert.ok(r.nameSeen >= 1, 'her name is shown');
    assert.equal(r.sw, r.vw, 'the page is not wider than the screen');
    for (const e of r.edges) assert.ok(e.left >= 15.5 && e.right >= 15.5, `her name too close to the edge: ${Math.round(e.left)} / ${Math.round(e.right)} px`);
    await page.screenshot({ path: `${SHOTS}brand-fit-modele-${m}.png` });
    await ctx.close();
  });
}

await test('a short name keeps the size of the model’s logo (made smaller only when it does not fit)', async () => {
  const { ctx } = await context({ width: 390, height: 844 });
  const page = await ctx.newPage();
  await page.goto('https://awa-test.store.jehre.com/');
  await settle(page);
  const [g] = await gaps(page, '.head .logo__mark');
  assert.equal(g.text, SHORT);
  assert.equal(g.fs, 50, 'the model’s 50 px');
  await ctx.close();
});

await test('in the editor’s phone frame: her size of a text applies (smaller and larger, the name stays inside); a button keeps room around its words; no scroll bar', async () => {
  const { ctx } = await context({ width: 1000, height: 900 }, false);
  const page = await ctx.newPage();
  await page.goto(`http://localhost:${SB_PORT}/cadre/?s=ema-test&w=390`);
  const fr = page.frameLocator('#f');
  await fr.locator('.hero__brand').waitFor();
  await page.waitForFunction(() => window.__msgs.some((m) => m && m.jeereConnect === 'ready'));
  const frame = page.frames().find((f) => f.url().startsWith('https://ema-test.store.jehre.com/'));
  const send = (f, edit = true) => page.evaluate(([fi, e]) => { window.__msgs = []; document.getElementById('f').contentWindow.postMessage({ jeerePreview: 'ema-test', fiche: fi, edit: e, store: 'ema-test' }, '*'); }, [f, edit]);
  await send(STORES['ema-test']);
  await page.waitForFunction(() => window.__msgs.some((m) => m && m.jeereMap));
  const map = await page.evaluate(() => window.__msgs.find((m) => m && m.jeereMap).jeereMap.items);
  const hero = map.find((x) => x.kind === 't' && x.text === LONG && x.tag === 'p');
  const btn = map.find((x) => x.kind === 't' && /^s'inscrire$/i.test(x.text));
  assert.ok(hero && btn, 'the banner’s name and the button are in the editor’s list');
  const withSizes = (sizes) => { const f = structuredClone(STORES['ema-test']); f.store.site = { ...f.store.site, x: sizes }; return f; };
  await page.waitForTimeout(600);
  const fitted = (await gaps(frame, '.hero__brand'))[0];
  assert.ok(fitted.fs < 60, 'too wide at the model’s size: made smaller to fit');
  // smaller than the fitted size, twice: each one shows (the fitted size used to come back)
  for (const n of [30, 26, 34]) {
    await send(withSizes({ [hero.key]: { size: n } }));
    await page.waitForTimeout(500);
    const g = (await gaps(frame, '.hero__brand'))[0];
    assert.equal(Math.round(g.fs), n, `her size ${n} px on the phone`);
  }
  // larger than the screen allows: as large as fits, with its margin
  await send(withSizes({ [hero.key]: { size: 120 } }));
  await page.waitForTimeout(500);
  const big = (await gaps(frame, '.hero__brand'))[0];
  assert.ok(big.left >= 15.5 && big.right >= 15.5 && big.fs > 30, 'as large as fits: ' + JSON.stringify(big));
  // the button, its words smaller and larger: room kept around them
  for (const n of [8, 16]) {
    await send(withSizes({ [btn.key]: { size: n } }));
    await page.waitForTimeout(500);
    const s = await room(frame, "S'inscrire");
    assert.equal(Math.round(s.fs), n);
    assert.ok(s.l >= 9.5 && s.r >= 9.5 && s.t >= 5.5 && s.b >= 5.5, `room in the button at ${n} px: ` + JSON.stringify(s));
  }
  // no scroll bar inside Jehre's frame (it still scrolls)
  const bar = await frame.evaluate(() => { const d = document.documentElement; return { bar: window.innerWidth - d.clientWidth, can: d.scrollHeight > d.clientHeight }; });
  assert.equal(bar.bar, 0, 'no scroll bar'); assert.ok(bar.can, 'the page still scrolls');
  await page.screenshot({ path: `${SHOTS}brand-fit-editeur.png` });
  await ctx.close();
});

for (const [m, [path]] of Object.entries(PAGES)) {
  await test(`${MODELS[m]}: on the page of her product, her description (her lines kept) in place of the model's; its sample details go; her category above the name`, async () => {
    const { ctx } = await context({ width: 390, height: 844 });
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`https://d-${m}.store.jehre.com/produits/${path}/`);
    await settle(page);
    const shown = await page.evaluate(() => {
      const desc = [...document.querySelectorAll('[data-jeere-product] p')].find((p) => p.textContent.startsWith('Raw replica'));
      const vis = (e) => !!e && getComputedStyle(e).display !== 'none';
      return {
        desc: desc ? desc.textContent : '', lines: desc ? desc.getBoundingClientRect().height / parseFloat(getComputedStyle(desc).lineHeight || '20') : 0, pre: desc ? getComputedStyle(desc).whiteSpace : '',
        samples: [...document.querySelectorAll('[data-jeere-product] [class*="__specs"], [data-jeere-product] [class*="__details"], [data-jeere-product] [class*="__matiere"]')].filter(vis).length,
        text: document.querySelector('main').innerText,
      };
    });
    assert.equal(shown.desc, 'Raw replica hair, coupe carré body wave.\n- Taille 18\n- 210g', 'her description');
    assert.equal(shown.pre, 'pre-line', 'her line breaks are kept');
    assert.equal(shown.samples, 0, 'the model’s sample details are hidden');
    for (const t of ['Des ondulations souples', 'Un gel douche onctueux', 'Une baguette allongée', 'Délavé à la pierre', '100 % cheveux humains', 'Cuir de vachette']) assert.ok(!shown.text.includes(t), 'no model words left: ' + t);
    if (m !== 'michou') assert.match(shown.text, /Perruque/i, 'her category above the name');
    await page.screenshot({ path: `${SHOTS}page-produit-${m}.png` });
    // her product with no description: the model's sample description is not shown as hers (its line is hidden)
    await page.goto(`https://e-${m}.store.jehre.com/produits/${path}/`);
    await settle(page);
    const back = await page.evaluate(() => document.querySelector('main').innerText);
    for (const t of ['Des ondulations souples', 'Un gel douche onctueux', 'Une baguette allongée', 'Délavé à la pierre', '100 % cheveux humains', 'Cuir de vachette']) assert.ok(!back.includes(t), 'no model words on her product: ' + t);
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}

await browser.close();
app.kill();
sb.close();
const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed} / ${results.length} tests passés`);
process.exit(failed ? 1 : 0);
