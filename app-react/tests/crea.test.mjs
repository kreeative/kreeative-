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

import { USER, world, open, noOverflow, now, uuid } from './crea-fake.mjs';

// a tiny real PNG (the capture of a transfer)
const PNG = (await import('node:fs')).readFileSync(new URL('./fixtures-capture.png', import.meta.url));

/* ---------------------------------------------------------------- the tests */
const browser = await chromium.launch();
const W = world();

await test('ordinateur : sans infos, la page Devis dit de commencer par « Mes infos » ; ses infos se remplissent et s’enregistrent', async () => {
  const { page, ctx, errors } = await open(browser, DESK, W);
  await page.goto(`${BASE}/crea/`);
  await page.getByRole('heading', { level: 1, name: /^(Bonjour|Bon après-midi|Bonsoir), Awa$/ }).waitFor();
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
  await page.getByLabel('Client', { exact: true }).selectOption({ label: 'Awa Koné · Maison Awa' });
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

await test('ordinateur : « Mise en page » : un bloc se déplace à la souris et se redimensionne par son coin, un texte s’ajoute, la couleur d’accent change ; elle s’enregistre seule sur le devis', async () => {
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
  const h = page.locator('[data-handle="se"]'); const hb = await h.boundingBox();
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
  // saved by itself
  await page.getByRole('status').getByText('Enregistré', { exact: true }).waitFor();
  assert.ok(q.layout.blocks.some((b) => b.kind === 'text' && b.text === 'Merci pour votre confiance !'));
  const t = q.layout.blocks.find((b) => b.id === 'title'); assert.ok(t.x < 434 - 60, 'title moved in the saved layout');
  await page.getByRole('button', { name: 'En faire mon modèle' }).click();
  await page.getByText('C’est votre modèle').waitFor();
  assert.equal(W.templates.length, 1); assert.equal(W.templates[0].is_default, true);
  assert.deepEqual(errors, []); await ctx.close();
});

await test('ordinateur : les onglets du haut (comme l’espace Ambassadeur) mènent aux pages, la bosse glisse sous l’onglet ouvert ; le menu du compte s’ouvre et se ferme', async () => {
  const { page, ctx, errors } = await open(browser, DESK, W);
  await page.goto(`${BASE}/crea/`);
  const nav = page.getByRole('navigation', { name: 'Jehre Créa' });
  await nav.getByRole('link', { name: 'Devis' }).waitFor();
  await page.getByRole('heading', { level: 1 }).filter({ hasText: /Bonjour|Bon après-midi|Bonsoir/ }).waitFor();
  const bumpAt = () => page.evaluate(() => { const b = document.querySelector('nav [aria-hidden="true"]'); return b ? new DOMMatrix(getComputedStyle(b).transform).m41 : -1; });
  await page.waitForTimeout(700); const x0 = await bumpAt();
  for (const [name, url, h] of [['Clients', '/crea/clients/', 'Clients'], ['Mes infos', '/crea/infos/', 'Mes infos'], ['Mise en page', '/crea/mise-en-page/', null]]) {
    await nav.getByRole('link', { name }).click();
    await page.waitForURL(`**${url}`);
    if (h) await page.getByRole('heading', { level: 1, name: h }).waitFor(); else await page.getByText('Mon modèle de devis').waitFor();
    assert.equal(await nav.getByRole('link', { name }).getAttribute('aria-current'), 'page');
  }
  await page.waitForTimeout(700);
  assert.ok((await bumpAt()) > x0 + 100, 'the bump moved under « Mise en page »');
  await page.getByRole('button', { name: 'Mon compte' }).click();
  await page.getByRole('menuitem', { name: 'Se déconnecter' }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('menuitem', { name: 'Se déconnecter' }).waitFor({ state: 'detached' });
  await page.screenshot({ path: `${SHOTS}crea-00-onglets.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('ordinateur : l’éditeur comme Canva : repères magnétiques au centre, bord gauche tiré, double-clic pour écrire, Ctrl D, Ctrl C / Ctrl V, Suppr, flèches, Ctrl Z, zoom ; « Mon modèle » s’enregistre seul', async () => {
  const W2 = world(); W2.profiles.push({ user_id: USER.id, name: 'Studio Awa', job: 'Designer', currency: 'XOF', pay: {} });
  const { page, ctx, errors } = await open(browser, DESK, W2);
  await page.goto(`${BASE}/crea/mise-en-page/`);
  await page.getByText('Exemple de devis').waitFor();
  const blk = (id) => page.locator(`[data-quote-page] [data-id="${id}"]`);
  const lay = () => W2.templates[0]?.layout;
  const saved = () => page.getByRole('status').getByText('Enregistré', { exact: true }).waitFor();
  // the logo dragged near the middle of the page sticks to its centre, a blue guide shows it
  const a = await blk('logo').boundingBox();
  const pageBox = await page.locator('[data-quote-page]').boundingBox();
  const k = pageBox.width / 794;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down();
  const target = pageBox.x + 397 * k + 3;   // 3 px from the centre
  await page.mouse.move(target, a.y + a.height / 2 + 200, { steps: 12 });
  await page.locator('[data-axis="x"]').first().waitFor();
  await page.mouse.up();
  assert.equal(await page.locator('[data-axis]').count(), 0, 'the guides go once released');
  await saved();
  const logo = lay().blocks.find((b) => b.id === 'logo');
  assert.equal(logo.x + logo.w / 2, 397, `centred: ${JSON.stringify(logo)}`);
  // its left edge pulled: wider to the left, the right edge stays
  const right = logo.x + logo.w;
  const wh = await page.locator('[data-handle="w"]').boundingBox();
  await page.mouse.move(wh.x + wh.width / 2, wh.y + wh.height / 2); await page.mouse.down();
  await page.mouse.move(wh.x - 60, wh.y + wh.height / 2, { steps: 6 });
  await page.getByText(/^\d+ × \d+$/).waitFor();
  await page.mouse.up(); await saved();
  const l2 = lay().blocks.find((b) => b.id === 'logo');
  assert.ok(l2.w > logo.w + 40 && Math.abs(l2.x + l2.w - right) <= 4, `left edge: ${JSON.stringify(l2)}`);
  // a text: added in the middle of what she sees, ready to be written
  await page.getByRole('button', { name: 'Texte', exact: true }).click();
  await page.waitForFunction(() => document.activeElement?.id === 'crea-block-text');
  await page.keyboard.type('Bonjour');
  await page.locator('[data-quote-page]').getByText('Bonjour', { exact: true }).waitFor();
  // one « Annuler » takes the whole word back, not one letter
  await page.locator('[data-quote-page]').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Annuler' }).click();
  await page.locator('[data-quote-page]').getByText('Votre texte', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Rétablir' }).click();
  const txt = page.locator('[data-quote-page] [data-block="text"]').first();
  // a double click opens it for writing
  await txt.dblclick();
  await page.waitForFunction(() => document.activeElement?.id === 'crea-block-text');
  await page.keyboard.type('Merci !');
  await page.locator('[data-quote-page]').getByText('Merci !', { exact: true }).waitFor();
  await page.locator('#crea-block-text').blur();
  // Ctrl D, then Ctrl C / Ctrl V: three texts
  await page.keyboard.press('Control+d');
  await page.keyboard.press('Control+c'); await page.keyboard.press('Control+v');
  assert.equal(await page.locator('[data-quote-page] [data-block="text"]').count(), 3);
  // the arrows move the one picked, Suppr removes it
  await saved();
  const picked = lay().blocks.filter((b) => b.kind === 'text').at(-1);
  await page.keyboard.press('Shift+ArrowRight'); await page.keyboard.press('ArrowDown');
  await saved();
  const after = lay().blocks.find((b) => b.id === picked.id);
  assert.deepEqual([after.x - picked.x, after.y - picked.y], [10, 1]);
  await page.keyboard.press('Delete');
  assert.equal(await page.locator('[data-quote-page] [data-block="text"]').count(), 2);
  await page.keyboard.press('Control+z');
  assert.equal(await page.locator('[data-quote-page] [data-block="text"]').count(), 3);
  // a data block exists only once: Ctrl D says so
  await blk('totals').click();
  await page.keyboard.press('Control+d');
  await page.getByText('Totaux n’existe qu’une fois sur la page.').waitFor();
  // the zoom
  const z = page.getByRole('group', { name: 'Zoom' });
  const before = (await page.locator('[data-quote-page]').boundingBox()).width;
  await z.getByRole('button', { name: 'Zoomer', exact: true }).click(); await z.getByRole('button', { name: 'Zoomer', exact: true }).click();
  assert.ok((await page.locator('[data-quote-page]').boundingBox()).width > before + 50, 'zoomed in');
  await z.getByRole('button', { name: /%/ }).click();
  assert.ok(Math.abs((await page.locator('[data-quote-page]').boundingBox()).width - before) < 2, 'fitted again');
  await page.keyboard.press('Escape');
  await page.screenshot({ path: `${SHOTS}crea-05b-editeur.png` });
  // and it stays: the page opened again shows it
  await saved();
  await page.reload(); await page.getByText('Exemple de devis').waitFor();
  await page.locator('[data-quote-page]').getByText('Merci !', { exact: true }).first().waitFor();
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

await test('téléphone (390) : la liste des devis, un devis et la mise en page tiennent dans l’écran ; les onglets sont dans la barre du haut', async () => {
  const { page, ctx, errors } = await open(browser, PHONE, W);
  await page.goto(`${BASE}/crea/`);
  await page.getByText('Paiement à vérifier').or(page.getByText('Acompte payé')).first().waitFor();
  await noOverflow(page, 'liste');
  const nav = await page.getByRole('navigation', { name: 'Jehre Créa' }).boundingBox();
  assert.ok(nav.y < 80, 'the tabs are in the bar on top');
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
  // the page still scrolls with a finger on a block that is not picked
  await page.mouse.wheel(0, 400);
  await page.screenshot({ path: `${SHOTS}crea-13-mise-en-page-telephone.png` });
  assert.deepEqual(errors, []); await ctx.close();
});

await browser.close();
const bad = results.filter((r) => r[0] !== 'ok');
console.log(`\n${results.length - bad.length} / ${results.length} tests passés`);
process.exit(bad.length ? 1 : 0);
