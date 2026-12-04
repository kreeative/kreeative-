// Unit checks of the Studio's document and renderer (src/lib/studio/doc.ts, history.ts, render.ts), without a browser:
// the TypeScript files are copied to a temporary folder (their imports given their extension) and run by Node.
//   node tests/studio-render.test.mjs
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'studio-render-'));
const SRC = new URL('../src/lib/', import.meta.url).pathname;
// Node runs TypeScript by stripping its types; it only needs the files' extensions in their imports
const COPY = [['lib/studio/doc.ts', 'doc.ts'], ['lib/studio/history.ts', 'history.ts'], ['lib/studio/render.ts', 'render.ts'], ['lib/studio/jehre.ts', 'jehre.ts'],
  ['lib/studio/embed.ts', 'embed.ts'], ['lib/studio/blocks.ts', 'blocks.ts'], ['lib/studio/iconNames.ts', 'iconNames.ts'], ['lib/fonts.ts', 'fonts.ts'], ['components/ui/icons.ts', 'icons.ts']];
for (const [from, to] of COPY) {
  writeFileSync(join(dir, to), readFileSync(SRC + '../' + from, 'utf8')
    .replace(/from '\.\/(doc|history|render|jehre|embed|blocks|iconNames)'/g, "from './$1.ts'").replace(/from '\.\.\/fonts'/g, "from './fonts.ts'")
    .replace(/from '\.\.\/\.\.\/components\/ui\/icons'/g, "from './icons.ts'"));
}
const D = await import(join(dir, 'doc.ts'));
const H = await import(join(dir, 'history.ts'));
const R = await import(join(dir, 'render.ts'));
const J = await import(join(dir, 'jehre.ts'));
const E = await import(join(dir, 'embed.ts'));
const B = await import(join(dir, 'blocks.ts'));

const results = [];
function test(name, fn) {
  try { fn(); results.push(['ok', name]); console.log('  ✓', name); }
  catch (e) { results.push(['FAIL', name]); console.log('  ✗', name, '\n   ', String(e.message).split('\n')[0]); }
}
const media = (css, q) => { const i = css.indexOf(`@media ${q}{`); if (i < 0) return ''; let depth = 0, j = i; for (; j < css.length; j++) { if (css[j] === '{') depth++; if (css[j] === '}') { depth--; if (!depth) break; } } return css.slice(i, j + 1); };

test('an empty page: a full page, its title, Poppins, no editor attribute, no script', () => {
  const doc = D.blankDoc();
  const html = R.renderPage(doc, { title: 'Awa <Beauté>' });
  assert.match(html, /^<!doctype html><html lang="fr">/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.match(html, /<title>Awa &lt;Beauté&gt;<\/title>/);
  assert.match(html, /fonts\.googleapis\.com\/css2\?family=Poppins:wght@/);
  assert.doesNotMatch(html, /data-sid|<script/);
  assert.match(html, /<body><div class="n[a-z0-9]{6}"><\/div><\/body>/);
});

test('« Départ »: header, hero, section, footer, semantic tags, and the tablet and phone changes in media queries', () => {
  const doc = D.startDoc('Awa Beauté');
  const r = R.render(doc);
  assert.match(r.html, /<header class="n\w+">.*<p class="n\w+">Awa Beauté<\/p>/);
  assert.match(r.html, /<h1 class="n\w+">Awa Beauté<\/h1>/);
  assert.match(r.html, /<h2 class="n\w+">À propos<\/h2>/);
  assert.match(r.html, /<footer class="n\w+">/);
  assert.match(r.html, /<a href="#contact">Contact<\/a>/, 'a link on a text is a real link once published');
  const title = Object.values(doc.nodes).find((n) => n.tag === 'h1');
  assert.match(r.css, new RegExp(`\\.n${title.id}\\{[^}]*font-size:64px`));
  assert.match(media(r.css, '(max-width: 1199px)'), new RegExp(`\\.n${title.id}\\{font-size:52px\\}`));
  assert.match(media(r.css, '(max-width: 809px)'), new RegExp(`\\.n${title.id}\\{font-size:38px\\}`));
  assert.ok(r.css.indexOf('(max-width: 1199px)') < r.css.indexOf('(max-width: 809px)'), 'the phone comes after the tablet');
});

test('the editor\'s version carries data-sid on every element, and no link to follow', () => {
  const doc = D.startDoc('Test');
  const r = R.render(doc, { editor: true });
  assert.equal((r.html.match(/data-sid="/g) ?? []).length, Object.keys(doc.nodes).length);
  assert.doesNotMatch(r.html, /<a /);
});

test('sizes: fixed, relative, fill and fit in a row stack, a column stack, a frame', () => {
  let doc = D.blankDoc();
  const root = doc.pages[0].root;
  const row = D.makeNode('stack', doc.nodes); row.style.base = { ...row.style.base, direction: 'row' };
  doc = D.insertNodes(doc, root, [row]);
  const a = D.makeNode('rect', doc.nodes); a.style.base = { widthMode: 'fill', heightMode: 'fixed', height: 40 };
  doc = D.insertNodes(doc, row.id, [a]);
  const b = D.makeNode('rect', doc.nodes); b.style.base = { widthMode: 'relative', width: 50, heightMode: 'fill' };
  doc = D.insertNodes(doc, row.id, [b]);
  const frame = D.makeNode('frame', doc.nodes); doc = D.insertNodes(doc, root, [frame]);
  const c = D.makeNode('text', doc.nodes); c.style.base = { ...c.style.base, position: 'absolute', left: 10, top: 20 };
  doc = D.insertNodes(doc, frame.id, [c]);
  const css = R.css(doc);
  assert.match(css, new RegExp(`\\.n${a.id}\\{[^}]*flex:1 1 0px`));
  assert.match(css, new RegExp(`\\.n${b.id}\\{[^}]*width:50%[^}]*align-self:stretch`));
  assert.match(css, new RegExp(`\\.n${row.id}\\{[^}]*display:flex[^}]*flex-direction:row`));
  assert.match(css, new RegExp(`\\.n${frame.id}\\{[^}]*position:relative[^}]*width:240px;height:160px`));
  assert.match(css, new RegExp(`\\.n${c.id}\\{[^}]*position:absolute;top:20px;left:10px`));
  // the row becomes a column on a phone: its children follow (a filled width is no longer a flex share)
  doc = D.setStyle(doc, [row.id], 'phone', { direction: 'column' });
  const ph = media(R.css(doc), '(max-width: 809px)');
  assert.match(ph, new RegExp(`\\.n${row.id}\\{flex-direction:column\\}`));
  assert.match(ph, new RegExp(`\\.n${a.id}\\{[^}]*align-self:stretch[^}]*flex:unset`));
});

test('hidden on a phone, shown again: display is always written', () => {
  let doc = D.startDoc('T');
  const hero = Object.values(doc.nodes).find((n) => n.name === 'Bannière');
  doc = D.setStyle(doc, [hero.id], 'tablet', { visible: false });
  doc = D.setStyle(doc, [hero.id], 'phone', { visible: true });
  const css = R.css(doc);
  assert.match(media(css, '(max-width: 1199px)'), new RegExp(`\\.n${hero.id}\\{display:none\\}`));
  assert.match(media(css, '(max-width: 809px)'), new RegExp(`\\.n${hero.id}\\{display:flex[;}]`));
  doc = D.resetStyle(doc, [hero.id], 'tablet');
  assert.equal(doc.nodes[hero.id].style.tablet, undefined);
});

test('a hidden layer is not in the page; texts and addresses are made safe', () => {
  let doc = D.blankDoc();
  const t = D.makeNode('text', doc.nodes, { text: '<script>alert(1)</script>\nligne 2', href: 'javascript:alert(1)' });
  const img = D.makeNode('image', { [t.id]: 1 }, { src: 'javascript:x', alt: 'Un "pot"' });
  const gone = D.makeNode('rect', { [t.id]: 1, [img.id]: 1 }, { hidden: true });
  doc = D.insertNodes(doc, doc.pages[0].root, [t]); doc = D.insertNodes(doc, doc.pages[0].root, [img]); doc = D.insertNodes(doc, doc.pages[0].root, [gone]);
  const html = R.renderPage(doc, { title: 'x' });
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;<br>ligne 2/);
  assert.doesNotMatch(html, /javascript:/);
  assert.match(html, /role="img" aria-label="Un &quot;pot&quot;"/);
  assert.doesNotMatch(html, new RegExp(`n${gone.id}"`));
});

test('fonts: only the fonts used are loaded', () => {
  let doc = D.startDoc('T');
  const h1 = Object.values(doc.nodes).find((n) => n.tag === 'h1');
  doc = D.setStyle(doc, [h1.id], 'base', { font: 'fraunces' });
  const html = R.renderPage(doc, { title: 'x' });
  assert.match(html, /family=Poppins:wght@[^&]*&amp;family=Fraunces:wght@/);
  assert.match(R.css(doc), /font-family:'Fraunces', serif/);
  assert.doesNotMatch(html, /Montserrat/);
});

test('tree changes: move, duplicate, wrap in a stack, reorder, delete; a page cannot go into itself', () => {
  let doc = D.startDoc('T');
  const root = doc.pages[0].root;
  const [header, hero] = doc.nodes[root].children;
  const before = JSON.stringify(doc);
  const moved = D.moveNode(doc, hero, root, 0);
  assert.equal(JSON.stringify(doc), before, 'the old document is never changed');
  assert.deepEqual(moved.nodes[root].children.slice(0, 2), [hero, header]);
  assert.equal(D.moveNode(doc, header, doc.nodes[header].children[0]), doc, 'not into a text');
  assert.equal(D.moveNode(doc, root, header), doc, 'a page does not move');
  const dup = D.duplicateNodes(doc, [hero]);
  assert.equal(dup.doc.nodes[root].children[2], dup.ids[0]);
  assert.equal(dup.doc.nodes[dup.ids[0]].children.length, 2);
  assert.notEqual(dup.doc.nodes[dup.ids[0]].children[0], doc.nodes[hero].children[0]);
  const w = D.wrapInStack(doc, doc.nodes[hero].children);
  assert.deepEqual(w.doc.nodes[hero].children, [w.id]);
  assert.equal(w.doc.nodes[w.id].children.length, 2);
  assert.deepEqual(D.reorder(doc, header, 1).nodes[root].children.slice(0, 2), [hero, header]);
  const del = D.removeNodes(doc, [hero]);
  assert.equal(del.nodes[hero], undefined);
  assert.equal(del.nodes[doc.nodes[hero].children[0]], undefined, 'its children go with it');
  assert.equal(D.removeNodes(doc, [root]).nodes[root] !== undefined, true);
});

test('history: undo, redo, and changes of the same kind in a row are one step', () => {
  let h = H.createHistory(1);
  h = H.push(h, 2, 'size', 1000); h = H.push(h, 3, 'size', 1500); h = H.push(h, 4, 'size', 1900);
  h = H.push(h, 5, null, 5000);
  assert.equal(h.past.length, 2);
  h = H.undo(h); assert.equal(h.present, 4);
  h = H.undo(h); assert.equal(h.present, 1);
  assert.equal(H.canUndo(h), false);
  h = H.redo(h); assert.equal(h.present, 4);
  h = H.push(h, 9); assert.equal(H.canRedo(h), false);
});

test('a document from the base that is not a Studio document becomes an empty page', () => {
  assert.equal(D.readDoc({}).pages[0].title, 'Accueil');
  const d = D.startDoc('T');
  assert.equal(D.readDoc(JSON.parse(JSON.stringify(d))).pages[0].root, d.pages[0].root);
});

/* ------------------------------------------------------------------ chantier 2: format 2, media, Jehre blocks */
const FICHE = {
  store: {
    name: 'Awa Beauté', currency: 'XOF', whatsapp: '+225 07 07 07 07 07', address: 'Cocody, Abidjan', social: { instagram: 'awa.beaute', tiktok: 'awabeaute', facebook: 'bad handle!' },
    slots: { p1: 'p3' }, site: { t: { '/|t|0': 'Texte du modèle' }, a: { '/': [{ type: 'reviews', items: [{ a: 'Mariam', b: 'Des soins qui sentent bon.' }, { a: 'Prénom', b: 'Votre deuxième avis.' }] }] } },
  },
  products: [
    { id: 'p1', name: 'Beurre de karité', price: 7000, image: 'https://img.exemple.com/karite.jpg', category: 'Soins' },
    { id: 'p2', name: 'Savon noir', price: '2 500', image: 'https://img.exemple.com/savon.jpg', category: 'Soins' },
    { id: 'p3', name: 'Huile de coco', price: 4500, category: 'Huiles', stock: 0 },
    { id: 'p4', name: 'Caché', price: 1, hidden: true },
  ],
};
const DATA = { slug: 'awa-beaute', fiche: FICHE, promos: [{ code: 'BIENVENUE10', kind: 'percent', value: 10, endsAt: null }, { code: 'FINI', kind: 'amount', value: 500, endsAt: '2020-01-01T00:00:00Z' }], serviceCats: ['Cils'] };
const NB = ' ';
/** a document with these insertions in the page (into a section each, as « Insérer » does) */
function withBlocks(...ids) {
  let doc = D.blankDoc();
  const root = doc.pages[0].root;
  const roots = ids.map((id) => { const made = B.build(id, doc.nodes, DATA); doc = D.insertNodes(doc, root, made); return made[0].id; });
  return { doc, roots };
}

test('format 2: a version 1 document is upgraded (its empty blocks go, its nodes stay); a new one is version 2', () => {
  const v1 = JSON.parse(JSON.stringify(D.startDoc('Awa')));
  v1.version = 1; v1.blocks = {};
  const d = D.readDoc(v1);
  assert.equal(d.version, 2);
  assert.equal('blocks' in d, false);
  assert.deepEqual(d.nodes, v1.nodes);
  assert.equal(D.blankDoc().version, 2);
  assert.equal(D.readDoc({ version: 9, pages: v1.pages, nodes: v1.nodes }).pages[0].root !== v1.pages[0].root, true, 'an unknown format: an empty page');
  for (let i = 0; i < 3000; i++) assert.doesNotMatch('n' + D.newId(), /tag|meta|promo|badge/, 'no class name the connector reads');
});

test('embeds: each kind turns a pasted link into an https iframe on its own host; anything else gives nothing', () => {
  const ok = [
    ['youtube', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'],
    ['youtube', 'youtu.be/dQw4w9WgXcQ', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'],
    ['youtube', 'https://youtube.com/shorts/dQw4w9WgXcQ', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'],
    ['vimeo', 'https://vimeo.com/76979871', 'https://player.vimeo.com/video/76979871'],
    ['maps', 'Cocody Riviera 3, Abidjan', 'https://www.google.com/maps?q=Cocody%20Riviera%203%2C%20Abidjan&output=embed'],
    ['maps', 'https://www.google.com/maps/embed?pb=!1m18!1m12', 'https://www.google.com/maps/embed?pb=!1m18!1m12'],
    ['instagram', 'https://www.instagram.com/p/C1a2b3c4d5/?igsh=x', 'https://www.instagram.com/p/C1a2b3c4d5/embed'],
    ['instagram', 'https://instagram.com/reel/C1a2b3c4d5/', 'https://www.instagram.com/reel/C1a2b3c4d5/embed'],
    ['tiktok', 'https://www.tiktok.com/@awa.beaute/video/7301234567890123456', 'https://www.tiktok.com/embed/v2/7301234567890123456'],
    ['spotify', 'https://open.spotify.com/intl-fr/track/4cOdK2wGLETKBW3PvgPWqT?si=1', 'https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT'],
  ];
  for (const [k, input, want] of ok) assert.equal(E.embedSrc(k, input), want, `${k}: ${input}`);
  const bad = [
    ['youtube', 'http://www.youtube.com/watch?v=dQw4w9WgXcQ'], ['youtube', 'https://evil.com/watch?v=dQw4w9WgXcQ'], ['youtube', 'https://www.youtube.com/watch?v=short'],
    ['vimeo', 'https://vimeo.com.evil.com/76979871'], ['maps', 'https://evil.com/maps/embed?pb=1'], ['maps', '<script>'], ['instagram', 'https://instagram.com/awa.beaute/'],
    ['tiktok', 'https://www.tiktok.com/@awa'], ['spotify', 'javascript:alert(1)'], ['youtube', 'javascript:alert(1)'], ['youtube', ''],
  ];
  for (const [k, input] of bad) assert.equal(E.embedSrc(k, input), null, `${k}: ${input}`);
  // the published page: an iframe; the editor: its picture (YouTube's thumbnail), never an iframe
  const { doc, roots } = withBlocks('youtube', 'vimeo');
  const yt = roots[0];
  const d2 = D.updateNode(doc, yt, { embed: { kind: 'youtube', url: 'https://youtu.be/dQw4w9WgXcQ' } });
  const pub = R.renderPage(d2, { title: 'T' });
  assert.match(pub, /<iframe class="n\w+" src="https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ" title="YouTube" loading="lazy"[^>]*allowfullscreen/);
  assert.equal((pub.match(/<iframe/g) ?? []).length, 1, 'the Vimeo with no link is not published');
  const ed = R.render(d2, { editor: true }).html;
  assert.doesNotMatch(ed, /<iframe/);
  assert.match(ed, /i\.ytimg\.com\/vi\/dQw4w9WgXcQ\/hqdefault\.jpg/);
});

test('video and icon: a <video> with its switches (autoplay is always muted), an inline Iconly svg', () => {
  let { doc, roots } = withBlocks('video', 'icon');
  doc = D.updateNode(doc, roots[0], { src: 'https://cdn.exemple.com/defile.mp4', video: { autoplay: true, loop: true, controls: false } });
  const pub = R.renderPage(doc, { title: 'T' });
  assert.match(pub, /<video class="n\w+" src="https:\/\/cdn\.exemple\.com\/defile\.mp4" playsinline autoplay muted loop preload="metadata"><\/video>/);
  assert.match(pub, /<span class="n\w+" aria-hidden="true"><svg viewBox="0 0 24 24" width="100%" height="100%"/);
  assert.doesNotMatch(R.render(D.updateNode(doc, roots[0], { src: 'javascript:alert(1)' })).html, /<video/);
  assert.doesNotMatch(R.render(doc, { editor: true }).html, /autoplay/, 'the canvas never plays it');
});

test('product grid: one card per product (hidden left out), with the connector\'s data-jeere-* and her real data; the connector in the page', () => {
  const { doc, roots } = withBlocks('products');
  const grid = roots[0];
  const pub = R.renderPage(doc, { title: 'Awa', data: DATA });
  assert.equal((pub.match(/data-jeere-product="/g) ?? []).length, 3);
  assert.match(pub, /<div class="n\w+" data-catalog>/, 'all her products, no limit: a catalogue grid (her new products come by themselves)');
  assert.match(pub, new RegExp(`data-jeere-product="p1"><img class="n\\w+" data-jeere-photo src="https://img\\.exemple\\.com/karite\\.jpg" alt="Beurre de karité"`));
  assert.match(pub, new RegExp(`<p class="n\\w+" data-jeere-name>Beurre de karité</p><p class="n\\w+" data-jeere-price data-jeere-amount="7000">7${NB}000${NB}FCFA</p>`));
  assert.match(pub, new RegExp(`data-jeere-amount="2500">2${NB}500${NB}FCFA`));
  assert.match(pub, /<button class="n\w+" data-jeere-add type="button"><p class="n\w+">Ajouter<\/p><\/button>/);
  assert.doesNotMatch(pub, /Caché/);
  assert.match(pub, /<script src="https:\/\/jehre\.com\/connect\/jeere-connect\.js" data-store="awa-beaute" defer><\/script><\/head>/);
  assert.doesNotMatch(pub, /jeere-booking\.js/);
  assert.match(pub, /<body><div class="n\w+" data-jeere-note>/, 'the connector leaves the Studio page itself alone');
  assert.match(pub, /aspect-ratio:0\.8;height:auto/);
  // its columns per size, as any grid
  const css = R.render(doc).css;
  assert.match(css, new RegExp(`\\.n${grid}\\{[^}]*grid-template-columns:repeat\\(4, minmax\\(0, 1fr\\)\\)`));
  assert.match(media(css, '(max-width: 809px)'), new RegExp(`\\.n${grid}\\{[^}]*repeat\\(2, minmax`));
  // a category, a limit
  const soins = R.render(D.updateNode(doc, grid, { block: { kind: 'products', source: 'category', category: 'Soins' } }), { data: DATA }).html;
  assert.deepEqual([...soins.matchAll(/data-jeere-product="(\w+)"/g)].map((m) => m[1]), ['p1', 'p2']);
  assert.doesNotMatch(soins, /data-catalog/);
  const one = R.render(D.updateNode(doc, grid, { block: { kind: 'products', limit: 1 } }), { data: DATA }).html;
  assert.equal((one.match(/data-jeere-product="/g) ?? []).length, 1);
  // a part she hides is not drawn
  const price = Object.values(doc.nodes).find((n) => n.role === 'price');
  assert.doesNotMatch(R.render(D.updateNode(doc, price.id, { hidden: true }), { data: DATA }).html, /data-jeere-price/);
  // the editor: every card carries the card's data-sid (a click on any of them picks the card)
  const ed = R.render(doc, { editor: true, data: DATA }).html;
  const card = Object.values(doc.nodes).find((n) => n.role === 'card');
  assert.equal((ed.match(new RegExp(`data-sid="${card.id}"`, 'g')) ?? []).length, 3);
  // no store: the editor shows the card once (an example), the published page none
  assert.equal((R.render(doc, { editor: true }).html.match(new RegExp(`data-sid="${card.id}"`, 'g')) ?? []).length, 1);
  assert.doesNotMatch(R.renderPage(doc, { title: 'T', data: { slug: 'awa-beaute', fiche: null, promos: [], serviceCats: [] } }), /data-jeere-product|Nom du produit/);
});

test('one product, the cart, networks, WhatsApp, promo code, reviews, hours: their markup', () => {
  const { doc, roots } = withBlocks('product', 'cart', 'social', 'whatsapp', 'promo', 'reviews');
  const pub = R.renderPage(doc, { title: 'Awa', data: DATA });
  assert.match(pub, /<div class="n\w+" data-jeere-product="p1">/, 'the first product to start with');
  assert.match(pub, /data-jeere-desc>La description du produit\.</, 'no description: the text stays');
  assert.match(pub, /<a class="n\w+" data-jeere-checkout href="https:\/\/jehre\.com\/b\/awa-beaute\/panier">.*<p class="n\w+" data-jeere-count>0<\/p><\/a>/);
  assert.match(pub, /<div class="n\w+" data-jeere-social><a class="jeere-social" href="https:\/\/www\.instagram\.com\/awa\.beaute\/"[^>]*aria-label="Instagram · @awa\.beaute">/);
  assert.equal((pub.match(/class="jeere-social"/g) ?? []).length, 2, 'a handle that is not one is left out');
  assert.match(pub, /\.jeere-social\{display:inline-grid/);
  assert.match(pub, /<a class="n\w+" href="https:\/\/wa\.me\/2250707070707\?text=Bonjour%20!" target="_blank" rel="noopener">/);
  assert.match(pub, new RegExp(`>-10${NB}% avec le code BIENVENUE10<`));
  assert.match(pub, /« Des soins qui sentent bon\. »/, 'her own reviews, the model\'s examples left out');
  assert.doesNotMatch(pub, /Votre deuxième avis/);
  // no number, no active code: those blocks are not published (the editor still shows them)
  const bare = { ...DATA, fiche: { ...FICHE, store: { ...FICHE.store, whatsapp: '' } }, promos: [{ code: 'FINI', kind: 'amount', value: 500, endsAt: '2020-01-01T00:00:00Z' }] };
  const p2 = R.renderPage(doc, { title: 'Awa', data: bare });
  assert.doesNotMatch(p2, /wa\.me|avec le code/);
  assert.match(R.render(doc, { editor: true, data: bare }).html, /-10.% avec le code CODE/);
  const pick = D.updateNode(doc, roots[0], { block: { kind: 'product', product: 'p2' } });
  assert.match(R.render(pick, { data: DATA }).html, /data-jeere-product="p2"/);
  assert.doesNotMatch(R.render(D.updateNode(doc, roots[0], { block: { kind: 'product', product: 'zz' } }), { data: DATA }).html, /data-jeere-product=/, 'a product gone: the block is not published');
  // the hours and address: the booking script fills them (and the connector comes with it)
  const h = withBlocks('hours').doc;
  const ph = R.renderPage(h, { title: 'T', data: DATA });
  assert.match(ph, /data-jeere-hours>/); assert.match(ph, /data-jeere-address>Cocody, Abidjan</);
  assert.match(ph, /jeere-connect\.js" data-store="awa-beaute" defer><\/script><script src="https:\/\/jehre\.com\/connect\/jeere-booking\.js" data-store="awa-beaute" defer>/);
});

test('booking, my appointment, services: their areas, and the booking script with the connector', () => {
  let { doc, roots } = withBlocks('booking', 'appointment', 'services');
  doc = D.updateNode(doc, roots[2], { block: { kind: 'services', category: 'Cils' } });
  const pub = R.renderPage(doc, { title: 'T', data: DATA });
  assert.match(pub, /<div class="n\w+" data-jeere-booking>/);
  assert.match(pub, /<div class="n\w+" data-jeere-appointment>/);
  assert.match(pub, /<div class="n\w+" data-jeere-services data-category="Cils">/);
  assert.match(pub, /jeere-booking\.js" data-store="awa-beaute"/);
  assert.equal(J.scriptsFor(doc).booking, true);
  // a hidden block asks for nothing
  let only = withBlocks('reviews').doc;
  assert.deepEqual(J.scriptsFor(only), { connect: false, booking: false });
  assert.doesNotMatch(R.renderPage(only, { title: 'T', data: DATA }), /<script|data-jeere-note/);
  only = withBlocks('booking').doc;
  const b = Object.values(only.nodes).find((n) => n.block);
  assert.deepEqual(J.scriptsFor(D.updateNode(only, b.id, { hidden: true })), { connect: false, booking: false });
  assert.equal(R.jehreScripts(doc, 'Bad Slug"'), '', 'never a slug that is not one');
});

test('the fiche a Studio page gives the connector leaves out her model site (its cases, its texts)', () => {
  const f = J.studioFiche(FICHE);
  assert.equal(f.store.slots, undefined); assert.equal(f.store.site, undefined);
  assert.equal(f.store.name, 'Awa Beauté'); assert.equal(f.products.length, 4);
  assert.ok(FICHE.store.slots, 'the fiche itself is not changed');
  assert.equal(J.formatPrice(24.5, 'EUR'), `24,50${NB}€`);
  assert.deepEqual(J.productsOf(FICHE).map((p) => [p.id, p.available]), [['p1', true], ['p2', true], ['p3', false]]);
  assert.deepEqual(B.searchItems('carte').map((x) => x.label), ['Google Maps', 'Prestations']);
  assert.deepEqual(B.searchItems('INSTA').map((x) => x.label), ['Instagram', 'Réseaux sociaux']);
});

const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed} / ${results.length} tests passés`);
process.exit(failed ? 1 : 0);
