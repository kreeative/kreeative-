// The settings pages of the dashboard: each one opens, uses the whole width, keeps the Liquid Glass menu clean,
// focuses a field with a single ring, and matches its reference capture (tests/e2e/snapshots/<projet>/<page>.png).
import { test, expect } from './fixtures.mjs';
import { activeItem, focusRings, isSolidBlack, layout } from './geometry.mjs';

const PAGES = [
  { path: '/admin/paiements/', name: 'paiements', nav: 'Paiements' },
  { path: '/admin/livraison/', name: 'livraison', nav: 'Livraison' },
  { path: '/admin/equipe/', name: 'equipe', nav: 'Associés' },
  { path: '/admin/domaine/', name: 'domaine', nav: 'Nom de domaine' },
  { path: '/admin/parametres/', name: 'parametres', nav: 'Paramètres' },
  { path: '/admin/modeles/', name: 'modeles', nav: 'Modèles' },
];
const SIDEBAR = 272 + 12;          // the menu column and its outer margin (AdminShell.module.css)
const FIELD = 'main input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]):not([type=range]):not([disabled]), main textarea:not([disabled])';

/** open a page of the dashboard and wait until it is drawn (its title, then fonts and pictures) */
export async function openAdmin(page, path) {
  await page.goto(path);
  await page.locator('main h1').first().waitFor({ timeout: 45_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
}

for (const P of PAGES) {
  test.describe(P.name, () => {
    test(`${P.path} : mise en page, menu, focus et capture`, async ({ page, errors }, info) => {
      const desktop = info.project.name === 'desktop';
      await openAdmin(page, P.path);

      // 1. the space: no sideways scroll; on a computer the page fills the column next to the menu
      const L = await layout(page);
      info.annotations.push({ type: 'mesures', description: JSON.stringify(L) });
      expect(L.scrollWidth, 'pas de défilement horizontal (scrollWidth <= clientWidth)').toBeLessThanOrEqual(L.clientWidth);
      if (desktop) {
        expect(L.main, 'conteneur principal ≈ écran moins la barre latérale').toBeGreaterThanOrEqual(L.viewport - SIDEBAR - 4);
        expect(L.used, `largeur utile du contenu (${L.used}px sur ${L.inner}px disponibles) : pas de colonne étroite`).toBeGreaterThanOrEqual(Math.round(L.inner * 0.85));
      } else {
        expect(L.main, 'sur téléphone, le contenu prend toute la largeur').toBeGreaterThanOrEqual(L.viewport - 2);
      }

      // 2. the Liquid Glass menu: the page she is on is light glass, never a black block, never cut, room for its halo
      if (desktop) {
        await expect(page.locator('aside nav[aria-label="Tableau de bord"] a[aria-current="page"]').filter({ visible: true })).toHaveText(P.nav);
        const A = await activeItem(page);
        info.annotations.push({ type: 'menu', description: JSON.stringify(A) });
        expect(isSolidBlack(A.background), `fond de l’élément actif (${A.background}) : pas de noir plein`).toBe(false);
        expect(A.left, 'élément actif non rogné à gauche').toBeGreaterThanOrEqual(0);
        expect(A.right, 'élément actif non rogné à droite').toBeGreaterThanOrEqual(0);
        expect(Math.min(A.left, A.right), `marge pour le halo (${A.halo}px de halo, ${A.left}/${A.right}px de marge)`).toBeGreaterThanOrEqual(Math.min(A.halo, 8));
        // and in view: never half hidden at the bottom (or top) of the menu's plate when the page opens
        expect.soft(Math.min(A.top, A.bottom), `élément actif visible en entier dans le menu (haut ${A.top}px, bas ${A.bottom}px)`).toBeGreaterThanOrEqual(0);
      }

      // 3. a field focused: one ring, never two stacked
      const field = page.locator(FIELD).filter({ visible: true }).first();
      if (await field.count()) {
        const F = await focusRings(field);
        info.annotations.push({ type: 'focus', description: JSON.stringify(F) });
        expect(F.focused).toBe(true);
        expect(F.rings.length, `contours au focus : ${F.rings.join(', ') || 'aucun'}`).toBeLessThanOrEqual(1);
        await field.blur();
      }

      // 4. the reference capture (the whole page)
      await page.mouse.move(0, 0);
      await expect(page).toHaveScreenshot(`${P.name}.png`, { fullPage: true });
      expect(errors, 'aucune erreur de script').toEqual([]);
    });
  });
}
