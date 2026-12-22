// The stores sold are apart from the models, from each other, and from their own drafts. The built app is started here
// with a stand-in Supabase and a stand-in for the models' source (kreeative.xyz) that this file changes at will;
// the real editor is used in a browser. Nothing real is read or written.
//   (a) a model changed at its source changes no store already sold (its source is not even asked);
//   (b) two buyers of the same model stay independent: one edits and publishes, the other does not move;
//   (c) an edit shows on the public page once published, and not before (a draft is never public);
//   (d) a draft changed on another device is never overwritten in silence; « Réunir » keeps both.
//   node tests/isolation.test.mjs        (npm run build first)
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { makeWorld, session, USER } from './e2e/fixtures.mjs';

const require = createRequire(import.meta.url);
const { chromium } = (() => { try { return require('playwright'); } catch { return require('@playwright/test'); } })();
const APP = new URL('..', import.meta.url).pathname;
const PORT = 3197, SB_PORT = 3198, SRC_PORT = 3199;
const BASE = `http://localhost:${PORT}`;
const VERSIONS = JSON.parse(readFileSync(`${APP}public/modeles/versions.json`, 'utf8'));
const V1 = VERSIONS.michou[0].hash;
const CONNECT = readFileSync(`${APP}../concepts/jeere/connect/jeere-connect.js`, 'utf8');
const TOK = 'tok' + 'b2'.repeat(15);

// two buyers of MICHOU: awa (signed in, the editor) and binta; and the founder's own model store
const w = makeWorld();
const awa = w.stores[0]; Object.assign(awa, { slug: 'awa-test', show_badge: true }); awa.fiche.store.name = 'Awa Test';
const binta = structuredClone({ ...awa, id: 'bbbbbbbb-0000-4000-8000-000000000002', slug: 'binta-test' }); binta.fiche.store.name = 'Binta Test';
const founder = structuredClone({ ...awa, id: 'cccccccc-0000-4000-8000-000000000003', slug: 'michou' }); founder.fiche = { store: { name: 'MICHOU' } };
const stores = [awa, binta, founder];
const drafts = {};
let tick = 0;
const stamp = () => new Date(Date.UTC(2026, 11, 20) + ++tick * 1000).toISOString();

/** Supabase, for the server and for the browser */
function answer(method, url, body) {
  const p = url.pathname, eq = (k) => { const v = url.searchParams.get(k); return v?.startsWith('eq.') ? v.slice(3) : null; };
  if (p === '/rest/v1/stores') {
    const id = eq('id'), slug = eq('slug');
    if (method === 'PATCH') {
      const s = stores.find((x) => x.id === id);
      if (!s || eq('updated_at') !== s.updated_at) return [200, []];
      Object.assign(s, structuredClone(body), { updated_at: stamp() });
      return [200, [s]];
    }
    if (slug) return [200, stores.filter((s) => s.slug === slug && s.published)];
    return [200, url.searchParams.has('id') ? [awa] : []];
  }
  if (p === '/rest/v1/store_drafts') {
    const id = eq('store_id') ?? body?.store_id, at = eq('updated_at');
    if (method === 'GET') return [200, drafts[id] ? [drafts[id]] : []];
    if (method === 'POST') { if (drafts[id]) return [409, { code: '23505', message: 'duplicate' }]; drafts[id] = structuredClone(body); return [201, [drafts[id]]]; }
    if (at && drafts[id]?.updated_at !== at) return [200, []];
    if (method === 'PATCH') { if (!drafts[id]) return [200, []]; Object.assign(drafts[id], structuredClone(body)); return [200, [drafts[id]]]; }
    if (method === 'DELETE') { delete drafts[id]; return [204]; }
  }
  const rpc = {
    store_model: () => (body.p_slug === 'michou' ? null : 'michou'),
    store_model_version: () => (body.p_slug === 'michou' ? null : { model: 'michou', version: 1, hash: V1 }),
    store_preview: () => { const s = stores.find((x) => x.slug === body.p_slug); return s && body.p_token === TOK ? s : null; },
    my_store_preview: () => TOK, studio_published: () => false, store_stock: () => ({}),
    my_stores: () => [{ id: awa.id, slug: awa.slug }], my_models: () => [{ model: 'michou', install: false }], store_team: () => w.team,
    my_two_factor: () => false, accept_store_invites: () => [], my_product_stock: () => ({}), my_ext_stores: () => [], studio_redirects: () => [],
  }[p.replace('/rest/v1/rpc/', '')];
  if (rpc) return [200, rpc()];
  if (p === '/auth/v1/user') return [200, USER];
  if (p === '/rest/v1/profiles') return [200, w.profile];
  return [200, method === 'GET' ? [] : {}];
}
const listen = (port, f) => new Promise((r) => { const s = createServer((q, a) => { let t = ''; q.on('data', (c) => { t += c; }); q.on('end', () => f(q, a, t)); }); s.listen(port, () => r(s)); });
const parse = (t) => { try { return JSON.parse(t || '{}'); } catch { return {}; } };
const sb = await listen(SB_PORT, (q, a, t) => { const [st, d] = answer(q.method, new URL(q.url, 'http://x'), parse(t)); a.writeHead(st, { 'content-type': 'application/json' }); a.end(d === undefined ? '' : JSON.stringify(d)); });
// the models' source: MICHOU as the designer is changing it (another title, one paragraph less)
const asked = [];
const changed = readFileSync(`${APP}public/modeles/michou/${V1}/index.html`, 'utf8').replace(/<body([^>]*)>/, '<body$1><p>MODÈLE MODIFIÉ PAR LE DESIGNER</p>').replace(/<h1[\s\S]*?<\/h1>/, '');
const src = await listen(SRC_PORT, (q, a) => { asked.push(q.url); a.writeHead(200, { 'content-type': 'text/html' }); a.end(changed); });

const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], { cwd: APP, env: { ...process.env, JEERE_SB_URL: `http://127.0.0.1:${SB_PORT}`, JEERE_MODEL_SOURCE: `http://127.0.0.1:${SRC_PORT}/concepts/` }, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((ok, ko) => { const t = setTimeout(() => ko(new Error('the app did not start (npm run build first)')), 30000); app.stdout.on('data', (d) => { if (/Ready|started/i.test(String(d))) { clearTimeout(t); ok(); } }); app.on('exit', (c) => ko(new Error('the app stopped: ' + c))); });

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
/** a browser: Supabase answered here, <slug>.store.jehre.com answered by this app, as online */
async function open(signedIn) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
  if (signedIn) await ctx.addInitScript((s) => { try { localStorage.setItem('sb-aezchxfvzfoqlvzchqyk-auth-token', JSON.stringify(s)); localStorage.setItem('jehre-editor-tour', '1'); localStorage.setItem('jehre-editor-tip', '1'); } catch { /* a frame without storage */ } }, session());
  await ctx.route(/^https:\/\/(?!aezchx|[a-z-]+\.store\.jehre\.com)/, (r) => (/jeere-connect\.js/.test(r.request().url()) ? r.fulfill({ status: 200, contentType: 'application/javascript', headers: CORS, body: CONNECT }) : r.abort()));
  // the frozen copies' own files (https://admin.jehre.com/modeles/…), as online: from this app
  await ctx.route('https://admin.jehre.com/modeles/**', async (r) => { const a = await fetch(BASE + new URL(r.request().url()).pathname); return r.fulfill({ status: a.status, headers: Object.fromEntries(a.headers), body: Buffer.from(await a.arrayBuffer()) }); });
  await ctx.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', (r) => {
    const q = r.request();
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    const [status, d] = answer(q.method(), new URL(q.url()), parse(q.postData()));
    return r.fulfill({ status, contentType: 'application/json', headers: CORS, body: d === undefined ? '' : JSON.stringify(d) });
  });
  await ctx.route(/^https:\/\/[a-z-]+\.store\.jehre\.com\//, async (r) => {
    const u = new URL(r.request().url()), q = new URLSearchParams(u.searchParams); q.set('hote', u.hostname);
    const a = await fetch(`${BASE}/vitrine${u.pathname}?${q}`, { redirect: 'manual' });
    return r.fulfill({ status: a.status, headers: Object.fromEntries(a.headers), body: await a.text() });
  });
  return { ctx, page: await ctx.newPage() };
}
const raw = async (slug, path = '/') => (await fetch(`${BASE}/vitrine${path}?hote=${slug}.store.jehre.com`)).text();
/** the title a client reads on the public page */
async function title(slug) {
  const { ctx, page } = await open(false);
  await page.goto(`https://${slug}.store.jehre.com/`);
  await page.waitForFunction(() => !document.documentElement.classList.contains('jeere-wait'));
  await page.waitForTimeout(400);
  const t = (await page.locator('h1').first().textContent()).replace(/\s+/g, ' ').trim();
  await ctx.close(); return t;
}
async function editor() {
  const o = await open(true);
  await o.page.goto(`${BASE}/admin/editeur/`);
  const site = o.page.frameLocator('iframe[title="Votre site"]');
  await site.locator('h1[data-jeere-pickable]').first().waitFor({ timeout: 40000 });
  return { ...o, site };
}
/** writes the title of the page from the panel, as she does */
async function write({ page, site }, text) {
  const field = page.getByRole('complementary', { name: /^Contenu : / }).locator('textarea, input:not([type="file"])').first();
  // already chosen: not clicked again (the site is shown reduced, and the test tool then aims beside a flat title)
  if (!await field.isVisible()) await site.locator('h1[data-jeere-pickable]').first().click();
  await field.waitFor(); await field.fill(text);
  await site.locator('h1').filter({ hasText: text }).first().waitFor();
}

let bad = 0;
async function test(name, fn) { try { await fn(); console.log('  ✓', name); } catch (e) { bad++; console.log('  ✗', name, '\n   ', String(e.stack || e.message).split('\n').slice(0, 12).join('\n    ')); } }

const model = await title('binta-test');
await test('(a) le modèle change à sa source : les boutiques vendues ne bougent pas, et ne le lisent même pas', async () => {
  asked.length = 0;
  for (const slug of ['awa-test', 'binta-test']) for (const path of ['/', '/boutique/', '/commande/', '/produits/tshirt-masque/']) {
    const html = await raw(slug, path);
    assert.match(html, /<h1/, slug + path); assert.doesNotMatch(html, /MODIFIÉ PAR LE DESIGNER|kreeative\.xyz\/concepts/);
    assert.ok(html.includes(`/modeles/michou/${V1}/`), 'pictures and styles of her own copy');
  }
  assert.deepEqual(asked, [], 'the source is never asked for a store sold');
  assert.match(await raw('michou'), /MODIFIÉ PAR LE DESIGNER/, 'the founder\'s own model store shows the model being changed');
  assert.equal((await fetch(`${BASE}/vitrine/page-inconnue/?hote=awa-test.store.jehre.com`, { redirect: 'manual' })).status, 302);
  const css = await fetch(`${BASE}/modeles/michou/${V1}/style.css`);
  assert.equal(css.status, 200); assert.match(css.headers.get('cache-control'), /immutable/); assert.equal(css.headers.get('access-control-allow-origin'), '*');
});

const first = await editor();
await test('(c) une modification enregistrée reste un brouillon ; publiée, elle est sur la page publique', async () => {
  await write(first, 'Titre de Awa');
  await first.page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await first.page.getByText('Brouillon enregistré. Pas encore en ligne.').waitFor();
  assert.ok(JSON.stringify(drafts[awa.id].fiche).includes('Titre de Awa'));
  assert.equal(await title('awa-test'), model, 'her clients do not see the draft');
  assert.ok(!(await raw('awa-test')).includes('Titre de Awa'));
  await first.page.getByRole('button', { name: 'Publier', exact: true }).click();
  const anyway = first.page.getByRole('button', { name: 'Publier quand même' });
  const live = first.page.getByText(/Votre site est en ligne/);
  await anyway.or(live).first().waitFor();
  if (await anyway.isVisible()) await anyway.click();
  await live.waitFor();
  assert.equal(await title('awa-test'), 'Titre de Awa');
  await first.page.waitForTimeout(300);
  assert.equal(drafts[awa.id], undefined, 'the draft is spent');
});
await test('(b) deux acheteuses du même modèle : l’autre boutique n’a pas bougé', async () => {
  assert.equal(await title('binta-test'), model);
  assert.ok(!(await raw('binta-test')).includes('Titre de Awa'));
  assert.ok(!JSON.stringify(binta.fiche).includes('Titre de Awa'));
});
await test('(d) un brouillon changé sur un autre appareil n’est pas écrasé ; « Réunir » garde les deux', async () => {
  await write(first, 'Titre du téléphone');
  // meanwhile, a partner saves a draft: another title is not hers, the slogan is
  const theirs = structuredClone(awa.fiche); theirs.store.slogan = 'Slogan de l’associée';
  drafts[awa.id] = { store_id: awa.id, fiche: theirs, base: structuredClone(awa.fiche), updated_at: stamp() };
  const kept = JSON.stringify(drafts[awa.id]);
  await first.page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await first.page.getByText('Ce brouillon a été modifié ailleurs. Rien n’a été écrasé.').waitFor();
  assert.equal(JSON.stringify(drafts[awa.id]), kept, 'nothing written');
  await first.page.waitForTimeout(500);
  await first.page.screenshot({ path: `${APP}tests/shots/brouillon-ailleurs.png` });
  await first.page.getByRole('button', { name: 'Réunir' }).click();
  await first.page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await first.page.getByText('Brouillon enregistré. Pas encore en ligne.').waitFor();
  const f = JSON.stringify(drafts[awa.id].fiche);
  assert.ok(f.includes('Titre du téléphone') && f.includes('Slogan de l’associée'), 'both are kept');
  assert.equal(await title('awa-test'), 'Titre de Awa', 'still a draft');
});

await browser.close(); app.removeAllListeners('exit'); app.kill(); sb.close(); src.close();
console.log(bad ? `isolation: ${bad} en échec` : 'isolation: ok');
process.exit(bad ? 1 : 0);
