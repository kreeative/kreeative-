// Atlas › Boutiques › the sheet of a store, in a real browser against the built app (localhost:3100). The « atlas »
// function is answered here: nothing real is read or written. Checks the list (search, filters), the sheet, and that
// each change sends the right action.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://localhost:3100', SHOTS = new URL('./shots/', import.meta.url).pathname;
(await import('node:fs')).mkdirSync(SHOTS, { recursive: true });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const ME = { id: 'ffffffff-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'equipe@exemple.com', created_at: '2026-11-01T10:00:00Z' };
const now = Math.floor(Date.now() / 1000);
const TOKEN = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ME.id, role: 'authenticated', exp: now + 3600, amr: [{ method: 'otp', timestamp: now }] })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r', user: ME };
const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
const S1 = { id: 'aaaaaaaa-0000-4000-8000-000000000001', slug: 'biche-brune', createdAt: ago(40), name: 'Biche Brune', published: true, plan: 'essentiel', promo: false, domain: 'bichebrune.com' };
const S2 = { id: 'aaaaaaaa-0000-4000-8000-000000000002', slug: 'studio-regard', createdAt: ago(10), name: 'Studio Regard', published: false, plan: 'gratuit', promo: false, domain: null };
const ACCOUNTS = [
  { id: 'cccccccc-0000-4000-8000-000000000001', email: 'jessica@exemple.com', firstName: 'Jessica', phone: '+221 78 000 00 00', createdAt: ago(41), lastSignIn: ago(1), verified: true, suspended: false, stores: [S1], purchases: [] },
  { id: 'cccccccc-0000-4000-8000-000000000002', email: 'awa@exemple.com', firstName: 'Awa', createdAt: ago(11), lastSignIn: ago(3), verified: true, suspended: false, stores: [S2], purchases: [] },
];
const sheet = (s) => s.id === S1.id ? {
  store: { id: S1.id, slug: S1.slug, name: 'Biche Brune', city: 'Dakar', whatsapp: '+221 78 473 38 29', model: 'soyeuse', currency: 'XOF', returns: 'Échange sous 24 heures.\n• Article neuf', published: true, publishedAt: ago(2), createdAt: ago(40), plan: 'essentiel', planUntil: ago(-20), planPromo: null, domain: 'bichebrune.com', domainStatus: 'attached', domainCheckedAt: ago(0.1), contactEmail: null, project: 'en_cours', products: 10 },
  owner: { id: ACCOUNTS[0].id, email: 'jessica@exemple.com', firstName: 'Jessica', phone: '+221 78 000 00 00', lastSignIn: ago(1) },
  orders: { total: 3, last: [{ number: 3, status: 'nouvelle', total: 45000, currency: 'XOF', payment_status: 'en_attente', created_at: ago(1), name: 'Mariam K.' }, { number: 2, status: 'livree', total: 30000, currency: 'XOF', payment_status: 'payee', created_at: ago(5), name: 'Fatou D.' }] },
  visits: { week: 214, month: 860 }, carts: 2,
  versions: [{ id: 65, published_at: ago(2) }, { id: 60, published_at: ago(6) }, { id: 51, published_at: ago(12) }],
  install: { created_at: ago(39), model: 'soyeuse', paid_at: ago(39), products_count: 10, photos_ready: true, has_logo: true, wishes: 'Couleurs douces, beige et brun.', links: 'instagram.com/bichebrune' },
  purchases: [{ model: 'soyeuse', amount: 65000, currency: 'xof', at: ago(39), offered: false, interac: false, install: true, installedAt: ago(30) }],
} : {
  store: { id: S2.id, slug: S2.slug, name: 'Studio Regard', city: '', whatsapp: '', model: 'regard', currency: 'XOF', returns: '', published: false, publishedAt: null, createdAt: ago(10), plan: 'gratuit', products: 0 },
  owner: { id: ACCOUNTS[1].id, email: 'awa@exemple.com', firstName: 'Awa', phone: '', lastSignIn: ago(3) },
  orders: { total: 0, last: [] }, visits: { week: 0, month: 3 }, carts: 0, versions: [], install: null, purchases: [],
};
const calls = [];
const b = await chromium.launch();
async function run(viewport, name) {
  const ctx = await b.newContext({ viewport, deviceScaleFactor: 1 });
  await ctx.addInitScript((t) => localStorage.setItem('sb-aezchxfvzfoqlvzchqyk-auth-token', JSON.stringify(t)), TOKEN);
  const json = (r, s, body) => r.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: body === undefined ? '' : JSON.stringify(body) });
  await ctx.route('**/api/geo', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"pay":"xof","show":"XOF","rate":1}' }));
  await ctx.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', async (r) => {
    const q = r.request(); const u = new URL(q.url());
    if (q.method() === 'OPTIONS') return json(r, 204);
    if (u.pathname === '/auth/v1/user') return json(r, 200, ME);
    if (u.pathname === '/functions/v1/atlas') {
      const body = JSON.parse(q.postData() || '{}'); calls.push(body);
      if (body.action === 'me') return json(r, 200, { ok: true, role: 'fondatrice', email: ME.email });
      if (body.action === 'accounts') return json(r, 200, { ok: true, accounts: ACCOUNTS });
      if (body.action === 'store') return json(r, 200, { ok: true, ...sheet({ id: body.storeId }) });
      return json(r, 200, { ok: true });
    }
    return json(r, 200, q.method() === 'GET' ? [] : {});
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  p.on('dialog', (d) => d.accept());
  await p.goto(BASE + '/atlas/', { waitUntil: 'load' });
  await p.getByRole('button', { name: 'Boutiques' }).first().click();
  await p.getByRole('button', { name: 'Ouvrir la fiche de Biche Brune' }).waitFor({ timeout: 15000 });
  // filter « Hors ligne »: only Studio Regard
  await p.getByRole('button', { name: 'Hors ligne', exact: true }).click();
  assert.equal(await p.getByRole('button', { name: /^Ouvrir la fiche/ }).count(), 1);
  await p.getByRole('button', { name: 'Toutes', exact: true }).click();
  await p.screenshot({ path: SHOTS + `atlas-stores-${name}.png`, fullPage: false });
  await p.getByRole('button', { name: 'Ouvrir la fiche de Biche Brune' }).click();
  await p.getByRole('heading', { name: 'Versions publiées' }).waitFor();
  await p.waitForTimeout(400);
  await p.screenshot({ path: SHOTS + `atlas-sheet-${name}.png`, fullPage: true });
  // edit: the city, then save
  await p.getByLabel('Ville').fill('Dakar, Sénégal');
  await p.getByRole('button', { name: 'Enregistrer' }).click();
  await p.getByRole('button', { name: 'Remettre', exact: true }).first().click();
  await p.getByRole('button', { name: 'Mettre hors ligne' }).click();
  await p.waitForTimeout(500);
  // the booking store: the option can be offered
  await p.getByRole('button', { name: 'Toutes les boutiques' }).first().click();
  await p.getByRole('button', { name: 'Ouvrir la fiche de Studio Regard' }).click();
  await p.getByRole('button', { name: 'Offrir l’option' }).click();
  await p.waitForTimeout(500);
  await p.screenshot({ path: SHOTS + `atlas-sheet2-${name}.png`, fullPage: true });
  assert.deepEqual(errs, []);
  await ctx.close();
}
await run({ width: 1280, height: 860 }, 'desk');
const acts = calls.filter((c) => c.action !== 'me' && c.action !== 'accounts' && c.action !== 'store');
console.log(acts.map((c) => JSON.stringify(c)).join('\n'));
assert.ok(acts.some((c) => c.action === 'store_set' && c.city === 'Dakar, Sénégal' && c.name === 'Biche Brune'));
assert.ok(acts.some((c) => c.action === 'store_restore' && c.versionId === 60));
assert.ok(acts.some((c) => c.action === 'store_set' && c.published === false));
assert.ok(acts.some((c) => c.action === 'store_option' && c.storeId === S2.id));
calls.length = 0;
await run({ width: 390, height: 844 }, 'phone');
await b.close();
console.log('atlas-store: ok');
