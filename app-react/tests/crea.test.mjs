// Jehre Créa, from end to end in a real browser: her details, a client, a quote sent, its page laid out in the A4
// editor, then her client's page (seen, signed with a finger, the deposit paid with the capture of a transfer), and
// back in her space: the transfer confirmed, the balance asked. On a computer and on a phone.
//   BASE=http://localhost:3100 node tests/crea.test.mjs      (npm run build, and the app started on BASE)
// Supabase (its tables crea_*, its storage) and the `crea-devis` function are answered here, with the same rules as
// the base (totals and numbers computed, statuses moved only by the server): nothing real is read or written.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://localhost:3100';
const SHOTS = process.env.SHOTS_DIR ?? new URL('./shots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const DESK = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 };

const results = [];
async function test(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  try { await fn(); results.push(['ok', name]); console.log('  ✓', name); }
  catch (e) { results.push(['FAIL', name]); console.log('  ✗', name, '\n   ', String(e.stack ?? e.message).split('\n').slice(0, process.env.LONG ? 30 : 6).join('\n    ')); }
}

/* ---------------------------------------------------------------- a stand-in Supabase, with the base's own rules */
const USER = { id: '11111111-2222-4333-8444-555555555555', aud: 'authenticated', role: 'authenticated', email: 'awa@studio.test', created_at: '2026-11-01T10:00:00Z', email_confirmed_at: '2026-11-01T10:00:00Z', user_metadata: { first_name: 'Awa', has_password: true }, app_metadata: {} };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const session = () => ({ access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600, amr: [{ method: 'otp', timestamp: Math.floor(Date.now() / 1000) - 60 }] })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'refresh', user: USER });
const uuid = () => crypto.randomUUID();
const now = () => new Date().toISOString();

function world() { return { profiles: [], clients: [], quotes: [], payments: [], templates: [], uploads: [], calls: [] }; }
function compute(q) {
  const sub = (q.lines ?? []).reduce((n, l) => n + Math.round(Math.max(0, Number(l.qty) || 0) * Math.max(0, Number(l.price) || 0)), 0);
  q.subtotal = sub; q.total = Math.max(0, sub - Math.min(q.discount || 0, sub)); q.deposit = Math.round(q.total * (q.deposit_percent ?? 50) / 100);
  q.updated_at = now();
  return q;
}
const TABLES = { crea_profiles: 'profiles', crea_clients: 'clients', crea_quotes: 'quotes', crea_payments: 'payments', crea_quote_templates: 'templates' };
const QDEF = () => ({ id: uuid(), owner: USER.id, number: 0, client_id: null, client: {}, title: '', lines: [], discount: 0, currency: 'XOF', deposit_percent: 50, delay: '', revisions: null, terms: '', valid_until: null, layout: {}, subtotal: 0, total: 0, deposit: 0, token: uuid().replace(/-/g, ''), status: 'brouillon', sent_at: null, viewed_at: null, signed_at: null, signer_name: null, signature: null, signed_copy: null, deposit_paid_at: null, balance_asked_at: null, balance_paid_at: null, refused_at: null, created_at: now(), updated_at: now() });

async function open(browser, viewport, w, { logged = true } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, ...(viewport.width < 500 ? { isMobile: true, hasTouch: true } : {}) });
  if (logged) await ctx.addInitScript((s) => { if (!window.sessionStorage.getItem('t')) { window.sessionStorage.setItem('t', '1'); window.localStorage.setItem('sb-aezchxfvzfoqlvzchqyk-auth-token', JSON.stringify(s)); } }, session());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
  const reply = (route, status, body, extra = {}) => route.fulfill({ status, contentType: 'application/json', headers: { ...H, ...extra }, body: body === undefined ? '' : JSON.stringify(body) });
  await ctx.route('**/api/geo', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ pay: 'xof', show: 'XOF', rate: 1 }) }));
  await ctx.route(/fonts\.googleapis\.com|fonts\.gstatic\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await ctx.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', async (route) => {
    const req = route.request(), url = new URL(req.url()), p = url.pathname, m = req.method();
    if (m === 'OPTIONS') return reply(route, 204);
    const body = (() => { try { return JSON.parse(req.postData() ?? 'null'); } catch { return null; } })();
    if (p === '/auth/v1/user') return reply(route, 200, USER);
    if (p.startsWith('/auth/v1/')) return reply(route, 200, {});
    if (p.startsWith('/storage/v1/object/crea-media/')) { w.uploads.push(p); return reply(route, 200, { Key: p.slice('/storage/v1/object/'.length) }); }
    if (p === '/functions/v1/crea-devis') { w.calls.push(body); return fn(route, reply, w, body, req.headers().authorization ?? ''); }
    if (p === '/rest/v1/rpc/crea_verify_payment') {
      const pay = w.payments.find((x) => x.id === body.p_id && x.owner === USER.id);
      if (!pay) return reply(route, 403, { message: 'crea: paiement introuvable', code: '42501' });
      if (pay.status === 'a_verifier') {
        pay.status = body.p_ok ? 'paye' : 'refuse';
        const q = w.quotes.find((x) => x.id === pay.quote_id);
        if (body.p_ok && pay.kind === 'acompte' && !q.deposit_paid_at) { q.deposit_paid_at = now(); if (['signe', 'vu', 'envoye'].includes(q.status)) q.status = 'acompte'; }
        if (body.p_ok && pay.kind === 'solde' && !q.balance_paid_at) { q.balance_paid_at = now(); q.status = 'solde'; }
      }
      return reply(route, 200, { ok: true });
    }
    const t = TABLES[p.replace('/rest/v1/', '')];
    if (!t) return reply(route, 200, []);
    const list = w[t];
    const filters = [...url.searchParams].filter(([k]) => !['select', 'order', 'limit', 'on_conflict', 'columns'].includes(k));
    const match = (row) => filters.every(([k, v]) => !v.startsWith('eq.') || String(row[k]) === v.slice(3));
    const one = (req.headers().accept ?? '').includes('vnd.pgrst.object');
    const out = (rows) => (one ? (rows.length ? reply(route, 200, rows[0]) : reply(route, 406, { code: 'PGRST116', message: 'no rows' })) : reply(route, 200, rows));
    if (m === 'GET') return out(list.filter(match));
    if (m === 'POST') {
      const items = Array.isArray(body) ? body : [body];
      const made = items.map((it) => {
        if (t === 'profiles') { const cur = list.find((x) => x.user_id === it.user_id); if (cur) { Object.assign(cur, it); return cur; } list.push({ ...it }); return list[list.length - 1]; }
        if (t === 'quotes') { if (it.status && it.status !== 'brouillon') throw new Error('guard'); const q = compute({ ...QDEF(), ...it }); q.number = Math.max(0, ...list.map((x) => x.number)) + 1; list.push(q); return q; }
        const row = { id: uuid(), created_at: now(), updated_at: now(), ...it }; list.push(row); return row;
      });
      return out(made);
    }
    if (m === 'PATCH') {
      const rows = list.filter(match);
      for (const r of rows) {
        if (t === 'quotes') {
          if ('status' in body || 'token' in body || 'signature' in body) return reply(route, 403, { message: 'crea: champ réservé au serveur', code: '42501' });
          if (['signe', 'acompte', 'solde'].includes(r.status) && ('lines' in body || 'layout' in body)) return reply(route, 403, { message: 'crea: un devis signé ne se modifie plus', code: '42501' });
          Object.assign(r, body); compute(r);
        } else Object.assign(r, body);
      }
      return out(rows);
    }
    if (m === 'DELETE') {
      const rows = list.filter((r) => match(r) && (t !== 'quotes' || ['brouillon', 'envoye', 'vu', 'refuse', 'expire'].includes(r.status)));
      w[t] = list.filter((r) => !rows.includes(r));
      return reply(route, 200, rows, { 'content-range': `*/${rows.length}` });
    }
    return reply(route, 200, []);
  });
  return { ctx, page, errors };
}

// the `crea-devis` function, as written (concepts/jeere/supabase/functions/crea-devis)
function fn(route, reply, w, b, auth) {
  const pub = (q) => ({ ok: true, quote: q, profile: w.profiles.find((x) => x.user_id === q.owner) ?? {}, payments: w.payments.filter((x) => x.quote_id === q.id) });
  if (['view', 'sign', 'refuse', 'pay'].includes(b.action)) {
    const q = w.quotes.find((x) => x.token === b.token && x.status !== 'brouillon');
    if (!q) return reply(route, 404, { ok: false, message: 'Ce devis est introuvable.' });
    if (b.action === 'view') { if (q.status === 'envoye') { q.status = 'vu'; q.viewed_at = now(); } return reply(route, 200, pub(q)); }
    if (b.action === 'sign') {
      if (!['envoye', 'vu'].includes(q.status)) return reply(route, 409, { ok: false, message: 'Ce devis est déjà signé.' });
      assert.match(b.signature, /^data:image\/png;base64,/); assert.ok(b.name.length >= 2);
      Object.assign(q, { status: 'signe', signer_name: b.name, signature: b.signature, signed_at: now() });
      return reply(route, 200, pub(q));
    }
    if (b.action === 'refuse') { q.status = 'refuse'; q.refused_at = now(); return reply(route, 200, pub(q)); }
    assert.match(b.proof, /^data:image\/(jpeg|png);base64,/);
    w.payments.push({ id: uuid(), quote_id: q.id, owner: q.owner, kind: b.kind, method: b.method, amount: b.kind === 'acompte' ? q.deposit : q.total - q.deposit, currency: q.currency, status: 'a_verifier', proof: `crea/${q.id}/${uuid()}.jpg`, created_at: now() });
    return reply(route, 200, pub(q));
  }
  if (!/^Bearer /.test(auth)) return reply(route, 401, { ok: false, message: 'Connectez-vous.' });
  const q = w.quotes.find((x) => x.id === b.quoteId);
  if (b.action === 'send') { q.sent_at = now(); if (q.status === 'brouillon') q.status = 'envoye'; return reply(route, 200, { ok: true, quote: q }); }
  if (b.action === 'ask_balance') { q.balance_asked_at = now(); return reply(route, 200, { ok: true, quote: q }); }
  if (b.action === 'proof') return reply(route, 200, { ok: true, url: 'https://example.com/capture.jpg' });
  return reply(route, 400, { ok: false });
}

async function noOverflow(page, what) {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(o <= 1, `${what}: ${o}px de trop en largeur`);
}
// a tiny real PNG (the capture of a transfer)
const PNG = (await import('node:fs')).readFileSync(new URL('./fixtures-capture.png', import.meta.url));

/* ---------------------------------------------------------------- the tests */
const browser = await chromium.launch();
const W = world();

await test('ordinateur : sans infos, la page Devis dit de commencer par « Mes infos » ; ses infos se remplissent et s’enregistrent', async () => {
  const { page, ctx, errors } = await open(browser, DESK, W);
  await page.goto(`${BASE}/crea/`);
  await page.getByRole('heading', { name: 'Devis', exact: true }).waitFor();
  await page.getByText('Commencez par vos infos').waitFor();
  await page.getByText('Pas encore de devis').waitFor();
  await page.screenshot({ path: `${SHOTS}crea-01-accueil-vide.png` });
  await page.getByRole('link', { name: 'Mes infos' }).first().click();
  await page.getByRole('heading', { name: 'Mes infos' }).waitFor();
  await page.getByLabel('Nom ou studio').fill('Studio Awa');
  await page.getByLabel('Métier').fill('Web & graphic designer');
  await page.getByLabel('Lien de paiement Wave').fill('pas-un-lien');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText('Collez votre lien de paiement Wave').waitFor();
  await page.getByLabel('Lien de paiement Wave').fill('https://pay.wave.com/m/studio-awa');
  await page.getByLabel('Numéro Orange Money').fill('+225 07 07 12 34 56');
  await page.getByLabel('Conditions').fill('Acompte de 50 % à la signature. Le solde à la livraison.');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText('C’est enregistré.').waitFor();
  assert.equal(W.profiles[0].name, 'Studio Awa');
  assert.deepEqual(W.profiles[0].pay, { wave: 'https://pay.wave.com/m/studio-awa', orange: '+225 07 07 12 34 56' });
  await noOverflow(page, 'Mes infos');
  await page.screenshot({ path: `${SHOTS}crea-02-mes-infos.png`, fullPage: true });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('ordinateur : un client ajouté, puis un devis (2 prestations, remise, acompte 50 %) : les totaux et la page A4 suivent ; « Envoyer » donne son lien', async () => {
  const { page, ctx, errors } = await open(browser, DESK, W);
  await page.goto(`${BASE}/crea/clients/`);
  await page.getByText('Pas encore de client').waitFor();
  await page.getByRole('button', { name: 'Nouveau client' }).first().click();
  await page.getByLabel('Nom', { exact: true }).fill('Awa Koné');
  await page.getByLabel('Entreprise').fill('Maison Awa');
  await page.getByLabel('WhatsApp').fill('+225 05 05 11 22 33');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText('Awa Koné est enregistré.').waitFor();
  await page.goto(`${BASE}/crea/devis/?nouveau=1`);
  await page.getByRole('heading', { name: 'Nouveau devis' }).waitFor();
  // without a client: said in red, nothing saved
  await page.getByRole('button', { name: 'Envoyer au client' }).click();
  await page.getByText('Choisissez le client, ou ajoutez-en un.').waitFor();
  assert.equal(W.quotes.length, 0);
  await page.getByLabel('Client').selectOption({ label: 'Awa Koné · Maison Awa' });
  await page.getByLabel('Titre du projet').fill('Identité visuelle');
  await page.getByRole('textbox', { name: 'Prestation 1' }).fill('Création du logo');
  await page.locator('input[inputmode="decimal"]').nth(1).fill('150000');
  await page.getByRole('button', { name: 'Ajouter une prestation' }).click();
  await page.getByRole('textbox', { name: 'Prestation 2' }).fill('Cartes de visite');
  await page.locator('input[inputmode="decimal"]').nth(2).fill('2');
  await page.locator('input[inputmode="decimal"]').nth(3).fill('25000');
  await page.getByLabel('Remise').fill('20000');
  await page.getByLabel('Délai').fill('2 semaines');
  // the totals of the form and of the page: 150 000 + 2 × 25 000 − 20 000 = 180 000 ; acompte 90 000
  await page.locator('[data-block="totals"]').getByText('180 000 FCFA').waitFor();
  await page.locator('[data-block="lines"]').getByText('Cartes de visite').waitFor();
  assert.match(await page.locator('main').innerText(), /Acompte 50 %\s*90 000 FCFA/);
  await page.screenshot({ path: `${SHOTS}crea-03-nouveau-devis.png` });
  await page.getByRole('button', { name: 'Envoyer au client' }).click();
  await page.getByText('Votre devis est prêt à partir').waitFor();
  const q = W.quotes[0];
  assert.equal(q.status, 'envoye'); assert.equal(q.total, 180000); assert.equal(q.deposit, 90000); assert.equal(q.number, 1);
  assert.equal(q.lines.length, 2); assert.equal(q.client.name, 'Awa Koné');
  assert.ok(W.calls.some((c) => c.action === 'send' && c.quoteId === q.id));
  await page.getByText(`/devis/${q.token}/`).waitFor();
  assert.match(await page.getByRole('link', { name: 'WhatsApp' }).getAttribute('href'), /^https:\/\/wa\.me\/2250505112233\?text=Bonjour%20Awa%2C%20voici%20votre%20devis/);
  await noOverflow(page, 'Devis');
  await page.screenshot({ path: `${SHOTS}crea-04-devis-envoye.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('ordinateur : « Mise en page » : un bloc se déplace à la souris et se redimensionne par son coin, un texte s’ajoute, la couleur d’accent change ; « Enregistrer » la garde sur le devis', async () => {
  const { page, ctx, errors } = await open(browser, DESK, W);
  const q = W.quotes[0];
  await page.goto(`${BASE}/crea/mise-en-page/?devis=${q.id}`);
  await page.getByText('Mise en page de ce devis').waitFor();
  const title = page.locator('[data-quote-page] [data-id="title"]');
  await title.waitFor();
  const a = await title.boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 - 120, a.y + a.height / 2 + 40, { steps: 8 }); await page.mouse.up();
  await page.getByText('Titre', { exact: true }).first().waitFor();
  const bb = await title.boundingBox();
  assert.ok(bb.x < a.x - 60 && bb.y > a.y + 15, `moved ${JSON.stringify(a)} → ${JSON.stringify(bb)}`);
  // its corner makes it bigger
  const h = page.locator('[data-handle]'); const hb = await h.boundingBox();
  await page.mouse.move(hb.x + 4, hb.y + 4); await page.mouse.down(); await page.mouse.move(hb.x + 64, hb.y + 34, { steps: 6 }); await page.mouse.up();
  const big = await title.boundingBox();
  assert.ok(big.width > bb.width + 30, 'resized');
  // a text of her own
  await page.getByRole('button', { name: 'Texte', exact: true }).click();
  await page.getByRole('textbox', { name: 'Texte', exact: true }).fill('Merci pour votre confiance !');
  await page.locator('[data-quote-page]').getByText('Merci pour votre confiance !').waitFor();
  // undo, redo
  await page.getByRole('button', { name: 'Annuler' }).click();
  await page.getByRole('button', { name: 'Rétablir' }).click();
  await page.keyboard.press('Escape');
  await page.screenshot({ path: `${SHOTS}crea-05-mise-en-page.png` });
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText('La mise en page de ce devis est enregistrée.').waitFor();
  assert.ok(q.layout.blocks.some((b) => b.kind === 'text' && b.text === 'Merci pour votre confiance !'));
  const t = q.layout.blocks.find((b) => b.id === 'title'); assert.ok(t.x < 434 - 60, 'title moved in the saved layout');
  await page.getByRole('button', { name: 'En faire mon modèle' }).click();
  await page.getByText('C’est votre modèle').waitFor();
  assert.equal(W.templates.length, 1); assert.equal(W.templates[0].is_default, true);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('téléphone (390) : le client ouvre le lien, voit le devis, signe avec le doigt, puis paie l’acompte par Orange Money avec sa capture', async () => {
  const { page, ctx, errors } = await open(browser, PHONE, W, { logged: false });
  const q = W.quotes[0];
  await page.goto(`${BASE}/devis/${q.token}/`);
  await page.locator('[data-quote-page]').getByText('Création du logo').waitFor();
  assert.equal(q.status, 'vu', 'seen when opened');
  await page.getByRole('button', { name: 'Signer le devis' }).waitFor();
  await noOverflow(page, 'Page du client');
  await page.screenshot({ path: `${SHOTS}crea-06-client-devis-telephone.png` });
  await page.getByRole('button', { name: 'Signer le devis' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('button', { name: 'Signer' }).click();
  await dlg.getByText('Signez dans le cadre.').waitFor();
  const c = await dlg.locator('canvas').boundingBox();
  await page.mouse.move(c.x + 30, c.y + c.height / 2); await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(c.x + 30 + i * 18, c.y + c.height / 2 + (i % 2 ? -18 : 18));
  await page.mouse.up();
  await dlg.getByText('J’accepte ce devis').click();
  await page.screenshot({ path: `${SHOTS}crea-07-client-signature.png` });
  await dlg.getByRole('button', { name: 'Signer' }).click();
  await page.getByText('Merci, le devis est signé.').waitFor();
  assert.equal(q.status, 'signe'); assert.equal(q.signer_name, 'Awa Koné');
  await page.getByRole('button', { name: 'Payer l’acompte' }).click();
  const pay = page.getByRole('dialog');
  await pay.getByText('90 000 FCFA à Studio Awa').waitFor();
  await pay.getByRole('link', { name: 'Ouvrir Wave' }).waitFor();
  await pay.getByRole('radio', { name: 'Orange Money' }).click();
  await pay.getByText('+225 07 07 12 34 56').waitFor();
  await pay.getByRole('button', { name: 'Envoyer la capture' }).click();
  await pay.getByText('Ajoutez la capture de votre transfert.').waitFor();
  await pay.locator('input[type="file"]').setInputFiles({ name: 'capture.png', mimeType: 'image/png', buffer: PNG });
  await pay.getByAltText('Votre capture').waitFor();
  await page.screenshot({ path: `${SHOTS}crea-08-client-paiement.png` });
  await pay.getByRole('button', { name: 'Envoyer la capture' }).click();
  await page.getByText('Capture envoyée.').waitFor();
  assert.equal(W.payments.length, 1); assert.equal(W.payments[0].method, 'orange'); assert.equal(W.payments[0].amount, 90000);
  await page.getByText('Votre paiement est bien arrivé').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Payer l’acompte' }).count(), 0);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('ordinateur : de retour chez elle, le devis dit « Paiement à vérifier » ; « Paiement reçu » le passe en « Acompte payé », puis elle demande le solde', async () => {
  const { page, ctx, errors } = await open(browser, DESK, W);
  await page.goto(`${BASE}/crea/`);
  await page.getByText('Paiement à vérifier').waitFor();
  await page.screenshot({ path: `${SHOTS}crea-09-liste-devis.png` });
  await page.getByRole('link', { name: /N° 1/ }).click();
  await page.getByRole('button', { name: 'Paiement reçu' }).click();
  await page.getByText('Paiement confirmé.').waitFor();
  const q = W.quotes[0];
  assert.equal(q.status, 'acompte');
  await page.getByRole('button', { name: /Demander le solde · 90 000 FCFA/ }).click();
  await page.getByText('Le solde est demandé').waitFor();
  assert.ok(q.balance_asked_at);
  // a signed quote no longer changes: no form, no « Mise en page »
  assert.equal(await page.getByRole('textbox', { name: 'Prestation 1' }).count(), 0);
  assert.equal(await page.locator('a[href*="mise-en-page/?devis="]').count(), 0);
  await page.screenshot({ path: `${SHOTS}crea-10-devis-suivi.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('téléphone (390) : la liste des devis, un devis et la mise en page tiennent dans l’écran ; le menu est en bas', async () => {
  const { page, ctx, errors } = await open(browser, PHONE, W);
  await page.goto(`${BASE}/crea/`);
  await page.getByText('Paiement à vérifier').or(page.getByText('Acompte payé')).first().waitFor();
  await noOverflow(page, 'liste');
  const nav = await page.locator('aside').boundingBox();
  assert.ok(nav.y > 700, 'menu at the bottom');
  await page.screenshot({ path: `${SHOTS}crea-11-liste-telephone.png` });
  await page.goto(`${BASE}/crea/devis/?nouveau=1`);
  await page.getByRole('textbox', { name: 'Prestation 1' }).waitFor();
  await noOverflow(page, 'nouveau devis');
  await page.getByRole('tab', { name: 'Aperçu' }).click();
  await page.locator('[data-quote-page]').waitFor();
  await page.screenshot({ path: `${SHOTS}crea-12-devis-apercu-telephone.png` });
  await page.goto(`${BASE}/crea/mise-en-page/`);
  await page.getByText('Exemple de devis').waitFor();
  await noOverflow(page, 'mise en page');
  await page.locator('[data-quote-page] [data-id="logo"]').tap();
  await page.getByText('Logo', { exact: true }).first().waitFor();
  await page.screenshot({ path: `${SHOTS}crea-13-mise-en-page-telephone.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await browser.close();
const bad = results.filter((r) => r[0] !== 'ok');
console.log(`\n${results.length - bad.length} / ${results.length} tests passés`);
process.exit(bad.length ? 1 : 0);
