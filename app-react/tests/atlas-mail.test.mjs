// Atlas › Courriels, in a real browser against the built app (localhost:3100). The « atlas » function is answered here:
// nothing real is read, written or sent. Checks the badge of the tab, the filters of Principale, the follow-up beside a
// conversation (status, who follows it, notes, her shops), the draft kept while writing, and the e-mail sent.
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
const ACCOUNTS = [{ id: 'cccccccc-0000-4000-8000-000000000001', email: 'jessica@exemple.com', firstName: 'Jessica', createdAt: ago(41), lastSignIn: ago(1), verified: true, suspended: false, stores: [S1], purchases: [] }];
const row = (id, from, fromAddr, subject, d, extra = {}) => ({ id, dir: 'in', box: 'principale', at: ago(d), from, fromAddr, to: ['bonjour@jehre.com'], subject, peer: fromAddr, read: true, replied: false, status: 'a_traiter', assignee: '', ...extra });
const ROWS = [
  row('m1', 'Jessica', 'jessica@exemple.com', 'Mon nom de domaine ne marche pas', 0.02, { read: false }),
  row('m2', 'Nimi’s Brand', 'nimi@exemple.com', 'Devis pour une boutique', 1, { status: 'en_attente', assignee: 'equipe@exemple.com' }),
  row('m3', 'Awa Diallo', 'awa@exemple.com', 'Merci pour votre aide', 3, { status: 'resolu' }),
  // older than 30 days: Resend erased its content, and no copy was kept
  row('m4', 'Prune', 'prune@exemple.com', 'Ma boutique', 36),
  // the same, but its copy was kept (function « mail-keep »)
  row('m5', 'Lina', 'lina@exemple.com', 'Mes photos', 40),
];
const MAIL = { m1: { id: 'm1', dir: 'in', box: 'principale', from: 'Jessica <jessica@exemple.com>', to: ['bonjour@jehre.com'], cc: [], replyTo: [], subject: 'Mon nom de domaine ne marche pas', at: ago(0.02), text: 'Bonjour,\n\nbichebrune.com affiche encore la page de Namecheap.\n\nJessica', html: '', messageId: 'abc@mail.exemple.com', status: '', files: [] } };
let peer = { team: ['equipe@exemple.com', 'kelly@exemple.com'], conv: { status: 'a_traiter', assignee: '', updatedAt: null, updatedBy: '' }, notes: [{ id: 1, by: 'kelly@exemple.com', text: 'Transfert Namecheap en cours, 5 jours.', at: ago(1) }],
  client: { id: ACCOUNTS[0].id, name: 'Jessica', phone: '+221 78 000 00 00', createdAt: ago(41), lastSignIn: ago(1), stores: [{ id: S1.id, slug: S1.slug, name: 'Biche Brune', published: true, plan: 'essentiel', domain: 'bichebrune.com' }], purchases: [{ model: 'soyeuse', amount: 65000, currency: 'xof', at: ago(39) }] } };
const calls = [];
const b = await chromium.launch();
async function run(viewport, name) {
  const ctx = await b.newContext({ viewport, deviceScaleFactor: 1 });
  await ctx.addInitScript((t) => { try { localStorage.setItem('sb-aezchxfvzfoqlvzchqyk-auth-token', JSON.stringify(t)); } catch { /* the sandboxed preview */ } }, TOKEN);
  const json = (r, s, body) => r.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: body === undefined ? '' : JSON.stringify(body) });
  await ctx.route('**/api/geo', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"pay":"xof","show":"XOF","rate":1}' }));
  await ctx.route('https://admin.jehre.com/img/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', path: new URL('../public/img/email/entete-fondu.png', import.meta.url).pathname }));
  await ctx.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', async (r) => {
    const q = r.request(); const u = new URL(q.url());
    if (q.method() === 'OPTIONS') return json(r, 204);
    if (u.pathname === '/auth/v1/user') return json(r, 200, ME);
    if (u.pathname === '/functions/v1/mail-keep') {
      const body = JSON.parse(q.postData() || '{}'); assert.equal(body.door, 'atlas');
      return body.id === 'm5' ? json(r, 200, { ok: true, mail: { ...MAIL.m1, id: 'm5', from: 'Lina <lina@exemple.com>', subject: 'Mes photos', at: ago(40), text: 'Voici mes photos.', html: '', files: [{ name: 'robe.jpg', url: 'https://aezchxfvzfoqlvzchqyk.supabase.co/storage/v1/object/sign/mail-files/m5/0', size: 1200 }] } }) : json(r, 410, { ok: false, code: 'expired' });
    }
    if (u.pathname === '/functions/v1/atlas') {
      const body = JSON.parse(q.postData() || '{}'); calls.push(body);
      const a = body.action;
      if (a === 'me') return json(r, 200, { ok: true, role: 'fondatrice', email: ME.email });
      if (a === 'accounts') return json(r, 200, { ok: true, accounts: ACCOUNTS });
      if (a === 'store') return json(r, 200, { ok: true, store: { id: S1.id, slug: S1.slug, name: 'Biche Brune', city: 'Dakar', whatsapp: '', model: 'soyeuse', currency: 'XOF', returns: '', published: true, publishedAt: ago(2), createdAt: ago(40), plan: 'essentiel', domain: 'bichebrune.com', domainStatus: 'attached', products: 10 }, owner: { id: ACCOUNTS[0].id, email: 'jessica@exemple.com', firstName: 'Jessica', phone: '', lastSignIn: ago(1) }, orders: { total: 0, last: [] }, visits: { week: 1, month: 2 }, carts: 0, versions: [], install: null, purchases: [] });
      if (a === 'mail_unread') return json(r, 200, { ok: true, unread: 3, counts: [] });
      if (a === 'mail_box') {
        const list = body.box === 'principale' ? ROWS.filter((m) => !body.status || (body.status === 'moi' ? m.assignee === ME.email : m.status === body.status)) : [];
        return json(r, 200, { ok: true, more: false, counts: [{ box: 'principale', total: 3, unread: 1 }, { box: 'notifications', total: 4, unread: 2 }], mails: list });
      }
      if (a === 'mail_thread') return json(r, 200, { ok: true, mails: ROWS.filter((m) => m.peer === body.peer) });
      if (a === 'mail_get' && ['m4', 'm5'].includes(body.id)) return json(r, 502, { ok: false, message: 'Ce courriel n’a pas pu être ouvert.' });
      if (a === 'mail_get') return json(r, 200, { ok: true, mail: MAIL[body.id] ?? { ...MAIL.m1, id: body.id } });
      if (a === 'mail_peer') return json(r, 200, { ok: true, ...peer });
      if (a === 'mail_peer_set') {
        peer = { ...peer, conv: { ...peer.conv, ...(body.status ? { status: body.status } : {}), ...(body.assignee !== undefined ? { assignee: body.assignee } : {}) }, notes: body.note ? [...peer.notes, { id: peer.notes.length + 1, by: ME.email, text: body.note, at: new Date().toISOString() }] : peer.notes };
        return json(r, 200, { ok: true, ...peer });
      }
      return json(r, 200, { ok: true });
    }
    return json(r, 200, q.method() === 'GET' ? [] : {});
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/atlas/', { waitUntil: 'load' });
  // the badge of « Courriels »
  await p.getByRole('button', { name: 'Courriels, 3 non lus' }).first().waitFor({ timeout: 15000 });
  await p.getByRole('button', { name: 'Courriels, 3 non lus' }).first().click();
  await p.getByText('Mon nom de domaine ne marche pas').waitFor();
  await p.waitForTimeout(300);
  await p.screenshot({ path: SHOTS + `atlas-mail-list-${name}.png` });
  // the filters of Principale
  await p.getByRole('button', { name: 'En attente', exact: true }).click();
  await p.getByText('Devis pour une boutique').waitFor();
  assert.equal(await p.getByText('Mon nom de domaine ne marche pas').count(), 0);
  await p.getByRole('button', { name: 'Toutes', exact: true }).click();
  // a conversation, and its follow-up beside it
  await p.getByText('Mon nom de domaine ne marche pas').click();
  await p.getByRole('heading', { name: 'Notes de l’équipe' }).waitFor();
  await p.getByText('affiche encore la page de Namecheap').waitFor();
  await p.waitForTimeout(400);
  await p.screenshot({ path: SHOTS + `atlas-mail-thread-${name}.png`, fullPage: true });
  await p.getByLabel('Statut').selectOption('En attente');
  await p.getByText('Conversation : en attente.').waitFor();
  await p.getByLabel('Suivie par').selectOption('equipe@exemple.com');
  await p.getByLabel('Ajouter une note').fill('Je lui ai envoyé les DNS.');
  await p.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await p.getByText('Je lui ai envoyé les DNS.').first().waitFor();
  // reply: the draft is kept when she leaves, and comes back
  await p.getByRole('button', { name: 'Répondre' }).first().click();
  await p.getByLabel('Message').fill('Bonjour Jessica,\n\nLe transfert se termine sous 5 jours.\n\nKelly');
  await p.waitForTimeout(600);
  await p.getByRole('button', { name: 'Retour' }).click();
  await p.getByText('Brouillon gardé.').waitFor();
  // the draft is in « Brouillons »
  await p.getByRole('button', { name: /^Brouillons/ }).click();
  await p.getByText('Re: Mon nom de domaine ne marche pas').waitFor();
  await p.waitForTimeout(300);
  await p.screenshot({ path: SHOTS + `atlas-mail-drafts-${name}.png` });
  await p.getByText('Re: Mon nom de domaine ne marche pas').click();
  assert.match(await p.getByLabel('Message').inputValue(), /sous 5 jours/);
  await p.getByRole('button', { name: 'Voir avant d’envoyer' }).click();
  const src = await p.frameLocator('iframe[title="Aperçu du courriel"]').locator('img').getAttribute('src');
  assert.equal(src, 'https://admin.jehre.com/img/email/entete-fondu.png');
  await p.waitForTimeout(500);
  await p.screenshot({ path: SHOTS + `atlas-mail-preview-${name}.png` });
  await p.getByRole('button', { name: 'Envoyer' }).click();
  await p.getByText('Courriel envoyé à jessica@exemple.com.').waitFor();
  assert.equal(await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('jeere-atlas-brouillons') || '{}')).length), 0);
  // sent from « Brouillons »: the folder is empty now; then from the conversation to her shop's sheet
  await p.getByText('Aucun brouillon.', { exact: false }).waitFor();
  await p.getByRole('button', { name: /^Boîte de réception/ }).click();
  await p.getByText('Mon nom de domaine ne marche pas').click();
  await p.getByRole('button', { name: 'Ouvrir la fiche de Biche Brune' }).click();
  await p.getByRole('heading', { name: 'Versions publiées' }).waitFor();
  // a mail whose content is gone: one quiet line, no red alert, and she can still be written to
  await p.goto(BASE + '/atlas/', { waitUntil: 'load' });
  await p.getByRole('button', { name: 'Courriels, 3 non lus' }).first().click();
  await p.getByText('Ma boutique', { exact: true }).click();
  await p.getByText('Contenu effacé : ce courriel a plus de 30 jours.').waitFor();
  assert.equal(await p.getByRole('alert').filter({ hasText: /courriel/i }).count(), 0);
  await p.waitForTimeout(400);
  await p.screenshot({ path: SHOTS + `atlas-mail-gone-${name}.png` });
  await p.getByRole('button', { name: 'Répondre' }).first().click();
  assert.equal(await p.getByLabel('Objet').inputValue(), 'Re: Ma boutique');
  // the copy kept: it opens like any other mail, with its file
  await p.goto(BASE + '/atlas/', { waitUntil: 'load' });
  await p.getByRole('button', { name: 'Courriels, 3 non lus' }).first().click();
  await p.getByText('Mes photos', { exact: true }).click();
  await p.getByText('Voici mes photos.').waitFor();
  await p.getByText('robe.jpg').waitFor();
  await p.waitForTimeout(300);
  await p.screenshot({ path: SHOTS + `atlas-mail-copy-${name}.png` });
  assert.deepEqual(errs, []);
  await ctx.close();
}
await run({ width: 1440, height: 900 }, 'desk');
const acts = calls.filter((c) => !['me', 'accounts', 'mail_box', 'mail_thread', 'mail_get', 'mail_peer', 'mail_unread'].includes(c.action));
console.log(acts.map((c) => JSON.stringify({ ...c, html: c.html ? '…' : undefined })).join('\n'));
assert.ok(calls.some((c) => c.action === 'mail_box' && c.status === 'en_attente'));
assert.ok(acts.some((c) => c.action === 'mail_peer_set' && c.status === 'en_attente' && c.peer === 'jessica@exemple.com'));
assert.ok(acts.some((c) => c.action === 'mail_peer_set' && c.assignee === 'equipe@exemple.com'));
assert.ok(acts.some((c) => c.action === 'mail_peer_set' && c.note === 'Je lui ai envoyé les DNS.'));
assert.ok(acts.some((c) => c.action === 'mail_send' && c.to === 'jessica@exemple.com' && c.inReplyTo === 'abc@mail.exemple.com' && /sous 5 jours/.test(c.text) && c.html.includes('entete-fondu.png')));
assert.ok(acts.some((c) => c.action === 'store' && c.storeId === S1.id));
calls.length = 0; peer.notes.pop(); peer.conv = { status: 'a_traiter', assignee: '', updatedAt: null, updatedBy: '' };
await run({ width: 390, height: 844 }, 'phone');
await b.close();
console.log('atlas-mail: ok');
