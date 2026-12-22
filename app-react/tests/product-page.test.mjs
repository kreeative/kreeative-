// Her product pages and her dark background, on the 7 designer models, in a real browser:
// - every product address (/produits/<nom>/) shows the model's one product page with the right product of hers, and
//   what she changed on « Produit » in the editor (store.site under « /produits/ ») is on each of them;
// - a background she chose (a dark one, #750E41 as emahairboss-cm) never leaves a word of the model unreadable on it:
//   product name and price included, on every page of every model; her own colours are never changed;
// - her name where the model's logo was keeps some air: 8 px at least between her letters and the short line under
//   it (« HAIR · YAOUNDÉ »), 12 px between that line and the menu (360 and 390 px wide).
// The built app is started here (port 3195) with JEERE_SB_URL pointing at a stand-in Supabase served by this file
// (port 3196): nothing real is read or written. The model's pages themselves are read on kreeative.xyz.
//   node tests/product-page.test.mjs        (npm run build first)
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
const DIR = new URL('../../concepts/jeere/connect/', import.meta.url);
const FILES = { 'jeere-connect.js': readFileSync(new URL('jeere-connect.js', DIR), 'utf8'), 'jeere-booking.js': readFileSync(new URL('jeere-booking.js', DIR), 'utf8'), 'jeere-booking.css': readFileSync(new URL('jeere-booking.css', DIR), 'utf8') };
const SLOT = Number(process.env.SLOT ?? 0) * 10;   // SLOT=1, 2…: several runs side by side
const PORT = 3195 + SLOT, SB_PORT = 3196 + SLOT;
const BASE = `http://localhost:${PORT}`;

const DARK = '#750E41', DARK_RGB = '117,14,65';
const MODELS = { seve: 'SÈVE', soyeuse: 'SOYEUSE', michou: 'MICHOU', anse: 'ANSE', regard: 'REGARD', vernie: 'VERNIE', minuit: 'MINUIT' };
// each model's pages (a shop model: one of its product addresses, not the one the product page is made from)
const PAGES = {
  seve: ['', 'catalogue/', 'produits/gel-lune/?p=p2', 'commande/', 'mentions-legales/'],
  soyeuse: ['', 'boutique/', 'produits/tissage-lisse/?p=p2', 'commande/', 'mentions-legales/'],
  michou: ['', 'boutique/', 'produits/jort-noir/?p=p2', 'commande/', 'mentions-legales/'],
  anse: ['', 'produits/cacao/?p=p2', 'commande/', 'mentions-legales/'],
  regard: ['', 'reserver/', 'rendez-vous/', 'mentions-legales/'],
  vernie: ['', 'reserver/', 'rendez-vous/', 'mentions-legales/'],
  minuit: ['', 'reserver/', 'rendez-vous/', 'mentions-legales/'],
};
const PRODUCTS = [
  { id: 'p1', name: 'CLAUDIA WIG', price: 20000, category: 'Perruque', description: 'Raw replica hair, coupe carré.' },
  { id: 'p2', name: 'Jaylah wig', price: 30000, category: 'Perruque', description: 'Raw replica hair, body wave.' },
  { id: 'p4', name: 'Samira wig', price: 45000, category: 'Perruque', description: 'Frontal 13x4.' },
];
const NAME = 'EMAHAIRBOSS.CM';
const STORES = {};
const site = (extra = {}) => ({ b: { bg: DARK, btnBg: DARK, shape: 'pill', btnText: '#111111', btnStyle: 'outline' }, ...extra });
for (const m of Object.keys(MODELS)) STORES['m-' + m] = { version: 3, store: { name: NAME, model: m, city: 'Yaoundé', site: site() }, products: PRODUCTS };
const modelOf = (slug) => (slug.startsWith('m-') ? slug.slice(2) : slug.startsWith('s-') ? 'soyeuse' : null);
const row = (slug) => ({ id: 'id-' + slug, slug, fiche: STORES[slug], show_badge: true, published: true, published_at: '2026-11-01T10:00:00Z', custom_domain: null, domain_status: 'none', updated_at: '2026-11-01T10:00:00Z' });

const sb = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const url = new URL(req.url, 'http://x');
    const b = (() => { try { return JSON.parse(body || '{}'); } catch { return {}; } })();
    const send = (status, data, type = 'application/json') => { res.writeHead(status, { 'content-type': type }); res.end(type === 'application/json' ? JSON.stringify(data) : data); };
    // the editor's frame: her site's page, given her store as the editor gives it
    if (url.pathname === '/cadre/') return send(200, `<!doctype html><meta charset="utf-8"><body style="margin:0"><iframe id="f" style="width:390px;height:800px;border:0" src="https://${url.searchParams.get('s')}.store.jehre.com/${url.searchParams.get('p') || ''}"></iframe><script>window.__msgs=[];addEventListener('message',function(e){window.__msgs.push(e.data)});</script>`, 'text/html');
    if (url.pathname === '/rest/v1/stores') { const slug = (url.searchParams.get('slug') || '').replace(/^eq\./, ''); return send(200, STORES[slug] ? [row(slug)] : []); }
    if (url.pathname === '/rest/v1/rpc/studio_published') return send(200, false);
    if (url.pathname === '/rest/v1/rpc/store_model') return send(200, modelOf(String(b.p_slug || '')));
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
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  try { await fn(); results.push(['ok', name]); console.log('  ✓', name); }
  catch (e) { results.push(['FAIL', name]); console.log('  ✗', name, '\n   ', String(e.message).split('\n').slice(0, 8).join('\n    ')); }
}
const browser = await chromium.launch();
async function context(width) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.route(/\/connect\/jeere-(connect|booking)\.(js|css)/, (route) => {
    const u = route.request().url(), f = /booking\.css/.test(u) ? 'jeere-booking.css' : /booking/.test(u) ? 'jeere-booking.js' : 'jeere-connect.js';
    route.fulfill({ status: 200, contentType: /css$/.test(f) ? 'text/css' : 'application/javascript', body: FILES[f] });
  });
  await ctx.route('https://jehre.com/api/**', (route) => route.fulfill({ status: 204, body: '' }));
  await ctx.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  // the frozen models' own files (https://admin.jehre.com/modeles/…), as online: from this app
  await ctx.route('https://admin.jehre.com/modeles/**', async (route) => { const r = await fetch(BASE + new URL(route.request().url()).pathname); await route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) }).catch(() => {}); });
  await ctx.route(/^https:\/\/[a-z0-9-]+\.store\.jehre\.com\//, async (route) => {
    const u = new URL(route.request().url());
    const r = await fetch(`${BASE}/vitrine${u.pathname}${u.search ? u.search + '&' : '?'}hote=${u.hostname}`, { redirect: 'manual' });
    route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) });
  });
  return ctx;
}
const settle = async (page) => { await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(1300); };

// every visible word whose background is her dark colour, with its contrast on it
const unreadable = (page) => page.evaluate((brand) => {
  const vis = (el) => { const c = getComputedStyle(el), b = el.getBoundingClientRect(); return c.display !== 'none' && c.visibility !== 'hidden' && +c.opacity > 0 && b.width > 0 && b.height > 0; };
  const rgb = (v) => { const m = /rgba?\(([^)]+)\)/.exec(v || ''); if (!m) return null; const p = m[1].split(',').map(parseFloat); return p.length > 3 && p[3] < 0.5 ? null : p.slice(0, 3); };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const bad = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!vis(el) || !(el.textContent || '').trim() || ![...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())) continue;
    if (el.closest('[aria-hidden="true"], [hidden], script, style, svg, [data-jeere-added]')) continue;
    const fg = rgb(getComputedStyle(el).color); if (!fg) continue;
    let n = el, bg = null, pic = false;
    while (n && n !== document.documentElement) { const s = getComputedStyle(n); if (s.backgroundImage !== 'none') { pic = true; break; } bg = rgb(s.backgroundColor); if (bg) break; n = n.parentElement; }
    if (pic) continue;
    if (!bg) bg = rgb(getComputedStyle(document.body).backgroundColor);
    if (!bg || bg.join() !== brand) continue;
    const x = lum(fg), y = lum(bg), c = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    if (c < 2.6) bad.push(`${el.tagName.toLowerCase()}.${el.className} « ${el.textContent.trim().slice(0, 30)} » ${c.toFixed(2)}`);
  }
  return bad;
}, DARK_RGB);

for (const [m, NAME_M] of Object.entries(MODELS)) {
  await test(`${NAME_M}, her dark background: every word of every page reads on it (the product's name and price too)`, async () => {
    const ctx = await context(390);
    const page = await ctx.newPage();
    const fails = [];
    for (const p of PAGES[m]) {
      await page.goto(`https://m-${m}.store.jehre.com/${p}`);
      await settle(page);
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(117, 14, 65)', 'her background');
      const bad = await unreadable(page);
      if (bad.length) fails.push(`/${p} : ${bad.slice(0, 5).join(' ; ')}`);
      if (/^produits\//.test(p)) {
        // her product, readable: its name and its price in white on her dark red
        const shown = await page.evaluate(() => { const main = document.querySelector('main[data-jeere-product], main [data-jeere-product]'); const nm = main.querySelector('[data-jeere-name]'), pr = main.querySelector('[data-jeere-price]'); return [nm.textContent.trim(), getComputedStyle(nm).color, pr.textContent.replace(/\s+/g, ' ').trim(), getComputedStyle(pr).color]; });
        assert.deepEqual(shown, ['Jaylah wig', 'rgb(255, 255, 255)', '30 000 FCFA', 'rgb(255, 255, 255)']);
        await page.screenshot({ path: `${SHOTS}page-produit-fonce-${m}.png` });
      }
    }
    assert.deepEqual(fails, [], 'unreadable words');
    await ctx.close();
  });
}

await test('her own colour of a text is never changed, even dark on her dark background', async () => {
  const slug = 's-own';
  STORES[slug] = { version: 3, store: { name: NAME, model: 'soyeuse', city: 'Yaoundé', site: site({ b: { bg: DARK, text: '#2A2226' } }) }, products: PRODUCTS };
  const ctx = await context(390);
  const page = await ctx.newPage();
  await page.goto(`https://${slug}.store.jehre.com/produits/tissage-lisse/?p=p2`);
  await settle(page);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('h1')).color), 'rgb(42, 34, 38)', 'her text colour stays');
  await ctx.close();
});

await test('every product address shows the model’s one product page, with the right product of hers (?p=, or the one of that address)', async () => {
  const ctx = await context(390);
  const page = await ctx.newPage();
  const seen = async (path) => { await page.goto(`https://m-soyeuse.store.jehre.com/${path}`); await settle(page); return page.evaluate(() => [document.querySelector('h1').textContent.trim(), document.querySelector('.fil > span:last-child').textContent.trim(), document.querySelector('.fiche__desc').textContent.trim()]); };
  // the address of emahairboss-cm's report: « tissage-lisse » is the model's word, the product is hers (p2)
  assert.deepEqual(await seen('produits/tissage-lisse/?p=p2'), ['Jaylah wig', 'Jaylah wig', 'Raw replica hair, body wave.']);
  assert.deepEqual(await seen('produits/perruque-ondulee/?p=p1'), ['CLAUDIA WIG', 'CLAUDIA WIG', 'Raw replica hair, coupe carré.']);
  // no ?p=: the product that address of the model shows (perruque-ondulee = p4), on the same one page
  assert.deepEqual(await seen('produits/perruque-ondulee/'), ['Samira wig', 'Samira wig', 'Frontal 13x4.']);
  const html = await (await fetch(`${BASE}/vitrine/produits/perruque-ondulee/?hote=m-soyeuse.store.jehre.com`)).text();
  assert.match(html, /<meta name="jeere-product" content="p4">/);
  assert.match(html, /<link rel="canonical" href="https:\/\/m-soyeuse\.store\.jehre\.com\/produits\/perruque-ondulee\/">/, 'its own address stays');
  await ctx.close();
});

for (const m of ['soyeuse', 'seve', 'michou', 'anse']) {
  await test(`${MODELS[m]}: a fixed text changed on « Produit » (the editor) shows on two different product pages`, async () => {
    // the page's keys, as the editor gets them
    const ctx = await context(390);
    const page = await ctx.newPage();
    const first = PAGES[m].find((p) => p.startsWith('produits/'));
    await page.goto(`http://localhost:${SB_PORT}/cadre/?s=m-${m}&p=${encodeURIComponent(first)}`);
    await page.waitForFunction(() => window.__msgs.some((x) => x && x.jeereConnect === 'ready'), null, { timeout: 30000 });
    await page.evaluate(([f, s]) => { window.__msgs = []; document.getElementById('f').contentWindow.postMessage({ jeerePreview: s, fiche: f, edit: true, store: s }, '*'); }, [STORES['m-' + m], 'm-' + m]);
    await page.waitForFunction(() => window.__msgs.some((x) => x && x.jeereMap), null, { timeout: 30000 });
    const map = await page.evaluate(() => window.__msgs.find((x) => x && x.jeereMap).jeereMap);
    assert.equal(map.page, '/produits/');
    const item = map.items.find((x) => x.kind === 't' && x.text && x.text.length > 12 && !/jaylah|claudia|samira|kreeative/i.test(x.text) && x.sec >= 1);
    assert.ok(item, 'a fixed text of the page');
    // a text of the product page itself, or of its footer: the footer's are shared by every page of the site
    assert.match(item.key, /^(\/produits\/\|t\|\d+|\*[hfn]\|t\|[a-z0-9]+)$/);
    await ctx.close();
    // her change, published; two product addresses of the model (one of them not the page it is made from)
    const slug = 'm-' + m;
    const before = STORES[slug];
    STORES[slug] = { ...before, store: { ...before.store, site: site({ t: { [item.key]: 'Votre texte pour tous les produits' } }) } };
    const ctx2 = await context(390);
    const page2 = await ctx2.newPage();
    const links = (await (await fetch(`https://kreeative.xyz/concepts/${m}/`)).text()).match(/href="produits\/[a-z0-9-]+\/"/g).map((h) => h.slice(6, -1));
    const two = [...new Set(links)].slice(0, 2);
    for (const [i, p] of two.entries()) {
      await page2.goto(`https://${slug}.store.jehre.com/${p}?p=${i ? 'p1' : 'p2'}`);
      await settle(page2);
      assert.ok(await page2.getByText('Votre texte pour tous les produits').first().isVisible(), `shown on /${p}`);
      assert.equal(await page2.locator('main [data-jeere-name], main[data-jeere-product] [data-jeere-name]').first().innerText().then((t) => t.toLowerCase()), i ? 'claudia wig' : 'jaylah wig');
    }
    STORES[slug] = before;
    await ctx2.close();
  });
}

// where her letters stand (not their line box): the baseline, and the height of the letters above and under it
const air = (page) => page.evaluate((name) => {
  const pen = document.createElement('canvas').getContext('2d');
  const vis = (el) => { const c = getComputedStyle(el), b = el.getBoundingClientRect(); return c.display !== 'none' && c.visibility !== 'hidden' && b.width > 0 && b.height > 0; };
  const ink = (el) => {
    const cs = getComputedStyle(el); let w = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (cs.textTransform === 'uppercase') w = w.toLocaleUpperCase('fr');
    pen.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const m = pen.measureText(w);
    const a = document.createElement('span'), z = document.createElement('span');
    a.style.cssText = z.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
    el.appendChild(z); el.insertBefore(a, el.firstChild);
    const top = a.getBoundingClientRect().bottom - m.actualBoundingBoxAscent, bottom = z.getBoundingClientRect().bottom + m.actualBoundingBoxDescent;
    a.remove(); z.remove();
    const rg = document.createRange(); rg.selectNodeContents(el); const r = rg.getBoundingClientRect();
    return { top, bottom, left: r.left, right: r.right };
  };
  const out = [];
  for (const el of document.querySelectorAll('[data-jeere-brand]')) {
    if (!vis(el) || el.textContent.replace(/\s+/g, ' ').trim() !== name) continue;
    let line = el.nextElementSibling; while (line && !vis(line)) line = line.nextElementSibling;
    if (!line || line.children.length || !line.textContent.trim()) continue;
    const ls = getComputedStyle(line);
    if (ls.position === 'absolute' || parseFloat(ls.marginTop) < -0.5) continue;   // laid over the name on purpose (VERNIE)
    const a = ink(el), b = ink(line);
    if (b.left >= a.right - 1 || b.right <= a.left + 1 || b.bottom <= a.bottom) continue;      // beside it
    let next = null;
    for (let box = line, d = 0; box && box !== document.body && d < 5 && !next; box = box.parentElement, d++) { let n = box.nextElementSibling; while (n && !vis(n)) n = n.nextElementSibling; if (n) next = n; }
    const nt = next ? next.getBoundingClientRect().top : Infinity;
    out.push({ where: (el.closest('header, footer, .head, .foot, section') || el).className || el.tagName, line: line.textContent.trim(), nameToLine: +(b.top - a.bottom).toFixed(1), lineToNext: nt >= b.top ? +(nt - b.bottom).toFixed(1) : null });
  }
  return out;
}, NAME);

for (const w of [360, 390]) {
  await test(`her name keeps its air at ${w} px on the 7 models: ≥ 8 px to the line under it, ≥ 12 px from that line to the menu`, async () => {
    const ctx = await context(w);
    const page = await ctx.newPage();
    const fails = [], seen = [];
    for (const m of Object.keys(MODELS)) {
      for (const p of m === 'soyeuse' ? ['', 'produits/tissage-lisse/?p=p2'] : ['']) {
        await page.goto(`https://m-${m}.store.jehre.com/${p}`);
        await settle(page);
        for (const g of await air(page)) {
          seen.push(`${m} ${g.where}`);
          if (g.nameToLine < 7.5) fails.push(`${m}/${p} ${g.where}: name → « ${g.line} » ${g.nameToLine} px`);
          if (g.lineToNext !== null && g.lineToNext < 11.5) fails.push(`${m}/${p} ${g.where}: « ${g.line} » → next ${g.lineToNext} px`);
        }
        if (m === 'soyeuse' && !p) await page.screenshot({ path: `${SHOTS}nom-air-soyeuse-${w}.png`, clip: { x: 0, y: 0, width: w, height: 260 } });
      }
    }
    assert.ok(seen.some((s) => s.startsWith('soyeuse')), 'SOYEUSE’s header line was measured: ' + seen.join(', '));
    assert.deepEqual(fails, []);
    await ctx.close();
  });
}

await browser.close();
app.kill();
sb.close();
const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed} / ${results.length} tests passés`);
process.exit(failed ? 1 : 0);
