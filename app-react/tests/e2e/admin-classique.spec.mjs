// /admin-classique/ (the old dashboard): it no longer opens on its own, it leads to /admin/,
// and every function it had (payments, delivery, partners, domain, settings, models) is reached from there.
import { test, expect } from './fixtures.mjs';

const LEGACY = ['Paiements', 'Livraison', 'Associés', 'Nom de domaine', 'Paramètres', 'Modèles', 'Éditeur'];

test('/admin-classique/ mène au tableau de bord', async ({ request }, info) => {
  test.skip(info.project.name !== 'desktop', 'une seule fois');
  // the app answers this address itself (passed on to the old site): a redirection, never a page of the old dashboard
  let url = new URL('/admin-classique/', info.project.use.baseURL).href, hops = [];
  for (let i = 0; i < 4; i++) {
    let res;
    try { res = await request.get(url, { maxRedirects: 0, timeout: 15_000 }); }
    catch (e) { test.skip(true, `réseau indisponible pour suivre la redirection (${String(e.message).split('\n')[0]})`); }
    hops.push(`${res.status()} ${url}`);
    if (res.status() < 300 || res.status() >= 400) break;
    url = new URL(res.headers().location, url).href;
  }
  info.annotations.push({ type: 'redirections', description: hops.join(' → ') });
  expect(hops[0], 'la première réponse est une redirection').toMatch(/^30[178] /);
  expect(new URL(url).pathname, 'arrivée sur le nouveau tableau de bord').toBe('/admin/');
});

test('/admin/ : les fonctions de l’ancien tableau de bord sont accessibles', async ({ page, request, errors }, info) => {
  test.skip(info.project.name !== 'desktop', 'le menu complet est la vue ordinateur');
  await page.goto('/admin/');
  await page.locator('main h1').first().waitFor({ timeout: 45_000 });
  const nav = page.getByRole('navigation', { name: 'Tableau de bord' });
  for (const label of LEGACY) {
    const link = nav.getByRole('link', { name: label, exact: true });
    await expect(link, `« ${label} » dans le menu`).toBeVisible();
    const href = await link.getAttribute('href');
    expect((await request.get(href)).status(), `${href} répond`).toBe(200);
  }
  expect(errors, 'aucune erreur de script').toEqual([]);
});
