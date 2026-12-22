/* Jehre Studio — « Insérer › Sections »: whole sections made of ordinary nodes (and Jehre and interactive blocks), with
   short neutral French texts she replaces, her store's real products, services, codes and networks, and their tablet
   and phone sizes. And « Exemple de site »: a whole three-page starter made of them, bound to her store.
   Never a fake store: what comes from her store is hers (read when the site is made); the rest is a placeholder. */

import { addPage, blankDoc, normalizeShared, type SiteDoc, type Style, type StudioNode } from './doc';
import { accordionBlock, build, FAQ_SERVICES, button, carouselBlock, counterBlock, formBlock, linksBlock, Tree, type SectionId } from './blocks';
import { activePromos, productsOf, storeAddress, type StoreData } from './jehre';
import { makeField } from './widgets';

export interface SectionLinks { home?: string; shop?: string; contact?: string; booking?: string }
const storeName = (data: StoreData | null): string => {
  const st = data?.fiche?.store as Record<string, unknown> | undefined;
  return (typeof st?.name === 'string' && st.name.trim()) || 'Votre boutique';
};
const images = (data: StoreData | null): string[] => productsOf(data?.fiche ?? null).map((p) => p.image).filter(Boolean);
const NO_PAD: Style = { padT: 0, padR: 0, padB: 0, padL: 0 };

/** a section: full width, the page's margins (smaller on a tablet, a phone) */
function sec(t: Tree, name: string, style: Style = {}, over: Partial<StudioNode> = {}): StudioNode {
  const s = t.add('stack', { name, tag: 'section', ...over }, { gap: 32, align: 'stretch', widthMode: 'fill', padT: 96, padB: 96, padL: 40, padR: 40, ...style });
  s.style.tablet = { padT: 72, padB: 72 };
  s.style.phone = { padL: 20, padR: 20, padT: 56, padB: 56, gap: 24 };
  return s;
}
/** a title and a sentence */
function head(t: Tree, parent: StudioNode, title: string, sub?: string, center = false): StudioNode {
  const h = t.add('stack', { name: 'En-tête de section' }, { gap: 10, align: center ? 'center' : 'start', widthMode: 'fill', ...NO_PAD }, parent);
  const tt = t.add('text', { name: 'Titre', text: title, tag: 'h2' }, { size: 40, weight: 600, line: 1.15, letter: -0.5, ...(center ? { textAlign: 'center' } : {}) }, h);
  tt.style.phone = { size: 30 };
  if (sub) t.add('text', { name: 'Sous-titre', text: sub }, { size: 17, line: 1.55, color: '#5E5E5E', widthMode: 'fill', maxW: 620, ...(center ? { textAlign: 'center' } : {}) }, h);
  return h;
}
const kicker = (t: Tree, parent: StudioNode, text: string, color = '#5E5E5E') => t.add('text', { name: 'Surtitre', text }, { size: 13, weight: 600, letter: 1.2, caps: 'upper', color }, parent);
const outline = (t: Tree, parent: StudioNode, label: string, href: string, color = '#111111') =>
  button(t, label, { fill: undefined, color, radius: 999, padT: 14, padB: 14, padL: 28, padR: 28, stroke: { width: 1, color } }, parent, { href });
const primary = (t: Tree, parent: StudioNode, label: string, href: string, style: Style = {}) =>
  button(t, label, { radius: 999, padT: 14, padB: 14, padL: 28, padR: 28, ...style }, parent, { href });
/** a block made by build() (its nodes, the root first), put into `parent` */
function put(t: Tree, parent: StudioNode, made: StudioNode[], style: Style = {}): StudioNode {
  const r = made[0]!;
  r.style = { ...r.style, base: { ...r.style.base, ...style } };
  parent.children = [...(parent.children ?? []), r.id];
  t.out.push(...made);
  return r;
}
const taken = (t: Tree) => ({ ...t.taken, ...Object.fromEntries(t.out.map((x) => [x.id, 1])) });

/** The nodes of a section, its root first. */
export function buildSection(id: SectionId, takenIds: Record<string, unknown>, data: StoreData | null, links: SectionLinks = {}): StudioNode[] {
  const t = new Tree(takenIds);
  const name = storeName(data);
  const imgs = images(data);
  const L = { home: links.home ?? '/', shop: links.shop ?? '#produits', contact: links.contact ?? '#contact', booking: links.booking ?? '#reserver' };
  switch (id) {
    case 'heroCenter': {
      const s = sec(t, 'Héros', { align: 'center', gap: 24, padT: 140, padB: 140, fill: '#F5F5F3' });
      s.style.phone = { ...s.style.phone, padT: 88, padB: 88 };
      const h = t.add('text', { name: 'Titre', text: name, tag: 'h1' }, { size: 68, weight: 600, line: 1.05, letter: -1.5, textAlign: 'center', widthMode: 'fill', maxW: 900, balance: true }, s);
      h.style.tablet = { size: 54 }; h.style.phone = { size: 40, letter: -0.8 };
      t.add('text', { name: 'Sous-titre', text: 'Une phrase qui dit ce que vous faites, et pour qui.' }, { size: 19, line: 1.55, color: '#5E5E5E', textAlign: 'center', widthMode: 'fill', maxW: 560 }, s);
      const row = t.add('stack', { name: 'Boutons' }, { direction: 'row', gap: 12, wrap: true, distribute: 'center', widthMode: 'fit', ...NO_PAD, padT: 8 }, s);
      primary(t, row, 'Voir la boutique', L.shop);
      outline(t, row, 'Nous contacter', L.contact);
      break;
    }
    case 'heroSplit': {
      const s = sec(t, 'Héros', { direction: 'row', align: 'center', gap: 64, padT: 80, padB: 80 });
      s.style.tablet = { ...s.style.tablet, gap: 40 };
      s.style.phone = { ...s.style.phone, direction: 'column', align: 'stretch', gap: 32, padT: 40 };
      const txt = t.add('stack', { name: 'Texte' }, { gap: 20, widthMode: 'fill', ...NO_PAD }, s);
      kicker(t, txt, 'Nouvelle collection');
      const h = t.add('text', { name: 'Titre', text: name, tag: 'h1' }, { size: 60, weight: 600, line: 1.05, letter: -1.2, balance: true }, txt);
      h.style.tablet = { size: 46 }; h.style.phone = { size: 38 };
      t.add('text', { name: 'Sous-titre', text: 'Une phrase qui dit ce que vous faites, et pour qui.' }, { size: 18, line: 1.55, color: '#5E5E5E', widthMode: 'fill', maxW: 480 }, txt);
      const row = t.add('stack', { name: 'Boutons' }, { direction: 'row', gap: 12, wrap: true, widthMode: 'fit', ...NO_PAD, padT: 8 }, txt);
      primary(t, row, 'Voir la boutique', L.shop);
      outline(t, row, 'Nous contacter', L.contact);
      const img = t.add('image', { name: 'Photo', src: imgs[0] ?? '', alt: '' }, { widthMode: 'fill', heightMode: 'fit', aspect: 0.85, radius: 24, fit: 'cover', fill: '#EFEFEC' }, s);
      img.style.phone = { aspect: 1 };
      break;
    }
    case 'heroImage': {
      const bg = imgs[1] ?? imgs[0];
      const s = sec(t, 'Héros', {
        gap: 20, distribute: 'end', align: 'start', minH: 680, padT: 120, padB: 88, color: '#FFFFFF',
        fills: [{ kind: 'linear', angle: 180, stops: [{ c: '#00000000', p: 30 }, { c: '#000000A6', p: 100 }] }, ...(bg ? [{ kind: 'image' as const, src: bg, fit: 'fill' as const }] : []), { kind: 'solid', color: '#2B2B2B' }],
      });
      s.style.phone = { ...s.style.phone, minH: 540, padB: 48 };
      const h = t.add('text', { name: 'Titre', text: name, tag: 'h1' }, { size: 76, weight: 600, line: 1.02, letter: -1.8, widthMode: 'fill', maxW: 820, balance: true }, s);
      h.style.tablet = { size: 58 }; h.style.phone = { size: 42, letter: -0.8 };
      t.add('text', { name: 'Sous-titre', text: 'Une phrase qui donne envie d’entrer.' }, { size: 19, line: 1.5, widthMode: 'fill', maxW: 520, opacity: 90 }, s);
      primary(t, s, 'Découvrir', L.shop, { fill: '#FFFFFF', color: '#111111' });
      break;
    }
    case 'featured': {
      const s = sec(t, 'Produits en vedette', {}, { anchor: 'produits' });
      const top = t.add('stack', { name: 'En-tête' }, { direction: 'row', distribute: 'between', align: 'end', gap: 16, widthMode: 'fill', ...NO_PAD }, s);
      head(t, top, 'Nos produits', 'Une sélection de la boutique.');
      t.add('text', { name: 'Tout voir', text: 'Tout voir →', href: L.shop }, { size: 15, weight: 500 }, top);
      const g = put(t, s, build('products', taken(t), data));
      g.block = { kind: 'products', source: 'all', limit: 4 };
      break;
    }
    case 'prestations': {
      const s = sec(t, 'Prestations', {}, { anchor: 'prestations' });
      head(t, s, 'Nos prestations', 'Choisissez, puis réservez en ligne.');
      put(t, s, build('services', taken(t), data), { widthMode: 'fill', ...NO_PAD });
      primary(t, s, 'Réserver', L.booking, { widthMode: 'fit' });
      break;
    }
    case 'testimonials': {
      const s = sec(t, 'Témoignages', { fill: '#F5F5F3' });
      put(t, s, build('reviews', taken(t), data), { widthMode: 'fill', ...NO_PAD });
      break;
    }
    case 'faq': {
      const s = sec(t, 'FAQ', { align: 'center' }, { anchor: 'faq' });
      head(t, s, 'Questions fréquentes', undefined, true);
      accordionBlock(t, s);
      break;
    }
    case 'gallery': {
      const s = sec(t, 'Galerie');
      head(t, s, 'Galerie');
      const g = t.add('grid', { name: 'Photos' }, { columns: 3, gap: 16, ...NO_PAD }, s);
      g.style.phone = { columns: 2, gap: 10 };
      for (let i = 0; i < 6; i++) t.add('image', { name: `Photo ${i + 1}`, src: imgs[i % Math.max(1, imgs.length)] ?? '', alt: '' }, { widthMode: 'fill', heightMode: 'fit', aspect: 1, radius: 16, fit: 'cover', fill: '#EFEFEC' }, g);
      break;
    }
    case 'beforeAfter': {
      const s = sec(t, 'Avant / après');
      head(t, s, 'Avant · Après', 'Le résultat, en photos.');
      const g = t.add('grid', { name: 'Résultats' }, { columns: 2, gap: 24, ...NO_PAD }, s);
      g.style.phone = { columns: 1, gap: 20 };
      for (let i = 0; i < 2; i++) {
        const pair = t.add('grid', { name: `Résultat ${i + 1}` }, { columns: 2, gap: 8, ...NO_PAD }, g);
        (['Avant', 'Après'] as const).forEach((w, k) => {
          const c = t.add('stack', { name: w }, { gap: 8, widthMode: 'fill', ...NO_PAD }, pair);
          t.add('image', { name: `Photo ${w.toLowerCase()}`, src: imgs[(i * 2 + k) % Math.max(1, imgs.length)] ?? '', alt: w }, { widthMode: 'fill', heightMode: 'fit', aspect: 0.8, radius: 16, fit: 'cover', fill: '#EFEFEC' }, c);
          t.add('text', { name: 'Légende', text: w }, { size: 13, weight: 600, letter: 1, caps: 'upper', color: k ? '#111111' : '#8A8A8A' }, c);
        });
      }
      break;
    }
    case 'packs': {
      // her real products (a category « pack », « lot », « coffret » when she has one): each card adds to her cart,
      // and the order is made on her Jehre checkout
      const s = sec(t, 'Packs', { fill: '#F5F5F3' }, { anchor: 'packs' });
      head(t, s, 'Nos packs', 'Plusieurs produits, un seul prix.');
      const cat = productsOf(data?.fiche ?? null).map((p) => p.category).find((c) => !!c && /pack|lot|coffret|bundle|offre/i.test(c));
      const g = put(t, s, build('products', taken(t), data));
      g.block = cat ? { kind: 'products', source: 'category', category: cat } : { kind: 'products', source: 'all', limit: 3 };
      break;
    }
    case 'shortVideos': {
      const s = sec(t, 'Vidéos courtes');
      head(t, s, 'En vidéo', 'Nos coulisses, nos poses, nos clientes.');
      const g = t.add('grid', { name: 'Vidéos' }, { columns: 3, gap: 16, ...NO_PAD }, s);
      g.style.phone = { columns: 2, gap: 10 };
      for (let i = 0; i < 3; i++) t.add('video', { name: `Vidéo ${i + 1}`, src: '', video: { autoplay: true, loop: true, muted: true, controls: false } }, { widthMode: 'fill', heightMode: 'fit', aspect: 0.5625, radius: 16, fit: 'cover', fill: '#EFEFEC' }, g);
      break;
    }
    case 'contact': {
      const s = sec(t, 'Contact', { direction: 'row', align: 'start', gap: 64, wrap: true }, { anchor: 'contact' });
      s.style.tablet = { ...s.style.tablet, gap: 40 };
      s.style.phone = { ...s.style.phone, direction: 'column', align: 'stretch', gap: 40 };
      const info = t.add('stack', { name: 'Coordonnées' }, { gap: 18, widthMode: 'fill', ...NO_PAD }, s);
      const h = t.add('text', { name: 'Titre', text: 'Nous contacter', tag: 'h2' }, { size: 40, weight: 600, line: 1.15, letter: -0.5 }, info);
      h.style.phone = { size: 30 };
      t.add('text', { name: 'Texte', text: 'Une question, une commande spéciale ? Écrivez-nous.' }, { size: 17, line: 1.55, color: '#5E5E5E', widthMode: 'fill', maxW: 440 }, info);
      put(t, info, build('whatsapp', taken(t), data));
      const addr = storeAddress(data?.fiche ?? null);
      t.add('text', { name: 'Adresse', text: addr || 'Votre adresse' }, { size: 15, color: '#3D3D3D' }, info);
      linksBlock(t, info, data);
      const map = t.add('embed', { name: 'Google Maps', embed: { kind: 'maps', url: addr } }, { widthMode: 'fill', heightMode: 'fixed', height: 280, radius: 20, clip: true }, info);
      map.style.phone = { height: 240 };
      if (!addr) map.hidden = true;
      formBlock(t, s, { wa: false, style: { widthMode: 'fill', maxW: 560 } });
      break;
    }
    case 'newsletter': {
      const s = sec(t, 'Newsletter', { align: 'center', gap: 24, fill: '#111111', color: '#FFFFFF' });
      const h = t.add('text', { name: 'Titre', text: 'Restez informée', tag: 'h2' }, { size: 40, weight: 600, line: 1.15, letter: -0.5, textAlign: 'center' }, s);
      h.style.phone = { size: 30 };
      t.add('text', { name: 'Texte', text: 'Les nouveautés et les offres, une fois par mois.' }, { size: 17, line: 1.55, textAlign: 'center', opacity: 80 }, s);
      const f = formBlock(t, s, { name: 'Newsletter', fields: [makeField('email', [], { label: 'E-mail', required: true })], submit: 'S’inscrire', style: { direction: 'row', align: 'end', gap: 12, maxW: 520 } });
      f.style.phone = { direction: 'column', align: 'stretch' };
      f.widget = { ...f.widget!, success: 'Merci ! Vous êtes inscrite.' };
      const btn = t.out.find((x) => x.part === 'submit' && f.children?.includes(x.id));
      if (btn) btn.style.base = { ...btn.style.base, fill: '#FFFFFF', color: '#111111' };
      break;
    }
    case 'footer': {
      const s = t.add('stack', { name: 'Pied de page', tag: 'footer' }, { gap: 40, align: 'stretch', widthMode: 'fill', padT: 72, padB: 40, padL: 40, padR: 40, fill: '#111111', color: '#FFFFFF' });
      s.style.phone = { padL: 20, padR: 20, padT: 56, gap: 32 };
      const top = t.add('stack', { name: 'Haut' }, { direction: 'row', distribute: 'between', align: 'start', gap: 32, wrap: true, widthMode: 'fill', ...NO_PAD }, s);
      top.style.phone = { direction: 'column' };
      const id = t.add('stack', { name: 'Marque' }, { gap: 8, widthMode: 'fit', ...NO_PAD }, top);
      t.add('text', { name: 'Nom', text: name, href: L.home }, { size: 22, weight: 600 }, id);
      t.add('text', { name: 'Phrase', text: 'Une phrase sur la boutique.' }, { size: 14, opacity: 70 }, id);
      const nav = t.add('stack', { name: 'Liens', tag: 'nav' }, { gap: 10, widthMode: 'fit', ...NO_PAD }, top);
      ([['Accueil', L.home], ['Boutique', L.shop], ['Contact', L.contact]] as const).forEach(([w, h]) => t.add('text', { name: w, text: w, href: h }, { size: 15 }, nav));
      linksBlock(t, top, data);
      t.add('rect', { name: 'Séparateur' }, { widthMode: 'fill', width: undefined, heightMode: 'fixed', height: 1, fill: '#FFFFFF26' }, s);
      t.add('text', { name: 'Copyright', text: `© ${name}` }, { size: 13, opacity: 60 }, s);
      break;
    }
    case 'promoBand': return build('promo', takenIds, data);
    case 'about': {
      const s = sec(t, 'À propos', { direction: 'row', align: 'center', gap: 64 }, { anchor: 'a-propos' });
      s.style.phone = { ...s.style.phone, direction: 'column', align: 'stretch', gap: 32 };
      const img = t.add('image', { name: 'Photo', src: imgs[2] ?? imgs[0] ?? '', alt: '' }, { widthMode: 'fill', heightMode: 'fit', aspect: 1, radius: 24, fit: 'cover', fill: '#EFEFEC' }, s);
      img.style.phone = { aspect: 1.2 };
      const txt = t.add('stack', { name: 'Texte' }, { gap: 18, widthMode: 'fill', ...NO_PAD }, s);
      kicker(t, txt, 'À propos');
      const h = t.add('text', { name: 'Titre', text: 'Notre histoire', tag: 'h2' }, { size: 40, weight: 600, line: 1.15, letter: -0.5 }, txt);
      h.style.phone = { size: 30 };
      t.add('text', { name: 'Texte', text: 'Racontez comment tout a commencé, en quelques lignes.' }, { size: 17, line: 1.6, color: '#3D3D3D', widthMode: 'fill', maxW: 520 }, txt);
      t.add('text', { name: 'Texte 2', text: 'Puis ce qui rend vos produits uniques.' }, { size: 17, line: 1.6, color: '#3D3D3D', widthMode: 'fill', maxW: 520 }, txt);
      outline(t, txt, 'Nous contacter', L.contact);
      break;
    }
    case 'numbers': {
      const s = sec(t, 'Chiffres', { padT: 72, padB: 72 });
      const g = t.add('grid', { name: 'Chiffres' }, { columns: 3, gap: 24, ...NO_PAD }, s);
      g.style.phone = { columns: 1, gap: 32 };
      const count = productsOf(data?.fiche ?? null).length;
      ([[100, '+', 'Clientes'], [count || 20, count ? '' : '+', 'Produits'], [5, ' ans', 'D’expérience']] as [number, string, string][]).forEach(([to, suffix, label]) => {
        const c = t.add('stack', { name: label }, { gap: 6, align: 'center', widthMode: 'fill', ...NO_PAD }, g);
        counterBlock(t, c, { to, suffix }, { textAlign: 'center' });
        t.add('text', { name: 'Libellé', text: label }, { size: 15, color: '#5E5E5E', textAlign: 'center' }, c);
      });
      break;
    }
  }
  return t.out;
}

/** « Exemple de site »: Accueil, Boutique, Contact, made of the sections above, bound to her store (her products, her
 *  codes, her services when she takes bookings, her networks, her WhatsApp, her address). A header and a footer on
 *  every page. */
export function sampleDoc(name: string, data: StoreData | null): SiteDoc {
  const d0 = blankDoc();
  const storeData: StoreData | null = data ? { ...data, fiche: data.fiche ? { ...data.fiche, store: { ...((data.fiche.store as Record<string, unknown>) ?? {}), name: name || storeName(data) } } : { store: { name } } } : { slug: '', fiche: { store: { name } }, promos: [], serviceCats: [] };
  const L: SectionLinks = { home: 'page:accueil', shop: 'page:boutique', contact: 'page:contact#contact', booking: 'page:contact#reserver' };
  const books = !!data?.serviceCats.length;
  let doc: SiteDoc = d0;
  const home = doc.pages[0]!;
  const rootOf = (d: SiteDoc, pid: string) => d.nodes[d.pages.find((p) => p.id === pid)!.root]!;
  /** sections onto a page (its own content) */
  const fill = (pid: string, ids: SectionId[]) => {
    for (const id of ids) {
      const made = buildSection(id, doc.nodes, storeData, L);
      const nodes = { ...doc.nodes };
      made.forEach((n) => { nodes[n.id] = n; });
      const r = rootOf({ ...doc, nodes }, pid);
      nodes[r.id] = { ...r, children: [...(r.children ?? []), made[0]!.id] };
      doc = { ...doc, nodes };
    }
  };
  // the pages
  for (const [title, path] of [['Boutique', '/boutique/'], ['Contact', '/contact/']] as const) doc = addPage(doc, { title, path }).doc;
  const promo = activePromos(storeData?.promos ?? []).length > 0;
  fill(home.id, [productsOf(storeData?.fiche ?? null).some((p) => p.image) ? 'heroSplit' : 'heroCenter', ...(promo ? ['promoBand' as const] : []), 'featured', ...(books ? ['prestations' as const] : []), 'about', 'numbers', 'testimonials', 'faq', 'newsletter']);
  fill('boutique', ['heroCenter']);
  // the shop: her whole catalogue, a smaller head
  {
    const r = rootOf(doc, 'boutique');
    const hero = doc.nodes[r.children!.at(-1)!]!;
    const nodes = { ...doc.nodes };
    nodes[hero.id] = { ...hero, style: { ...hero.style, base: { ...hero.style.base, padT: 88, padB: 72 } } };
    for (const id of subtreeIds(doc, hero.id)) {
      const n = nodes[id]!;
      if (n.tag === 'h1') nodes[id] = { ...n, text: 'La boutique' };
      else if (n.name === 'Sous-titre') nodes[id] = { ...n, text: 'Tous nos produits, livrés chez vous.' };
      else if (n.name === 'Boutons') nodes[id] = { ...n, hidden: true };
    }
    doc = { ...doc, nodes };
    const t = new Tree(doc.nodes);
    const s = sec(t, 'Catalogue', { padT: 56 }, { anchor: 'produits' });
    put(t, s, build('products', taken(t), storeData));
    const nodes2 = { ...doc.nodes };
    t.out.forEach((n) => { nodes2[n.id] = n; });
    const r2 = nodes2[r.id]!;
    nodes2[r.id] = { ...r2, children: [...(r2.children ?? []), s.id] };
    doc = { ...doc, nodes: nodes2 };
  }
  fill('contact', ['contact', 'faq']);
  if (books) {
    // her booking, on the contact page (the « Réserver » buttons lead there)
    const r = rootOf(doc, 'contact');
    const t = new Tree(doc.nodes);
    const s = sec(t, 'Réservation', {}, { anchor: 'reserver' });
    head(t, s, 'Réserver');
    put(t, s, build('booking', taken(t), storeData), { widthMode: 'fill', ...NO_PAD });
    const nodes = { ...doc.nodes };
    t.out.forEach((n) => { nodes[n.id] = n; });
    const kids = [...(nodes[r.id]!.children ?? [])];
    kids.splice(1, 0, s.id);
    nodes[r.id] = { ...nodes[r.id]!, children: kids };
    doc = { ...doc, nodes };
  }
  // a header and a footer on every page
  const t = new Tree(doc.nodes);
  const header = t.add('stack', { name: 'En-tête', tag: 'header' }, { direction: 'row', distribute: 'between', align: 'center', gap: 24, widthMode: 'fill', padT: 20, padB: 20, padL: 40, padR: 40, fill: '#FFFFFF' });
  header.style.phone = { padL: 20, padR: 20, padT: 14, padB: 14 };
  t.add('text', { name: 'Nom', text: name || storeName(data), href: 'page:accueil' }, { size: 20, weight: 600 }, header);
  const nav = t.add('stack', { name: 'Menu', tag: 'nav' }, { direction: 'row', align: 'center', gap: 28, widthMode: 'fit', ...NO_PAD }, header);
  nav.style.phone = { gap: 14 };
  t.add('text', { name: 'Boutique', text: 'Boutique', href: 'page:boutique' }, { size: 15, weight: 500 }, nav);
  const c = t.add('text', { name: 'Contact', text: 'Contact', href: 'page:contact' }, { size: 15, weight: 500 }, nav);
  c.style.phone = { visible: false };
  put(t, nav, build('cart', taken(t), storeData));
  const footer = buildSection('footer', taken(t), storeData, L);
  const nodes = { ...doc.nodes };
  [...t.out, ...footer].forEach((n) => { nodes[n.id] = n; });
  return normalizeShared({ ...doc, nodes, shared: { top: [header.id], bottom: [footer[0]!.id] } });
}
const subtreeIds = (doc: SiteDoc, id: string): string[] => { const n = doc.nodes[id]; return n ? [id, ...(n.children ?? []).flatMap((c) => subtreeIds(doc, c))] : []; };

/** « Services »: a one-page site for her services (a beautician, a hairdresser, a coach): a short welcome, her
 *  services (her real ones when she takes bookings in Jehre; else three to fill in), how it goes in three steps,
 *  her clients' words, questions, her contact and her booking. A header and a footer on every page. Neutral words
 *  she replaces; never a price written here (hers come from her store). */
export function servicesDoc(name: string, data: StoreData | null): SiteDoc {
  const storeData: StoreData | null = data ? { ...data, fiche: data.fiche ? { ...data.fiche, store: { ...((data.fiche.store as Record<string, unknown>) ?? {}), name: name || storeName(data) } } : { store: { name } } } : { slug: '', fiche: { store: { name } }, promos: [], serviceCats: [] };
  const books = !!data?.serviceCats.length;
  const L: SectionLinks = { home: 'page:accueil', shop: '#prestations', contact: '#contact', booking: books ? '#reserver' : '#contact' };
  let doc: SiteDoc = blankDoc();
  const rootId = doc.pages[0]!.root;
  const t = new Tree(doc.nodes);
  const sections: StudioNode[] = [];
  const title = name || storeName(data);
  // the welcome
  {
    const s = sec(t, 'Accueil', { align: 'center', gap: 24, padT: 128, padB: 128, fill: '#F5F5F3' });
    s.style.phone = { ...s.style.phone, padT: 80, padB: 80 };
    kicker(t, s, 'Prestations sur rendez-vous');
    const h = t.add('text', { name: 'Titre', text: title, tag: 'h1' }, { size: 68, weight: 600, line: 1.05, letter: -1.5, textAlign: 'center', widthMode: 'fill', maxW: 900, balance: true }, s);
    h.style.tablet = { size: 54 }; h.style.phone = { size: 40, letter: -0.8 };
    t.add('text', { name: 'Sous-titre', text: 'Des prestations soignées, dans un cadre où l’on prend le temps.' }, { size: 19, line: 1.55, color: '#5E5E5E', textAlign: 'center', widthMode: 'fill', maxW: 560 }, s);
    const row = t.add('stack', { name: 'Boutons' }, { direction: 'row', gap: 12, wrap: true, distribute: 'center', widthMode: 'fit', ...NO_PAD, padT: 8 }, s);
    primary(t, row, 'Réserver', L.booking!);
    outline(t, row, 'Voir les prestations', '#prestations');
    sections.push(s);
  }
  // her services: hers from her store, else three cards to fill in
  if (books) {
    const made = buildSection('prestations', { ...t.taken, ...Object.fromEntries(t.out.map((x) => [x.id, 1])) }, storeData, L);
    t.out.push(...made); sections.push(made[0]!);
  } else {
    const s = sec(t, 'Prestations', {}, { anchor: 'prestations' });
    head(t, s, 'Nos prestations', 'Ce que nous proposons, en quelques mots.');
    const g = t.add('grid', { name: 'Prestations' }, { columns: 3, gap: 20, ...NO_PAD }, s);
    g.style.tablet = { columns: 2 }; g.style.phone = { columns: 1, gap: 14 };
    ([['Prestation 1', 'Décrivez-la en une phrase.', '1 h'], ['Prestation 2', 'Ce qu’elle apporte, pour qui.', '45 min'], ['Prestation 3', 'Ce qui la rend unique.', '1 h 30']] as const).forEach(([n, d, dur]) => {
      const card = t.add('stack', { name: n, tag: 'article' }, { gap: 10, widthMode: 'fill', padT: 28, padB: 28, padL: 24, padR: 24, radius: 20, fill: '#F5F5F3' }, g);
      t.add('text', { name: 'Nom', text: n, tag: 'h3' }, { size: 21, weight: 600, line: 1.25 }, card);
      t.add('text', { name: 'Description', text: d }, { size: 15, line: 1.55, color: '#5E5E5E', widthMode: 'fill' }, card);
      t.add('text', { name: 'Durée', text: dur }, { size: 14, weight: 500, color: '#3D3D3D' }, card);
    });
    primary(t, s, 'Réserver', L.booking!, { widthMode: 'fit' });
    sections.push(s);
  }
  // how it goes
  {
    const s = sec(t, 'Déroulé', {}, { anchor: 'deroule' });
    head(t, s, 'Comment ça se passe', undefined);
    const g = t.add('grid', { name: 'Étapes' }, { columns: 3, gap: 32, ...NO_PAD }, s);
    g.style.phone = { columns: 1, gap: 24 };
    ([['1', 'Vous choisissez', 'La prestation qui vous convient.'], ['2', 'Vous réservez', 'Le jour et l’heure, en ligne ou par message.'], ['3', 'On s’occupe de vous', 'Il ne vous reste qu’à venir.']] as const).forEach(([k, n, d]) => {
      const st = t.add('stack', { name: `Étape ${k}` }, { gap: 10, widthMode: 'fill', ...NO_PAD }, g);
      t.add('text', { name: 'Numéro', text: k }, { size: 40, weight: 600, line: 1, color: '#BDBDBD' }, st);
      t.add('text', { name: 'Titre', text: n, tag: 'h3' }, { size: 20, weight: 600, line: 1.3 }, st);
      t.add('text', { name: 'Texte', text: d }, { size: 15, line: 1.55, color: '#5E5E5E', widthMode: 'fill' }, st);
    });
    sections.push(s);
  }
  for (const id of ['testimonials', 'faq', 'contact'] as SectionId[]) {
    if (id === 'faq') {
      // questions about services, not about orders
      const s = sec(t, 'FAQ', { align: 'center' }, { anchor: 'faq' });
      head(t, s, 'Questions fréquentes', undefined, true);
      accordionBlock(t, s, FAQ_SERVICES);
      sections.push(s);
      continue;
    }
    const made = buildSection(id, { ...t.taken, ...Object.fromEntries(t.out.map((x) => [x.id, 1])) }, storeData, L);
    t.out.push(...made); sections.push(made[0]!);
  }
  // her booking, at the end (the « Réserver » buttons lead there)
  if (books) {
    const s = sec(t, 'Réservation', {}, { anchor: 'reserver' });
    head(t, s, 'Réserver');
    put(t, s, build('booking', taken(t), storeData), { widthMode: 'fill', ...NO_PAD });
    sections.push(s);
  }
  // the header and the footer (on every page)
  const header = t.add('stack', { name: 'En-tête', tag: 'header' }, { direction: 'row', distribute: 'between', align: 'center', gap: 24, widthMode: 'fill', padT: 20, padB: 20, padL: 40, padR: 40, fill: '#FFFFFF' });
  header.style.phone = { padL: 20, padR: 20, padT: 14, padB: 14 };
  t.add('text', { name: 'Nom', text: title, href: 'page:accueil' }, { size: 20, weight: 600 }, header);
  const nav = t.add('stack', { name: 'Menu', tag: 'nav' }, { direction: 'row', align: 'center', gap: 28, widthMode: 'fit', ...NO_PAD }, header);
  nav.style.phone = { gap: 14 };
  ([['Prestations', '#prestations'], ['Déroulé', '#deroule'], ['Contact', '#contact']] as const).forEach(([w, h]) => { const x = t.add('text', { name: w, text: w, href: h }, { size: 15, weight: 500 }, nav); x.style.phone = { visible: false }; });
  primary(t, nav, 'Réserver', L.booking!, { padT: 10, padB: 10, padL: 20, padR: 20 });
  const footer = buildSection('footer', taken(t), storeData, L);
  // the footer's links: this page's sections
  for (const n of footer) if (n.href === '#prestations' && n.text === 'Boutique') { n.text = 'Prestations'; n.name = 'Prestations'; }
  const nodes = { ...doc.nodes };
  [...t.out, ...footer].forEach((n) => { nodes[n.id] = n; });
  nodes[rootId] = { ...nodes[rootId]!, children: [header.id, ...sections.map((x) => x.id), footer[0]!.id] };
  doc = { ...doc, nodes, pages: doc.pages.map((p) => (p.root === rootId ? { ...p, meta: { ...p.meta, description: 'Nos prestations, sur rendez-vous.' } } : p)) };
  return normalizeShared({ ...doc, shared: { top: [header.id], bottom: [footer[0]!.id] } });
}
