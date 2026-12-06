// The captures of the « Aide » page (public/aide/<id>.webp): the real screens of the app, on an iPhone (390 px,
// deviceScaleFactor 2), with Supabase answered by help-world.mjs (nothing real is read or written). Cropped on the part
// the answer speaks of, then compressed to WebP. Run against a built app: BASE=http://localhost:3200 node tests/help-shots.mjs
// ONLY=wave,logo makes only those.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { open, world as baseWorld, withModel, bookingSettings } from './help-world.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const sharp = require('sharp');
const BASE = process.env.BASE ?? 'http://localhost:3200';
const OUT = new URL('../public/aide/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const PHONE = { width: 390, height: 844 };
const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean);
const PIC = (n) => `https://aezchxfvzfoqlvzchqyk.supabase.co/storage/v1/object/public/store-media/aide/photo-${n}.jpg`;

const world = (model = 'michou', over) => { const w = withModel(baseWorld(), model); over?.(w); return w; };
const booking = (w) => {
  const one = (id, name, duration, price) => ({ id, name, category: 'Cils', duration, price, from: false, deposit: null, desc: '', photo: '', active: true, staff: [] });
  const svc = [one('s1', 'Pose classique', 90, 20000), one('s2', 'Rehaussement de cils', 60, 15000)];
  const at = new Date(Date.now() + 2 * 864e5); at.setUTCHours(10, 0, 0, 0);
  w.booking = { settings: bookingSettings(svc), appts: [{ id: 'a1', number: 12, status: 'en_attente', starts_at: at.toISOString(), ends_at: new Date(at.getTime() + 90 * 6e4).toISOString(), service: { name: 'Pose classique', duration: 90, price: 20000 }, customer: { name: 'Mariam K.', phone: '+225 07 08 09 10 11' }, total: 20000, deposit: 0, deposit_status: '', currency: 'XOF', memo: '', source: 'site' }] };
};

/** waits for the page's own animations and pictures */
const settle = async (page, ms = 900) => { await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(ms); };
const editor = async (page) => {
  await page.goto(`${BASE}/admin/editeur/`);
  await page.getByRole('navigation', { name: 'Outils du site' }).waitFor({ timeout: 60000 });
  const site = page.frameLocator('iframe[title="Votre site"]');
  await site.locator('[data-jeere-pickable]').first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(1500);
  return site;
};
const openProduct = async (page, name = 'Beurre de karité brut') => {
  await page.goto(`${BASE}/admin/produits/`);
  await page.getByRole('button', { name: new RegExp(name) }).first().click();
  await page.getByRole('dialog').waitFor();
  await page.waitForTimeout(500);
  return page.getByRole('dialog');
};
const card = (page, name) => page.locator('section').filter({ has: page.getByRole('heading', { name, exact: true }) }).first();

// each capture: the world, what is done on the screen, and the part kept (a locator, or `view` for the whole screen)
const SHOTS = {
  publier: { world: (w) => { w.stores[0].published = false; }, run: async (p) => { await editor(p); return { clip: { x: 0, y: 0, width: 390, height: 300 } }; } },
  'pas-en-ligne': { world: (w) => { w.stores[0].published = false; }, run: async (p) => { await p.goto(`${BASE}/admin/`); await settle(p); return { from: p.locator('main p').first(), to: p.getByText('pas encore en ligne').first(), pad: 14 }; } },
  'partager-lien': { run: async (p) => { await p.goto(`${BASE}/admin/domaine/`); await settle(p); return { el: card(p, 'Votre adresse') }; } },
  'changer-modele': { world: (w) => { w.models = [{ model: 'michou', install: false }, { model: 'seve', install: false }]; }, run: async (p) => { await p.goto(`${BASE}/admin/modeles/`); await settle(p, 1500); return { el: p.locator('section[aria-label="Vos autres modèles"]').first(), pad: 10 }; } },
  whatsapp: { run: async (p) => { await p.goto(`${BASE}/admin/parametres/`); await settle(p); const f = p.getByLabel('Numéro WhatsApp'); return { from: p.getByText('Ville', { exact: false }).first(), to: f, pad: 16, extra: 44 }; } },
  installation: { run: async (p) => { await p.goto(`${BASE}/admin/modeles/installation/?m=seve`); await settle(p, 1500); return { from: p.locator('h1').first(), to: p.getByLabel('Nombre de produits à mettre en ligne'), pad: 14, extra: 40 }; } },

  'ajouter-produit': { run: async (p) => { await p.goto(`${BASE}/admin/produits/`); await p.getByRole('button', { name: 'Ajouter un produit' }).first().click(); const d = p.getByRole('dialog'); await d.waitFor(); await d.getByLabel('Nom du produit').fill('Savon au curcuma'); await d.getByLabel('Prix').fill('3500'); await p.waitForTimeout(600); return { view: true }; } },
  'modifier-produit': { run: async (p) => { const d = await openProduct(p); await d.getByLabel('Prix').fill('7000'); await p.waitForTimeout(300); return { view: true }; } },
  'photos-produit': { world: (w) => { const pr = w.stores[0].fiche.products[0]; pr.images = [PIC(1), PIC(2), PIC(3)]; pr.image = PIC(1); }, run: async (p) => { const d = await openProduct(p); await settle(p, 600); return { el: d.locator('ul[aria-label="Photos du produit"]').locator('..'), pad: 14 }; } },
  'supprimer-produit': { run: async (p) => { const d = await openProduct(p); const b = d.getByRole('button', { name: 'Supprimer ce produit' }); await b.scrollIntoViewIfNeeded(); await b.click(); await p.waitForTimeout(400); const yes = d.getByRole('button', { name: 'Oui, supprimer' }); await yes.scrollIntoViewIfNeeded(); await p.waitForTimeout(300); return { from: d.getByRole('button', { name: 'Enregistrer' }), to: yes, pad: 16 }; } },
  tailles: { run: async (p) => { const d = await openProduct(p); const t = d.getByLabel(/Description/); await t.fill('Pot de 250 g.\nTailles : 100 g, 250 g, 500 g.'); await t.scrollIntoViewIfNeeded(); await p.waitForTimeout(300); return { el: t.locator('..'), pad: 14 }; } },
  categories: { run: async (p) => { const d = await openProduct(p); const c = d.getByText('Catégorie', { exact: false }).first(); await c.scrollIntoViewIfNeeded(); await p.waitForTimeout(300); return { el: c.locator('xpath=ancestor::div[1]').locator('..'), pad: 12 }; } },
  'page-produit': { run: async (p) => { await p.goto(`${BASE}/admin/produits/`); await settle(p); return { from: p.locator('h1').first(), to: p.locator('ul').filter({ hasText: 'Huile de coco' }).first(), pad: 14 }; } },
  'case-produit': { run: async (p) => { const site = await editor(p); const c = site.locator('[data-jeere-product]').first(); await c.scrollIntoViewIfNeeded(); await c.locator('[data-jeere-name]').click({ force: true }); const tools = p.getByRole('navigation', { name: /^Outils : / }); await tools.getByRole('button', { name: 'Produit', exact: true }).click(); await p.getByRole('dialog').waitFor(); await p.waitForTimeout(700); return { view: true }; } },
  'option-produits': { model: 'regard', run: async (p) => { await p.goto(`${BASE}/admin/produits/`); await settle(p, 1200); return { from: p.locator('h1').first(), to: p.getByRole('button', { name: /Activer/ }), pad: 16 }; } },

  'recevoir-commande': { run: async (p) => { await p.goto(`${BASE}/admin/commandes/?c=3`); const d = p.getByRole('dialog'); await d.waitFor(); await p.waitForTimeout(700); return { view: true }; } },
  'statut-commande': { run: async (p) => { await p.goto(`${BASE}/admin/commandes/?c=3`); const d = p.getByRole('dialog'); await d.waitFor(); await d.getByRole('button', { name: 'Confirmée' }).click(); await p.waitForTimeout(700); return { el: d.getByRole('group', { name: 'Statut de la commande' }).locator('..'), pad: 16 }; } },
  'paiement-recu': { run: async (p) => { await p.goto(`${BASE}/admin/paiements/`); await settle(p); return { from: p.locator('h1').first(), to: p.getByRole('switch', { name: 'Orange Money' }), pad: 14, extra: 8 }; } },
  wave: { world: (w) => { w.stores[0].fiche.store.pay = { wavePhone: '+2250707123456', wave: 'https://pay.wave.com/m/M_boutique_test' }; }, run: async (p) => { await p.goto(`${BASE}/admin/paiements/`); await settle(p); return { from: p.getByRole('switch', { name: 'Wave' }), to: p.getByText('paie à l’avance').first(), pad: 16, extra: 8 }; } },
  'mobile-money': { world: (w) => { w.stores[0].fiche.payments = { wave: true, orange: true, mtn: true, cod: true }; w.stores[0].fiche.store.pay = { orange: '+2250707123456', mtn: '+2250505123456' }; }, run: async (p) => { await p.goto(`${BASE}/admin/paiements/`); await settle(p); const o = p.getByRole('switch', { name: 'Orange Money' }); await o.scrollIntoViewIfNeeded(); return { from: o, to: p.getByLabel('Numéro qui reçoit MTN MoMo'), pad: 16, extra: 8 }; } },
  carte: { run: async (p) => { await p.goto(`${BASE}/admin/paiements/carte/`); await settle(p, 1200); return { from: p.locator('h1').first(), to: p.locator('main button, main a').filter({ hasText: /Commencer|Continuer/ }).first(), pad: 16 }; } },
  livraison: { run: async (p) => { await p.goto(`${BASE}/admin/livraison/`); await settle(p); const z = card(p, 'Zones de livraison'); await z.scrollIntoViewIfNeeded(); return { el: z, pad: 10 }; } },
  'code-promo': { run: async (p) => { await p.goto(`${BASE}/admin/promos/`); await settle(p); await p.getByLabel('Code', { exact: true }).fill('BIENVENUE10'); await p.getByLabel('Valeur').fill('10'); await p.waitForTimeout(300); return { from: p.locator('h1').first(), to: p.getByRole('button', { name: 'Créer le code' }), pad: 16 }; } },
  paniers: { world: (w) => { w.carts = [{ id: 'c1', store_id: w.stores[0].id, name: 'Awa', phone: '+225 07 07 00 11 22', cart: [{ id: 'p1', qty: 1, name: 'Beurre de karité brut', price: 6500 }], total: 6500, currency: 'XOF', updated_at: new Date(Date.now() - 3 * 36e5).toISOString(), relaunched_at: null, recovered_at: null }]; }, run: async (p) => { await p.goto(`${BASE}/admin/paniers/`); await settle(p); return { from: p.locator('h1').first(), to: p.getByRole('button', { name: 'Traité' }), pad: 18 }; } },

  prestations: { model: 'regard', world: booking, run: async (p) => { await p.goto(`${BASE}/admin/prestations/`); await settle(p); await p.getByRole('button', { name: 'Ajouter une prestation' }).first().click(); const d = p.getByRole('dialog'); await d.waitFor(); await d.getByLabel('Nom de la prestation').fill('Pose volume russe'); await p.waitForTimeout(600); return { view: true }; } },
  'confirmer-rdv': { model: 'regard', world: booking, run: async (p) => { await p.goto(`${BASE}/admin/rendez-vous/`); await settle(p, 1200); const s = p.locator('section[aria-label="Demandes à confirmer"]').first(); await s.scrollIntoViewIfNeeded(); return { from: p.locator('h1').first(), to: s, pad: 14 }; } },
  horaires: { model: 'regard', world: booking, run: async (p) => { await p.goto(`${BASE}/admin/rendez-vous/reglages/`); await settle(p, 1200); const h = p.getByRole('heading', { name: 'Horaires d’ouverture' }); await h.scrollIntoViewIfNeeded(); return { from: h, to: p.getByLabel('Pause de').first(), pad: 16 }; } },

  couleurs: { run: async (p) => { await p.goto(`${BASE}/admin/branding/`); await settle(p); const c = p.locator('section[aria-label="Couleurs"]'); await c.scrollIntoViewIfNeeded(); return { el: c, pad: 10 }; } },
  texte: { run: async (p) => { const site = await editor(p); await site.locator('h1[data-jeere-pickable], h2[data-jeere-pickable]').first().click(); const tools = p.getByRole('navigation', { name: /^Outils : / }); await tools.getByRole('button', { name: 'Modifier le texte' }).click(); await p.getByRole('dialog').waitFor(); await p.waitForTimeout(800); return { view: true }; } },
  'taille-texte': { run: async (p) => { const site = await editor(p); await site.locator('h1[data-jeere-pickable], h2[data-jeere-pickable]').first().click(); const tools = p.getByRole('navigation', { name: /^Outils : / }); await tools.getByRole('button', { name: 'Taille', exact: true }).click(); await p.getByRole('dialog').waitFor(); await p.getByRole('dialog').getByRole('button', { name: 'Plus grand' }).click(); await p.waitForTimeout(800); return { view: true }; } },
  police: { run: async (p) => { await p.goto(`${BASE}/admin/branding/`); await settle(p); const c = p.locator('section[aria-label="Polices"]'); await c.scrollIntoViewIfNeeded(); return { el: c, pad: 10 }; } },
  'masquer-section': { run: async (p) => { await editor(p); await p.getByRole('navigation', { name: 'Outils du site' }).getByRole('button', { name: 'Sections', exact: true }).click(); const d = p.getByRole('dialog'); await d.waitFor(); await p.waitForTimeout(500); const eye = d.getByRole('button', { name: /^Masquer / }).nth(1); await eye.click(); await p.waitForTimeout(700); return { view: true }; } },
  'photo-site': { run: async (p) => { const site = await editor(p); const img = site.locator('img[data-jeere-pickable="i"]').first(); await img.scrollIntoViewIfNeeded(); await img.click(); await p.getByRole('navigation', { name: /^Outils : / }).getByRole('button', { name: 'Remplacer la photo' }).waitFor(); await p.waitForTimeout(900); return { view: true }; } },

  'nom-modele': { run: async (p) => { await p.goto(`${BASE}/admin/parametres/`); await settle(p); return { from: p.locator('h1').first(), to: p.getByLabel('Phrase d’accroche'), pad: 16 }; } },
  logo: { world: (w) => { w.stores[0].fiche.store.logo = PIC('logo'); }, run: async (p) => { await p.goto(`${BASE}/admin/branding/`); await settle(p); return { el: p.locator('section[aria-label="Logo"]'), pad: 10 }; } },

  'domaine-relier': { run: async (p) => { await p.goto(`${BASE}/admin/domaine/`); await settle(p); const c = card(p, 'J’ai déjà un nom de domaine'); await c.getByLabel('Votre domaine').fill('maboutique.com'); await c.scrollIntoViewIfNeeded(); return { el: c, pad: 10 }; } },
  'domaine-acheter': { run: async (p) => { await p.goto(`${BASE}/admin/domaine/`); await settle(p); const c = card(p, 'Acheter un nom de domaine'); await c.getByLabel('Le nom que vous voulez').fill('maboutique'); await c.getByRole('button', { name: 'Chercher' }).click(); await c.getByText('maboutique.com').first().waitFor(); await c.scrollIntoViewIfNeeded(); await p.waitForTimeout(400); return { el: c, pad: 10 }; } },

  formule: { run: async (p) => { await p.goto(`${BASE}/admin/abonnement/`); await settle(p, 1200); const plans = p.getByRole('button', { name: /^Choisir Croissance/ }); await plans.scrollIntoViewIfNeeded(); return { from: p.getByRole('heading', { name: 'Croissance', exact: true }), to: plans, pad: 24 }; } },
  'gerer-abonnement': { run: async (p) => { await p.goto(`${BASE}/admin/abonnement/`); await settle(p, 1200); return { from: p.locator('h1').first(), to: p.getByRole('button', { name: 'Gérer mon abonnement' }), pad: 16 }; } },
  'limite-commandes': { world: (w) => { w.monthOrders = 46; }, run: async (p) => { await p.goto(`${BASE}/admin/abonnement/`); await settle(p, 1500); const u = p.locator('section[aria-label="Commandes du mois"]'); await u.waitFor(); return { from: p.locator('h1').first(), to: u, pad: 14 }; } },

  'mot-de-passe-oublie': { logged: false, run: async (p) => { await p.goto(`${BASE}/compte/#connexion`); await settle(p, 1200); await p.getByRole('button', { name: 'Mot de passe', exact: true }).click(); await p.getByText('Réinitialiser').waitFor(); await p.waitForTimeout(500); return { from: p.locator('h1').first(), to: p.getByRole('button', { name: 'Se connecter' }), pad: 18 }; } },
  'changer-mot-de-passe': { run: async (p) => { await p.goto(`${BASE}/admin/mon-compte/`); await settle(p); const c = p.locator('section[aria-labelledby="mc-pass"]'); await c.getByLabel('Nouveau mot de passe').fill('Karite2026!'); await c.scrollIntoViewIfNeeded(); await p.waitForTimeout(300); return { el: c, pad: 10 }; } },
  'double-verification': { world: (w) => { w.two = false; }, run: async (p) => { await p.goto(`${BASE}/admin/mon-compte/`); await settle(p); const c = p.locator('section[aria-labelledby="mc-two"]'); await c.scrollIntoViewIfNeeded(); await c.getByRole('switch').click(); await c.getByRole('button', { name: 'Recevoir le code' }).waitFor(); await p.waitForTimeout(400); return { el: c, pad: 10 }; } },
  associes: { run: async (p) => { await p.goto(`${BASE}/admin/equipe/`); await settle(p); await p.getByLabel('Son adresse e-mail').fill('awa@exemple.com'); return { from: p.locator('h1').first(), to: p.getByRole('button', { name: 'Inviter', exact: true }), pad: 16 }; } },
  parrainer: { run: async (p) => { await p.goto(`${BASE}/admin/parrainage/`); await settle(p, 1200); return { from: p.locator('h1').first(), to: p.getByRole('button', { name: 'Copier' }).first(), pad: 18 }; } },
};

/** The rectangle to keep, in the screen's coordinates (the page is scrolled so that it is in view). */
async function clipOf(page, r) {
  if (r.clip) return r.clip;
  if (r.view) return { x: 0, y: 0, ...PHONE };
  const top = r.el ?? r.from, bottom = r.el ?? r.to;
  await top.scrollIntoViewIfNeeded();
  // the part kept starts under the top bar and ends above the floating bar of the bottom (when the page can scroll)
  let a = await top.boundingBox();
  if (a && Math.abs(a.y - 96) > 4) { await page.evaluate((dy) => window.scrollBy(0, dy), a.y - 96); await page.waitForTimeout(300); }
  a = await top.boundingBox(); const b = await bottom.boundingBox();
  if (!a || !b) throw new Error('nothing to capture');
  const pad = r.pad ?? 12;
  const y = Math.max(0, Math.min(a.y, b.y) - pad), end = Math.min(PHONE.height - 72, Math.max(a.y + a.height, b.y + b.height) + pad + (r.extra ?? 0));
  return { x: 0, y, width: PHONE.width, height: Math.max(40, end - y) };
}

const browser = await chromium.launch({ args: ['--lang=fr-FR'] });      // the dates and hours of the fields, in French
const done = [], failed = [];
for (const [id, s] of Object.entries(SHOTS)) {
  if (ONLY.length && !ONLY.includes(id)) continue;
  const w = world(s.model, s.world);
  const { page, ctx, errors } = await open(browser, PHONE, w, { logged: s.logged !== false });
  try {
    const r = await s.run(page);
    const clip = await clipOf(page, r);
    const png = await page.screenshot({ clip, animations: 'disabled' });
    await sharp(png).resize({ width: 680, withoutEnlargement: true }).webp({ quality: 72, effort: 6 }).toFile(`${OUT}${id}.webp`);
    done.push(id);
    console.log('  ✓', id, `${Math.round(clip.height)} px`, errors.length ? `(erreurs : ${errors.join(' | ')})` : '');
  } catch (e) { failed.push(id); console.log('  ✗', id, String(e.message).split('\n')[0]); }
  await ctx.close();
}
await browser.close();
console.log(`\n${done.length} captures, ${failed.length} manquées${failed.length ? ` : ${failed.join(', ')}` : ''}`);
process.exit(failed.length ? 1 : 0);
