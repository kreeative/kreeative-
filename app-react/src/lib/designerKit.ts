/* The designers' kit: what a model must hold to work in Jehre, the test store it is tried with, and the verdict of
   the test page (jehre.com/designers/test/). The model is read from inside (jeere-connect.js answers « jeereAudit »),
   so any host works, and nothing is saved anywhere. */

export type Role = 'accueil' | 'catalogue' | 'produit' | 'commande' | 'legal';
export const ROLES: { role: Role; name: string }[] = [
  { role: 'accueil', name: 'Accueil' },
  { role: 'catalogue', name: 'Catalogue' },
  { role: 'produit', name: 'Page produit' },
  { role: 'commande', name: 'Commande' },
  { role: 'legal', name: 'Mentions légales' },
];
export interface ManifestPage { path: string; name: string; role?: Role }
export interface Manifest { kit: number; name: string; type: string; designer: string; store: string; pages: ManifestPage[]; colors: [string, string][]; fonts: string[]; /** a model of Jehre made before the kit (its name comes by its logo; MICHOU asks a size before adding) */ legacy?: { sizes?: boolean } }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const PATH = /^(?:[a-z0-9-]+\/)*$/;

/** Reads a jehre.json: the model's sheet, and what is wrong in it (empty when it is right). */
export function readManifest(raw: unknown): { manifest: Manifest | null; problems: string[] } {
  const problems: string[] = [];
  if (!isObj(raw)) return { manifest: null, problems: ['Le fichier jehre.json n’est pas une fiche valable.'] };
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) problems.push('Donnez un nom au modèle (« name »).');
  const type = typeof raw.type === 'string' ? raw.type : '';
  if (type !== 'boutique') problems.push('Le type doit être « boutique » (les modèles de rendez-vous viendront ensuite).');
  const store = typeof raw.store === 'string' ? raw.store.trim().toLowerCase() : '';
  const pages: ManifestPage[] = (Array.isArray(raw.pages) ? raw.pages : []).filter(isObj).map((p) => ({
    path: typeof p.path === 'string' ? p.path.replace(/^\/+/, '') : '',
    name: typeof p.name === 'string' ? p.name.trim() : '',
    role: ROLES.some((r) => r.role === p.role) ? (p.role as Role) : undefined,
  }));
  pages.forEach((p) => { if (!PATH.test(p.path)) problems.push(`L’adresse de page « ${p.path} » doit finir par « / » (ou être vide pour l’accueil).`); if (!p.name) problems.push(`La page « ${p.path || 'accueil'} » n’a pas de nom.`); });
  for (const r of ROLES) if (!pages.some((p) => p.role === r.role)) problems.push(`Il manque la page « ${r.name} » (role « ${r.role} »).`);
  const colors = (Array.isArray(raw.colors) ? raw.colors : []).filter((c): c is [string, string] => Array.isArray(c) && /^#[0-9a-f]{6}$/i.test(String(c[0])) && typeof c[1] === 'string');
  if (colors.length < 3) problems.push('Proposez au moins 3 couleurs (« colors » : [code, nom]).');
  const fonts = (Array.isArray(raw.fonts) ? raw.fonts : []).filter((f): f is string => typeof f === 'string');
  return { manifest: { kit: Number(raw.kit) || 1, name, type, designer: typeof raw.designer === 'string' ? raw.designer : '', store, pages, colors, fonts }, problems };
}

/** The shop models of Jehre (made before the kit, without a jehre.json): their sheet as Jehre knows it. */
const KNOWN: Record<string, { name: string; catalogue?: string; produit: string; colors: [string, string][]; sizes?: boolean }> = {
  seve: { name: 'SÈVE', catalogue: 'catalogue/', produit: 'produits/creme-corps-bergamote/', colors: [['#102A1C', 'Vert nuit'], ['#9AA27E', 'Sauge'], ['#E1EAA8', 'Citron']] },
  soyeuse: { name: 'SOYEUSE', catalogue: 'boutique/', produit: 'produits/peigne/', colors: [['#FFDCEE', 'Rose pâle'], ['#FF7CBD', 'Rose vif'], ['#2A2226', 'Encre']] },
  michou: { name: 'MICHOU', catalogue: 'boutique/', produit: 'produits/casquette-etoile/', colors: [['#111111', 'Encre'], ['#C4332B', 'Rouge soldes'], ['#F7F7F7', 'Gris clair']], sizes: true },
  anse: { name: 'ANSE', produit: 'produits/anneau/', colors: [['#1D1C1A', 'Encre'], ['#55524C', 'Taupe'], ['#E9E6E0', 'Lin']] },
};
export function knownManifest(base: string): Manifest | null {
  const m = /^https:\/\/(?:www\.)?kreeative\.xyz\/concepts\/(seve|soyeuse|michou|anse)\/$/.exec(base);
  const key = m?.[1] ?? '';
  const k = key ? KNOWN[key] : null;
  if (!k) return null;
  const pages: ManifestPage[] = [{ path: '', name: 'Accueil', role: 'accueil' }];
  if (k.catalogue) pages.push({ path: k.catalogue, name: 'Catalogue', role: 'catalogue' });
  pages.push({ path: k.produit, name: 'Page produit', role: 'produit' }, { path: 'commande/', name: 'Commande', role: 'commande' }, { path: 'mentions-legales/', name: 'Mentions légales', role: 'legal' });
  return { kit: 1, name: k.name, type: 'boutique', designer: 'Kreeative', store: key, pages, colors: k.colors, fonts: [], legacy: { sizes: k.sizes } };
}

/** The address of a model to test: https, ending with « / » (its home page). Null when it cannot be one. */
export function modelBase(input: string): string | null {
  let u: URL;
  try { u = new URL(input.trim()); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  u.hash = ''; u.search = '';
  let path = u.pathname.replace(/index\.html$/, '');
  if (!path.endsWith('/')) path += '/';
  return u.origin + path;
}

/* ---------------------------------------------------------------- the test store */
export const TEST_COUNT = 16;
export const TEST_STORE = 'essai-designer';
const CATS = ['Soins', 'Maison', 'Accessoires'];
export const testName = (i: number) => `Produit d’essai ${i}`;
export function testFiche() {
  return {
    version: 1,
    store: { name: 'Boutique d’essai', currency: 'XOF', city: 'Dakar' },
    products: Array.from({ length: TEST_COUNT }, (_, k) => {
      const i = k + 1;
      return { id: `p${i}`, name: testName(i), price: 5000 + i * 1000, category: CATS[k % 3], description: `La description du produit d’essai ${i}.`, image: `https://jehre.com/connect/essai/${(k % 4) + 1}.svg` };
    }),
    sections: [{ id: 'livraison', type: 'delivery', settings: { zones: [{ name: 'Centre-ville', fee: 1000 }, { name: 'Banlieue', fee: 2000 }] } }],
    payments: { wave: true, orange: true, mtn: true, cod: true },
  };
}
/** the product a product page is opened on during the test (…/produit/?p=p5) */
export const TEST_PRODUCT = 5;

/* ---------------------------------------------------------------- what the page told */
export interface PageReport {
  version?: string; store?: string; page?: string; lang?: string; title?: string; description?: string; viewport?: boolean;
  cards?: number; cardsShown?: number; parts?: { name: number; price: number; photo: number; add: number; link: number };
  catalogs?: number; catalogShown?: number; filters?: number; cats?: number;
  cart?: { add: number; count: number; total: number; lines: number; checkout: number };
  checkout?: { fields: string[]; communes: boolean; pay: string[]; submit: boolean; alert: boolean; recap: boolean; merci: boolean; script: boolean } | null;
  texts?: number; photos?: number; sections?: number; shopName?: number; logo?: number;
  overflow?: number; width?: number; heavy?: string[]; broken?: string[]; fake?: string; trackers?: string[]; want?: string; mainName?: string; error?: string;
}
export interface CartReport { ok: boolean; count?: number; shown?: string[]; why?: string }
export interface PageRun { page: ManifestPage; ready: boolean; store?: string; desk?: PageReport; phone?: PageReport }

export type Level = 'ok' | 'fail' | 'warn';
export interface Check { id: string; group: string; level: Level; title: string; fix?: string; anchor?: string }

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** The verdict: one line per rule, grouped by page; « fail » blocks the model, « warn » is advice. */
export function evaluate(manifest: Manifest | null, problems: string[], runs: PageRun[], cart: CartReport | null, known: boolean): Check[] {
  const out: Check[] = [];
  const add = (group: string, id: string, ok: boolean, title: string, fix: string, anchor: string, soft = false) =>
    out.push({ id, group, level: ok ? 'ok' : soft ? 'warn' : 'fail', title, fix: ok ? undefined : fix, anchor });

  add('Le modèle', 'manifest', !!manifest && problems.length === 0, known ? 'Fiche du modèle (connue de Jehre)' : 'Fiche du modèle (jehre.json)', problems.join(' ') || 'Ajoutez le fichier jehre.json à la racine du modèle.', 'fiche');
  if (!manifest) return out;
  const loaded = runs.filter((r) => r.ready);
  add('Le modèle', 'connect', runs.length > 0 && loaded.length === runs.length, 'Le script Jehre est sur chaque page',
    `Pages sans le script Jehre (ou qui refusent d’être affichées dans une autre page) : ${runs.filter((r) => !r.ready).map((r) => r.page.name).join(', ')}.`, 'brancher');
  const stores = Array.from(new Set(loaded.map((r) => r.store).filter(Boolean)));
  add('Le modèle', 'store', stores.length <= 1, 'Le même nom de boutique (data-store) sur chaque page', `Plusieurs noms trouvés : ${stores.join(', ')}. Mettez le même partout.`, 'brancher');
  const sizes = !!manifest.legacy?.sizes;
  const SIZES = 'Ce modèle fait choisir une taille avant d’ajouter : le test ne peut pas la choisir. À vérifier à la main.';
  add('Le modèle', 'cart', !!cart && cart.ok, 'Le panier ajoute un produit', sizes ? SIZES : cart?.why === 'button' ? 'Aucun bouton [data-jeere-add] actif dans une carte.' : 'Le bouton « Ajouter » n’a rien mis dans le panier.', 'panier', sizes);

  for (const r of runs) {
    const g = r.page.name, d = r.desk, m = r.phone;
    if (!r.ready || !d) continue;
    if (d.error) { add(g, `${g}-err`, false, 'La page a pu être lue', d.error, 'tester'); continue; }
    add(g, `${g}-title`, !!d.title?.trim(), 'Un titre de page (<title>)', 'Ajoutez un <title> à la page.', 'pages');
    add(g, `${g}-viewport`, !!d.viewport, 'Prête pour le téléphone (meta viewport)', 'Ajoutez <meta name="viewport" content="width=device-width, initial-scale=1">.', 'pages');
    add(g, `${g}-lang`, /^fr\b/i.test(d.lang ?? ''), 'En français (lang="fr")', 'Mettez <html lang="fr"> : les textes des boutiques sont en français.', 'pages', true);
    if (m) add(g, `${g}-overflow`, (m.overflow ?? 0) <= 2, 'Rien ne dépasse sur téléphone', `Sur un téléphone (${m.width} px), la page dépasse de ${m.overflow} px sur le côté.`, 'pages');
    add(g, `${g}-broken`, !(d.broken?.length), 'Toutes les images s’affichent', `Images introuvables : ${(d.broken ?? []).join(', ')}.`, 'pages');
    add(g, `${g}-heavy`, !(d.heavy?.length), 'Des images légères', `Images trop lourdes (plus de 450 Ko ou 2 600 px) : ${(d.heavy ?? []).length}. Réduisez-les (WebP, 1 600 px suffisent).`, 'pages', true);
    add(g, `${g}-fake`, !d.fake, 'Pas de coordonnées ni de texte d’exemple', `Trouvé : « ${d.fake} ». Écrivez un vrai texte neutre, sans faux numéro ni faux e-mail.`, 'interdits');
    add(g, `${g}-trackers`, !(d.trackers?.length), 'Aucun script de pistage', 'Retirez les scripts de mesure ou de publicité : la boutique ajoute les siens dans Jehre.', 'interdits');

    if (r.page.role === 'accueil') {
      const c = d.cards ?? 0, p = d.parts;
      add(g, 'home-cards', c > 0, 'Des cartes produits', 'Marquez au moins une carte produit avec data-jeere-product.', 'cartes');
      if (c > 0 && p) add(g, 'home-parts', p.name >= c && p.price >= c && p.photo >= c, 'Chaque carte a une photo, un nom et un prix', 'Dans chaque carte : [data-jeere-photo] sur l’image, [data-jeere-name] et [data-jeere-price].', 'cartes');
      if (c > 0 && p) add(g, 'home-link', p.link >= c, 'Chaque carte mène à sa page produit', 'Mettez un lien vers la page produit dans chaque carte (Jehre y ajoute le produit choisi).', 'cartes', true);
      // the models made before the kit carry the shop's name by their logo (the connector writes it there)
      add(g, 'home-name', (d.shopName ?? 0) > 0 || (!!manifest.legacy && (d.logo ?? 0) > 0), 'Le nom de la boutique est marqué', 'Ajoutez data-jeere-shop-name sur le nom dans l’en-tête : il devient celui de chaque boutique.', 'nom');
      out.push({ id: 'home-editable', group: g, level: 'ok', title: `${plural(d.texts ?? 0, 'texte modifiable', 'textes modifiables')}, ${plural(d.photos ?? 0, 'photo', 'photos')}, ${plural(d.sections ?? 0, 'section', 'sections')}`, anchor: 'automatique' });
    }
    if (r.page.role === 'catalogue') {
      add(g, 'cat-grid', (d.catalogs ?? 0) > 0, 'Une grille de catalogue (data-catalog)', 'Ajoutez data-catalog sur la grille qui contient les cartes du catalogue.', 'catalogue');
      if ((d.catalogs ?? 0) > 0) add(g, 'cat-all', (d.catalogShown ?? 0) >= TEST_COUNT, `Le catalogue montre les ${TEST_COUNT} produits`, `Il en montre ${d.catalogShown ?? 0} sur ${TEST_COUNT}. Les cartes doivent être les enfants directs de la grille [data-catalog].`, 'catalogue');
      add(g, 'cat-filters', (d.filters ?? 0) > 1, 'Des filtres par catégorie', 'Ajoutez des boutons [data-filter] (« tout » et une catégorie par bouton), et data-cat sur les cartes.', 'catalogue', true);
    }
    if (r.page.role === 'produit') {
      const want = testName(TEST_PRODUCT);
      add(g, 'prod-follow', (d.mainName ?? '') === want, 'La page suit le produit choisi', `La page devait montrer « ${want} » et montre « ${d.mainName || 'rien'} ». Mettez data-jeere-product et data-jeere-page sur le bloc principal.`, 'produit');
      add(g, 'prod-add', (d.cart?.add ?? 0) > 0, 'Un bouton « Ajouter au panier »', sizes ? SIZES : 'Ajoutez un bouton [data-jeere-add] dans le bloc du produit.', 'produit', sizes);
    }
    if (r.page.role === 'commande') {
      const k = d.checkout;
      add(g, 'ck-form', !!k, 'Un formulaire de commande', 'Ajoutez [data-checkout] et <form data-checkout-form> (voir le modèle de départ).', 'commande');
      if (k) {
        const need = ['name', 'phone', 'address'].filter((f) => !k.fields.includes(f));
        add(g, 'ck-fields', need.length === 0, 'Nom, téléphone et adresse', `Champs manquants : ${need.join(', ')} (attribut name).`, 'commande');
        add(g, 'ck-zones', k.communes, 'Une liste des zones de livraison', 'Ajoutez <select data-communes> : Jehre la remplit avec les zones de la boutique.', 'commande');
        add(g, 'ck-pay', k.pay.includes('cod') && k.pay.length >= 2, 'Les moyens de paiement', 'Ajoutez les choix [data-pay] (wave, orange, mtn, moov, cod, card), au moins le paiement à la livraison.', 'commande');
        add(g, 'ck-submit', k.submit, 'Un bouton pour confirmer', 'Ajoutez [data-checkout-submit] sur le bouton du formulaire.', 'commande');
        add(g, 'ck-script', k.script, 'Le script de commande Jehre', 'Ajoutez <script src="https://jehre.com/connect/jeere-commande.js" defer></script> après le script Jehre.', 'commande');
        add(g, 'ck-lines', (d.cart?.lines ?? 0) > 0, 'Le contenu du panier', 'Ajoutez [data-jeere-lines] avec son <template data-jeere-line>.', 'panier');
        add(g, 'ck-merci', k.merci, 'Un message de remerciement', 'Ajoutez un bloc [data-merci] caché : il s’affiche une fois la commande envoyée.', 'commande', true);
        add(g, 'ck-recap', k.recap, 'Le total à payer', 'Ajoutez [data-recap-total] (et [data-recap-fee] pour la livraison).', 'commande', true);
      }
    }
  }
  if (loaded.length) add('Le modèle', 'count', loaded.some((r) => (r.desk?.cart?.count ?? 0) > 0), 'Le nombre d’articles du panier est affiché', 'Ajoutez [data-jeere-count] dans l’en-tête (le lien vers le panier).', 'panier', true);
  return out;
}

export const verdict = (checks: Check[]) => ({ fail: checks.filter((c) => c.level === 'fail').length, warn: checks.filter((c) => c.level === 'warn').length, ok: checks.filter((c) => c.level === 'ok').length });
