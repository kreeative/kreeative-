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
  catch (e) { results.push(["FAIL", name]); console.log("  ✗", name, "\n   ", String(e.message).split("\n").slice(0, process.env.VERBOSE ? 14 : 1).join("\n    ")); }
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

test('format 2: a version 1 document is upgraded (its empty blocks go, its nodes stay); a new one is version 3', () => {
  const v1 = JSON.parse(JSON.stringify(D.startDoc('Awa')));
  v1.version = 1; v1.blocks = {};
  const d = D.readDoc(v1);
  assert.equal(d.version, 3);
  assert.equal('blocks' in d, false);
  assert.deepEqual(d.nodes, v1.nodes);
  assert.equal(D.blankDoc().version, 3);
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
  assert.doesNotMatch(R.renderPage(only, { title: 'T', data: DATA }), /<script src|data-jeere-note/);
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

/* ------------------------------------------------------------------ chantier 3: pages, product template, page settings */
const ownKids = (doc, pageId) => doc.nodes[D.pageOf(doc, pageId).root].children.filter((c) => !D.isShared(doc, c));
const allIds = (doc, pageId) => { const out = []; const w = (id) => { out.push(id); (doc.nodes[id].children ?? []).forEach(w); }; w(D.pageOf(doc, pageId).root); return out; };

test('pages: add (empty, with the home page\'s look), duplicate (new ids), rename, reorder, set as home, delete (never the home page)', () => {
  let doc = D.startDoc('Awa');
  const home = doc.pages[0];
  let r = D.addPage(doc, { title: 'À propos' });
  doc = r.doc;
  const about = doc.pages.find((p) => p.id === r.id);
  assert.equal(about.path, '/a-propos/'); assert.equal(about.id, 'a-propos');
  assert.deepEqual(doc.nodes[about.root].style, doc.nodes[home.root].style, 'its background and font are the home page\'s');
  assert.deepEqual(doc.nodes[about.root].children, []);
  r = D.addPage(doc, { from: home.id });
  doc = r.doc;
  const copy = doc.pages.find((p) => p.id === r.id);
  assert.equal(copy.title, 'Accueil copie'); assert.equal(copy.path, '/accueil-copie/');
  assert.deepEqual(doc.pages.map((p) => p.id), ['accueil', 'accueil-copie', 'a-propos'], 'a copy comes just after its page');
  assert.equal(ownKids(doc, copy.id).length, 4);
  assert.equal(allIds(doc, copy.id).filter((id) => allIds(doc, home.id).includes(id)).length, 0, 'every node of the copy is its own');
  assert.equal(R.render(doc, { pageId: copy.id }).html.replace(/n[a-z0-9]{6}/g, 'X'), R.render(doc, { pageId: home.id }).html.replace(/n[a-z0-9]{6}/g, 'X'));
  // a second « À propos »: its own address
  assert.equal(D.addPage(doc, { title: 'À propos' }).doc.pages.at(-1).path, '/a-propos-2/');
  doc = D.updatePage(doc, about.id, { title: 'Notre histoire' });
  assert.equal(doc.pages.find((p) => p.id === about.id).title, 'Notre histoire');
  doc = D.movePage(doc, about.id, -1);
  assert.deepEqual(doc.pages.map((p) => p.id), ['accueil', 'a-propos', 'accueil-copie']);
  doc = D.setHome(doc, about.id);
  assert.equal(doc.pages.find((p) => p.id === about.id).path, '/');
  assert.equal(doc.pages.find((p) => p.id === 'accueil').path, '/ancien-accueil/');
  assert.equal(D.homePage(doc).id, about.id);
  assert.equal(D.removePage(doc, about.id), doc, 'the home page stays');
  const gone = D.removePage(doc, 'accueil-copie');
  assert.equal(gone.pages.length, 2);
  for (const id of allIds(doc, 'accueil-copie')) assert.equal(gone.nodes[id], undefined, 'its nodes go with it');
});

test('addresses: typed as she likes, checked (format, unique, reserved, the home page and the product page fixed)', () => {
  let doc = D.addPage(D.startDoc('Awa'), { title: 'Contact' }).doc;
  assert.equal(D.toPath('À propos d’Awa'), '/a-propos-d-awa/');
  assert.equal(D.toPath(' boutique/Soins du Visage '), '/boutique/soins-du-visage/');
  const set = (p) => { const r = D.setPagePath(doc, 'contact', p); return typeof r === 'string' ? r : r.pages.find((x) => x.id === 'contact').path; };
  assert.equal(set('Nous écrire'), '/nous-ecrire/');
  assert.equal(set('/'), 'taken');
  assert.equal(set(''), 'taken');
  for (const p of ['panier', 'paiement/x', 'confirmation', 'produits', 'produits/p1']) assert.equal(set(p), 'reserved', p);
  doc = D.addPage(doc, { title: 'Équipe' }).doc;
  assert.equal(set('équipe'), 'taken');
  assert.equal(D.checkPath(doc, '/A-B/', 'contact'), 'format');
  assert.equal(D.checkPath(doc, '/a_b/', 'contact'), 'format');
  assert.equal(D.setPagePath(doc, 'accueil', '/autre/'), 'fixed');
  for (const k of ['format', 'reserved', 'taken', 'fixed']) assert.ok(D.PATH_ERROR[k]);
});

test('format 3: a version 2 document opens unchanged (its home page kept); a version 3 one keeps its shared parts and settings', () => {
  const v2 = JSON.parse(JSON.stringify(D.startDoc('Awa'))); v2.version = 2;
  const d = D.readDoc(v2);
  assert.equal(d.version, 3); assert.deepEqual(d.pages, v2.pages); assert.deepEqual(d.nodes, v2.nodes);
  assert.equal(d.shared, undefined); assert.equal(d.site, undefined);
  let doc = D.addPage(D.startDoc('Awa'), { title: 'Contact' }).doc;
  const header = doc.nodes[doc.pages[0].root].children[0];
  doc = D.setSite(D.setShared(doc, header, true, 'accueil'), { favicon: 'https://img.exemple.com/f.png' });
  const back = D.readDoc(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(back.shared, { top: [header], bottom: [] });
  assert.equal(back.site.favicon, 'https://img.exemple.com/f.png');
  // no home page: the first page becomes it
  const odd = JSON.parse(JSON.stringify(doc)); odd.pages[0].path = '/x/';
  assert.equal(D.readDoc(odd).pages[0].path, '/');
});

test('« Sur toutes les pages »: kept once, on every page (new ones too), changed everywhere; detached: each page keeps its copy', () => {
  let doc = D.addPage(D.startDoc('Awa'), { title: 'Contact' }).doc;
  const root = doc.pages[0].root;
  const [header, , , footer] = doc.nodes[root].children;
  doc = D.setShared(doc, header, true, 'accueil');
  doc = D.setShared(doc, footer, true, 'accueil');
  assert.deepEqual(doc.shared, { top: [header], bottom: [footer] });
  const contact = D.pageOf(doc, 'contact');
  assert.deepEqual(doc.nodes[contact.root].children, [header, footer]);
  // a page made after: it has them too, around its own content
  let r = D.addPage(doc, { title: 'Soins' }); doc = r.doc;
  assert.deepEqual(doc.nodes[D.pageOf(doc, r.id).root].children, [header, footer]);
  // what is put at the top of a page goes after the header; at the end, before the footer
  const t = D.makeNode('text', doc.nodes, { text: 'Bonjour' });
  doc = D.insertNodes(doc, contact.root, [t], 0);
  assert.deepEqual(doc.nodes[contact.root].children, [header, t.id, footer]);
  // changed on the contact page: changed on the home page
  const name = doc.nodes[header].children[0];
  doc = D.updateNode(doc, name, { text: 'Awa Beauté Paris' });
  assert.match(R.render(doc, { pageId: 'accueil' }).html, /<header class="n\w+"><p class="n\w+">Awa Beauté Paris<\/p>/);
  assert.match(R.render(doc, { pageId: 'contact' }).html, /Awa Beauté Paris/);
  assert.match(R.css(doc, 'contact'), new RegExp(`\\.n${header}\\{`), 'its style comes with it');
  // its parent is the page being edited
  D.editingRoot(contact.root); assert.equal(D.parentOf(doc, header).id, contact.root);
  D.editingRoot(root); assert.equal(D.parentOf(doc, header).id, root);
  // moved to the bottom: everywhere
  const moved = D.moveNode(doc, header, contact.root, 3);
  assert.deepEqual(moved.shared, { top: [], bottom: [footer, header] });
  assert.deepEqual(moved.nodes[root].children.slice(-2), [footer, header]);
  assert.deepEqual(D.moveNode(doc, header, contact.root, 1).shared, { top: [], bottom: [header, footer] }, 'just before the footer');
  assert.equal(D.moveNode(doc, header, doc.nodes[root].children[1]), doc, 'never into a section');
  assert.equal(D.wrapInStack(doc, [header]).id, null);
  // duplicating a page keeps them (not copied)
  r = D.addPage(doc, { from: 'contact' });
  assert.deepEqual([r.doc.nodes[D.pageOf(r.doc, r.id).root].children[0], r.doc.nodes[D.pageOf(r.doc, r.id).root].children.at(-1)], [header, footer]);
  // deleted: from every page
  const del = D.removeNodes(doc, [footer]);
  assert.deepEqual(del.shared.bottom, []);
  for (const p of del.pages) assert.ok(!del.nodes[p.root].children.includes(footer));
  // deleting a page keeps them
  assert.ok(D.removePage(doc, 'contact').nodes[header]);
  // detached on the contact page: it keeps the header; the others get their own copy
  D.editingRoot(contact.root);
  const off = D.setShared(doc, header, false, 'contact');
  assert.deepEqual(off.shared.top, []);
  assert.equal(off.nodes[off.pages.find((p) => p.id === 'contact').root].children[0], header);
  const homeFirst = off.nodes[root].children[0];
  assert.notEqual(homeFirst, header);
  assert.equal(off.nodes[off.nodes[homeFirst].children[0]].text, 'Awa Beauté Paris');
  D.editingRoot(null);
});

test('links: to a page (it follows its address) and a section of it (its anchor); to an address; to a page gone: none', () => {
  let doc = D.addPage(D.startDoc('Awa'), { title: 'À propos' }).doc;
  const about = D.pageOf(doc, 'a-propos');
  const sec = D.makeNode('stack', doc.nodes, { name: 'Contact', anchor: 'contact' });
  doc = D.insertNodes(doc, about.root, [sec]);
  assert.deepEqual(D.anchorsOf(doc, 'a-propos').map((a) => a.anchor), ['contact']);
  const btn = Object.values(doc.nodes).find((n) => n.text === 'Contact');
  doc = D.updateNode(doc, btn.id, { href: 'page:a-propos#contact' });
  assert.match(R.render(doc).html, /<a href="\/a-propos\/#contact">Contact<\/a>/);
  assert.match(R.render(doc, { pageId: 'a-propos' }).html, /<div class="n\w+" id="contact">/);
  doc = D.setPagePath(doc, 'a-propos', 'notre-histoire');
  assert.match(R.render(doc).html, /<a href="\/notre-histoire\/#contact">/, 'the link follows the page');
  assert.equal(R.linkHref(doc, 'page:accueil'), '/');
  assert.equal(R.linkHref(doc, 'https://wa.me/225'), 'https://wa.me/225');
  assert.equal(R.linkHref(doc, 'javascript:alert(1)'), undefined);
  assert.doesNotMatch(R.render(D.removePage(doc, 'a-propos')).html, /<a /, 'a page gone: no link');
  assert.deepEqual(D.pageLink('page:a-propos#x'), { page: 'a-propos', anchor: 'x' });
  assert.equal(D.pageLink('/a-propos/'), null);
  // an anchor is not copied with Ctrl D (it is one place of the page)
  const dup = D.duplicateNodes(doc, [sec.id]);
  assert.equal(dup.doc.nodes[dup.ids[0]].anchor, undefined);
});

const FICHE3 = { ...FICHE, products: [
  { id: 'p1', name: 'Beurre de karité', price: 7000, description: 'Pur, non raffiné, du Burkina.', images: ['https://img.exemple.com/karite.jpg', 'https://img.exemple.com/karite-2.jpg', 'https://img.exemple.com/karite-3.jpg'], category: 'Soins' },
  ...FICHE.products.slice(1),
] };
const DATA3 = { ...DATA, fiche: FICHE3 };
function withTemplate(doc = D.startDoc('Awa Beauté')) {
  const r = D.addPage(doc, { title: 'Page produit', root: B.productPageNodes(doc.nodes), path: '/produits/', kind: 'product' });
  return r.doc;
}

test('product template: drawn once per product with its photos, name, price, description, one less / one more, add to the cart', () => {
  const doc = withTemplate();
  const tpl = D.productTemplate(doc);
  assert.equal(tpl.path, '/produits/'); assert.equal(D.pageOf(doc, tpl.id).kind, 'product');
  const html = R.renderPage(doc, { title: 'Awa Beauté', pageId: tpl.id, data: DATA3, product: 'p1', origin: 'https://awa-beaute.store.jehre.com', path: '/produits/p1/' });
  assert.match(html, /<div class="n\w+" data-jeere-product="p1" data-jeere-page>/);
  assert.match(html, /<h1 class="n\w+" data-jeere-name>Beurre de karité<\/h1>/);
  assert.match(html, new RegExp(`data-jeere-price data-jeere-amount="7000">7${NB}000${NB}FCFA<`));
  assert.match(html, /data-jeere-desc>Pur, non raffiné, du Burkina\.</);
  assert.match(html, /<img class="n\w+" data-jeere-photo src="https:\/\/img\.exemple\.com\/karite\.jpg" alt="Beurre de karité"/);
  assert.equal((html.match(/class="jeere-thumb"/g) ?? []).length, 3, 'her three photos, small');
  assert.match(html, /<div class="n\w+" data-jeere-gallery>/);
  assert.match(html, /<button class="n\w+" data-jeere-dec type="button" aria-label="Un de moins">/);
  assert.match(html, /<button class="n\w+" data-jeere-inc type="button" aria-label="Un de plus">/);
  assert.match(html, /<button class="n\w+" data-jeere-add type="button"><p class="n\w+">Ajouter au panier<\/p><\/button>/);
  assert.match(html, /jeere-connect\.js" data-store="awa-beaute"/);
  assert.match(html, /\.jeere-thumb\{/);
  // one photo: no gallery; another product: its own words
  const p2 = R.renderPage(doc, { title: 'Awa Beauté', pageId: tpl.id, data: DATA3, product: 'p2' });
  assert.match(p2, /data-jeere-product="p2" data-jeere-page/); assert.match(p2, />Savon noir</);
  assert.doesNotMatch(p2, /class="jeere-thumb"/);
  // the canvas: the product chosen for it, else her first; no store: the example
  assert.match(R.render(D.updatePage(doc, tpl.id, { preview: 'p2' }), { editor: true, pageId: tpl.id, data: DATA3 }).html, />Savon noir</);
  assert.match(R.render(doc, { editor: true, pageId: tpl.id, data: DATA3 }).html, />Beurre de karité</);
  const ex = R.render(doc, { editor: true, pageId: tpl.id }).html;
  assert.match(ex, />Nom du produit</); assert.equal((ex.match(/class="jeere-thumb"/g) ?? []).length, 3);
  // a product gone: the block is left out
  assert.doesNotMatch(R.renderPage(doc, { title: 'A', pageId: tpl.id, data: DATA3, product: 'zz' }), /data-jeere-product/);
});

test('product cards lead to the product\'s page; publish: every page at once, one page per product (40 at most, else one page and ?p=)', () => {
  let doc = withTemplate();
  const made = B.build('products', doc.nodes, DATA3);
  doc = D.insertNodes(doc, doc.pages[0].root, made);
  const about = D.addPage(doc, { title: 'À propos' }); doc = about.doc;
  const home = R.render(doc, { data: DATA3 }).html;
  assert.match(home, /<a class="jl" href="\/produits\/p1\/"><img class="n\w+" data-jeere-photo src="https:\/\/img\.exemple\.com\/karite\.jpg"/);
  assert.match(home, /<p class="n\w+" data-jeere-name><a href="\/produits\/p2\/">Savon noir<\/a><\/p>/);
  assert.doesNotMatch(R.render(doc, { editor: true, data: DATA3 }).html, /href=/, 'the canvas follows no link');
  const site = R.renderSite(doc, { title: 'Awa Beauté', data: DATA3, origin: 'https://awa-beaute.store.jehre.com' });
  assert.equal(site.mode, 'each');
  assert.deepEqual(Object.keys(site.pages), ['/', '/a-propos/', '/produits/', '/produits/p1/', '/produits/p2/', '/produits/p3/']);
  for (const [path, html] of Object.entries(site.pages)) {
    assert.match(html, /^<!doctype html><html lang="fr">/, path);
    assert.match(html, new RegExp(`<link rel="canonical" href="https://awa-beaute\\.store\\.jehre\\.com${path.replace(/\//g, '\\/')}">`), path);
  }
  assert.match(site.pages['/produits/p3/'], /data-jeere-product="p3" data-jeere-page/);
  assert.match(site.pages['/produits/'], /<meta name="robots" content="noindex">/, 'the shared page is not indexed when each product has its own');
  assert.doesNotMatch(site.pages['/produits/p1/'], /noindex/);
  assert.doesNotMatch(site.pages['/a-propos/'], /<script src/, 'a page with no Jehre block carries no script');
  // more than 40: the template alone, and the cards give the product with ?p=
  const many = { ...DATA3, fiche: { ...FICHE3, products: Array.from({ length: 45 }, (_, i) => ({ id: `p${i + 1}`, name: `Produit ${i + 1}`, price: 1000 })) } };
  const big = R.renderSite(doc, { title: 'Awa', data: many });
  assert.equal(big.mode, 'one');
  assert.deepEqual(Object.keys(big.pages), ['/', '/a-propos/', '/produits/']);
  assert.match(big.pages['/'], /href="\/produits\/\?p=p45"/);
  assert.doesNotMatch(big.pages['/produits/'], /noindex/);
  // a product id that cannot be a path: ?p= too
  const odd = { ...DATA3, fiche: { ...FICHE3, products: [{ id: 'P_1', name: 'Pagne', price: 9000 }] } };
  const o = R.renderSite(doc, { title: 'Awa', data: odd });
  assert.deepEqual(Object.keys(o.pages), ['/', '/a-propos/', '/produits/']);
  assert.match(o.pages['/'], /href="\/produits\/\?p=P_1"/);
  // the preview: any address of the site
  assert.match(R.pageAt(doc, '/produits/?p=p2', { title: 'A', data: DATA3 }), /data-jeere-product="p2" data-jeere-page/);
  assert.match(R.pageAt(doc, '/produits/p3/', { title: 'A', data: DATA3 }), /data-jeere-product="p3"/);
  assert.match(R.pageAt(doc, '/a-propos/', { title: 'A', data: DATA3 }), /<title>À propos · A<\/title>/);
  assert.equal(R.pageAt(doc, '/nulle-part/', { title: 'A', data: DATA3 }), null);
  // no template: cards are not links
  assert.doesNotMatch(R.render(D.removePage(doc, D.productTemplate(doc).id), { data: DATA3 }).html, /href="\/produits/);
});

test('the <head>: title, description, canonical, social cards, icon, colour, language, noindex; JSON-LD Store and Product', () => {
  let doc = withTemplate();
  doc = D.addPage(doc, { title: 'À propos' }).doc;
  doc = D.setPageMeta(doc, 'a-propos', { title: 'Notre histoire', description: 'Awa fait ses soins à la main, à Abidjan.', image: 'https://img.exemple.com/atelier.jpg', noindex: true, lang: 'en' });
  doc = D.setSite(doc, { favicon: 'https://img.exemple.com/fav.png', themeColor: '#F3E9DC' });
  const o = { title: 'Awa Beauté', data: DATA3, origin: 'https://awa-beaute.store.jehre.com' };
  const a = R.renderPage(doc, { ...o, pageId: 'a-propos' });
  assert.match(a, /^<!doctype html><html lang="en">/);
  assert.match(a, /<title>Notre histoire<\/title><meta name="description" content="Awa fait ses soins à la main, à Abidjan\.">/);
  assert.match(a, /<meta name="robots" content="noindex">/);
  assert.match(a, /<link rel="canonical" href="https:\/\/awa-beaute\.store\.jehre\.com\/a-propos\/">/);
  assert.match(a, /<link rel="icon" href="https:\/\/img\.exemple\.com\/fav\.png">/);
  assert.match(a, /<meta name="theme-color" content="#F3E9DC">/);
  for (const [k, v] of [['og:type', 'website'], ['og:title', 'Notre histoire'], ['og:url', 'https://awa-beaute.store.jehre.com/a-propos/'], ['og:image', 'https://img.exemple.com/atelier.jpg'], ['og:site_name', 'Awa Beauté'], ['og:locale', 'en_US']]) {
    assert.match(a, new RegExp(`<meta property="${k}" content="${v.replace(/[./]/g, '\\$&')}">`), k);
  }
  assert.match(a, /<meta name="twitter:card" content="summary_large_image">/);
  const ld = [...a.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  assert.deepEqual(ld[0], { '@context': 'https://schema.org', '@type': 'Store', name: 'Awa Beauté', url: 'https://awa-beaute.store.jehre.com/', image: 'https://img.exemple.com/atelier.jpg', address: 'Cocody, Abidjan', telephone: '+2250707070707' });
  // the home page: the site's name; no description: none
  const h = R.renderPage(doc, { ...o, pageId: 'accueil' });
  assert.match(h, /<title>Awa Beauté<\/title>/); assert.doesNotMatch(h, /name="description"|noindex/);
  assert.match(h, /<html lang="fr">/);
  // a product's page: its name, its description, its photo, and the Product
  const p = R.renderPage(doc, { ...o, pageId: D.productTemplate(doc).id, product: 'p1', path: '/produits/p1/' });
  assert.match(p, /<title>Beurre de karité · Awa Beauté<\/title><meta name="description" content="Pur, non raffiné, du Burkina\.">/);
  assert.match(p, /<meta property="og:type" content="product">/);
  assert.match(p, /<meta property="og:image" content="https:\/\/img\.exemple\.com\/karite\.jpg">/);
  const pl = [...p.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  assert.deepEqual(pl[1], {
    '@context': 'https://schema.org', '@type': 'Product', name: 'Beurre de karité', sku: 'p1', description: 'Pur, non raffiné, du Burkina.',
    image: ['https://img.exemple.com/karite.jpg', 'https://img.exemple.com/karite-2.jpg', 'https://img.exemple.com/karite-3.jpg'], category: 'Soins',
    offers: { '@type': 'Offer', price: '7000', priceCurrency: 'XOF', availability: 'https://schema.org/InStock', url: 'https://awa-beaute.store.jehre.com/produits/p1/' },
  });
  const out = R.renderPage(doc, { ...o, pageId: D.productTemplate(doc).id, product: 'p3' });
  assert.match(out, /"availability":"https:\/\/schema\.org\/OutOfStock"/);
  // the template's title with {produit}
  const t2 = D.setPageMeta(doc, D.productTemplate(doc).id, { title: '{produit} — fait main' });
  assert.match(R.renderPage(t2, { ...o, pageId: D.productTemplate(t2).id, product: 'p2' }), /<title>Savon noir — fait main<\/title>/);
  // never a script in a value
  const bad = D.setPageMeta(doc, 'a-propos', { title: '</title><script>alert(1)</script>' });
  assert.doesNotMatch(R.renderPage(bad, { ...o, pageId: 'a-propos' }), /<script>alert/);
  // meta settings: set, then removed
  assert.equal(D.setPageMeta(D.setPageMeta(doc, 'accueil', { title: 'X' }), 'accueil', { title: undefined }).pages[0].meta, undefined);
});

const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed} / ${results.length} tests passés`);
process.exit(failed ? 1 : 0);
