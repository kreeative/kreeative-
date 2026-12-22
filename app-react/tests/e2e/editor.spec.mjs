// The editor (/admin/editeur/) on the « Grande bannière » of her model (MICHOU), with the panel on the right:
// px controls inside their box, no « Remettre le texte du modèle », a compact main image block, a clean layout.
// Her site in the middle is the model's public demo (kreeative.xyz): it is masked in the reference capture.
import { test, expect } from './fixtures.mjs';
import { focusRings } from './geometry.mjs';

async function openEditor(page, phone = false) {
  await page.goto('/admin/editeur/');
  if (phone) {
    await page.getByRole('navigation', { name: 'Outils du site' }).waitFor({ timeout: 45_000 });
    await page.frameLocator('iframe[title="Votre site"]').locator('[data-jeere-pickable]').first().waitFor({ timeout: 60_000 });
  } else await page.getByText('En ligne', { exact: true }).waitFor({ timeout: 45_000 });
  await page.evaluate(() => document.fonts.ready);
}

test('éditeur, ordinateur : Grande bannière et panneau de droite', async ({ page, errors }, info) => {
  test.skip(info.project.name !== 'desktop', 'le panneau de droite est la vue ordinateur');
  await openEditor(page);
  const left = page.getByRole('complementary', { name: 'Sections de la page' });
  await left.getByRole('button', { name: 'Grande bannière', exact: true }).waitFor({ timeout: 60_000 });   // the model described its page
  await left.getByRole('button', { name: 'Grande bannière', exact: true }).click();
  const right = page.getByRole('complementary', { name: 'Contenu : Grande bannière' });
  await expect(right).toBeVisible();

  // no sideways scroll, and the panels stay inside the screen
  const over = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(over[0], 'pas de défilement horizontal').toBeLessThanOrEqual(over[1]);
  const rb = await right.boundingBox();
  expect(rb.x + rb.width, 'panneau de droite dans l’écran').toBeLessThanOrEqual(1440);

  // the title of the banner chosen: its style, with the numbers in px inside their own box
  await left.getByRole('button', { name: 'Déplier Grande bannière' }).click();
  await left.locator('ol > li ul button').filter({ hasText: /^Titre/ }).first().click();
  const style = right.getByRole('region', { name: 'Style du texte choisi' });
  await expect(style).toBeVisible();
  const px = await style.locator('[data-num-box]').evaluateAll((boxes) => boxes.map((b) => {
    const unit = [...b.querySelectorAll('span')].find((s) => s.textContent.trim() === 'px');
    const input = b.querySelector('input');
    if (!unit || !input) return null;
    const B = b.getBoundingClientRect(), U = unit.getBoundingClientRect(), I = input.getBoundingClientRect();
    return { inside: U.left >= B.left && U.right <= B.right && U.top >= B.top && U.bottom <= B.bottom, sameRow: Math.abs((U.top + U.bottom) / 2 - (I.top + I.bottom) / 2) <= 4, height: Math.round(B.height) };
  }).filter(Boolean));
  info.annotations.push({ type: 'px', description: JSON.stringify(px) });
  expect(px.length, 'au moins un contrôle en px intégré').toBeGreaterThanOrEqual(1);
  for (const c of px) {
    expect(c.inside, '« px » dessiné dans la case du chiffre').toBe(true);
    expect(c.sameRow, '« px » sur la ligne du chiffre').toBe(true);
  }

  // a number focused: one ring
  await page.waitForTimeout(800);                     // the text chosen settles (the site answers the click)
  const num = style.locator('[data-num-box] input').first();
  const F = await focusRings(num);
  info.annotations.push({ type: 'focus', description: JSON.stringify(F) });
  expect(F.focused, 'le chiffre garde le focus').toBe(true);
  expect(F.rings.length, `contours au focus : ${F.rings.join(', ') || 'aucun'}`).toBeLessThanOrEqual(1);
  await num.blur();

  // never « Remettre le texte du modèle » in the inspector
  await expect(right.getByText('Remettre le texte du modèle')).toHaveCount(0);
  await expect(right.getByRole('button', { name: /Remettre le texte du modèle/ })).toHaveCount(0);

  // the main image: thumbnails in a small grid, ONE compact card for the picture chosen
  const media = right.getByRole('region', { name: 'Images' });
  await expect(media).toBeVisible();
  const M = await media.evaluate((m) => {
    const R = m.getBoundingClientRect();
    const thumbs = [...m.querySelectorAll('[role="group"][aria-label="Choisir une image"] button')].map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
    const imgs = [...m.querySelectorAll('img')].map((i) => { const r = i.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
    return { height: Math.round(R.height), width: Math.round(R.width), thumbs, imgs, cards: m.querySelectorAll('b').length };
  });
  info.annotations.push({ type: 'image principale', description: JSON.stringify(M) });
  expect(M.cards, 'une seule carte pour l’image choisie').toBe(1);
  expect(M.height, `bloc image principale compact (${M.height}px de haut)`).toBeLessThanOrEqual(220);
  for (const [w, h] of M.thumbs) expect(Math.max(w, h), 'miniatures petites').toBeLessThanOrEqual(72);
  for (const [, h] of M.imgs) expect(h, 'aperçu de l’image pas plus haut que 96 px').toBeLessThanOrEqual(96);

  await page.mouse.move(720, 450);
  await page.waitForTimeout(600);
  await info.attach('editeur-sans-masque', { body: await page.screenshot(), contentType: 'image/png' });
  await expect(page).toHaveScreenshot('editeur-grande-banniere.png', { mask: [page.locator('iframe[title="Votre site"]')] });
  await expect(right).toHaveScreenshot('editeur-panneau-droit.png');
  expect(errors, 'aucune erreur de script').toEqual([]);
});

test('éditeur, téléphone : la page tient dans l’écran', async ({ page, errors }, info) => {
  test.skip(info.project.name !== 'mobile', 'vue téléphone');
  await openEditor(page, true);
  await page.waitForTimeout(1000);
  const over = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(over[0], 'pas de défilement horizontal').toBeLessThanOrEqual(over[1]);
  await expect(page.getByText('Remettre le texte du modèle')).toHaveCount(0);
  await expect(page).toHaveScreenshot('editeur.png', { mask: [page.locator('iframe[title="Votre site"]')] });
  expect(errors, 'aucune erreur de script').toEqual([]);
});
