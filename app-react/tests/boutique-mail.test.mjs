// The mailbox of The Ivory Sukundu: (1) the « boutique-mail » function, run as it is in Node with Supabase and Resend
// answered here; (2) the page « Courriels » in a real browser against the built app (BASE, localhost:3100).
// Nothing real is read, written or sent.
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const BASE = process.env.BASE ?? 'http://localhost:3100', SHOTS = new URL('./shots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();

/* ------------------------------------------------------------------ 1. the server */
{
  const real = globalThis.fetch;
  let handler = null; const later = [];
  globalThis.EdgeRuntime = { waitUntil: (p) => later.push(p) };
  globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'svc', SUPABASE_ANON_KEY: 'anon', RESEND_API_KEY: 're_send', RESEND_FULL_KEY: 're_full' })[k] }, serve: (h) => { handler = h; } };
  const T = { ext_mail: new Map(), ext_mail_sync: new Map() };
  const D = 'theivorysukundu.com', GM = 'copie@exemple.com';
  const inn = (id, from, to, subject, d) => ({ id, from, to: [to], subject, created_at: ago(d) });
  let IN = [
    inn('i1', 'Ama <ama@exemple.com>', `hello@${D}`, 'Where is my order?', 0.1),
    inn('i2', 'support@shopify.web-reviewteam.com', `hello@${D}`, 'Store deletion request confirmation for Theivorysukundu', 1),
    inn('i3', 'someone@gmail.com', `orders@${D}`, 'New orders for Theivorysukundu', 2),
    inn('i4', 'register@account.tiktok.com', `management@${D}`, '537418 is your 6-digit code', 3),
    inn('i5', 'newsletter@service.tiktok.com', `management@${D}`, 'X posted', 4),
    inn('i6', 'sales@kknok.com', `hello@${D}`, 'Clean beauty for your company', 5),
    inn('i7', 'x@exemple.com', `qqq@${D}`, 'hi', 6),
    inn('i8', 'client@exemple.com', 'contact@jehre.com', 'Une question', 7),
    inn('i9', 'Shopify <mailer@shopify.com>', `hello@${D}`, 'Your invoice', 8),
    inn('i10', 'kofi@gmail.com', `management@${D}`, 'Re: wholesale', 9),
  ];
  const OUT = [
    { id: 'o1', from: `The Ivory Sukundu <orders@${D}>`, to: ['ama@exemple.com'], subject: 'Order confirmed', created_at: ago(0.2) },
    { id: 'o2', from: `"Ama" <hello@${D}>`, to: [GM], subject: 'Where is my order?', created_at: ago(0.3) },
    { id: 'o3', from: 'Jehre <bonjour@jehre.com>', to: ['a@exemple.com'], subject: 'Votre code', created_at: ago(0.4) },
  ];
  const sent = []; let two = false, mail = 'kelly@exemple.com', pages = 0;
  const j = (d, s = 200) => new Response(JSON.stringify(d), { status: s });
  globalThis.fetch = async (u, init = {}) => {
    const url = new URL(u), p = url.pathname, q = url.searchParams, m = init.method ?? 'GET', body = init.body ? JSON.parse(init.body) : null;
    if (url.host === 'api.resend.com') {
      if (m === 'POST') { sent.push(body); return j({ id: 'new1' }); }
      const one = /^\/emails\/(receiving\/)?([\w-]+)(\/attachments)?$/.exec(p);
      if (one && one[2] !== 'receiving') return one[3] ? j({ data: [] }) : j({ ...(one[1] ? IN : OUT).find((x) => x.id === one[2]), text: 'Bonjour', message_id: 'abc@x' });
      pages++;
      const all = p.endsWith('receiving') ? IN : OUT, i = q.get('after') ? all.findIndex((x) => x.id === q.get('after')) + 1 : 0;
      return j({ data: all.slice(i, i + 4), has_more: i + 4 < all.length });   // pages of 4
    }
    if (p === '/auth/v1/user') return mail ? j({ email: mail }) : j({}, 401);
    const t = p.replace('/rest/v1/', '');
    if (t === 'rpc/my_two_factor') return j(two);
    if (t === 'site_editors') return j(q.get('email') === 'eq.kelly@exemple.com' ? [{ email: 1 }] : []);
    if (t === 'mail_routes') return j([{ forward_to: GM }]);
    if (t === 'rpc/ext_mail_counts') return j([]);
    const key = (r) => (t === 'ext_mail' ? r.id : r.site + r.dir);
    if (m === 'POST') { for (const r of body) T[t].set(key(r), { ...(t === 'ext_mail' ? { read_at: null, box_set: false } : {}), ...T[t].get(key(r)), ...r }); return j({}, 201); }
    let list = [...T[t].values()];
    for (const [k, v] of q) { const e = /^(eq|is|in|neq)\.(.*)$/.exec(v); if (!e || !['id', 'site', 'dir', 'box', 'peer', 'box_set'].includes(k)) continue;
      const vals = e[1] === 'in' ? e[2].slice(1, -1).replaceAll('"', '').split(',') : [e[2]];
      list = list.filter((r) => vals.includes(String(r[k])) !== (e[1] === 'neq')); }
    if (m === 'PATCH') { list.forEach((r) => Object.assign(r, body)); return j(list); }
    return j(list.sort((a, b) => (a.at < b.at ? 1 : -1)));
  };
  const f = join(mkdtempSync(join(tmpdir(), 'bmail-')), 'fn.mts');
  writeFileSync(f, readFileSync(new URL('../../concepts/jeere/supabase/functions/boutique-mail/index.ts', import.meta.url), 'utf8'));
  await import(pathToFileURL(f).href);
  const call = async (action, b = {}, auth = 'Bearer t') => { const r = await handler(new Request('https://f.test', { method: 'POST', headers: auth ? { authorization: auth } : {}, body: JSON.stringify({ site: 'tishe', action, ...b }) })); return { status: r.status, ...(await r.json()) }; };

  assert.equal((await call('mail_box', { box: 'principale' }, '')).status, 401);
  mail = 'partenaire@exemple.com';
  for (const a of ['mail_box', 'mail_get', 'mail_thread', 'mail_move', 'mail_send']) assert.equal((await call(a, { box: 'principale', id: 'i1', peer: 'ama@exemple.com' })).status, 403, a + ': the founder only');
  assert.equal(pages, 0);
  mail = 'kelly@exemple.com';
  two = true;
  const tok = (m) => `Bearer h.${Buffer.from(JSON.stringify({ amr: [{ method: m }] })).toString('base64url')}.s`;
  assert.equal((await call('mail_thread', { peer: 'ama@exemple.com' }, tok('password'))).status, 403, 'double check on: the password alone is not enough');
  assert.equal((await call('mail_thread', { peer: 'ama@exemple.com' }, tok('otp'))).status, 200);
  two = false;
  assert.equal((await call('mail_box', { site: 'constructor', box: 'principale' })).status, 400);

  await call('mail_box', { box: 'principale' }); await Promise.all(later.splice(0));
  const box = Object.fromEntries([...T.ext_mail.values()].map((r) => [r.id, r.box]));
  assert.deepEqual(box, { i1: 'principale', i2: 'indesirables', i3: 'indesirables', i4: 'notifications', i5: 'promotions', i6: 'promotions', i7: 'indesirables', i9: 'notifications', i10: 'principale', o1: 'automatiques' }, 'sorted; no mail of Jehre, no copy sent to her mailbox');
  assert.ok([...T.ext_mail_sync.values()].every((s) => s.done && s.newest_at), 'copied to the first mail');
  // within 20 s: Resend is not asked again
  const n = pages; await call('mail_box', { box: 'principale' }); assert.equal(pages, n);
  // after an absence longer than a page: nothing is missed, and it stops at what is already here
  const wake = () => T.ext_mail_sync.forEach((s) => { s.synced_at = ago(1); });
  IN = [...Array.from({ length: 9 }, (_, k) => inn('n' + k, 'ama@exemple.com', `hello@${D}`, 'Again ' + k, 0.05 - k / 1000)), ...IN];
  wake(); pages = 0; await call('mail_box', { box: 'principale' }); await Promise.all(later.splice(0));
  assert.equal([...T.ext_mail.keys()].filter((k) => k.startsWith('n')).length, 9);
  assert.equal(pages, 4, 'three pages in, one out');
  assert.ok(T.ext_mail_sync.get('tishein').done);
  // a folder chosen by hand stays; a mail of Jehre cannot be opened or moved from here
  assert.ok((await call('mail_move', { id: 'i6', box: 'principale' })).ok);
  wake(); T.ext_mail_sync.clear(); await call('mail_box', { box: 'principale' }); await Promise.all(later.splice(0));
  assert.equal(T.ext_mail.get('i6').box, 'principale');
  assert.equal((await call('mail_get', { id: 'i8' })).status, 404);
  assert.equal((await call('mail_move', { id: 'i8', box: 'principale' })).ok, false);
  assert.equal((await call('mail_get', { id: 'i1' })).mail.messageId, 'abc@x');
  assert.ok(T.ext_mail.get('i1').read_at);
  // sending: from the store's addresses only
  const m = { to: 'ama@exemple.com', subject: 'Re: Where is my order?', text: 'Hello Ama', html: '<p>Hello</p>', inReplyTo: 'abc@x' };
  assert.equal((await call('mail_send', { ...m, from: 'bonjour' })).status, 400);
  assert.equal((await call('mail_send', { ...m, from: 'hello', to: 'pas une adresse' })).status, 400);
  assert.equal(sent.length, 0);
  assert.ok((await call('mail_send', { ...m, from: 'hello' })).ok);
  assert.equal(sent[0].from, `The Ivory Sukundu <hello@${D}>`); assert.deepEqual(sent[0].reply_to, [`hello@${D}`]); assert.equal(sent[0].headers['In-Reply-To'], '<abc@x>');
  // sorted again by a later copy, it stays in « Envoyés »; what she answered says « Répondu »
  OUT.unshift({ id: 'new1', from: sent[0].from, to: sent[0].to, subject: sent[0].subject, created_at: ago(0) });
  wake(); const l = await call('mail_box', { box: 'principale' }); await Promise.all(later.splice(0));
  assert.equal(T.ext_mail.get('new1').box, 'envoyes');
  assert.equal(l.mails.find((x) => x.id === 'i1').replied, true);
  assert.equal(l.mails.find((x) => x.id === 'i10').replied, false);
  globalThis.fetch = real;
  console.log('serveur: ok');
}

/* ------------------------------------------------------------------ 2. the page */
const { chromium } = createRequire(import.meta.url)('playwright');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const ME = { id: 'ffffffff-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'fondatrice@exemple.com', created_at: ago(50), email_confirmed_at: ago(50), user_metadata: { first_name: 'Kelly', has_password: true } };
const now = Math.floor(Date.now() / 1000);
const TOKEN = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ME.id, role: 'authenticated', exp: now + 3600, amr: [{ method: 'password', timestamp: now }] })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r', user: ME };
const row = (id, from, fromAddr, subject, d, x = {}) => ({ id, dir: 'in', box: 'principale', at: ago(d), from, fromAddr, to: ['hello@theivorysukundu.com'], subject, peer: fromAddr, read: true, replied: false, ...x });
const ROWS = [
  row('m1', 'Ama K.', 'ama@exemple.com', 'Where is my order #1007?', 0.02, { read: false }),
  row('m2', 'Esi D.', 'esi@exemple.com', 'Which length should I choose?', 1, { replied: true }),
  row('m3', 'Efua B.', 'efua@exemple.com', 'Thank you, I love my wig', 3, { to: ['orders@theivorysukundu.com'] }),
  row('m4', 'TikTok', 'register@exemple.com', '000000 is your 6-digit code', 2, { box: 'notifications', to: ['management@theivorysukundu.com'] }),
  row('m5', 'Shop support', 'support@faux.exemple.com', 'Store deletion request', 2, { box: 'indesirables' }),
];
const browser = await chromium.launch();
async function open(viewport, { editor = true, url = '/admin/courriels/' } = {}) {
  const calls = [], errs = [], atlasCalls = [];
  const mails = structuredClone(ROWS);
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  await ctx.addInitScript((t) => { try { localStorage.setItem('sb-aezchxfvzfoqlvzchqyk-auth-token', JSON.stringify(t)); localStorage.setItem('jeere-ext', 'tishe'); localStorage.setItem('jeere-atlas-brouillons', JSON.stringify({ x: { from: 'bonjour', to: 'secret@jehre.exemple.com', subject: 'Brouillon de Jehre', text: 'a' } })); } catch { /* the sandboxed preview */ } }, TOKEN);
  const json = (r, s, body) => r.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: body === undefined ? '' : JSON.stringify(body) });
  await ctx.route((u) => !['localhost', '127.0.0.1'].includes(u.hostname), async (r) => {
    const q = r.request(), u = new URL(q.url());
    if (u.hostname.endsWith('gstatic.com')) return r.continue();
    if (u.hostname !== 'aezchxfvzfoqlvzchqyk.supabase.co') return u.pathname === '/api/admin' ? (q.method() === 'OPTIONS' ? json(r, 204) : json(r, 403, { error: 'No access' })) : r.abort();
    if (q.method() === 'OPTIONS') return json(r, 204);
    const body = JSON.parse(q.postData() || '{}');
    if (u.pathname === '/auth/v1/user') return json(r, 200, ME);
    if (u.pathname === '/functions/v1/sites-publish') return json(r, editor ? 200 : 403, { ok: editor, editor });
    if (u.pathname === '/functions/v1/atlas') { atlasCalls.push(body.action); return json(r, 403, { ok: false, code: 'denied', message: 'non' }); }
    if (u.pathname === '/rest/v1/rpc/my_two_factor') return json(r, 200, false);
    if (u.pathname === '/rest/v1/profiles') return json(r, 200, (q.headers().accept ?? '').includes('vnd.pgrst.object') ? { id: ME.id, first_name: 'Kelly' } : [{ id: ME.id, first_name: 'Kelly' }]);
    if (u.pathname === '/rest/v1/rpc/my_ext_stores') return json(r, 200, ['tishe']);
    if (u.pathname === '/functions/v1/boutique-mail') {
      calls.push(body); const a = body.action;
      if (a === 'mail_box') return json(r, 200, { ok: true, more: false, mails: mails.filter((m) => (body.q ? (m.subject + m.from).toLowerCase().includes(body.q.toLowerCase()) : m.box === body.box)), counts: ['principale', 'notifications', 'indesirables'].map((x) => ({ box: x, total: mails.filter((m) => m.box === x).length, unread: mails.filter((m) => m.box === x && !m.read).length })) });
      if (a === 'mail_thread') return json(r, 200, { ok: true, mails: mails.filter((m) => m.peer === body.peer) });
      if (a === 'mail_get') { const m = mails.find((x) => x.id === body.id); m.read = true; return json(r, 200, { ok: true, mail: { ...m, from: `${m.from} <${m.fromAddr}>`, cc: [], replyTo: [], text: `Hello,\n\nI ordered a wig last week and I would like to know when it ships.\n\n${m.from}`, html: '', messageId: 'abc@mail.exemple.com', status: '', files: [] } }); }
      if (a === 'mail_move') { mails.find((x) => x.id === body.id).box = body.box; return json(r, 200, { ok: true }); }
      if (a === 'mail_send') { mails.push({ ...row('s1', 'The Ivory Sukundu', body.from + '@theivorysukundu.com', body.subject, 0), dir: 'out', box: 'envoyes', peer: body.to, to: [body.to] }); return json(r, 200, { ok: true }); }
    }
    return json(r, 200, q.method() === 'GET' ? [] : {});
  });
  const p = await ctx.newPage(); p.setDefaultTimeout(10000); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + url, { waitUntil: 'load' });
  return { p, ctx, calls, errs, atlasCalls };
}
async function run(viewport, name) {
  const { p, ctx, calls, errs, atlasCalls } = await open(viewport);
  const shot = async (x, o = {}) => { await p.waitForTimeout(400); await p.screenshot({ path: `${SHOTS}tishe-mail-${x}-${name}.png`, ...o }); };
  await p.getByRole('heading', { name: 'Courriels', level: 1 }).waitFor({ timeout: 15000 });
  await p.getByText('Where is my order #1007?').waitFor();
  await p.getByText('Répondu').waitFor();
  assert.equal(await p.getByRole('group', { name: 'Filtrer les conversations' }).count(), 0, 'no follow-up of the team here');
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, true, 'nothing overflows');
  await shot('liste');
  if (name === 'ordi') await p.getByRole('link', { name: 'Courriels' }).first().waitFor();
  // Jehre's drafts are not here
  await p.getByRole('button', { name: /^Brouillons/ }).click();
  await p.getByText('Aucun brouillon.', { exact: false }).waitFor();
  assert.equal(await p.getByText('Brouillon de Jehre').count(), 0);
  await p.getByRole('button', { name: /^Indésirables/ }).click();
  await p.getByText('Store deletion request').waitFor();
  await p.getByRole('button', { name: /^Boîte de réception/ }).click();
  // a reply leaves from the address she wrote to
  await p.getByText('Thank you, I love my wig').click();
  await p.getByRole('button', { name: 'Répondre' }).first().click();
  assert.equal(await p.getByLabel('De', { exact: true }).inputValue(), 'orders@theivorysukundu.com');
  await p.getByRole('button', { name: 'Retour' }).click();
  await p.getByRole('button', { name: /^Boîte de réception/ }).click();
  await p.getByText('Where is my order #1007?').click();
  await p.getByText('when it ships', { exact: false }).waitFor();
  assert.equal(await p.getByRole('heading', { name: 'Notes de l’équipe' }).count(), 0);
  await shot('conversation');
  await p.getByRole('button', { name: 'Répondre' }).first().click();
  assert.equal(await p.getByLabel('De', { exact: true }).inputValue(), 'hello@theivorysukundu.com');
  assert.deepEqual(await p.getByLabel('De', { exact: true }).locator('option').allTextContents(), ['hello@theivorysukundu.com', 'orders@theivorysukundu.com', 'management@theivorysukundu.com']);
  assert.match(await p.getByLabel('Message').inputValue(), /^Hello,\n\n[\s\S]*Ama K\. wrote:\n> Hello,/);
  await p.getByLabel('Message').fill('Hello Ama,\n\nYour order ships tomorrow. You will receive the tracking number by e-mail.\n\nThe Ivory Sukundu');
  await p.waitForTimeout(600);
  await shot('ecrire');
  await p.getByRole('button', { name: 'Retour' }).click();
  await p.getByText('Brouillon gardé.').waitFor();
  await p.getByRole('button', { name: /^Brouillons/ }).click();
  await shot('brouillons');
  await p.getByText('Re: Where is my order #1007?').click();
  await p.getByRole('button', { name: 'Voir avant d’envoyer' }).click();
  await p.frameLocator('iframe[title="Aperçu du courriel"]').getByText('Your order ships tomorrow', { exact: false }).waitFor();
  assert.equal(await p.frameLocator('iframe[title="Aperçu du courriel"]').getByText('Jehre').count(), 0);
  await shot('apercu');
  await p.getByRole('button', { name: 'Envoyer' }).click();
  await p.getByText('Courriel envoyé à ama@exemple.com.').waitFor();
  const s = calls.filter((c) => c.action === 'mail_send');
  assert.equal(s.length, 1); assert.equal(s[0].from, 'hello'); assert.equal(s[0].inReplyTo, 'abc@mail.exemple.com'); assert.ok(!/jehre/i.test(s[0].html));
  assert.ok(calls.every((c) => c.site === 'tishe'));
  assert.ok(!atlasCalls.some((a) => /^mail_/.test(a)), 'nothing asked to the mailbox of Jehre');
  await p.getByRole('button', { name: /^Envoyés/ }).click();
  await p.getByText('Re: Where is my order #1007?').waitFor();
  assert.deepEqual(errs, []);
  await ctx.close();
}
async function partner() {
  // a partner: neither the entry in the menu, nor the page, nor one call to the mailbox
  const { p, ctx, calls } = await open({ width: 1440, height: 900 }, { editor: false });
  await p.waitForURL((u) => u.pathname === '/admin/', { timeout: 15000 });
  await p.getByRole('link', { name: 'Clientes' }).first().waitFor();
  assert.equal(await p.getByRole('link', { name: 'Courriels' }).count(), 0);
  assert.equal(calls.length, 0);
  await ctx.close();
}
const res = await Promise.allSettled([run({ width: 1440, height: 900 }, 'ordi'), run({ width: 390, height: 844 }, 'telephone'), partner()]);
await browser.close();
const bad = res.filter((r) => r.status === 'rejected');
for (const r of bad) console.error(r.reason);
if (bad.length) process.exit(1);
console.log('page: ok');
