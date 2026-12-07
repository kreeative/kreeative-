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

await test('Aide: « Vendre aussi des produits » dit les deux prix : 25 000 F avec le modèle, 35 000 F plus tard', async () => {
  const { page, ctx, errors } = await open(browser, PHONE, shop());
  await page.goto(`${BASE}/admin/aide/#option-produits`);
  const li = page.locator('li[id="option-produits"]');
  await li.locator('img').waitFor();
  const steps = await li.locator('ol li').allInnerTexts();
  assert.equal(steps[0], '25 000 F avec le modèle, 35 000 F plus tard.', JSON.stringify(steps));
  assert.match(steps[1], /Produits › « Activer »/);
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

/* ------------------------------------------------------------ the round button: the help as a small floating conversation */
const CAPS = process.env.CAPS ?? '/tmp/claude-0/s/904652192997/scratchpad/aide-chat/';
mkdirSync(CAPS, { recursive: true });
const IPHONE = { width: 390, height: 844 };
const bubble = (page) => page.getByRole('button', { name: 'Une question ?' });
const chat = (page) => page.getByRole('dialog', { name: 'Aide Jehre' });
const field = (page) => chat(page).getByRole('textbox', { name: 'Posez votre question' });
const sendBtn = (page) => chat(page).getByRole('button', { name: 'Envoyer' });
/** Jehre's answers, in their order (the ids of the questions answered) */
const answers = (page) => chat(page).locator('[data-from="jehre"][data-help]').evaluateAll((ls) => ls.map((l) => l.dataset.help));
/** the questions offered as chips under a message */
const chipsOf = (loc) => loc.locator('button[data-help]').evaluateAll((ls) => ls.map((l) => l.dataset.help));
/** nothing of the window outside the screen, nothing wider than it, the page not scrolling sideways */
async function chatFits(page, what) {
  const o = await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"]'), r = d.getBoundingClientRect();
    const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    return {
      doc: document.documentElement.scrollWidth - window.innerWidth,
      out: r.left < 0 || r.right > window.innerWidth || r.top < 0 || r.bottom > vh + 1,
      side: [...d.querySelectorAll('*')].filter((n) => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflowX !== 'visible').map((n) => n.className).slice(0, 3),
      wide: [...d.querySelectorAll('*')].filter((n) => { const b = n.getBoundingClientRect(); return b.width && (b.right > r.right + 1 || b.left < r.left - 1); }).map((n) => n.className || n.tagName).slice(0, 3),
    };
  });
  assert.ok(o.doc <= 0 && !o.out && !o.side.length && !o.wide.length, `${what}: dépasse (${o.doc} px, hors écran ${o.out}, ${o.side.join(', ')} ${o.wide.join(', ')})`);
}

await test('Rond d’aide: visible on Accueil, Produits, Commandes (phone and computer); not on the editor nor on « Aide »', async () => {
  for (const vp of [IPHONE, WIDE]) {
    const { page, ctx, errors } = await open(browser, vp, shop());
    for (const href of ['/admin/', '/admin/produits/', '/admin/commandes/']) {
      await page.goto(`${BASE}${href}`);
      await bubble(page).waitFor();
      const b = await bubble(page).boundingBox();
      assert.ok(b.x + b.width <= vp.width - 8 && b.y + b.height <= vp.height - 8, `${vp.width} ${href}: le rond est dans l’écran, en bas à droite`);
      assert.ok(b.x > vp.width / 2 && b.y > vp.height / 2, `${vp.width} ${href}: en bas à droite (${b.x}, ${b.y})`);
    }
    await page.goto(`${BASE}/admin/aide/`);
    await search(page).waitFor();
    assert.equal(await bubble(page).count(), 0, 'pas sur la page Aide');
    await page.goto(`${BASE}/admin/editeur/`);
    await page.waitForTimeout(2500);
    assert.equal(await bubble(page).count(), 0, 'pas sur l’éditeur');
    assert.deepEqual(errors, []); await ctx.close();
  }
});

await test('Rond d’aide: on a phone it sits above the bottom bar, never on it, and lets the end of a page show', async () => {
  for (const vp of [SMALL, IPHONE]) {
    const { page, ctx, errors } = await open(browser, vp, shop());
    for (const href of ['/admin/', '/admin/produits/', '/admin/commandes/']) {
      await page.goto(`${BASE}${href}`);
      await bubble(page).waitFor();
      await page.waitForTimeout(400);
      const r = await page.evaluate(() => {
        const b = [...document.querySelectorAll('button')].find((x) => x.getAttribute('aria-label') === 'Une question ?').getBoundingClientRect();
        const bar = document.querySelector('aside').getBoundingClientRect();
        // the bubble's centre: what the finger touches there is the bubble itself
        const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.closest('button')?.getAttribute('aria-label');
        window.scrollTo(0, document.documentElement.scrollHeight);
        const main = document.querySelector('main');
        const last = [...main.querySelectorAll('button, a, input')].filter((n) => n.getBoundingClientRect().height > 0).pop();
        return { gap: bar.top - b.bottom, hit, lastBottom: last ? last.getBoundingClientRect().bottom : 0, bTop: b.top };
      });
      assert.ok(r.gap >= 8, `${vp.width} ${href}: le rond touche la barre du bas (${r.gap} px)`);
      assert.equal(r.hit, 'Une question ?', `${vp.width} ${href}: rien ne couvre le rond`);
      assert.ok(r.lastBottom <= r.bTop + 1, `${vp.width} ${href}: en bas de page, le dernier bouton passe sous le rond (${r.lastBottom} > ${r.bTop})`);
    }
    if (vp === IPHONE) { await page.goto(`${BASE}/admin/`); await bubble(page).waitFor(); await page.waitForTimeout(500); await page.screenshot({ path: `${CAPS}rond-accueil-iphone.png` }); }
    assert.deepEqual(errors, []); await ctx.close();
  }
});


await test('Aide (discussion): it opens on « Bonjour, une question ? » and the questions of the page; a chip, « couleur » + Entrée, nothing found; Échap closes', async () => {
  for (const vp of [IPHONE, WIDE]) {
    const { page, ctx, errors } = await open(browser, vp, shop());
    const tag = vp === WIDE ? '1440' : 'iphone';
    const want = { '/admin/': 'publier', '/admin/produits/': 'ajouter-produit', '/admin/commandes/': 'recevoir-commande' };
    for (const [href, id] of Object.entries(want)) {
      await page.goto(`${BASE}${href}`);
      await bubble(page).click();
      await chat(page).getByText('Bonjour, une question ?').waitFor();
      await chat(page).getByText('Aide Jehre').waitFor();
      assert.equal(await chat(page).getByRole('img', { name: 'Jehre' }).count(), 1, 'le nuage de Jehre en haut');
      const ids = await chipsOf(chat(page).getByRole('group', { name: 'Questions de cette page' }));
      assert.equal(ids[0], id, `${href}: ${ids.join(', ')}`);
      assert.ok(ids.length >= 3 && ids.length <= 4, `${href}: ${ids.length} questions proposées`);
      // the field has the focus, the send button is greyed while it is empty
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Posez votre question');
      assert.equal(await sendBtn(page).isDisabled(), true, 'envoyer grisé quand le champ est vide');
      if (href === '/admin/') { await page.waitForTimeout(400); await page.screenshot({ path: `${CAPS}fenetre-vide-${tag}.png` }); }
      await page.keyboard.press('Escape');
      await chat(page).waitFor({ state: 'detached' });
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Une question ?', `${href}: le focus revient au rond`);
    }
    // a chip: her question on the right, « … », then that answer on the left, with its steps, capture and button
    await bubble(page).click();
    await chat(page).locator('button[data-help="recevoir-commande"]').click();
    await chat(page).locator('[data-from="me"]').first().waitFor();
    await chat(page).locator('[data-help="recevoir-commande"][data-from="jehre"]').waitFor();
    assert.deepEqual(await answers(page), ['recevoir-commande']);
    // typed: « couleur », Entrée → the colours; the field empties; 1 or 2 close questions under it
    await field(page).fill('couleur');
    assert.equal(await sendBtn(page).isDisabled(), false);
    await field(page).press('Enter');
    assert.equal(await field(page).inputValue(), '', 'le champ se vide');
    await chat(page).getByLabel('Jehre écrit').waitFor();
    const a = chat(page).locator('[data-from="jehre"][data-help="couleurs"]');
    await a.waitFor();
    assert.ok(await a.locator('ol li').count() >= 2, 'les étapes');
    assert.equal(await a.getByRole('link', { name: /^Ouvrir / }).count(), 1, 'le bouton « Ouvrir … »');
    await page.waitForFunction(() => { const i = document.querySelector('[role="dialog"] [data-help="couleurs"] img'); return i && i.complete && i.naturalWidth > 300; }, null, { timeout: 10000 });
    const more = await chipsOf(a);
    assert.ok(more.length >= 1 && more.length <= 2 && !more.includes('couleurs'), `questions proches : ${more.join(', ')}`);
    // the newest message came into view: her question is in the window
    await page.waitForTimeout(600);
    const seen = await page.evaluate(() => { const l = document.querySelector('[role="log"]'), m = [...l.querySelectorAll('[data-from="me"]')].pop(); const a = l.getBoundingClientRect(), b = m.getBoundingClientRect(); return b.top >= a.top - 1 && b.bottom <= a.bottom + 1; });
    assert.ok(seen, 'défilement automatique vers la nouvelle question');
    await page.screenshot({ path: `${CAPS}question-reponse-${tag}.png` });
    // Maj+Entrée: a new line, nothing sent
    await field(page).fill('ligne un');
    await field(page).press('Shift+Enter');
    assert.equal(await field(page).inputValue(), 'ligne un\n');
    assert.equal((await answers(page)).length, 2);
    // nothing found: « Je n'ai pas trouvé. » and « Écrire à Jehre », her question goes with it
    await field(page).fill('kangourou zzz');
    await sendBtn(page).click();
    await chat(page).getByText('Je n’ai pas trouvé.', { exact: false }).waitFor();
    const w = chat(page).getByRole('link', { name: /^Écrire à Jehre/ });
    assert.match(decodeURIComponent(await w.getAttribute('href')), /kangourou zzz/);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${CAPS}rien-trouve-${tag}.png` });
    // the conversation stays: closed and opened again, on another page, it is still there
    await page.keyboard.press('Escape');
    await chat(page).waitFor({ state: 'detached' });
    if (vp === WIDE) await page.getByRole('navigation', { name: 'Tableau de bord' }).getByRole('link', { name: 'Produits', exact: true }).click();
    else await page.getByRole('link', { name: 'Produits', exact: true }).first().click();
    await page.waitForURL('**/admin/produits/');
    await bubble(page).click();
    assert.deepEqual(await answers(page), ['recevoir-commande', 'couleurs'], 'le fil reste');
    // a click beside it closes it, the focus comes back to the button
    const cb = await chat(page).boundingBox();
    await page.mouse.click(vp === WIDE ? 300 : vp.width / 2, vp === WIDE ? 300 : Math.max(4, cb.y - 12));
    await chat(page).waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Une question ?');
    // « Toutes les questions » leads to the page « Aide »
    await bubble(page).click();
    await chat(page).getByRole('link', { name: 'Toutes les questions' }).click();
    await page.waitForURL('**/admin/aide/');
    await chat(page).waitFor({ state: 'detached' });
    assert.deepEqual(errors, []); await ctx.close();
  }
});

await test('Aide (discussion): the send button, a round rainbow arrow (close-up); greyed when empty', async () => {
  const { page, ctx, errors } = await open(browser, WIDE, shop());
  await page.goto(`${BASE}/admin/`);
  await bubble(page).click();
  const off = await sendBtn(page).evaluate((b) => getComputedStyle(b).backgroundImage);
  assert.equal(off, 'none', 'grisé, sans arc-en-ciel, quand le champ est vide');
  await field(page).fill('Comment changer mes couleurs');
  const on = await sendBtn(page).evaluate((b) => getComputedStyle(b).backgroundImage);
  for (const c of ['232, 70, 124', '240, 196, 20', '34, 201, 126', '106, 76, 255', '193, 60, 224']) assert.ok(on.includes(c), `arc-en-ciel complet : ${on}`);
  await page.waitForTimeout(300);
  const box = await chat(page).locator('form').boundingBox();
  const clip = { x: box.x - 8, y: box.y - 8, width: box.width + 16, height: box.height + 16 };
  await page.screenshot({ path: `${CAPS}bouton-envoyer-gros-plan.png`, clip });
  await field(page).fill('');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${CAPS}bouton-envoyer-grise.png`, clip });
  assert.deepEqual(errors, []); await ctx.close();
});

await test('Aide (discussion): nothing overflows at 360, 390 and 1440 px; a phone keyboard never hides the field', async () => {
  for (const vp of [SMALL, PHONE, WIDE]) {
    const { page, ctx, errors } = await open(browser, vp, shop());
    await page.goto(`${BASE}/admin/produits/`);
    await bubble(page).click();
    await chat(page).getByText('Bonjour, une question ?').waitFor();
    await page.waitForTimeout(350);
    await chatFits(page, `${vp.width}`);
    const r = await chat(page).boundingBox();
    if (vp === WIDE) assert.ok(r.width <= 381 && r.height <= 561 && r.x + r.width > vp.width - 40, `ordinateur : ${r.width}×${r.height}, en bas à droite`);
    else {
      assert.ok(Math.abs(r.x - 16) <= 1 && Math.abs(vp.width - r.x - r.width - 16) <= 1, `téléphone : marges de 16 px (${r.x})`);
      assert.ok(r.height <= vp.height * 0.8 + 1, `téléphone : 80 % de l’écran au plus (${r.height})`);
      const bar = await page.locator('aside').first().boundingBox();
      assert.ok(r.y + r.height <= bar.y, 'la fenêtre ne cache pas la barre du bas');
    }
    for (const q of ['Comment ajouter un produit ?', 'domaine', 'un très long message pour voir si la bulle passe bien à la ligne sans rien pousser anticonstitutionnellementanticonstitutionnellement', 'kangourou zzz']) {
      await field(page).fill(q); await field(page).press('Enter');
      await page.waitForTimeout(700);
      await chatFits(page, `${vp.width}, « ${q.slice(0, 20)} »`);
    }
    // the field grows up to 3 lines, no more
    await field(page).fill('un\ndeux\ntrois\nquatre\ncinq');
    const h = await field(page).evaluate((f) => f.getBoundingClientRect().height);
    assert.ok(h >= 55 && h <= 80, `3 lignes au plus (${h})`);
    await field(page).fill('');
    if (vp !== WIDE) {
      // the keyboard: the visible screen gets shorter; the window stays inside it and the field shows
      await page.setViewportSize({ width: vp.width, height: 420 });
      await page.waitForTimeout(400);
      await field(page).focus();
      const f = await field(page).boundingBox();
      const vh = await page.evaluate(() => window.visualViewport.height);
      assert.ok(f.y >= 0 && f.y + f.height <= vh, `le champ reste visible (${f.y}, ${vh})`);
      await chatFits(page, `${vp.width}, clavier ouvert`);
    }
    assert.deepEqual(errors, []); await ctx.close();
  }
});

await browser.close();
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed} / ${results.length} tests passés`);
process.exit(failed ? 1 : 0);
