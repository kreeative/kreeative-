// Checks of a store's own address (the « vitrine » route) for a Studio site: its redirections (exact, a beginning with
// *, a chain, an https address; a loop and a malformed one never followed), its pages in each language; and a model
// store, which never asks for redirections. The built app is started here (port 3195) with JEERE_SB_URL pointing at a
// stand-in Supabase served by this file (port 3196): nothing real is read or written.
//   node tests/vitrine.test.mjs        (npm run build first)
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';

const APP = new URL('..', import.meta.url).pathname;
const PORT = 3195, SB_PORT = 3196;
const BASE = `http://localhost:${PORT}`;

const page = (title) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${title}</title></head><body><h1>${title}</h1></body></html>`;
const STUDIO = {
  pages: { '/': page('Accueil'), '/journal/': page('Journal'), '/nouvelle-page/': page('Nouvelle page'), '/en/': page('Home'), '/en/journal/': page('Journal (en)') },
  redirects: [
    { id: 'r1', from: '/ancienne-page/', to: '/nouvelle-page/', code: 301 },
    { id: 'r2', from: '/blog/*', to: '/journal/*', code: 301 },
    { id: 'r3', from: '/promo/', to: 'https://wa.me/2250707070707', code: 302 },
    { id: 'r4', from: '/a/', to: '/b/', code: 301 }, { id: 'r5', from: '/b/', to: '/a/', code: 301 },
    { id: 'r6', from: '', to: '/journal/', code: 301 },
    { id: 'r7', from: '/vieux/', to: '/ancienne-page/', code: 302 },
  ],
};
const row = (slug) => ({ id: 'id-' + slug, slug, fiche: { store: { name: slug } }, show_badge: true, published: true, published_at: '2026-11-01T10:00:00Z', custom_domain: null, domain_status: 'none', updated_at: '2026-11-01T10:00:00Z' });
const calls = [];
const sb = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const url = new URL(req.url, 'http://x');
    const b = (() => { try { return JSON.parse(body || '{}'); } catch { return {}; } })();
    calls.push({ path: url.pathname, body: b });
    const send = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
    if (url.pathname === '/rest/v1/stores') {
      const slug = (url.searchParams.get('slug') || '').replace(/^eq\./, '');
      if (slug === 'momo-soyeuse' || slug === 'cash-soyeuse') { const r = row(slug); r.fiche = { store: { name: slug, model: 'soyeuse', ...(slug === 'momo-soyeuse' ? { pay: { orange: '+237687000000' } } : {}) }, payments: { orange: true, cod: true } }; return send(200, [r]); }
      return send(200, ['awa-beaute', 'modele-test'].includes(slug) ? [row(slug)] : []);
    }
    if (url.pathname === '/rest/v1/rpc/store_model') return send(200, /-soyeuse$/.test(b.p_slug || '') ? 'soyeuse' : null);
    if (url.pathname === '/rest/v1/rpc/studio_published') return send(200, b.p_slug === 'awa-beaute');
    if (url.pathname === '/rest/v1/rpc/studio_page') return send(200, b.p_slug === 'awa-beaute' ? STUDIO.pages[b.p_path] ?? null : null);
    if (url.pathname === '/rest/v1/rpc/studio_redirects') return send(200, b.p_slug === 'awa-beaute' ? STUDIO.redirects : []);
    if (url.pathname === '/rest/v1/rpc/store_model') return send(200, null);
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
const get = (path, host = 'awa-beaute.store.jehre.com') => fetch(`${BASE}/vitrine${path}${path.includes('?') ? '&' : '?'}hote=${host}`, { redirect: 'manual' });

await test('a Studio site: its pages, in each language', async () => {
  for (const [path, title] of [['/', 'Accueil'], ['/journal/', 'Journal'], ['/en/', 'Home'], ['/en/journal/', 'Journal (en)']]) {
    const r = await get(path);
    assert.equal(r.status, 200, path);
    assert.match(await r.text(), new RegExp(`<title>${title.replace(/[()]/g, '\\$&')}</title>`), path);
  }
});

await test('a Studio site: its redirections (exact, a beginning with *, a chain, an https address), the query kept', async () => {
  let r = await get('/ancienne-page');
  assert.equal(r.status, 301); assert.equal(r.headers.get('location'), '/nouvelle-page/');
  r = await get('/blog/cheveux/routine/?utm_source=instagram');
  assert.equal(r.status, 301); assert.equal(r.headers.get('location'), '/journal/cheveux/routine/?utm_source=instagram');
  r = await get('/blog');
  assert.equal(r.status, 301); assert.equal(r.headers.get('location'), '/journal/');
  r = await get('/vieux/');
  assert.equal(r.status, 302, 'a chain: 302 when one step is'); assert.equal(r.headers.get('location'), '/nouvelle-page/');
  r = await get('/promo/');
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), 'https://wa.me/2250707070707');
});

await test('a Studio site: a loop and a malformed redirection are never followed (her pages stay)', async () => {
  let r = await get('/a/');
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/', 'an unknown page: her home page, as before');
  r = await get('/');
  assert.equal(r.status, 200, 'a redirection with no start never takes her home page');
});

await test('a model store never asks for redirections: its answer is unchanged', async () => {
  const before = calls.length;
  const r = await get('/ancienne-page/', 'modele-test.store.jehre.com');
  const mine = calls.slice(before);
  assert.equal(mine.filter((c) => c.path === '/rest/v1/rpc/studio_redirects').length, 0);
  assert.equal(mine.filter((c) => c.path === '/rest/v1/rpc/studio_page').length, 0);
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), 'https://jehre.com/b/modele-test/', 'no site to show: Jehre says so, as before');
});

await test('a model store with a mobile money number: its order page sends to the Jehre checkout (the capture); without one, the model\'s own', async () => {
  const momo = await (await get('/commande/', 'momo-soyeuse.store.jehre.com')).text();
  assert.match(momo, /data-off="https:\/\/kreeative\.xyz\/concepts\/soyeuse\/commande\/commande\.js"/);
  assert.doesNotMatch(momo, /src="https:\/\/kreeative\.xyz\/concepts\/soyeuse\/commande\/commande\.js"/);
  assert.match(momo, /checkoutUrl\(\)/);
  const cash = await (await get('/commande/', 'cash-soyeuse.store.jehre.com')).text();
  assert.doesNotMatch(cash, /data-off=/);
  assert.match(cash, /src="data:text\/javascript;base64,/);
});

app.kill();
sb.close();
const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed} / ${results.length} tests passés`);
process.exit(failed ? 1 : 0);
