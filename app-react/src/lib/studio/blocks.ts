/* Jehre Studio — what « Insérer » puts on the page: the elements, the media and the Jehre blocks, each a small tree of
   ordinary nodes (doc.ts), ready to be styled like anything else. `build` returns the nodes, the root first. */

import type { IconName } from '../../components/ui/icons';
import { insertNodes, makeNode, removeNodes, updateNode, type Collection, type EmbedKind, type FormField, type JehreKind, type NodeType, type SiteDoc, type SocialKind, type Style, type StudioNode, type WidgetKind } from './doc';
import { allCollections, BUILTIN, templateOf } from './cms';
import { activePromos, blockProducts, productsOf, reviewsOf, storeAddress, whatsappNumber, type StoreData } from './jehre';
import { makeField } from './widgets';
import { buildSection } from './sections';

export type InsertId = 'frame' | 'stack' | 'grid' | 'text' | 'image' | 'rect' | 'oval' | 'polygon' | 'star' | 'button' | 'divider' | 'icon' | 'video' | 'spacer' | 'cmslist' | EmbedKind | JehreKind | WidgetKind | SectionId;
export type InsertSection = 'Sections' | 'Éléments' | 'Interactifs' | 'Médias' | 'Jehre' | 'CMS';
export interface InsertItem { id: InsertId; label: string; icon: IconName; section: InsertSection; words: string }
/** « Insérer › Sections »: whole sections, ready to fill (sections.ts) */
export type SectionId = 'beforeAfter' | 'packs' | 'shortVideos' | 'heroCenter' | 'heroSplit' | 'heroImage' | 'featured' | 'prestations' | 'testimonials' | 'faq' | 'gallery' | 'contact' | 'newsletter' | 'footer' | 'promoBand' | 'about' | 'numbers';
export const SECTION_ITEMS: InsertItem[] = [
  { id: 'heroCenter', label: 'Héros centré', icon: 'frame', section: 'Sections', words: 'bannière accueil titre haut' },
  { id: 'heroSplit', label: 'Héros et photo', icon: 'image', section: 'Sections', words: 'bannière accueil titre image deux colonnes' },
  { id: 'heroImage', label: 'Héros plein écran', icon: 'expand', section: 'Sections', words: 'bannière accueil grande photo fond' },
  { id: 'featured', label: 'Produits en vedette', icon: 'store', section: 'Sections', words: 'boutique sélection nouveautés' },
  { id: 'prestations', label: 'Nos prestations', icon: 'layers', section: 'Sections', words: 'services réservation rendez-vous tarifs' },
  { id: 'testimonials', label: 'Témoignages', icon: 'quote', section: 'Sections', words: 'avis clientes' },
  { id: 'faq', label: 'FAQ', icon: 'help', section: 'Sections', words: 'questions fréquentes accordéon' },
  { id: 'gallery', label: 'Galerie', icon: 'gridCells', section: 'Sections', words: 'photos images grille' },
  { id: 'beforeAfter', label: 'Avant / après', icon: 'flipH', section: 'Sections', words: 'résultat transformation pose coiffure ongles comparaison' },
  { id: 'packs', label: 'Packs', icon: 'bag', section: 'Sections', words: 'lots bundles coffrets offres produits boutique' },
  { id: 'shortVideos', label: 'Vidéos courtes', icon: 'play', section: 'Sections', words: 'reels vidéo verticale' },
  { id: 'contact', label: 'Contact', icon: 'mail', section: 'Sections', words: 'formulaire carte whatsapp adresse' },
  { id: 'newsletter', label: 'Newsletter', icon: 'mail', section: 'Sections', words: 'inscription e-mail lettre' },
  { id: 'footer', label: 'Pied de page', icon: 'alignBottom', section: 'Sections', words: 'bas footer liens' },
  { id: 'promoBand', label: 'Bandeau promo', icon: 'tag', section: 'Sections', words: 'code promo réduction soldes' },
  { id: 'about', label: 'À propos', icon: 'user', section: 'Sections', words: 'histoire présentation' },
  { id: 'numbers', label: 'Chiffres', icon: 'chart', section: 'Sections', words: 'compteurs statistiques nombres' },
];
export const INSERT_ITEMS: InsertItem[] = [
  { id: 'frame', label: 'Cadre', icon: 'frame', section: 'Éléments', words: 'frame boite libre' },
  { id: 'stack', label: 'Stack', icon: 'stackRows', section: 'Éléments', words: 'pile colonne ligne flex' },
  { id: 'grid', label: 'Grille', icon: 'gridCells', section: 'Éléments', words: 'colonnes grid' },
  { id: 'text', label: 'Texte', icon: 'type', section: 'Éléments', words: 'titre paragraphe' },
  { id: 'image', label: 'Image', icon: 'image', section: 'Éléments', words: 'photo' },
  { id: 'rect', label: 'Rectangle', icon: 'square', section: 'Éléments', words: 'forme' },
  { id: 'oval', label: 'Ovale', icon: 'oval', section: 'Éléments', words: 'cercle rond forme vecteur' },
  { id: 'polygon', label: 'Polygone', icon: 'polygon', section: 'Éléments', words: 'hexagone triangle forme vecteur' },
  { id: 'star', label: 'Étoile', icon: 'star', section: 'Éléments', words: 'forme vecteur' },
  { id: 'button', label: 'Bouton', icon: 'cursor', section: 'Éléments', words: 'lien action' },
  { id: 'divider', label: 'Séparateur', icon: 'minus', section: 'Éléments', words: 'ligne trait' },
  { id: 'icon', label: 'Icône', icon: 'star', section: 'Éléments', words: 'pictogramme symbole' },
  { id: 'spacer', label: 'Espace', icon: 'distV', section: 'Éléments', words: 'vide marge blanc hauteur' },
  { id: 'form', label: 'Formulaire', icon: 'edit', section: 'Interactifs', words: 'contact champs message demande inscription' },
  { id: 'tabs', label: 'Onglets', icon: 'pages', section: 'Interactifs', words: 'tabs volets' },
  { id: 'accordion', label: 'Accordéon', icon: 'menu', section: 'Interactifs', words: 'faq questions dérouler' },
  { id: 'carousel', label: 'Carrousel', icon: 'image', section: 'Interactifs', words: 'diaporama slider défilant photos galerie' },
  { id: 'counter', label: 'Compteur', icon: 'chart', section: 'Interactifs', words: 'chiffre nombre statistique' },
  { id: 'links', label: 'Réseaux sociaux', icon: 'globe', section: 'Interactifs', words: 'instagram tiktok whatsapp facebook snapchat youtube x liens' },
  { id: 'langs', label: 'Langue', icon: 'text', section: 'Interactifs', words: 'langues traduction anglais english wolof sélecteur' },
  { id: 'image', label: 'Image', icon: 'image', section: 'Médias', words: 'photo' },
  { id: 'video', label: 'Vidéo', icon: 'desktop', section: 'Médias', words: 'mp4 film' },
  { id: 'youtube', label: 'YouTube', icon: 'desktop', section: 'Médias', words: 'vidéo' },
  { id: 'vimeo', label: 'Vimeo', icon: 'desktop', section: 'Médias', words: 'vidéo' },
  { id: 'maps', label: 'Google Maps', icon: 'pin', section: 'Médias', words: 'carte plan adresse' },
  { id: 'instagram', label: 'Instagram', icon: 'image', section: 'Médias', words: 'publication réseau' },
  { id: 'tiktok', label: 'TikTok', icon: 'phone', section: 'Médias', words: 'vidéo réseau' },
  { id: 'spotify', label: 'Spotify', icon: 'globe', section: 'Médias', words: 'musique podcast son' },
  { id: 'calendly', label: 'Calendly', icon: 'check', section: 'Médias', words: 'agenda rendez-vous réserver' },
  { id: 'iframe', label: 'Intégration', icon: 'external', section: 'Médias', words: 'iframe page google forms tally typeform canva' },
  { id: 'products', label: 'Grille de produits', icon: 'store', section: 'Jehre', words: 'boutique catalogue articles' },
  { id: 'product', label: 'Produit', icon: 'tag', section: 'Jehre', words: 'article fiche' },
  { id: 'cart', label: 'Panier', icon: 'bag', section: 'Jehre', words: 'commande achat' },
  { id: 'booking', label: 'Réservation', icon: 'check', section: 'Jehre', words: 'rendez-vous réserver agenda' },
  { id: 'appointment', label: 'Mon rendez-vous', icon: 'user', section: 'Jehre', words: 'réservation déplacer annuler' },
  { id: 'services', label: 'Prestations', icon: 'layers', section: 'Jehre', words: 'services carte tarifs' },
  { id: 'hours', label: 'Horaires et adresse', icon: 'pin', section: 'Jehre', words: 'ouverture adresse lieu' },
  { id: 'promo', label: 'Code promo', icon: 'discount', section: 'Jehre', words: 'réduction remise soldes' },
  { id: 'reviews', label: 'Avis', icon: 'users', section: 'Jehre', words: 'témoignages clientes' },
  { id: 'social', label: 'Réseaux de la boutique', icon: 'globe', section: 'Jehre', words: 'réseaux sociaux instagram tiktok facebook' },
  { id: 'whatsapp', label: 'Bouton WhatsApp', icon: 'call', section: 'Jehre', words: 'message contact téléphone' },
  { id: 'cmslist', label: 'Liste CMS', icon: 'layers', section: 'CMS', words: 'collection blog articles liste éléments grille carrousel' },
  ...SECTION_ITEMS,
];
/** The tools of the tool bar are the first six elements: they keep their own way (click, or draw a box). */
export const TOOL_TYPES: NodeType[] = ['frame', 'stack', 'grid', 'text', 'image', 'rect'];

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export function searchItems(q: string): InsertItem[] {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return INSERT_ITEMS;
  return INSERT_ITEMS.filter((it) => { const hay = norm(`${it.label} ${it.words} ${it.section}`); return words.every((w) => hay.includes(w)); });
}

/* ------------------------------------------------------------------ building */
class Tree {
  out: StudioNode[] = [];
  taken: Record<string, unknown>;
  constructor(taken: Record<string, unknown>) { this.taken = taken; }
  add(type: NodeType, over: Partial<StudioNode> = {}, style: Style = {}, parent?: StudioNode): StudioNode {
    const n = makeNode(type, { ...this.taken, ...Object.fromEntries(this.out.map((x) => [x.id, 1])) }, over);
    n.style = { ...n.style, base: { ...n.style.base, ...style } };
    this.out.push(n);
    if (parent) parent.children = [...(parent.children ?? []), n.id];
    return n;
  }
}
const button = (t: Tree, label: string, style: Style = {}, parent?: StudioNode, over: Partial<StudioNode> = {}): StudioNode => {
  const b = t.add('stack', { name: 'Bouton', ...over }, { direction: 'row', distribute: 'center', align: 'center', gap: 8, padT: 12, padB: 12, padL: 22, padR: 22, radius: 10, fill: '#111111', color: '#FFFFFF', widthMode: 'fit', ...style }, parent);
  t.add('text', { name: 'Libellé', text: label }, { size: 15, weight: 500 }, b);
  return b;
};
const EMBED_SIZE: Record<EmbedKind, Style> = {
  youtube: { width: 560, height: 315 }, vimeo: { width: 560, height: 315 }, maps: { width: 560, height: 360 },
  instagram: { width: 400, height: 560 }, tiktok: { width: 325, height: 580 }, spotify: { width: 400, height: 152 },
  calendly: { widthMode: 'fill', height: 700 }, iframe: { widthMode: 'fill', height: 480 },
};

/** A product card: its photo, name, price and « Ajouter » (the parts the connector fills). */
function productCard(t: Tree, parent: StudioNode | undefined, over: Partial<StudioNode> = {}, style: Style = {}): StudioNode {
  const card = t.add('stack', { name: 'Carte produit', role: 'card', ...over }, { gap: 10, align: 'stretch', padT: 0, padR: 0, padB: 0, padL: 0, ...style }, parent);
  t.add('image', { name: 'Photo', role: 'photo', alt: '' }, { widthMode: 'fill', heightMode: 'fit', aspect: 0.8, radius: 12, fit: 'cover', fill: '#EFEFEC' }, card);
  t.add('text', { name: 'Nom', role: 'name', text: 'Nom du produit' }, { size: 15, weight: 500, line: 1.35 }, card);
  t.add('text', { name: 'Prix', role: 'price', text: '7 000 FCFA' }, { size: 14, color: '#5E5E5E' }, card);
  button(t, 'Ajouter', { widthMode: 'fill', padT: 10, padB: 10, padL: 16, padR: 16, radius: 999 }, card, { name: 'Ajouter', role: 'add' });
  return card;
}

/* ------------------------------------------------------------------ the interactive blocks (widgets.ts) */
/** a form: its fields (`fields`), its button, what it says once sent; it is kept as entries (« Entrées ») */
export function formBlock(t: Tree, parent?: StudioNode, o: { name?: string; fields?: FormField[]; submit?: string; wa?: boolean; style?: Style } = {}): StudioNode {
  const fields = o.fields ?? (() => { const l: FormField[] = []; l.push(makeField('text', l, { required: true })); l.push(makeField('email', l, { required: true })); l.push(makeField('tel', l)); l.push(makeField('textarea', l, { required: true })); return l; })();
  const f = t.add('stack', { name: 'Formulaire', widget: { kind: 'form', name: o.name ?? 'Contact', fields, success: 'Merci ! Votre message est bien arrivé.', error: 'Envoi impossible. Réessayez.', mail: true, wa: !!o.wa, waText: 'Bonjour !' } },
    { gap: 18, align: 'stretch', widthMode: 'fill', maxW: 560, padT: 0, padR: 0, padB: 0, padL: 0, ...o.style }, parent);
  t.add('stack', { name: 'Champs', part: 'fields' }, { gap: 14, align: 'stretch', widthMode: 'fill', padT: 0, padR: 0, padB: 0, padL: 0 }, f);
  button(t, o.submit ?? 'Envoyer', { radius: 999, padT: 14, padB: 14, padL: 28, padR: 28 }, f, { name: 'Bouton', part: 'submit' });
  return f;
}
export function tabsBlock(t: Tree, parent?: StudioNode, items: [string, string][] = [['Onglet 1', 'Le contenu du premier onglet.'], ['Onglet 2', 'Le contenu du deuxième onglet.'], ['Onglet 3', 'Le contenu du troisième onglet.']]): StudioNode {
  const r = t.add('stack', { name: 'Onglets', widget: { kind: 'tabs', open: 0 } }, { gap: 24, align: 'stretch', widthMode: 'fill', padT: 0, padR: 0, padB: 0, padL: 0 }, parent);
  const bar = t.add('stack', { name: 'Libellés', part: 'tabs' }, { direction: 'row', gap: 8, wrap: true, widthMode: 'fill', padT: 0, padR: 0, padB: 0, padL: 0 }, r);
  const panels = t.add('stack', { name: 'Panneaux', part: 'panels' }, { widthMode: 'fill', align: 'stretch', padT: 0, padR: 0, padB: 0, padL: 0 }, r);
  items.forEach(([label, body], i) => {
    t.add('text', { name: `Onglet ${i + 1}`, part: 'tab', text: label }, { size: 15, weight: 500, padT: 9, padB: 9, padL: 18, padR: 18, radius: 999 }, bar);
    const p = t.add('stack', { name: `Panneau ${i + 1}`, part: 'panel' }, { gap: 12, widthMode: 'fill', padT: 0, padR: 0, padB: 0, padL: 0 }, panels);
    t.add('text', { name: 'Texte', text: body }, { size: 16, line: 1.6, color: '#3D3D3D', widthMode: 'fill', maxW: 680 }, p);
  });
  return r;
}
export const FAQ: [string, string][] = [
  ['Comment passer commande ?', 'Choisissez vos articles, ajoutez-les au panier, puis payez en quelques secondes.'],
  ['Quels sont les délais de livraison ?', 'Indiquez ici vos délais et les villes livrées.'],
  ['Quels moyens de paiement acceptez-vous ?', 'Indiquez ici les moyens de paiement acceptés.'],
  ['Puis-je échanger un article ?', 'Expliquez ici vos conditions d’échange.'],
];
export const FAQ_SERVICES: [string, string][] = [
  ['Comment réserver ?', 'Choisissez la prestation, puis le jour et l’heure. Vous recevez la confirmation tout de suite.'],
  ['Faut-il payer un acompte ?', 'Indiquez ici si un acompte est demandé, et son montant.'],
  ['Puis-je annuler ou décaler mon rendez-vous ?', 'Expliquez ici jusqu’à quand on peut annuler ou décaler.'],
  ['Où se passe la prestation ?', 'Indiquez ici votre adresse, ou si vous vous déplacez à domicile.'],
];
export function accordionBlock(t: Tree, parent?: StudioNode, items: [string, string][] = FAQ): StudioNode {
  const r = t.add('stack', { name: 'Accordéon', widget: { kind: 'accordion', open: 0, single: true } }, { gap: 0, align: 'stretch', widthMode: 'fill', maxW: 760, padT: 0, padR: 0, padB: 0, padL: 0 }, parent);
  items.forEach(([q, a], i) => {
    const it = t.add('stack', { name: `Question ${i + 1}`, part: 'item' }, { gap: 10, align: 'stretch', widthMode: 'fill', padT: 20, padB: 20, padL: 0, padR: 0, stroke: { color: '#E3E3E3', sides: [0, 0, 1, 0] } }, r);
    t.add('text', { name: 'Question', part: 'question', text: q }, { size: 17, weight: 500, widthMode: 'fill' }, it);
    const ans = t.add('stack', { name: 'Réponse', part: 'answer' }, { widthMode: 'fill', padT: 0, padR: 0, padB: 0, padL: 0 }, it);
    t.add('text', { name: 'Réponse', text: a }, { size: 15, line: 1.6, color: '#5E5E5E', widthMode: 'fill' }, ans);
  });
  return r;
}
const iconButton = (t: Tree, parent: StudioNode, part: 'prev' | 'next'): StudioNode => {
  const b = t.add('stack', { name: part === 'prev' ? 'Précédent' : 'Suivant', part }, { direction: 'row', distribute: 'center', align: 'center', widthMode: 'fixed', width: 44, heightMode: 'fixed', height: 44, padT: 0, padR: 0, padB: 0, padL: 0, radius: 999, stroke: { width: 1, color: '#D9D9D9' } }, parent);
  t.add('icon', { icon: part === 'prev' ? 'back' : 'arrowRight' }, { width: 18, height: 18, color: undefined }, b);
  return b;
};
export function carouselBlock(t: Tree, parent: StudioNode | undefined, data: StoreData | null, o: { perView?: number; captions?: boolean; aspect?: number } = {}): StudioNode {
  const prods = productsOf(data?.fiche ?? null).filter((p) => p.image);
  const r = t.add('stack', { name: 'Carrousel', widget: { kind: 'carousel', auto: 0, perView: o.perView ?? 1, open: 0 } }, { gap: 16, align: 'stretch', widthMode: 'fill', padT: 0, padR: 0, padB: 0, padL: 0 }, parent);
  const track = t.add('stack', { name: 'Diapositives', part: 'track' }, { direction: 'row', gap: 16, align: 'stretch', widthMode: 'fill', padT: 0, padR: 0, padB: 0, padL: 0 }, r);
  const n = Math.max(3, Math.min(6, prods.length || 3));
  for (let i = 0; i < n; i++) {
    const p = prods[i % Math.max(1, prods.length)];
    const sl = t.add('stack', { name: `Diapositive ${i + 1}`, part: 'slide' }, { gap: 10, align: 'stretch', padT: 0, padR: 0, padB: 0, padL: 0 }, track);
    t.add('image', { name: 'Photo', src: p?.image ?? '', alt: p?.name ?? '' }, { widthMode: 'fill', heightMode: 'fit', aspect: o.aspect ?? (o.perView && o.perView > 1 ? 0.8 : 1.7778), radius: 16, fit: 'cover', fill: '#EFEFEC' }, sl);
    if (o.captions !== false) t.add('text', { name: 'Légende', text: p?.name ?? `Légende ${i + 1}` }, { size: 15, weight: 500 }, sl);
  }
  const bar = t.add('stack', { name: 'Commandes', }, { direction: 'row', distribute: 'between', align: 'center', widthMode: 'fill', padT: 0, padR: 0, padB: 0, padL: 0 }, r);
  iconButton(t, bar, 'prev');
  t.add('stack', { name: 'Points', part: 'dots' }, { direction: 'row', align: 'center', gap: 2, widthMode: 'fit', padT: 0, padR: 0, padB: 0, padL: 0 }, bar);
  iconButton(t, bar, 'next');
  return r;
}
export function counterBlock(t: Tree, parent?: StudioNode, o: { to?: number; suffix?: string; prefix?: string } = {}, style: Style = {}): StudioNode {
  return t.add('text', { name: 'Compteur', text: '', widget: { kind: 'counter', from: 0, to: o.to ?? 100, suffix: o.suffix ?? '+', prefix: o.prefix, dur: 1600 } }, { size: 48, weight: 600, line: 1.1, letter: -1, ...style }, parent);
}
/** her networks: those of her store first (Paramètres › Boutique, her WhatsApp), else three to fill in */
export function storeLinks(data: StoreData | null): { kind: SocialKind; url: string }[] {
  const st = (data?.fiche?.store ?? {}) as Record<string, unknown>;
  const soc = (st.social && typeof st.social === 'object' ? st.social : {}) as Record<string, unknown>;
  const out: { kind: SocialKind; url: string }[] = [];
  for (const k of ['instagram', 'tiktok', 'facebook'] as const) if (typeof soc[k] === 'string' && soc[k]) out.push({ kind: k, url: soc[k] as string });
  const wa = whatsappNumber(data?.fiche ?? null);
  if (wa.length >= 8) out.push({ kind: 'whatsapp', url: wa });
  return out.length ? out : [{ kind: 'instagram', url: '' }, { kind: 'tiktok', url: '' }, { kind: 'whatsapp', url: '' }];
}
export function linksBlock(t: Tree, parent: StudioNode | undefined, data: StoreData | null): StudioNode {
  return t.add('stack', { name: 'Réseaux sociaux', widget: { kind: 'links', links: storeLinks(data) } }, { direction: 'row', gap: 10, align: 'center', widthMode: 'fit', padT: 0, padR: 0, padB: 0, padL: 0 }, parent);
}
export { Tree, button, productCard };

/* ------------------------------------------------------------------ pages made ready (« Pages › + ») */
const section = (t: Tree, page: StudioNode, name: string, style: Style = {}): StudioNode => {
  const s = t.add('stack', { name, tag: 'section' }, { gap: 24, padT: 64, padB: 96, padL: 40, padR: 40, align: 'stretch', ...style }, page);
  s.style.phone = { padL: 20, padR: 20, padT: 32, padB: 64 };
  return s;
};
/** « Page produit »: her product's page, designed once with the parts the connector fills (photos, name, price,
 *  description, one less / one more, add to the cart). Its page node first. */
export function productPageNodes(taken: Record<string, unknown>): StudioNode[] {
  const t = new Tree(taken);
  const page = t.add('page', { name: 'Page produit' });
  const sec = section(t, page, 'Produit');
  const card = t.add('stack', { name: 'Fiche produit', role: 'card', block: { kind: 'product', current: true } }, { direction: 'row', align: 'start', gap: 56, padT: 0, padR: 0, padB: 0, padL: 0 }, sec);
  card.style.tablet = { gap: 32 };
  card.style.phone = { direction: 'column', align: 'stretch', gap: 20 };
  const media = t.add('stack', { name: 'Photos' }, { gap: 12, widthMode: 'fixed', width: 520, padT: 0, padR: 0, padB: 0, padL: 0, align: 'stretch' }, card);
  media.style.tablet = { width: 380 };
  media.style.phone = { widthMode: 'fill' };
  const big = t.add('stack', { name: 'Photo principale' }, { widthMode: 'fill', padT: 0, padR: 0, padB: 0, padL: 0 }, media);
  t.add('image', { name: 'Photo', role: 'photo', alt: '' }, { widthMode: 'fill', heightMode: 'fit', aspect: 0.8, radius: 16, fit: 'cover', fill: '#EFEFEC' }, big);
  t.add('stack', { name: 'Galerie', role: 'gallery' }, { direction: 'row', gap: 8, wrap: true, padT: 0, padR: 0, padB: 0, padL: 0 }, media);
  const info = t.add('stack', { name: 'Infos' }, { gap: 16, widthMode: 'fill', padT: 8, padR: 0, padB: 0, padL: 0 }, card);
  info.style.phone = { padT: 0 };
  t.add('text', { name: 'Nom', role: 'name', text: 'Nom du produit', tag: 'h1' }, { size: 36, weight: 600, line: 1.15, letter: -0.5 }, info);
  t.add('text', { name: 'Prix', role: 'price', text: '7 000 FCFA' }, { size: 20, weight: 500 }, info);
  t.add('text', { name: 'Description', role: 'desc', text: 'La description du produit.' }, { size: 15, line: 1.6, color: '#5E5E5E', widthMode: 'fill', maxW: 520 }, info);
  const qty = t.add('stack', { name: 'Quantité' }, { direction: 'row', align: 'center', gap: 10, widthMode: 'fit', padT: 8, padR: 0, padB: 0, padL: 0 }, info);
  const step = (role: 'dec' | 'inc', label: string) => {
    const b = t.add('stack', { name: role === 'dec' ? 'Un de moins' : 'Un de plus', role }, { direction: 'row', distribute: 'center', align: 'center', widthMode: 'fixed', width: 40, heightMode: 'fixed', height: 40, padT: 0, padR: 0, padB: 0, padL: 0, radius: 999, borderWidth: 1, borderColor: '#D9D9D9' }, qty);
    t.add('text', { name: 'Signe', text: label }, { size: 18, weight: 500, line: 1 }, b);
  };
  step('dec', '−');
  t.add('text', { name: 'Au panier', role: 'count', text: '0' }, { size: 15, weight: 600, widthMode: 'fixed', width: 28, textAlign: 'center' }, qty);
  step('inc', '+');
  button(t, 'Ajouter au panier', { padL: 28, padR: 28, padT: 15, padB: 15, radius: 999, widthMode: 'fill', maxW: 360 }, info, { name: 'Ajouter', role: 'add' });
  return t.out;
}
/** « Page réservation »: a booking page (the booking script draws the steps; it has no page per service). */
export function bookingPageNodes(taken: Record<string, unknown>, data: StoreData | null): StudioNode[] {
  const t = new Tree(taken);
  const page = t.add('page', { name: 'Réservation' });
  const sec = section(t, page, 'Réservation', { align: 'start' });
  t.add('text', { name: 'Titre', text: 'Réserver', tag: 'h1' }, { size: 44, weight: 600, line: 1.15, letter: -0.5 }, sec);
  t.add('text', { name: 'Sous-titre', text: 'Choisissez une prestation, puis un moment.' }, { size: 16, color: '#5E5E5E' }, sec);
  for (const id of ['booking', 'hours'] as const) {
    const made = build(id, { ...taken, ...Object.fromEntries(t.out.map((x) => [x.id, 1])) }, data);
    made[0]!.style.base = { ...made[0]!.style.base, widthMode: 'fill', padL: 0, padR: 0 };
    sec.children = [...(sec.children ?? []), made[0]!.id];
    t.out.push(...made);
  }
  return t.out;
}

/** The nodes of an insertion, its root first. `data`: her store (to start a block with her own things). */
export function build(id: InsertId, taken: Record<string, unknown>, data: StoreData | null = null, doc?: SiteDoc): StudioNode[] {
  const t = new Tree(taken);
  const f = data?.fiche ?? null;
  switch (id) {
    case 'cmslist': {
      // her first collection (else her products)
      const c = doc ? allCollections(doc, data).find((x) => !x.builtin) ?? allCollections(doc, data)[0] : undefined;
      return cmsListNodes(taken, c, !!(c && doc && hasItemPage(doc, c.id)));
    }
    case 'frame': case 'stack': case 'grid': case 'text': case 'image': case 'rect': t.add(id); break;
    case 'oval': t.add('vector', { vector: { kind: 'oval' } }); break;
    case 'polygon': t.add('vector', { vector: { kind: 'polygon', sides: 6 } }); break;
    case 'star': t.add('vector', { vector: { kind: 'star', points: 5, depth: 45 } }); break;
    case 'button': button(t, 'Bouton', {}, undefined, { href: '#' }); break;
    case 'divider': t.add('rect', { name: 'Séparateur' }, { widthMode: 'fill', heightMode: 'fixed', height: 1, width: undefined, fill: '#E3E3E3' }); break;
    case 'icon': t.add('icon', { icon: 'star' }); break;
    case 'video': t.add('video', { src: '', video: { controls: true } }); break;
    case 'spacer': t.add('rect', { name: 'Espace' }, { widthMode: 'fill', width: undefined, heightMode: 'fixed', height: 64, fill: undefined }); break;
    case 'form': { const f = formBlock(t); if (doc?.forms) f.widget = { ...f.widget!, mail: !!doc.forms.mail, wa: !!doc.forms.wa }; break; }
    case 'tabs': tabsBlock(t); break;
    case 'accordion': accordionBlock(t); break;
    case 'carousel': carouselBlock(t, undefined, data); break;
    case 'counter': counterBlock(t); break;
    case 'links': { const l = linksBlock(t, undefined, data); if (doc?.social?.length) l.widget = { kind: 'links', links: [] }; break; }
    case 'langs': t.add('stack', { name: 'Langue', widget: { kind: 'langs' } }, { direction: 'row', gap: 16, align: 'center', widthMode: 'fit', padT: 0, padR: 0, padB: 0, padL: 0, size: 14 }); break;
    case 'youtube': case 'vimeo': case 'maps': case 'instagram': case 'tiktok': case 'spotify': case 'calendly': case 'iframe':
      t.add('embed', { name: INSERT_ITEMS.find((x) => x.id === id)!.label, embed: { kind: id, url: '' } }, { widthMode: 'fixed', heightMode: 'fixed', ...EMBED_SIZE[id] }); break;
    case 'products': {
      const g = t.add('grid', { name: 'Grille de produits', block: { kind: 'products', source: 'all' } }, { columns: 4, gap: 24, align: 'start', padT: 0, padR: 0, padB: 0, padL: 0 });
      g.style.tablet = { columns: 3 }; g.style.phone = { columns: 2, gap: 14 };
      productCard(t, g);
      break;
    }
    case 'product': {
      const first = blockProducts({ kind: 'products' }, f)[0];
      const root = t.add('stack', { name: 'Produit', role: 'card', block: { kind: 'product', product: first?.id ?? '' } }, { direction: 'row', align: 'center', gap: 48 });
      root.style.phone = { direction: 'column', align: 'stretch', gap: 20 };
      const ph = t.add('image', { name: 'Photo', role: 'photo', alt: '' }, { widthMode: 'fixed', width: 440, heightMode: 'fit', aspect: 0.8, radius: 16, fit: 'cover', fill: '#EFEFEC' }, root);
      ph.style.phone = { widthMode: 'fill' };
      const info = t.add('stack', { name: 'Infos' }, { gap: 14, padT: 0, padR: 0, padB: 0, padL: 0 }, root);
      t.add('text', { name: 'Nom', role: 'name', text: 'Nom du produit', tag: 'h2' }, { size: 32, weight: 600, line: 1.2 }, info);
      t.add('text', { name: 'Prix', role: 'price', text: '7 000 FCFA' }, { size: 18, weight: 500 }, info);
      t.add('text', { name: 'Description', role: 'desc', text: 'La description du produit.' }, { size: 15, color: '#5E5E5E', widthMode: 'fill', maxW: 460 }, info);
      button(t, 'Ajouter au panier', { padL: 28, padR: 28, padT: 14, padB: 14, radius: 999 }, info, { name: 'Ajouter', role: 'add' });
      break;
    }
    case 'cart': {
      const c = t.add('stack', { name: 'Panier', block: { kind: 'cart' } }, { direction: 'row', align: 'center', gap: 8, padT: 9, padB: 9, padL: 16, padR: 16, radius: 999, borderWidth: 1, borderColor: '#111111', widthMode: 'fit' });
      t.add('icon', { icon: 'bag' }, { width: 18, height: 18, color: undefined }, c);
      t.add('text', { name: 'Libellé', text: 'Panier' }, { size: 14, weight: 500 }, c);
      t.add('text', { name: 'Nombre', role: 'count', text: '0' }, { size: 13, weight: 600 }, c);
      break;
    }
    case 'booking': case 'appointment': case 'services': {
      const words = { booking: 'La réservation s’affiche ici.', appointment: 'Le rendez-vous de votre cliente s’affiche ici (lien reçu par e-mail).', services: 'Vos prestations s’affichent ici.' }[id];
      const b = t.add('stack', { name: INSERT_ITEMS.find((x) => x.id === id)!.label, block: { kind: id } }, { gap: 12 });
      t.add('text', { name: 'En attendant', text: words }, { size: 15, color: '#5E5E5E' }, b);
      break;
    }
    case 'hours': {
      const b = t.add('stack', { name: 'Horaires et adresse', block: { kind: 'hours' } }, { gap: 10 });
      t.add('text', { name: 'Titre', text: 'Horaires', tag: 'h3' }, { size: 20, weight: 600 }, b);
      const h = t.add('stack', { name: 'Horaires', role: 'hours' }, { gap: 4, padT: 0, padR: 0, padB: 0, padL: 0 }, b);
      t.add('text', { name: 'Horaires', text: 'Du lundi au samedi, de 9 h à 18 h' }, { size: 15 }, h);
      t.add('text', { name: 'Titre', text: 'Adresse', tag: 'h3' }, { size: 20, weight: 600 }, b);
      t.add('text', { name: 'Adresse', role: 'address', text: storeAddress(f) || 'Votre adresse' }, { size: 15 }, b);
      break;
    }
    case 'promo': {
      const code = activePromos(data?.promos ?? [])[0]?.code;
      const b = t.add('stack', { name: 'Code promo', block: { kind: 'promo', ...(code ? { promo: code } : {}) } }, { direction: 'row', distribute: 'center', align: 'center', padT: 14, padB: 14, fill: '#111111', color: '#FFFFFF' });
      t.add('text', { name: 'Texte', role: 'promo', text: '{remise} avec le code {code}' }, { size: 15, weight: 500, textAlign: 'center' }, b);
      break;
    }
    case 'reviews': {
      const mine = reviewsOf(f);
      const list = (mine.length ? mine : [{ name: 'Prénom', text: 'Un avis de cliente, en quelques mots.' }, { name: 'Prénom', text: 'Un deuxième avis.' }, { name: 'Prénom', text: 'Un troisième avis.' }]).slice(0, 3);
      const b = t.add('stack', { name: 'Avis', block: { kind: 'reviews' } }, { gap: 24, align: 'stretch' });
      t.add('text', { name: 'Titre', text: 'Elles en parlent', tag: 'h2' }, { size: 32, weight: 600, line: 1.2 }, b);
      const g = t.add('grid', { name: 'Avis' }, { columns: Math.max(1, list.length), padT: 0, padR: 0, padB: 0, padL: 0 }, b);
      g.style.phone = { columns: 1 };
      list.forEach((r) => {
        const c = t.add('stack', { name: 'Avis' }, { gap: 12, radius: 16, fill: '#F5F5F3' }, g);
        t.add('text', { name: 'Avis', text: `« ${r.text} »` }, { size: 15, line: 1.55, widthMode: 'fill' }, c);
        t.add('text', { name: 'Prénom', text: r.name || 'Cliente' }, { size: 13, weight: 600, color: '#5E5E5E' }, c);
      });
      break;
    }
    case 'social': t.add('stack', { name: 'Réseaux sociaux', block: { kind: 'social' } }, { direction: 'row', gap: 10, widthMode: 'fit', padT: 0, padR: 0, padB: 0, padL: 0 }); break;
    case 'whatsapp': {
      const b = button(t, 'Écrire sur WhatsApp', { fill: '#1F9D62', radius: 999 }, undefined, { name: 'Bouton WhatsApp', block: { kind: 'whatsapp', message: 'Bonjour !' } });
      const icon = t.add('icon', { icon: 'call' }, { width: 18, height: 18, color: undefined });
      b.children = [icon.id, ...(b.children ?? [])];
      break;
    }
    default: if (SECTION_ITEMS.some((x) => x.id === id)) return buildSection(id as SectionId, taken, data);
  }
  return t.out;
}

/* ------------------------------------------------------------------ the CMS (cms.ts) */
/** does an item of this collection have a page (her « Page de collection », her product page)? */
export const hasItemPage = (doc: SiteDoc, collId: string): boolean => (collId === BUILTIN.produits ? doc.pages.some((p) => p.kind === 'product') : !!templateOf(doc, collId));
/** the card of a « Liste CMS », made from its collection: its picture, its title, a line under it; the whole card
 *  leads to the item's page when it has one */
function cmsCard(t: Tree, parent: StudioNode, c: Collection, linked: boolean): StudioNode {
  const img = c.fields.find((x) => x.kind === 'image') ?? c.fields.find((x) => x.kind === 'gallery');
  const sub = c.fields.find((x) => x.id !== 'title' && (x.kind === 'number' || x.kind === 'text' || x.kind === 'date' || x.kind === 'choice'));
  const card = t.add('stack', { name: 'Carte', cmsRole: 'item', ...(linked ? { bind: { href: '@page' } } : {}) }, { gap: 10, align: 'stretch', padT: 0, padR: 0, padB: 0, padL: 0 }, parent);
  if (img) t.add('image', { name: img.name, alt: '', bind: { src: img.id } }, { widthMode: 'fill', heightMode: 'fit', aspect: c.id === BUILTIN.produits ? 0.8 : 1.3333, radius: 12, fit: 'cover', fill: '#EFEFEC' }, card);
  t.add('text', { name: 'Titre', text: 'Titre', tag: 'h3', bind: { text: 'title' } }, { size: 17, weight: 600, line: 1.3 }, card);
  if (sub) t.add('text', { name: sub.name, text: sub.name, bind: { text: sub.id } }, { size: 14, color: '#5E5E5E', line: 1.5 }, card);
  return card;
}
/** « Liste CMS »: a grid of cards (one per item), its empty state, its « Voir plus » (off until she turns it on) */
export function cmsListNodes(taken: Record<string, unknown>, c: Collection | undefined, linked: boolean): StudioNode[] {
  const t = new Tree(taken);
  const g = t.add('grid', { name: `Liste ${c?.name ?? 'CMS'}`, cmsList: { coll: c?.id ?? '', layout: 'grid' } }, { columns: 3, gap: 24, align: 'start', padT: 0, padR: 0, padB: 0, padL: 0 });
  g.style.tablet = { columns: 2 }; g.style.phone = { columns: 1, gap: 16 };
  if (c) cmsCard(t, g, c, linked);
  else t.add('stack', { name: 'Carte', cmsRole: 'item' }, { gap: 10, padT: 0, padR: 0, padB: 0, padL: 0 }, g);
  t.add('text', { name: 'Vide', cmsRole: 'empty', text: 'Rien pour l’instant.' }, { size: 15, color: '#8A8A8A' }, g);
  button(t, 'Voir plus', { radius: 999, padT: 12, padB: 12, padL: 24, padR: 24, fill: undefined, color: '#111111', borderWidth: 1, borderColor: '#111111' }, g, { name: 'Voir plus', cmsRole: 'more' });
  return t.out;
}
/** another collection for a list: a new card from its fields (its look, sort and filters start again) */
export function setListCollection(doc: SiteDoc, listId: string, c: Collection): SiteDoc {
  const l = doc.nodes[listId]; if (!l?.cmsList) return doc;
  let d = updateNode(doc, listId, { cmsList: { ...l.cmsList, coll: c.id, sort: undefined, filters: undefined }, name: `Liste ${c.name}` });
  d = removeNodes(d, (l.children ?? []).filter((x) => doc.nodes[x]?.cmsRole === 'item'));
  const t = new Tree(d.nodes);
  cmsCard(t, { ...d.nodes[listId]!, children: [] }, c, hasItemPage(d, c.id));
  return insertNodes(d, listId, t.out, 0);
}
/** « Page de collection »: the item's title, picture and content (bound to its fields), then the items before and
 *  after it. Its page node first. */
export function cmsPageNodes(taken: Record<string, unknown>, c: Collection): StudioNode[] {
  const t = new Tree(taken);
  const page = t.add('page', { name: `Page ${c.name}` });
  const sec = section(t, page, c.name, { gap: 28, padT: 96, align: 'center' });
  const col = t.add('stack', { name: 'Article', tag: 'article' }, { gap: 24, widthMode: 'fill', maxW: 760, align: 'stretch', padT: 0, padR: 0, padB: 0, padL: 0 }, sec);
  t.add('text', { name: 'Titre', text: 'Titre', tag: 'h1', bind: { text: 'title' } }, { size: 44, weight: 600, line: 1.15, letter: -0.5 }, col);
  const sub = c.fields.find((x) => x.id !== 'title' && (x.kind === 'text' || x.kind === 'date' || x.kind === 'number'));
  if (sub) t.add('text', { name: sub.name, text: sub.name, bind: { text: sub.id } }, { size: 18, line: 1.5, color: '#5E5E5E' }, col);
  const img = c.fields.find((x) => x.kind === 'image') ?? c.fields.find((x) => x.kind === 'gallery');
  if (img) t.add('image', { name: img.name, alt: '', bind: { src: img.id } }, { widthMode: 'fill', heightMode: 'fit', aspect: 1.7778, radius: 16, fit: 'cover', fill: '#EFEFEC' }, col);
  const body = c.fields.find((x) => x.kind === 'rich') ?? c.fields.find((x) => x.kind === 'text' && x.id !== 'title' && x.id !== sub?.id);
  if (body) t.add('text', { name: body.name, text: body.name, bind: { text: body.id } }, { size: 17, line: 1.7, color: '#2B2B2B', widthMode: 'fill' }, col);
  const nav = t.add('stack', { name: 'Précédent et suivant', tag: 'nav' }, { direction: 'row', distribute: 'between', align: 'center', gap: 16, widthMode: 'fill', maxW: 760, padT: 24, padR: 0, padB: 0, padL: 0 }, sec);
  t.add('text', { name: 'Précédent', text: 'Précédent', bind: { text: 'prev:title', href: 'prev:@page' } }, { size: 15, weight: 500 }, nav);
  t.add('text', { name: 'Suivant', text: 'Suivant', bind: { text: 'next:title', href: 'next:@page' } }, { size: 15, weight: 500, textAlign: 'right' }, nav);
  return t.out;
}
/** her items now have a page: the cards of her lists of this collection lead there (unless she bound them elsewhere) */
export function linkCards(doc: SiteDoc, collId: string): SiteDoc {
  let d = doc;
  for (const l of Object.values(doc.nodes)) {
    if (l.cmsList?.coll !== collId) continue;
    for (const cid of l.children ?? []) { const card = d.nodes[cid]; if (card?.cmsRole === 'item' && !card.bind?.href && !card.href) d = updateNode(d, cid, { bind: { ...card.bind, href: '@page' } }); }
  }
  return d;
}
