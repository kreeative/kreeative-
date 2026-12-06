// The « Aide » page (/admin/aide/), in a real browser, against the built app. Supabase is answered by help-world.mjs:
// nothing is read from or written to the real database, no e-mail is sent.
import { createRequire } from 'node:module';
import { existsSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { open, world, withModel } from './help-world.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://localhost:3100';
const SHOTS = new URL('./shots/', import.meta.url).pathname;
const APP = new URL('../src/app/', import.meta.url).pathname;
const PUBLIC = new URL('../public/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const PHONE = { width: 390, height: 844 }, SMALL = { width: 360, height: 760 }, WIDE = { width: 1440, height: 900 };

const results = [];
async function test(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  try { await fn(); results.push(['ok', name]); console.log('  ✓', name); }
  catch (e) { results.push(['FAIL', name]); console.log('  ✗', name, '\n   ', String(e.message).split('\n').slice(0, 6).join(' / ')); }
}
const shop = () => withModel(world(), 'michou');
const search = (page) => page.getByLabel('Posez votre question');
/** the questions shown, in their order (their ids) */
const shown = (page) => page.locator('main li[id]').evaluateAll((ls) => ls.map((l) => l.id));
/** nothing wider than the screen */
async function noOverflow(page, what) {
  const o = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth - window.innerWidth, wide: [...document.querySelectorAll('main *')].filter((n) => n.getBoundingClientRect().right > window.innerWidth + 1).map((n) => n.className || n.tagName).slice(0, 3) }));
  assert.ok(o.doc <= 0 && !o.wide.length, `${what}: dépasse de ${o.doc} px (${o.wide.join(', ')})`);
}

const browser = await chromium.launch();

await test('Aide: the page opens on its themes; « Aide » is in the menu (computer) and behind « Plus » (phone)', async () => {
  const { page, ctx, errors } = await open(browser, WIDE, shop());
  await page.goto(`${BASE}/admin/`);
  await page.getByRole('navigation', { name: 'Tableau de bord' }).getByRole('link', { name: 'Aide', exact: true }).click();
  await page.waitForURL('**/admin/aide/');
  await page.getByRole('heading', { name: 'Aide', level: 1 }).waitFor();
  for (const t of ['Ma boutique et mon site', 'Produits', 'Commandes et paiements', 'Rendez-vous', 'Couleurs et textes (éditeur)', 'Nom et logo', 'Domaine', 'Abonnement et facturation', 'Compte et sécurité', 'Parrainage']) await page.getByRole('heading', { name: t, exact: true, level: 2 }).waitFor();
  const ids = await shown(page);
  assert.ok(ids.length >= 30 && ids.length <= 45, `${ids.length} questions`);
  assert.equal(new Set(ids).size, ids.length, 'one id per question');
  await noOverflow(page, '1440');
  await page.screenshot({ path: `${SHOTS}aide-1440.png` });
  assert.deepEqual(errors, []); await ctx.close();

  const o = await open(browser, PHONE, shop());
  await o.page.goto(`${BASE}/admin/`);
  await o.page.getByRole('button', { name: /Plus/ }).first().click();
  await o.page.getByRole('menu').getByRole('menuitem', { name: 'Aide', exact: true }).click();
  await o.page.waitForURL('**/admin/aide/');
  await search(o.page).waitFor();
  // and from the « ? » of the top bar
  await o.page.goto(`${BASE}/admin/commandes/`);
  await o.page.getByRole('button', { name: 'Aide', exact: true }).click();
  await o.page.getByRole('link', { name: 'Questions fréquentes' }).click();
  await o.page.waitForURL('**/admin/aide/');
  assert.deepEqual(o.errors, []); await o.ctx.close();
});

await test('Aide: the search finds « couleurs », « couleur », « teinte », « prix », « Wave » at once, with the right answer first', async () => {
  const { page, ctx, errors } = await open(browser, PHONE, shop());
  await page.goto(`${BASE}/admin/aide/`);
  const want = { couleurs: 'couleurs', couleur: 'couleurs', teinte: 'couleurs', 'les coulers': 'couleurs', prix: 'modifier-produit', tarif: 'modifier-produit', Wave: 'wave', 'payer orange money': 'mobile-money', 'mot de passe oublié': 'mot-de-passe-oublie', 'mon logo': 'logo', livrason: 'livraison', 'page produit': 'page-produit', 'article': 'ajouter-produit' };
  for (const [q, id] of Object.entries(want)) {
    await search(page).fill(q);
    await page.getByRole('region', { name: 'Réponses' }).waitFor();
    const ids = await shown(page);
    assert.equal(ids[0], id, `« ${q} » : ${ids.slice(0, 4).join(', ')}`);
    assert.ok(ids.length < 15, `« ${q} » : trop de réponses (${ids.length})`);
  }
  await search(page).fill('couleurs');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}aide-recherche.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('Aide: « Aucune réponse » offers to write to Jehre', async () => {
  const { page, ctx, errors } = await open(browser, PHONE, shop());
  await page.goto(`${BASE}/admin/aide/`);
  await search(page).fill('kangourou zzz');
  await page.getByRole('heading', { name: 'Aucune réponse' }).waitFor();
  const a = page.getByRole('link', { name: /^Écrire à Jehre/ });
  assert.equal(await a.count(), 1);
  assert.match(await a.getAttribute('href'), /^(https:\/\/wa\.me\/\d{8,15}\?text=|mailto:bonjour@jehre\.com\?)/);
  assert.match(decodeURIComponent(await a.getAttribute('href')), /kangourou zzz/, 'her question goes with the message');
  await page.screenshot({ path: `${SHOTS}aide-aucune.png` });
  await search(page).fill('');
  await page.getByRole('heading', { name: 'Produits', exact: true }).waitFor();
  assert.deepEqual(errors, []); await ctx.close();
});

await test('Aide: every answer opens on 2 to 4 steps, a real capture and a button to a page that exists', async () => {
  const { page, ctx, errors } = await open(browser, PHONE, shop());
  await page.goto(`${BASE}/admin/aide/`);
  const ids = await shown(page);
  const hrefs = new Set();
  for (const id of ids) {
    const li = page.locator(`li[id="${id}"]`);
    await li.getByRole('button').first().click();
    const steps = await li.locator('ol li').count();
    assert.ok(steps >= 2 && steps <= 4, `${id} : ${steps} étapes`);
    const img = li.locator('img');
    const src = await img.getAttribute('src');
    assert.match(src, new RegExp(`^/aide/${id}\\.webp$`));
    assert.ok(existsSync(`${PUBLIC}${src.slice(1)}`), `${id} : capture manquante`);
    await img.scrollIntoViewIfNeeded();
    await page.waitForFunction((s) => { const i = document.querySelector(`img[src="${s}"]`); return i && i.complete && i.naturalWidth > 300; }, src, { timeout: 10000 });
    assert.ok(await img.getAttribute('alt'), `${id} : capture sans description`);
    const go = li.getByRole('link', { name: /^Ouvrir / });
    assert.equal(await go.count(), 1, `${id} : un bouton « Ouvrir … »`);
    hrefs.add(await go.getAttribute('href'));
    await li.getByRole('button').first().click();
  }
  // each button: a page of this app (its file is here, and it opens without leaving the dashboard)
  for (const href of hrefs) {
    assert.match(href, /^\/admin\/[a-z/-]*$/, href);
    assert.ok(existsSync(`${APP}${href.slice(1)}page.tsx`), `${href} : pas de page`);
  }
  for (const href of hrefs) {
    const r = await page.goto(`${BASE}${href}`);
    assert.equal(r.status(), 200, href);
    await page.waitForFunction(() => document.querySelector('main') || document.querySelector('iframe[title="Votre site"]'), null, { timeout: 30000 });
    assert.equal(new URL(page.url()).pathname, href, `${href} : redirigé`);
  }
  assert.deepEqual(errors, []); await ctx.close();
});

await test('Aide: a direct link (/admin/aide/#wave) opens that answer and shows it', async () => {
  const { page, ctx, errors } = await open(browser, PHONE, shop());
  await page.goto(`${BASE}/admin/aide/#wave`);
  const li = page.locator('li[id="wave"]');
  await li.locator('img').waitFor();
  assert.equal(await li.getByRole('button').first().getAttribute('aria-expanded'), 'true');
  await page.waitForTimeout(700);
  const top = await li.evaluate((n) => n.getBoundingClientRect().top);
  assert.ok(top >= 0 && top < 400, `la question est en vue (${top})`);
  await page.screenshot({ path: `${SHOTS}aide-reponse.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('Aide: nothing overflows at 360 and 390 px (answers open, a search, none found), nor at 1440', async () => {
  for (const vp of [SMALL, PHONE, WIDE]) {
    const { page, ctx, errors } = await open(browser, vp, shop());
    await page.goto(`${BASE}/admin/aide/`);
    await search(page).waitFor();
    await noOverflow(page, `${vp.width}`);
    for (const id of ['couleurs', 'page-produit', 'domaine-relier', 'mot-de-passe-oublie']) await page.locator(`li[id="${id}"]`).getByRole('button').first().click();
    await page.waitForTimeout(300);
    await noOverflow(page, `${vp.width}, réponses ouvertes`);
    await search(page).fill('Wave');
    await noOverflow(page, `${vp.width}, recherche`);
    await search(page).fill('kangourou zzz');
    await page.getByRole('heading', { name: 'Aucune réponse' }).waitFor();
    await noOverflow(page, `${vp.width}, aucune réponse`);
    assert.deepEqual(errors, []); await ctx.close();
  }
});

await browser.close();
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed} / ${results.length} tests passés`);
process.exit(failed ? 1 : 0);
