// The designers' kit (jehre.com/designers/kit/ and /designers/test/), in a real browser, against the built app.
// The models tested are served by this file (the starter model of the kit, and a broken one); the Jehre scripts are
// the files of this repository. Supabase is answered here: nothing is read from or written to the real database.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://localhost:3100';
const SHOTS = new URL('./shots/', import.meta.url).pathname;
const CONNECT_DIR = new URL('../../concepts/jeere/connect/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml' };
const file = (route, path) => {
  if (!existsSync(path)) return route.fulfill({ status: 404, body: 'not found' });
  return route.fulfill({ status: 200, contentType: TYPES[path.split('.').pop()] ?? 'application/octet-stream', body: readFileSync(path) });
};
// a broken model: no catalogue in its sheet, a card without its price, a fake number, a block wider than a phone,
// a tracker, a checkout without Jehre's script
const BROKEN = {
  'jehre.json': JSON.stringify({ kit: 1, name: 'CASSÉ', type: 'boutique', store: 'casse', pages: [{ path: '', name: 'Accueil', role: 'accueil' }, { path: 'commande/', name: 'Commande', role: 'commande' }], colors: [['#111111', 'Encre']] }),
  '': `<!doctype html><html><head><title>Cassé</title><script src="https://jehre.com/connect/jeere-connect.js" data-store="casse" defer></script><script src="https://www.googletagmanager.com/gtag/js?id=G-TEST" async></script></head>
    <body><header><b>CASSÉ</b></header><section><h1>Bienvenue</h1><p>Appelez le 07 00 00 00 00</p><div style="width:620px;height:20px;background:#eee"></div></section>
    <section><div class="g"><article data-jeere-product="p1"><img data-jeere-photo src="https://jehre.com/connect/essai/1.svg" alt=""><h3 data-jeere-name>A</h3></article>
    <article data-jeere-product="p2"><img data-jeere-photo src="https://jehre.com/connect/essai/2.svg" alt=""><h3 data-jeere-name>B</h3></article></div></section></body></html>`,
  'commande/': `<!doctype html><html lang="fr"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Commande</title><script src="https://jehre.com/connect/jeere-connect.js" data-store="casse" defer></script></head>
    <body><div data-checkout><form data-checkout-form><input name="name"><input name="phone"><button data-checkout-submit>OK</button></form></div></body></html>`,
};

const results = [];
async function test(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  try { await fn(); results.push(['ok', name]); console.log('  ✓', name); }
  catch (e) { results.push(['FAIL', name]); console.log('  ✗', name, '\n   ', String(e.message).split('\n').slice(0, 6).join(' / ')); }
}
const browser = await chromium.launch();
const DESK = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 };

async function open(viewport) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const errors = [], asked = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('https://jehre.com/connect/**', (route) => file(route, CONNECT_DIR + new URL(route.request().url()).pathname.replace(/^\/connect\//, '').replace(/\/$/, '/index.html')));
  await page.route('https://modele-casse.example/**', (route) => {
    const p = new URL(route.request().url()).pathname.replace(/^\//, '');
    const body = BROKEN[p];
    if (body === undefined) return route.fulfill({ status: 404, body: 'not found' });
    return route.fulfill({ status: 200, contentType: p.endsWith('.json') ? 'application/json' : 'text/html; charset=utf-8', body });
  });
  await page.route('https://www.googletagmanager.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await page.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', (route) => {
    asked.push(route.request().method() + ' ' + new URL(route.request().url()).pathname);
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' });
  });
  return { ctx, page, errors, asked };
}
async function runTest(page, url) {
  await page.goto(`${BASE}/designers/test/`);
  await page.getByLabel('Adresse du modèle').fill(url);
  await page.getByRole('button', { name: 'Tester' }).click();
  await page.getByRole('status').waitFor({ timeout: 120000 });
}
const lines = (page, level) => page.locator(`li[data-level="${level}"] b`).allInnerTexts();

await test('the kit: every rule in short sections, the starter model to download, the way to the test', async () => {
  const { ctx, page, errors } = await open(DESK);
  await page.goto(`${BASE}/designers/kit/`);
  await page.getByRole('heading', { level: 1, name: 'Le kit designer' }).waitFor();
  const h2 = await page.locator('article h2').allInnerTexts();
  assert.deepEqual(h2, ['Comment ça marche', 'Les pages', 'Brancher Jehre', 'La fiche jehre.json', 'Les cartes produits', 'Le catalogue', 'La page produit', 'Le panier', 'La commande', 'Nom et logo', 'Ce qui est automatique', 'Les interdits', 'Tester et envoyer']);
  assert.equal(await page.getByRole('link', { name: 'Télécharger le modèle de départ' }).getAttribute('href'), '/connect/depart.zip');
  assert.ok((await page.locator('pre').first().innerText()).includes('data-store="mon-modele"'));
  // Poppins, a light page, nothing wider than the screen
  assert.match(await page.evaluate(() => getComputedStyle(document.body).fontFamily), /Poppins/i);
  await page.screenshot({ path: `${SHOTS}214-kit-designer.png` });
  await page.setViewportSize(PHONE);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false);
  await page.screenshot({ path: `${SHOTS}215-kit-designer-telephone.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('the test page: the starter model passes every rule, on a computer and on a phone; nothing is written anywhere', async () => {
  const { ctx, page, errors, asked } = await open(DESK);
  await page.goto(`${BASE}/designers/test/`);
  await page.getByRole('button', { name: 'Essayer avec le modèle de départ' }).click();
  assert.equal(await page.getByLabel('Adresse du modèle').inputValue(), 'https://jehre.com/connect/depart/');
  await page.getByRole('button', { name: 'Tester' }).click();
  await page.getByRole('status').waitFor({ timeout: 120000 });
  const fails = await lines(page, 'fail'), warns = await lines(page, 'warn');
  assert.deepEqual(fails, [], `fails: ${fails.join(' | ')}`);
  assert.deepEqual(warns, [], `advice: ${warns.join(' | ')}`);
  assert.match(await page.getByRole('status').innerText(), /Prêt pour Jehre/);
  const ok = await lines(page, 'ok');
  for (const want of ['Fiche du modèle (jehre.json)', 'Le script Jehre est sur chaque page', 'Le panier ajoute un produit', 'Le catalogue montre les 16 produits', 'La page suit le produit choisi', 'Le script de commande Jehre', 'Rien ne dépasse sur téléphone']) assert.ok(ok.includes(want), `missing ✓ « ${want} »`);
  assert.deepEqual(await page.locator('ol[aria-label="Avancement"] li').allInnerTexts(), ['La fiche du modèle', 'Accueil', 'Catalogue', 'Produit', 'Commande', 'Mentions légales']);
  // the home page shows the test store at the end: its products in the model's cards
  const site = page.frameLocator('iframe[title="Modèle testé"]');
  await site.getByText('Produit d’essai 1').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}216-test-modele-depart.png` });
  // only reads (the published store of the checkout): no order, no write
  assert.equal(asked.some((a) => !a.startsWith('GET ') && !a.startsWith('OPTIONS ')), false, asked.join(', '));
  assert.deepEqual(errors, []); await ctx.close();
});

await test('the test page: a broken model gets each fault named, with how to fix it and a link to the kit', async () => {
  const { ctx, page, errors } = await open(DESK);
  await runTest(page, 'https://modele-casse.example/');
  const fails = await lines(page, 'fail');
  for (const want of ['Fiche du modèle (jehre.json)', 'Chaque carte a une photo, un nom et un prix', 'Le nom de la boutique est marqué', 'Rien ne dépasse sur téléphone', 'Pas de coordonnées ni de texte d’exemple', 'Aucun script de pistage', 'Prête pour le téléphone (meta viewport)', 'Le script de commande Jehre', 'Une liste des zones de livraison', 'Le panier ajoute un produit']) assert.ok(fails.includes(want), `missing ✗ « ${want} » in ${fails.join(' | ')}`);
  assert.match(await page.getByRole('status').innerText(), /points? à corriger/);
  const fix = page.locator('li[data-level="fail"]').filter({ hasText: 'Pas de coordonnées' }).first();
  assert.match(await fix.innerText(), /07 00 00 00 00/);
  assert.equal(await fix.getByRole('link', { name: 'Voir le kit' }).getAttribute('href'), '/designers/kit/#interdits');
  assert.match(await page.locator('li[data-level="fail"]').filter({ hasText: 'Fiche du modèle' }).innerText(), /Il manque la page « Catalogue »/);
  await page.screenshot({ path: `${SHOTS}217-test-modele-casse.png`, fullPage: true });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('the test page: a wrong address is refused at once, and a page without the Jehre script is said so', async () => {
  const { ctx, page, errors } = await open(DESK);
  await page.goto(`${BASE}/designers/test/`);
  await page.getByLabel('Adresse du modèle').fill('http://pas-https.example/');
  await page.getByRole('button', { name: 'Tester' }).click();
  await page.getByText('Collez l’adresse https:// de la page d’accueil de votre modèle.').waitFor();
  await page.route('https://sans-script.example/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>x</title><h1>Sans Jehre</h1>' }));
  await page.getByLabel('Adresse du modèle').fill('https://sans-script.example/');
  await page.getByRole('button', { name: 'Tester' }).click();
  await page.getByRole('status').waitFor({ timeout: 60000 });
  assert.match(await page.locator('li[data-level="fail"]').first().innerText(), /script Jehre manque/);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('the test page on a phone: the form, the steps and the verdict fit the screen', async () => {
  const { ctx, page, errors } = await open(PHONE);
  await runTest(page, 'https://jehre.com/connect/depart/');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false);
  await page.getByRole('status').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}218-test-telephone.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await browser.close();
const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed} / ${results.length} tests passés`);
process.exit(failed ? 1 : 0);
