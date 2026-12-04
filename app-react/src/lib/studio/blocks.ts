/* Jehre Studio — what « Insérer » puts on the page: the elements, the media and the Jehre blocks, each a small tree of
   ordinary nodes (doc.ts), ready to be styled like anything else. `build` returns the nodes, the root first. */

import type { IconName } from '../../components/ui/icons';
import { makeNode, type EmbedKind, type JehreKind, type NodeType, type Style, type StudioNode } from './doc';
import { activePromos, blockProducts, reviewsOf, storeAddress, type StoreData } from './jehre';

export type InsertId = 'frame' | 'stack' | 'grid' | 'text' | 'image' | 'rect' | 'oval' | 'polygon' | 'star' | 'button' | 'divider' | 'icon' | 'video' | EmbedKind | JehreKind;
export type InsertSection = 'Éléments' | 'Médias' | 'Jehre';
export interface InsertItem { id: InsertId; label: string; icon: IconName; section: InsertSection; words: string }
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
  { id: 'icon', label: 'Icône', icon: 'sparkle', section: 'Éléments', words: 'pictogramme symbole' },
  { id: 'image', label: 'Image', icon: 'image', section: 'Médias', words: 'photo' },
  { id: 'video', label: 'Vidéo', icon: 'desktop', section: 'Médias', words: 'mp4 film' },
  { id: 'youtube', label: 'YouTube', icon: 'desktop', section: 'Médias', words: 'vidéo' },
  { id: 'vimeo', label: 'Vimeo', icon: 'desktop', section: 'Médias', words: 'vidéo' },
  { id: 'maps', label: 'Google Maps', icon: 'pin', section: 'Médias', words: 'carte plan adresse' },
  { id: 'instagram', label: 'Instagram', icon: 'image', section: 'Médias', words: 'publication réseau' },
  { id: 'tiktok', label: 'TikTok', icon: 'phone', section: 'Médias', words: 'vidéo réseau' },
  { id: 'spotify', label: 'Spotify', icon: 'globe', section: 'Médias', words: 'musique podcast son' },
  { id: 'products', label: 'Grille de produits', icon: 'store', section: 'Jehre', words: 'boutique catalogue articles' },
  { id: 'product', label: 'Produit', icon: 'tag', section: 'Jehre', words: 'article fiche' },
  { id: 'cart', label: 'Panier', icon: 'bag', section: 'Jehre', words: 'commande achat' },
  { id: 'booking', label: 'Réservation', icon: 'check', section: 'Jehre', words: 'rendez-vous réserver agenda' },
  { id: 'appointment', label: 'Mon rendez-vous', icon: 'user', section: 'Jehre', words: 'réservation déplacer annuler' },
  { id: 'services', label: 'Prestations', icon: 'layers', section: 'Jehre', words: 'services carte tarifs' },
  { id: 'hours', label: 'Horaires et adresse', icon: 'pin', section: 'Jehre', words: 'ouverture adresse lieu' },
  { id: 'promo', label: 'Code promo', icon: 'sparkle', section: 'Jehre', words: 'réduction remise soldes' },
  { id: 'reviews', label: 'Avis', icon: 'users', section: 'Jehre', words: 'témoignages clientes' },
  { id: 'social', label: 'Réseaux sociaux', icon: 'globe', section: 'Jehre', words: 'instagram tiktok facebook' },
  { id: 'whatsapp', label: 'Bouton WhatsApp', icon: 'call', section: 'Jehre', words: 'message contact téléphone' },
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
export function build(id: InsertId, taken: Record<string, unknown>, data: StoreData | null = null): StudioNode[] {
  const t = new Tree(taken);
  const f = data?.fiche ?? null;
  switch (id) {
    case 'frame': case 'stack': case 'grid': case 'text': case 'image': case 'rect': t.add(id); break;
    case 'oval': t.add('vector', { vector: { kind: 'oval' } }); break;
    case 'polygon': t.add('vector', { vector: { kind: 'polygon', sides: 6 } }); break;
    case 'star': t.add('vector', { vector: { kind: 'star', points: 5, depth: 45 } }); break;
    case 'button': button(t, 'Bouton', {}, undefined, { href: '#' }); break;
    case 'divider': t.add('rect', { name: 'Séparateur' }, { widthMode: 'fill', heightMode: 'fixed', height: 1, width: undefined, fill: '#E3E3E3' }); break;
    case 'icon': t.add('icon', { icon: 'sparkle' }); break;
    case 'video': t.add('video', { src: '', video: { controls: true } }); break;
    case 'youtube': case 'vimeo': case 'maps': case 'instagram': case 'tiktok': case 'spotify':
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
  }
  return t.out;
}
