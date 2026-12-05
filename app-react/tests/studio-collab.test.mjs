// End-to-end checks of the Studio's chantier 9 (working together, comments, « Partager », « Agent »), in a real
// browser, two (or three) people at once in separate browser contexts. Supabase is answered by this file and the live
// room by tests/realtime-sim.mjs: nothing is read from or written to the real database, no e-mail is sent, the agent's
// function is simulated.
//   node tests/studio-collab.test.mjs   (BASE=http://localhost:3100 by default; SHOTS_DIR for the pictures; ONLY=<regexp>)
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

// the Studio's own document functions and its sync (src/lib/studio/doc.ts, sync.ts)
const dir = mkdtempSync(join(tmpdir(), 'studio-collab-'));
for (const f of ['doc.ts', 'sync.ts']) writeFileSync(join(dir, f), readFileSync(new URL(`../src/lib/studio/${f}`, import.meta.url), 'utf8').replace(/from '\.\/(doc|sync)'/g, "from './$1.ts'"));
const D = await import(join(dir, 'doc.ts'));
const SY = await import(join(dir, 'sync.ts'));
// the invitation e-mail of functions/studio-invite (its HTML only: the function itself is Deno's)
const inviteSrc = readFileSync(new URL('../../concepts/jeere/supabase/functions/studio-invite/index.ts', import.meta.url), 'utf8');
writeFileSync(join(dir, 'invite.ts'), inviteSrc.slice(inviteSrc.indexOf('const esc'), inviteSrc.indexOf('\n', inviteSrc.indexOf('const esc')) + 1)
  + inviteSrc.slice(inviteSrc.indexOf('export function inviteHtml'), inviteSrc.indexOf('\nDeno.serve')));
const INV = await import(join(dir, 'invite.ts'));

const SITE = 'aaaaaaaa-1111-4222-8333-444444444444';
const mk = (id, email, first) => ({ id, aud: 'authenticated', role: 'authenticated', email, created_at: '2026-11-01T10:00:00Z', email_confirmed_at: '2026-11-01T10:00:00Z', user_metadata: { first_name: first, has_password: true }, app_metadata: {} });
const KELLY = mk('11111111-2222-4333-8444-555555555555', 'kelly@jehre.com', 'Kelly');
const AWA = mk('22222222-2222-4333-8444-555555555555', 'awa@jehre.com', 'Awa');
const FATOU = mk('33333333-2222-4333-8444-555555555555', 'fatou@exemple.com', 'Fatou');
const USERS = [KELLY, AWA, FATOU];
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const session = (u) => ({ access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'refresh', user: u });
const who = (req) => { try { const t = (req.headers().authorization ?? '').split(' ')[1].split('.')[1]; const sub = JSON.parse(Buffer.from(t, 'base64url').toString()).sub; return USERS.find((u) => u.id === sub) ?? null; } catch { return null; } };

const world = (over = {}) => ({
  calls: [], n: 0,
  roles: { 'kelly@jehre.com': 'fondatrice', 'awa@jehre.com': 'equipe' },
  site: { id: SITE, name: 'Awa Beauté', storeId: 's1', slug: 'awa-beaute', storeName: 'Awa Beauté', customDomain: null, doc: D.startDoc('Awa Beauté'), publishedDoc: null, publishedAt: null, updatedAt: '2026-12-04T09:00:00.000Z' },
  comments: [],
  members: [],
  agent: 'on', asked: [],
  ...over,
});
const team = (w) => [
  { email: 'kelly@jehre.com', name: 'Kelly', role: 'fondatrice', site: false },
  { email: 'awa@jehre.com', name: 'Awa', role: 'equipe', site: false },
  ...w.members.map((m) => ({ email: m.email, name: m.email.split('@')[0].replace(/^./, (c) => c.toUpperCase()), role: m.role, site: true, invitedAt: m.at, joined: false })),
];

const browser = await chromium.launch();
async function open(w, hub, user, { viewport = { width: 1440, height: 900 } } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  await ctx.addInitScript((s) => { try { window.localStorage.setItem('sb-aezchxfvzfoqlvzchqyk-auth-token', JSON.stringify(s)); } catch { /* frames */ } }, session(user));
  await simulateRealtime(ctx, hub);
  const page = await ctx.newPage();
  lastPage = page;
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: body === undefined ? '' : JSON.stringify(body) });
  if (!process.env.REAL_FONTS) {
    await ctx.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await ctx.route('https://fonts.gstatic.com/**', (route) => route.fulfill({ status: 404, body: '' }));
  }
  await ctx.route('https://jehre.com/**', (route) => route.fulfill({ status: 404, body: '' }));
  await ctx.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', async (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    if (method === 'OPTIONS') return json(route, 204);
    const body = (() => { try { return JSON.parse(req.postData() ?? '{}'); } catch { return {}; } })();
    const p = url.pathname, u = who(req) ?? user;
    w.calls.push({ method, path: p, body, user: u.email });
    if (p === '/auth/v1/user') return json(route, 200, u);
    if (p === '/auth/v1/token') return json(route, 200, session(u));
    if (p === '/rest/v1/stores' || p === '/rest/v1/store_promos') return json(route, 200, []);
    if (p === '/functions/v1/bookings') return json(route, 200, { ok: false });
    if (p === '/functions/v1/studio-invite') return json(route, 200, { ok: true, sent: false });
    if (p === '/functions/v1/studio-agent') {
      if (w.agent === 'off') return json(route, 404, { message: 'Requested function was not found' });
      if (body.action === 'ping') return json(route, 200, w.agent === 'nokey' ? { ok: false, code: 'disabled' } : { ok: true });
      w.asked.push(body);
      return json(route, 200, w.answer ? w.answer(body) : { ok: true, reply: 'D’accord.', ops: [] });
    }
    const fn = p.startsWith('/rest/v1/rpc/') ? p.slice('/rest/v1/rpc/'.length) : '';
    const role = w.roles[u.email] ?? w.members.find((m) => m.email === u.email)?.role ?? null;
    const teamRole = ['fondatrice', 'admin', 'equipe'].includes(role);
    const S = w.site;
    if (fn === 'studio_me') return json(route, 200, teamRole);
    if (fn === 'studio_role') return json(route, 200, role);
    if (!role && fn.startsWith('studio_')) return json(route, 400, { code: 'P0001', message: 'studio' });
    if (fn === 'studio_get' || fn === 'studio_member_get') return json(route, 200, fn === 'studio_get' && !teamRole ? null : S);
    if (fn === 'studio_save' || fn === 'studio_member_save') {
      if (fn === 'studio_save' && !teamRole) return json(route, 400, { message: 'studio' });
      if (role === 'lecteur') return json(route, 400, { message: 'studio' });
      if (body.p_base && body.p_base !== S.updatedAt) return json(route, 200, { ok: false, reason: 'conflict', updatedAt: S.updatedAt });
      S.doc = body.p_doc; S.updatedAt = new Date(Date.parse(S.updatedAt) + 60000).toISOString();
      return json(route, 200, { ok: true, updatedAt: S.updatedAt });
    }
    if (fn === 'studio_team') return json(route, 200, team(w));
    if (fn === 'studio_invite') {
      if (!teamRole) return json(route, 200, { ok: false, reason: 'denied' });
      if (['kelly@jehre.com', 'awa@jehre.com'].includes(body.p_email)) return json(route, 200, { ok: false, reason: 'team' });
      w.members = [...w.members.filter((m) => m.email !== body.p_email), { email: body.p_email, role: body.p_role, at: new Date().toISOString() }];
      return json(route, 200, { ok: true });
    }
    if (fn === 'studio_invite_remove') { w.members = w.members.filter((m) => m.email !== body.p_email); return json(route, 200, { ok: true }); }
    if (fn === 'studio_comments') return json(route, 200, w.commentsOff ? null : w.comments);
    if (fn === 'studio_comment_add') {
      if (w.commentsOff) return json(route, 404, { message: 'not found' });
      const c = { id: `cccccccc-0000-4000-8000-${String(++w.n).padStart(12, '0')}`, page: body.p_page, node: body.p_node, x: body.p_x, y: body.p_y, body: body.p_body, parent: body.p_parent, mentions: body.p_mentions, author: u.email, authorName: u.user_metadata.first_name, createdAt: new Date(Date.now() + w.n).toISOString(), resolved: false };
      w.comments.push(c); return json(route, 200, c);
    }
    if (fn === 'studio_comment_resolve') { const c = w.comments.find((x) => x.id === body.p_id); if (c) c.resolved = body.p_resolved; return json(route, 200, { ok: true }); }
    if (fn === 'studio_comment_delete') { w.comments = w.comments.filter((x) => x.id !== body.p_id && x.parent !== body.p_id); return json(route, 200, { ok: true }); }
    return json(route, 404, { message: 'not mocked' });
  });
  return { ctx, page, errors };
}

let lastPage = null;
const results = [];
async function test(name, fn) {
  if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) return;
  try { await fn(); results.push(['ok', name]); console.log('  ✓', name); }
  catch (e) { results.push(['FAIL', name]); await lastPage?.screenshot({ path: `${SHOTS}collab-echec-${results.length}.png` }).catch(() => {}); console.log('  ✗', name, '\n   ', String(e.stack ?? e.message).split('\n').slice(0, process.env.VERBOSE ? 12 : 2).join('\n    ')); }
}
const until = async (cond, what, ms = 6000) => { const t = Date.now(); while (!(await cond())) { if (Date.now() - t > ms) throw new Error(`waited for ${what}`); await new Promise((r) => setTimeout(r, 40)); } };
const frame = (page, bp) => page.frameLocator(`iframe[data-bp="${bp}"]`);
async function openEditor(w, hub, user, { agentSoon = false } = {}) {
  const o = await open(w, hub, user);
  // the agent is « À venir » for everyone; these tests turn it on to keep checking the finished panel
  if (!agentSoon) await o.ctx.addInitScript(() => { window.__jehreAgent = true; });
  await o.page.goto(`${BASE}/studio/${SITE}/`);
  await o.page.getByRole('toolbar', { name: 'Outils' }).waitFor({ timeout: 30000 });
  await frame(o.page, 'base').locator('[data-type="page"]').waitFor();
  return o;
}
const saves = (w) => w.calls.filter((c) => c.path === '/rest/v1/rpc/studio_save' || c.path === '/rest/v1/rpc/studio_member_save');
const h1Of = (doc) => Object.values(doc.nodes).find((n) => n.tag === 'h1');
async function writeH1(page, words) {
  await frame(page, 'base').locator('h1').dblclick();
  await until(async () => frame(page, 'base').locator('h1[contenteditable]').count().then((n) => n === 1), 'the text open for writing');
  await page.keyboard.type(words);
  await page.keyboard.press('Enter');
}
/** the title selected (a first click picks its section, the second the title) */
async function pickH1(page) {
  await frame(page, 'base').locator('h1').click();
  await frame(page, 'base').locator('h1').click();
  await page.getByLabel('Taille du texte', { exact: true }).waitFor();
}
async function setSize(page, v) {
  await pickH1(page);
  const f = page.getByLabel('Taille du texte', { exact: true });
  await f.fill(String(v)); await f.press('Enter');
}
const fontSize = (page, bp = 'base') => frame(page, bp).locator('h1').evaluate((h) => getComputedStyle(h).fontSize);

await test('sync (unit): concurrent inserts, property edits, a delete against an edit — both windows end equal, nothing of anyone is lost', async () => {
  const base = D.startDoc('Awa'), root = D.pageRoot(base).id;
  const win = (k) => ({ clock: new SY.Clock(k), doc: base, synced: base });
  const A = win('a'), B = win('b');
  const send = (x) => { const ops = x.clock.stamp(SY.diffDocs(x.synced, x.doc)); x.synced = x.doc; return JSON.parse(JSON.stringify(ops)); };
  const recv = (x, ops) => { const t = x.clock.take(ops); const before = x.doc; x.synced = SY.merge(x.synced, t.ops, t.keep); x.doc = SY.rescue(SY.merge(x.doc, t.ops, t.keep), before); };
  const settle = () => { for (let i = 0; i < 6; i++) { const a = send(A), b = send(B); if (!a.length && !b.length) return; recv(B, a); recv(A, b); } };
  const both = (fa, fb) => { A.doc = fa(A.doc); B.doc = fb(B.doc); const a = send(A), b = send(B); recv(A, b); recv(B, a); settle(); };
  const x = D.makeNode('text', base.nodes, { text: 'X' }), y = D.makeNode('text', base.nodes, { text: 'Y' });
  both((d) => D.insertNodes(d, root, [x]), (d) => D.insertNodes(d, root, [y]));
  assert.ok(A.doc.nodes[root].children.includes(x.id) && A.doc.nodes[root].children.includes(y.id), 'both new blocks kept');
  const h = h1Of(A.doc).id;
  both((d) => D.setStyle(d, [h], 'base', { color: '#AA0000' }), (d) => D.updateNode(d, h, { text: 'Bonjour' }));
  assert.equal(A.doc.nodes[h].text, 'Bonjour'); assert.equal(B.doc.nodes[h].style.base.color, '#AA0000');
  both((d) => D.updateNode(d, h, { text: 'A' }), (d) => D.updateNode(d, h, { text: 'B' }));
  assert.equal(A.doc.nodes[h].text, B.doc.nodes[h].text, 'the same property: the same winner on both sides');
  both((d) => D.removeNodes(d, [x.id]), (d) => D.updateNode(d, x.id, { text: 'edit' }));
  assert.ok(!A.doc.nodes[x.id] && !B.doc.nodes[x.id], 'a deleted node is not brought back by an edit');
  assert.equal(JSON.stringify(A.doc), JSON.stringify(B.doc));
});

await test('together: avatars in the bar (who, which page), the other\'s cursor with her name, her selection in her colour, « Awa modifie ce bloc »', async () => {
  const w = world(), hub = realtimeHub();
  const a = await openEditor(w, hub, KELLY);
  const b = await openEditor(w, hub, AWA);
  await a.page.getByRole('group', { name: 'Qui est là' }).getByRole('button', { name: 'Awa, sur Accueil' }).waitFor();
  await b.page.getByRole('group', { name: 'Qui est là' }).getByRole('button', { name: 'Kelly, sur Accueil' }).waitFor();
  // her cursor, over the page
  const box = await b.page.locator('iframe[data-bp="base"]').boundingBox();
  await b.page.mouse.move(box.x + box.width * 0.45, box.y + 120);
  await b.page.mouse.move(box.x + box.width * 0.5, box.y + 140, { steps: 6 });
  await a.page.locator('[data-cursor="Awa"]').waitFor();
  // her selection
  await frame(b.page, 'base').locator('h1').click();
  await until(async () => (await a.page.locator('[data-remote-sel="Awa"]').count()) >= 1, 'her selection on the other screen');
  const col = await a.page.locator('[data-remote-sel="Awa"]').first().evaluate((el) => getComputedStyle(el).borderTopColor);
  assert.notEqual(col, 'rgb(54, 87, 255)', 'never the canvas blue');
  await b.page.mouse.move(box.x + box.width * 0.62, box.y + 210, { steps: 4 });
  await a.page.waitForTimeout(400);
  await a.page.screenshot({ path: `${SHOTS}c9-01-deux-personnes.png` });
  // writing in it: the others are told
  await frame(b.page, 'base').locator('h1').dblclick();
  await a.page.getByText('Awa modifie ce bloc').first().waitFor();
  await a.page.screenshot({ path: `${SHOTS}c9-02-modifie-ce-bloc.png` });
  await b.page.keyboard.press('Escape');
  assert.deepEqual(a.errors, []); assert.deepEqual(b.errors, []);
  await a.ctx.close();
  await b.page.getByRole('group', { name: 'Qui est là' }).waitFor({ state: 'detached' });
  await b.ctx.close();
});

await test('together: changes go both ways live; two changes of one block at once both stay; one save holds both; « Annuler » takes back only mine', async () => {
  const w = world(), hub = realtimeHub();
  const a = await openEditor(w, hub, KELLY);
  const b = await openEditor(w, hub, AWA);
  await a.page.getByRole('button', { name: 'Awa, sur Accueil' }).waitFor();
  await b.page.getByRole('button', { name: 'Kelly, sur Accueil' }).waitFor();
  // A → B
  await writeH1(a.page, 'Bonjour Abidjan');
  for (const bp of ['base', 'phone']) await frame(b.page, bp).getByRole('heading', { name: 'Bonjour Abidjan', level: 1 }).waitFor();
  // B → A
  await setSize(b.page, 52);
  await until(async () => (await fontSize(a.page)) === '52px', 'her size on my screen');
  // at the same moment (the messages held while both change the same block)
  hub.hold = true;
  await setSize(a.page, 44);
  await writeH1(b.page, 'Soins naturels');
  await a.page.waitForTimeout(300);
  hub.release();
  for (const p of [a.page, b.page]) {
    await frame(p, 'base').getByRole('heading', { name: 'Soins naturels', level: 1 }).waitFor();
    await until(async () => (await fontSize(p)) === '44px', 'both changes on each screen');
  }
  // the saved site holds both (whoever saved last)
  await until(() => { const h = h1Of(w.site.doc); return h.text === 'Soins naturels' && h.style.base.size === 44; }, 'one save with both changes', 8000);
  await a.page.getByRole('status').filter({ hasText: 'Enregistré' }).waitFor();
  await b.page.getByRole('status').filter({ hasText: 'Enregistré' }).waitFor();
  assert.equal(await a.page.getByText('Ce site a été modifié ailleurs.').count(), 0, 'no conflict shown with the others here');
  // « Annuler » on my side: my size goes back to Awa's, her words stay
  await a.page.locator('body').click({ position: { x: 720, y: 20 } }).catch(() => {});
  await a.page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await until(async () => (await fontSize(a.page)) === '52px', 'my last change taken back');
  await frame(a.page, 'base').getByRole('heading', { name: 'Soins naturels', level: 1 }).waitFor();
  await until(async () => (await fontSize(b.page)) === '52px', 'and on her screen');
  await until(() => h1Of(w.site.doc).style.base.size === 52 && h1Of(w.site.doc).text === 'Soins naturels', 'saved', 8000);
  assert.deepEqual(a.errors, []); assert.deepEqual(b.errors, []);
  await a.ctx.close(); await b.ctx.close();
});

await test('alone, or the room refused: the Studio works exactly as before (edit, save, conflict check over what was read)', async () => {
  const w = world(), hub = realtimeHub(); hub.off = true;
  const a = await openEditor(w, hub, KELLY);
  await writeH1(a.page, 'Seule');
  await until(() => saves(w).length >= 1, 'a save');
  assert.equal(saves(w)[0].body.p_base, '2026-12-04T09:00:00.000Z');
  assert.equal(await a.page.getByRole('group', { name: 'Qui est là' }).count(), 0);
  assert.equal(hub.messages.length, 0, 'nothing sent');
  assert.deepEqual(a.errors, []); await a.ctx.close();
});

await test('comments: C, a click pins a comment to a block (it follows it in each size), @mention, reply, resolve, reopen; « Commentaires » filters; the other window sees it; never in the site', async () => {
  const w = world(), hub = realtimeHub();
  const a = await openEditor(w, hub, KELLY);
  const b = await openEditor(w, hub, AWA);
  await a.page.getByRole('button', { name: 'Awa, sur Accueil' }).waitFor();
  await a.page.keyboard.press('c');
  assert.equal(await a.page.getByRole('button', { name: 'Commentaire', exact: true }).getAttribute('aria-pressed'), 'true');
  const panel = a.page.getByRole('region', { name: 'Commentaires' });
  await panel.getByText('Aucun commentaire.', { exact: false }).waitFor();
  await frame(a.page, 'base').locator('h1').click({ position: { x: 40, y: 20 } });
  const draft = a.page.getByRole('dialog', { name: 'Nouveau commentaire' });
  await draft.getByLabel('Ajouter un commentaire').waitFor();
  await a.page.keyboard.type('Plus grand ici @Aw');
  await a.page.getByRole('listbox', { name: 'Mentionner' }).getByRole('option', { name: /Awa/ }).waitFor();
  await a.page.keyboard.press('Enter');
  await a.page.keyboard.type('merci');
  await a.page.keyboard.press('Enter');
  const thread = a.page.getByRole('dialog', { name: 'Commentaire' });
  await thread.getByText('Plus grand ici').waitFor();
  const add = w.calls.find((c) => c.path === '/rest/v1/rpc/studio_comment_add').body;
  const h1 = h1Of(w.site.doc);
  assert.equal(add.p_node, h1.id); assert.equal(add.p_body, 'Plus grand ici @Awa merci'); assert.deepEqual(add.p_mentions, ['awa@jehre.com']);
  assert.ok(add.p_x > 0 && add.p_x < 1 && add.p_y > 0 && add.p_y < 1, 'where, as a share of the block');
  await thread.locator('b', { hasText: '@Awa' }).waitFor();   // the mention in bold
  const id = w.comments[0].id;
  await until(async () => (await a.page.locator(`[data-comment-pin="${id}"]`).count()) === 3, 'its pin in each size');
  // a reply
  await thread.getByLabel('Répondre').fill('Oui, 64 px.');
  await thread.getByLabel('Répondre').press('Enter');
  await thread.getByText('Oui, 64 px.').waitFor();
  assert.equal(w.comments[1].parent, id);
  await panel.getByRole('button', { name: /Kelly/ }).getByText('1 réponse', { exact: false }).waitFor();
  // the other window: live
  await until(async () => (await b.page.locator(`[data-comment-pin="${id}"]`).count()) === 3, 'the pins on her screen');
  await a.page.waitForTimeout(300);
  await a.page.screenshot({ path: `${SHOTS}c9-03-commentaires.png` });
  // resolve: gone from « Ouverts », in « Résolus », reopen
  await thread.getByRole('button', { name: 'Résoudre' }).click();
  await thread.waitFor({ state: 'detached' });
  assert.equal(w.comments[0].resolved, true);
  await until(async () => (await a.page.locator(`[data-comment-pin="${id}"]`).count()) === 0, 'no pin once resolved');
  await panel.getByRole('button', { name: 'Résolus' }).click();
  await panel.getByRole('button', { name: /Kelly/ }).click();
  await a.page.getByRole('dialog', { name: 'Commentaire' }).getByRole('button', { name: 'Rouvrir' }).click();
  await until(() => w.comments[0].resolved === false, 'reopened');
  // the page filter
  await panel.getByRole('button', { name: 'Ouverts' }).click();
  await panel.getByRole('button', { name: 'Page : Toutes les pages' }).click();
  assert.ok(await a.page.getByRole('listbox', { name: 'Page' }).getByRole('option').count() >= 1);
  await a.page.keyboard.press('Escape');
  // never in the site: no save, nothing of them in the document
  assert.equal(saves(w).length, 0, 'comments are not the document');
  assert.ok(!JSON.stringify(w.site.doc).includes('Plus grand ici'));
  assert.deepEqual(a.errors, []); assert.deepEqual(b.errors, []);
  await a.ctx.close(); await b.ctx.close();
});

await test('comments off (before the migration): the tool says so, nothing breaks', async () => {
  const w = world({ commentsOff: true }), hub = realtimeHub();
  const a = await openEditor(w, hub, KELLY);
  await a.page.getByRole('button', { name: 'Commentaire', exact: true }).click();
  await a.page.getByText('Les commentaires ne sont pas encore activés.').first().waitFor();
  await frame(a.page, 'base').locator('h1').click();
  assert.equal(await a.page.getByRole('dialog', { name: 'Nouveau commentaire' }).count(), 0);
  assert.deepEqual(a.errors, []); await a.ctx.close();
});

await test('Lecteur: sees the site and comments; changes nothing (tools, style panel, writing, delete, publish, no save)', async () => {
  const w = world({ members: [{ email: 'fatou@exemple.com', role: 'lecteur', at: new Date().toISOString() }] }), hub = realtimeHub();
  const r = await openEditor(w, hub, FATOU);
  assert.equal(w.calls.filter((c) => c.path === '/rest/v1/rpc/studio_get').length, 0, 'her own way in');
  assert.ok(w.calls.some((c) => c.path === '/rest/v1/rpc/studio_member_get'));
  assert.equal(await r.page.getByRole('button', { name: 'Publier' }).count(), 0);
  assert.equal(await r.page.getByRole('toolbar', { name: 'Outils' }).getByRole('button', { name: 'Texte', exact: true }).isDisabled(), true);
  assert.equal(await r.page.getByRole('toolbar', { name: 'Outils' }).getByRole('button', { name: 'Commentaire', exact: true }).isDisabled(), false);
  await pickH1(r.page);
  assert.equal(await r.page.getByLabel('Taille du texte', { exact: true }).isDisabled(), true, 'the style panel is read only');
  await frame(r.page, 'base').locator('h1').dblclick();
  await r.page.waitForTimeout(300);
  assert.equal(await frame(r.page, 'base').locator('h1[contenteditable]').count(), 0, 'no writing in place');
  await r.page.keyboard.press('t');
  assert.equal(await r.page.getByRole('toolbar', { name: 'Outils' }).getByRole('button', { name: 'Texte', exact: true }).getAttribute('aria-pressed'), 'false');
  await frame(r.page, 'base').locator('h1').click();
  await r.page.keyboard.press('Delete');
  await r.page.getByText('Lecture seule : vous pouvez commenter.').waitFor();
  // she comments
  await r.page.getByRole('toolbar', { name: 'Outils' }).getByRole('button', { name: 'Commentaire', exact: true }).click();
  await frame(r.page, 'base').locator('h1').click();
  await r.page.getByLabel('Ajouter un commentaire').fill('Joli titre.');
  await r.page.getByRole('dialog', { name: 'Nouveau commentaire' }).getByRole('button', { name: 'Envoyer' }).click();
  await r.page.getByRole('dialog', { name: 'Commentaire' }).getByText('Joli titre.').waitFor();
  assert.equal(w.comments[0].author, 'fatou@exemple.com');
  await r.page.waitForTimeout(1200);
  assert.equal(saves(w).length, 0, 'nothing saved');
  assert.ok(frame(r.page, 'base').locator('h1'), 'the page is there');
  assert.deepEqual(r.errors, []); await r.ctx.close();
});

await test('« Partager »: the team and the people of the site, invite as Éditeur or Lecteur (the e-mail is off), remove', async () => {
  const w = world(), hub = realtimeHub();
  const a = await openEditor(w, hub, KELLY);
  await a.page.getByRole('button', { name: 'Partager' }).click();
  const sheet = a.page.getByRole('dialog', { name: 'Partager' });
  const people = sheet.getByRole('list', { name: 'Accès' });
  await people.getByText('kelly@jehre.com').waitFor();
  await people.getByText('Fondatrice').waitFor();
  await people.getByText('Équipe').waitFor();
  await sheet.getByLabel('Inviter par e-mail').fill('awa@jehre.com');
  await sheet.getByRole('button', { name: 'Inviter' }).click();
  await sheet.getByText('Cette personne est déjà dans l’équipe.').waitFor();
  await sheet.getByLabel('Inviter par e-mail').fill('fatou@exemple.com');
  await sheet.getByRole('button', { name: 'Rôle : Éditeur' }).click();
  await a.page.getByRole('listbox', { name: 'Rôle' }).getByRole('option', { name: 'Lecteur' }).click();
  await sheet.getByText('Lecteur : voit le site et commente.').waitFor();
  await sheet.getByRole('button', { name: 'Inviter' }).click();
  await sheet.getByText('Accès ajouté. Prévenez-la : l’e-mail n’est pas encore activé.').waitFor();
  const inv = w.calls.find((c) => c.path === '/rest/v1/rpc/studio_invite' && c.body.p_email === 'fatou@exemple.com').body;
  assert.equal(inv.p_role, 'lecteur'); assert.equal(inv.p_site, SITE);
  assert.ok(w.calls.some((c) => c.path === '/functions/v1/studio-invite' && c.body.email === 'fatou@exemple.com'), 'the e-mail asked (it answers: not sent)');
  await people.getByText('Lecteur · invité').waitFor();
  await sheet.getByLabel('Inviter par e-mail').fill('mariam@exemple.com');
  await sheet.getByRole('button', { name: 'Inviter' }).click();
  await people.getByText('mariam@exemple.com').waitFor();
  await a.page.waitForTimeout(300);
  await a.page.screenshot({ path: `${SHOTS}c9-04-partager.png` });
  await people.getByRole('button', { name: 'Retirer mariam@exemple.com' }).click();
  await people.getByText('mariam@exemple.com').waitFor({ state: 'detached' });
  assert.equal(w.members.length, 1);
  assert.deepEqual(a.errors, []); await a.ctx.close();
  // the e-mail it would send (never sent): Poppins, the rainbow header, from bonjour@
  assert.match(inviteSrc, /const INVITE_MAIL = false;/); assert.match(inviteSrc, /bonjour@jehre\.com/);
  const html = INV.inviteHtml({ from: 'Kelly', site: 'Awa Beauté', role: 'lecteur', url: `https://jehre.com/studio/${SITE}/` });
  assert.match(html, /Poppins/); assert.match(html, /img\/brand\/email-header\.png/);
  writeFileSync(`${SHOTS}c9-invitation.html`, html);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await ctx.route('https://jehre.com/img/brand/email-header.png', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: readFileSync(new URL('../../concepts/jeere/img/brand/email-header.png', import.meta.url)) }));
  const pg = await ctx.newPage();
  await pg.setContent(html, { waitUntil: 'load' }).catch(() => {});
  await pg.waitForTimeout(600);
  await pg.screenshot({ path: `${SHOTS}c9-05-invitation-email.png` });
  await ctx.close();
});

await test('Agent: « À venir » — the tab says so, and nothing is asked of the server', async () => {
  const w = world(), hub = realtimeHub();
  const a = await openEditor(w, hub, KELLY, { agentSoon: true });
  await a.page.getByRole('tab', { name: 'Agent' }).click();
  const r = a.page.getByRole('region', { name: 'Agent' });
  await r.getByText('À venir.').waitFor();
  assert.equal(await r.getByRole('textbox').count(), 0);
  assert.ok(!w.calls.some((x) => /studio-agent/.test(x.path)), 'no call to the agent');
  await a.page.waitForTimeout(300); await a.page.screenshot({ path: `${SHOTS}agent-a-venir.png` });
  assert.deepEqual(a.errors, []); await a.ctx.close();
});

await test('Agent: off (not deployed, or no key) — a short sentence, nothing breaks', async () => {
  for (const mode of ['off', 'nokey']) {
    const w = world({ agent: mode }), hub = realtimeHub();
    const a = await openEditor(w, hub, KELLY);
    await a.page.getByRole('tab', { name: 'Agent' }).click();
    await a.page.getByRole('region', { name: 'Agent' }).getByText('L’agent n’est pas encore activé.').waitFor();
    if (mode === 'off') { await a.page.waitForTimeout(300); await a.page.screenshot({ path: `${SHOTS}c9-07-agent-eteint.png` }); }
    await a.page.getByRole('tab', { name: 'Style' }).click();
    await pickH1(a.page);
    assert.deepEqual(a.errors, []); await a.ctx.close();
  }
});

await test('Agent: a proposal shown before → after (checked: an unknown block is left out), « Appliquer » is ONE undo step, « Refuser » changes nothing', async () => {
  const w = world(), hub = realtimeHub();
  const h1 = h1Of(w.site.doc);
  const sub = Object.values(w.site.doc.nodes).find((n) => n.type === 'text' && n.tag === 'p');
  w.answer = (body) => /court/.test(body.prompt)
    ? { ok: true, reply: 'Voici une version plus courte.', ops: [{ op: 'set_text', node: h1.id, text: 'Awa' }, { op: 'set_text', node: 'inconnu', text: 'x' }] }
    : { ok: true, reply: 'Je propose une section FAQ et un titre pour Google.', ops: [
      { op: 'insert_section', section: 'faq', after: '', texts: ['Vos questions', 'Livrez-vous à Dakar ?', 'Oui, en 48 h.'] },
      { op: 'set_seo', page: 'accueil', title: 'Awa Beauté — soins naturels', description: 'Beurre de karité, savon noir et huiles, faits main à Abidjan.' },
      { op: 'set_style', node: h1.id, bp: 'base', key: 'color', value: '#5C3A24' },
    ] };
  const a = await openEditor(w, hub, KELLY);
  await a.page.getByRole('tab', { name: 'Agent' }).click();
  const panel = a.page.getByRole('region', { name: 'Agent' });
  await panel.getByLabel('Écrire à l’agent').fill('Ajoute une FAQ et un titre pour Google.');
  await panel.getByLabel('Écrire à l’agent').press('Enter');
  const prop = panel.getByRole('group', { name: 'Proposition' });
  await prop.getByText('Nouvelle section · FAQ').waitFor();
  await prop.getByText('Référencement · Accueil').waitFor();
  await prop.getByText('Couleur du texte', { exact: false }).waitFor();
  const asked = w.asked[0];
  assert.equal(asked.action, 'ask'); assert.equal(asked.site, SITE);
  assert.ok(asked.context.nodes.some((n) => n.id === h1.id), 'the page is described to it');
  assert.equal(await frame(a.page, 'base').getByRole('heading', { name: 'Vos questions' }).count(), 0, 'nothing applied yet');
  await a.page.waitForTimeout(300);
  await a.page.screenshot({ path: `${SHOTS}c9-06-agent-proposition.png` });
  await prop.getByRole('button', { name: 'Appliquer' }).click();
  await frame(a.page, 'base').getByRole('heading', { name: 'Vos questions' }).waitFor();
  await until(async () => (await frame(a.page, 'base').locator('h1').evaluate((h) => getComputedStyle(h).color)) === 'rgb(92, 58, 36)', 'its colour');
  await prop.getByText('Appliqué.', { exact: false }).waitFor();
  await until(() => saves(w).length >= 1 && JSON.stringify(w.site.doc).includes('Vos questions'), 'saved');
  assert.equal(w.site.doc.pages.find((p) => p.id === 'accueil').meta.title, 'Awa Beauté — soins naturels');
  // one step: « Annuler » once takes all of it back
  await a.page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await frame(a.page, 'base').getByRole('heading', { name: 'Vos questions' }).waitFor({ state: 'detached' });
  await until(async () => (await frame(a.page, 'base').locator('h1').evaluate((h) => getComputedStyle(h).color)) !== 'rgb(92, 58, 36)', 'colour back');
  await until(() => !JSON.stringify(w.site.doc).includes('Vos questions') && !w.site.doc.pages.find((p) => p.id === 'accueil').meta?.title, 'all of it undone and saved', 8000);
  // a rewrite of the selected text, refused: nothing changes; the unknown block was left out
  await a.page.getByRole('tab', { name: 'Style' }).click();
  await pickH1(a.page);
  await a.page.getByRole('tab', { name: 'Agent' }).click();
  await panel.getByLabel('Écrire à l’agent').fill('Plus court.');
  await panel.getByLabel('Écrire à l’agent').press('Enter');
  await a.page.waitForTimeout(100);
  const props = panel.getByRole('group', { name: 'Proposition' });
  await until(async () => (await props.count()) === 2, 'a second proposal');
  await props.nth(1).getByText('1 changement écarté.').waitFor();
  assert.equal(await props.nth(1).locator('li').count(), 1);
  const n = saves(w).length;
  await props.nth(1).getByRole('button', { name: 'Refuser' }).click();
  await props.nth(1).getByText('Refusé.').waitFor();
  await a.page.waitForTimeout(1200);
  assert.equal(saves(w).length, n, 'nothing saved');
  await frame(a.page, 'base').getByRole('heading', { name: 'Awa Beauté', level: 1 }).waitFor();
  void sub;
  assert.deepEqual(a.errors, []); await a.ctx.close();
});

/* ------------------------------------------------------------------ clear glass and the rainbow (owner's request, 5 Dec) */
const VERRE = process.env.VERRE_DIR ?? SHOTS;
mkdirSync(VERRE, { recursive: true });
const PHOTO = 'https://jehre.com/studio/sites/thumbs/concepts--minuit.webp';
const photoFile = new URL('../../concepts/jeere/studio/sites/thumbs/concepts--minuit.webp', import.meta.url);
/** a site whose banner is a dark photo, its words in white (to read the glass over it) */
function photoWorld() {
  const w = world();
  const doc = w.site.doc;
  const hero = Object.values(doc.nodes).find((n) => n.name === 'Bannière');
  hero.style.base = { ...hero.style.base, fills: [{ kind: 'image', src: PHOTO, fit: 'fill' }], padT: 180, padB: 180 };
  for (const id of hero.children) doc.nodes[id].style.base = { ...doc.nodes[id].style.base, color: '#FFFFFF' };
  return w;
}
async function openPhoto(w, hub, user) {
  const o = await open(w, hub, user);
  await o.ctx.addInitScript(() => { window.__jehreAgent = true; });
  await o.ctx.route(PHOTO, (route) => route.fulfill({ status: 200, contentType: 'image/webp', body: readFileSync(photoFile) }));
  await o.page.goto(`${BASE}/studio/${SITE}/`);
  await o.page.getByRole('toolbar', { name: 'Outils' }).waitFor({ timeout: 30000 });
  await frame(o.page, 'base').locator('[data-type="page"]').waitFor();
  return o;
}
/** what an element is drawn with: its ground, the filter behind it, its image, the fill of its words */
const look = (loc) => loc.evaluate((el) => { const c = getComputedStyle(el); return { bg: c.backgroundColor, bf: c.backdropFilter || c.webkitBackdropFilter, img: c.backgroundImage, fill: c.webkitTextFillColor }; });
const isGlass = (l, what) => { assert.match(l.bf, /blur\(20px\)/, `${what}: the page blurred behind`); assert.match(l.bg, /^rgba\(255, 255, 255, 0\.\d+\)$/, `${what}: white, see-through (${l.bg})`); };
const isRainbow = (l, what) => { assert.match(l.img, /linear-gradient\(100deg, rgb\(214, 58, 110\)/, `${what}: the logo's rainbow`); assert.equal(l.fill, 'rgba(0, 0, 0, 0)', `${what}: its words in the rainbow`); };
const notRainbow = (l, what) => assert.doesNotMatch(l.img, /gradient/, `${what}: black and white`);

await test('glass and rainbow: comments, cursors, avatars, menus, Ctrl K, toasts in clear glass; Envoyer, Inviter, Publier, Appliquer in the rainbow, the other buttons black and white', async () => {
  const w = photoWorld(), hub = realtimeHub();
  w.answer = () => ({ ok: true, reply: 'Je propose un titre plus court.', ops: [{ op: 'set_text', node: h1Of(w.site.doc).id, text: 'Awa' }] });
  const a = await openPhoto(w, hub, KELLY);
  const b = await openPhoto(w, hub, AWA);
  await a.page.getByRole('group', { name: 'Qui est là' }).getByRole('button', { name: 'Awa, sur Accueil' }).waitFor();
  // her cursor over the photo, its name in glass; her avatar in glass
  const box = await b.page.locator('iframe[data-bp="base"]').boundingBox();
  await b.page.mouse.move(box.x + box.width * 0.3, box.y + 160);
  await b.page.mouse.move(box.x + box.width * 0.36, box.y + 190, { steps: 6 });
  await a.page.locator('[data-cursor="Awa"]').waitFor();
  isGlass(await look(a.page.locator('[data-cursor="Awa"] span')), 'the name of a cursor');
  isGlass(await look(a.page.getByRole('button', { name: 'Awa, sur Accueil' })), 'an avatar');
  // a comment on the photo
  await a.page.keyboard.press('c');
  await frame(a.page, 'base').locator('h1').click({ position: { x: 40, y: 20 } });
  const draft = a.page.getByRole('dialog', { name: 'Nouveau commentaire' });
  await draft.getByLabel('Ajouter un commentaire').waitFor();
  isGlass(await look(draft), 'the card of a new comment');
  const send = draft.getByRole('button', { name: 'Envoyer' });
  isRainbow(await look(send), '« Envoyer »');
  assert.equal(await send.evaluate((el) => getComputedStyle(el).opacity), '0.55', 'disabled: toned down, still readable');
  notRainbow(await look(draft.getByRole('button', { name: 'Annuler' })), '« Annuler »');
  await a.page.keyboard.type('La photo, plus sombre ?');
  await a.page.keyboard.press('Enter');
  const thread = a.page.getByRole('dialog', { name: 'Commentaire' });
  await thread.getByText('La photo, plus sombre ?').waitFor();
  await thread.getByLabel('Répondre').fill('Oui');
  isGlass(await look(thread), 'a thread');
  isGlass(await look(a.page.locator(`[data-comment-pin="${w.comments[0].id}"] > span`).first()), 'a pin');
  isRainbow(await look(thread.getByRole('button', { name: 'Envoyer' })), '« Envoyer » (a reply)');
  notRainbow(await look(thread.getByRole('button', { name: 'Résoudre' })), '« Résoudre »');
  await b.page.mouse.move(box.x + box.width * 0.62, box.y + 230, { steps: 4 });
  await a.page.waitForTimeout(500);
  await a.page.screenshot({ path: `${VERRE}01-commentaire-sur-photo.png` });
  await a.page.screenshot({ path: `${VERRE}02-curseur-et-avatars.png`, clip: { x: box.x, y: 0, width: Math.min(900, box.width), height: 420 } });
  await thread.getByRole('button', { name: 'Fermer' }).click();
  await thread.waitFor({ state: 'detached' });
  await a.page.getByRole('toolbar', { name: 'Outils' }).getByRole('button', { name: /^Sélection/ }).click();
  // the right click, over the photo (beside the pin)
  await frame(a.page, 'base').locator('h1').click({ button: 'right', position: { x: 12, y: 12 } });
  const menu = a.page.getByRole('menu', { name: 'Menu de l’élément' });
  await menu.waitFor(); await a.page.waitForTimeout(300);
  isGlass(await look(menu), 'the right-click menu');
  await a.page.screenshot({ path: `${VERRE}03-menu-clic-droit.png` });
  await a.page.keyboard.press('Escape'); await menu.waitFor({ state: 'detached' });
  // Ctrl K
  await a.page.keyboard.press('Control+k');
  const pal = a.page.getByRole('dialog', { name: 'Rechercher une action, une page, un calque' });
  await pal.waitFor(); await a.page.waitForTimeout(300);
  isGlass(await look(pal), 'Ctrl K');
  await a.page.screenshot({ path: `${VERRE}04-ctrl-k.png` });
  await a.page.keyboard.press('Escape'); await pal.waitFor({ state: 'detached' });
  // toasts
  for (const name of ['Titre de section', 'Copyright']) {
    await a.page.getByText(name, { exact: true }).first().click();   // its row in « Calques »
    await a.page.keyboard.press('Delete');
    await a.page.waitForTimeout(260);
  }
  const toasts = a.page.locator('[data-toast]');
  await until(async () => (await toasts.count()) === 2, 'two toasts');
  await a.page.waitForTimeout(450);
  isGlass(await look(toasts.first()), 'a toast');
  assert.equal(await toasts.first().evaluate((el) => getComputedStyle(el).borderLeftWidth), '0px', 'no coloured edge');
  await a.page.screenshot({ path: `${VERRE}05-notifications.png` });
  // the top bar: « Publier » in the rainbow, « Partager » not
  const pub = a.page.getByRole('button', { name: 'Publier', exact: true });
  isRainbow(await look(pub), '« Publier » (top bar)');
  notRainbow(await look(a.page.getByRole('button', { name: 'Partager' })), '« Partager »');
  // « Partager »: « Inviter » in the rainbow, the role list in glass, the panel plain white
  await a.page.getByRole('button', { name: 'Partager' }).click();
  const sheet = a.page.getByRole('dialog', { name: 'Partager' });
  await sheet.getByLabel('Inviter par e-mail').fill('fatou@exemple.com');
  isRainbow(await look(sheet.getByRole('button', { name: 'Inviter' })), '« Inviter »');
  assert.equal((await look(sheet)).bf, 'none', 'a side panel: plain white');
  await sheet.getByRole('button', { name: 'Rôle : Éditeur' }).click();
  const roles = a.page.getByRole('listbox', { name: 'Rôle' });
  await roles.waitFor(); await a.page.waitForTimeout(300);
  isGlass(await look(roles), 'a list of the kit');
  await a.page.screenshot({ path: `${VERRE}06-partager-inviter.png` });
  await a.page.keyboard.press('Escape');
  await roles.waitFor({ state: 'detached' });
  await a.page.keyboard.press('Escape');
  await sheet.waitFor({ state: 'detached' });
  // « Publier »: the panel's button in the rainbow
  await pub.click();
  const ps = a.page.getByRole('dialog', { name: 'Publier' });
  const now = ps.getByRole('button', { name: 'Publier maintenant' });
  await now.waitFor(); await a.page.waitForTimeout(400);
  isRainbow(await look(now), '« Publier maintenant »');
  await a.page.screenshot({ path: `${VERRE}07-panneau-publier.png` });
  await a.page.keyboard.press('Escape');
  await ps.waitFor({ state: 'detached' });
  // « Agent »: « Envoyer » and « Appliquer » in the rainbow, « Refuser » not
  await a.page.getByRole('tab', { name: 'Agent' }).click();
  const panel = a.page.getByRole('region', { name: 'Agent' });
  await panel.getByLabel('Écrire à l’agent').fill('Un titre plus court.');
  isRainbow(await look(panel.getByRole('button', { name: 'Envoyer' })), '« Envoyer » (agent)');
  await panel.getByLabel('Écrire à l’agent').press('Enter');
  const prop = panel.getByRole('group', { name: 'Proposition' });
  await prop.getByRole('button', { name: 'Appliquer' }).waitFor();
  isRainbow(await look(prop.getByRole('button', { name: 'Appliquer' })), '« Appliquer »');
  notRainbow(await look(prop.getByRole('button', { name: 'Refuser' })), '« Refuser »');
  await a.page.waitForTimeout(300);
  await a.page.screenshot({ path: `${VERRE}08-agent-appliquer.png` });
  assert.deepEqual(a.errors, []); assert.deepEqual(b.errors, []);
  await a.ctx.close(); await b.ctx.close();
});

await test('glass: with « reduce transparency » asked by the system, the floating things are plain white, nothing blurred', async () => {
  const w = photoWorld(), hub = realtimeHub();
  const a = await openPhoto(w, hub, KELLY);
  const cdp = await a.ctx.newCDPSession(a.page);
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
  assert.equal(await a.page.evaluate(() => matchMedia('(prefers-reduced-transparency: reduce)').matches), true);
  await frame(a.page, 'base').locator('h1').click({ button: 'right' });
  const menu = a.page.getByRole('menu', { name: 'Menu de l’élément' });
  await menu.waitFor(); await a.page.waitForTimeout(300);
  const l = await look(menu);
  assert.equal(l.bg, 'rgb(255, 255, 255)'); assert.equal(l.bf, 'none');
  await a.page.screenshot({ path: `${VERRE}09-transparence-reduite.png` });
  await a.page.keyboard.press('Escape');
  await a.page.keyboard.press('Control+k');
  const pal = a.page.getByRole('dialog', { name: 'Rechercher une action, une page, un calque' });
  await pal.waitFor();
  const p = await look(pal);
  assert.equal(p.bg, 'rgb(255, 255, 255)'); assert.equal(p.bf, 'none');
  assert.deepEqual(a.errors, []); await a.ctx.close();
});

await browser.close();
const failed = results.filter((r) => r[0] !== 'ok');
console.log(`\n${results.length - failed.length}/${results.length} studio collab checks passed`);
process.exit(failed.length ? 1 : 0);
