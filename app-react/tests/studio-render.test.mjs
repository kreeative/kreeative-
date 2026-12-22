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
  ['lib/studio/embed.ts', 'embed.ts'], ['lib/studio/blocks.ts', 'blocks.ts'], ['lib/studio/iconNames.ts', 'iconNames.ts'], ['lib/fonts.ts', 'fonts.ts'], ['components/ui/icons.ts', 'icons.ts'],
  ['lib/studio/fx.ts', 'fx.ts'], ['lib/studio/assets.ts', 'assets.ts'], ['lib/studio/vector.ts', 'vector.ts'], ['lib/studio/rich.ts', 'rich.ts'], ['lib/studio/a11y.ts', 'a11y.ts'],
  ['lib/studio/library.ts', 'library.ts'], ['lib/studio/widgets.ts', 'widgets.ts'], ['lib/studio/sections.ts', 'sections.ts'], ['lib/studio/cms.ts', 'cms.ts'],
  ['lib/studio/i18n.ts', 'i18n.ts'], ['lib/studio/redirects.ts', 'redirects.ts'], ['lib/studio/checks.ts', 'checks.ts']];
for (const [from, to] of COPY) {
  writeFileSync(join(dir, to), readFileSync(SRC + '../' + from, 'utf8')
    .replace(/from '\.\/(doc|history|render|jehre|embed|blocks|iconNames|fx|assets|vector|rich|a11y|library|widgets|sections|cms|i18n|redirects|checks)'/g, "from './$1.ts'").replace(/from '\.\.\/fonts'/g, "from './fonts.ts'")
    .replace(/from '\.\.\/\.\.\/components\/ui\/icons'/g, "from './icons.ts'"));
}
const D = await import(join(dir, 'doc.ts'));
const H = await import(join(dir, 'history.ts'));
const R = await import(join(dir, 'render.ts'));
const J = await import(join(dir, 'jehre.ts'));
const E = await import(join(dir, 'embed.ts'));
const B = await import(join(dir, 'blocks.ts'));
const A = await import(join(dir, 'assets.ts'));
const F = await import(join(dir, 'fx.ts'));
const V = await import(join(dir, 'vector.ts'));
const RT = await import(join(dir, 'rich.ts'));
const AY = await import(join(dir, 'a11y.ts'));
const L = await import(join(dir, 'library.ts'));
const W = await import(join(dir, 'widgets.ts'));
const S = await import(join(dir, 'sections.ts'));
const C = await import(join(dir, 'cms.ts'));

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

test('format 2: a version 1 document is upgraded (its empty blocks go, its nodes stay); a new one is version 8', () => {
  const v1 = JSON.parse(JSON.stringify(D.startDoc('Awa')));
  v1.version = 1; v1.blocks = {};
  const d = D.readDoc(v1);
  assert.equal(d.version, 8);
  assert.equal('blocks' in d, false);
  assert.deepEqual(d.nodes, v1.nodes);
  assert.equal(D.blankDoc().version, 8);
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
  assert.match(pub, /<button class="n\w+" data-jeere-add type="button"><span class="n\w+">Ajouter<\/span><\/button>/, 'inside a button: phrasing content only');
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
  assert.deepEqual(B.searchItems('carte').map((x) => x.label), ['Google Maps', 'Prestations', 'Contact']);
  assert.deepEqual(B.searchItems('INSTA').map((x) => x.label), ['Réseaux sociaux', 'Instagram', 'Réseaux de la boutique']);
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
  assert.equal(d.version, 8); assert.deepEqual(d.pages, v2.pages); assert.deepEqual(d.nodes, v2.nodes);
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
  assert.match(html, /<button class="n\w+" data-jeere-add type="button"><span class="n\w+">Ajouter au panier<\/span><\/button>/);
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

/* ------------------------------------------------------------------ chantier 4: effects, components, styles, code */
const nodeOf = (doc, name) => Object.values(doc.nodes).find((n) => n.name === name);
const titleOf = (doc) => Object.values(doc.nodes).find((n) => n.tag === 'h1');

test('effects: an appear is pure CSS behind .fx-on and prefers-reduced-motion; the page carries the tiny script; no-JS shows everything', () => {
  let doc = D.startDoc('Awa');
  const t = titleOf(doc);
  doc = D.setStyle(doc, [t.id], 'base', { appear: { kind: 'up', dur: 700, delay: 100, ease: 'out' } });
  const r = R.render(doc);
  assert.match(r.html, new RegExp(`<h1 class="n${t.id}" data-fx="a">`));
  assert.match(r.css, new RegExp(`@media \\(prefers-reduced-motion: no-preference\\)\\{[^@]*\\.fx-on \\.n${t.id}:not\\(\\.fx-in\\)\\{opacity:0;translate:0 24px\\}`));
  assert.match(r.css, new RegExp(`\\.fx-on \\.n${t.id}\\.fx-in:not\\(\\.fx-done\\)\\{transition:opacity 700ms cubic-bezier\\(0,0,\\.2,1\\) 100ms`));
  // never hidden outside .fx-on (what the script adds), never under reduced motion
  assert.doesNotMatch(r.css.replace(/@media \(prefers-reduced-motion: no-preference\)\{[^@]*\}\}/g, ''), new RegExp(`\\.n${t.id}[^{]*\\{[^}]*opacity:0`));
  const page = R.renderPage(doc, { title: 'Awa' });
  assert.match(page, /<script>\(function\(\)\{var w=window,d=document,h=d\.documentElement;if\(!\('IntersectionObserver' in w\)/);
  assert.match(page, /prefers-reduced-motion: reduce/);
  assert.match(page, /classList\.add\('fx-on'\)/);
  assert.ok(page.indexOf('<script>(function(){var w') < page.indexOf('<body>'), 'in the head: fx-on is set before the body is drawn');
  // the editor shows the final state (nothing hidden, nothing marked); « Lire les animations » plays them
  const ed = R.render(doc, { editor: true });
  assert.doesNotMatch(ed.html, /data-fx=/); assert.doesNotMatch(ed.css, /fx-on/);
  const play = R.render(doc, { editor: true, fx: 'play' });
  assert.match(play.html, /data-fx="a"/); assert.match(play.css, /\.fx-on/);
  // a page without an appear or a scroll effect has no script
  assert.doesNotMatch(R.renderPage(D.startDoc('Awa'), { title: 'Awa' }), /<script/);
  // per size: none on the phone
  const ph = D.setStyle(doc, [t.id], 'phone', { appear: { kind: 'none' } });
  assert.match(R.css(ph), new RegExp(`@media \\(max-width: 809px\\) and \\(prefers-reduced-motion: no-preference\\)\\{\\.fx-on \\.n${t.id}:not\\(\\.fx-in\\)\\{opacity:1;translate:none;scale:none\\}`));
  // the script is valid JavaScript
  new Function(F.FX_JS);
});

test('effects: « Décaler les enfants » plays the container\'s appear on each child, one after the other', () => {
  let doc = D.startDoc('Awa');
  const hero = nodeOf(doc, 'Bannière');
  doc = D.setStyle(doc, [hero.id], 'base', { appear: { kind: 'fade', dur: 500 }, stagger: 150 });
  const css = R.css(doc);
  const [a, b] = hero.children;
  assert.match(css, new RegExp(`\\.fx-on \\.n${a}\\.fx-in:not\\(\\.fx-done\\)\\{transition:opacity 500ms [^ ]+ 0ms`));
  assert.match(css, new RegExp(`\\.fx-on \\.n${b}\\.fx-in:not\\(\\.fx-done\\)\\{transition:opacity 500ms [^ ]+ 150ms`));
  assert.doesNotMatch(css, new RegExp(`\\.fx-on \\.n${hero.id}:not`), 'the container itself stays');
});

test('effects: hover and press (transition, transform, colours, shadow), a loop, a ticker, parallax and a scroll-linked fade', () => {
  let doc = D.startDoc('Awa');
  const t = titleOf(doc), hero = nodeOf(doc, 'Bannière'), head = nodeOf(doc, 'En-tête');
  doc = D.setStyle(doc, [hero.id], 'base', { hover: { scale: 104, y: -4, fill: '#FFEEDD', shadow: 24 }, press: { scale: 97, opacity: 80 }, fxDur: 300, fxEase: 'spring' });
  doc = D.setStyle(doc, [t.id], 'base', { loop: { kind: 'float', dur: 4 }, scroll: { parallax: 30, kind: 'fade', from: 20, to: 100 } });
  doc = D.setStyle(doc, [head.id], 'base', { loop: { kind: 'ticker', dur: 25 } });
  const r = R.render(doc);
  assert.match(r.css, new RegExp(`\\.n${hero.id}:hover,\\.n${hero.id}\\.fx-hold\\{transform:translate\\(0px,-4px\\) scale\\(1\\.04\\);background-color:#FFEEDD;box-shadow:0 8px 24px rgba\\(0,0,0,\\.18\\)\\}`));
  assert.match(r.css, new RegExp(`\\.n${hero.id}:active\\{opacity:0\\.8;transform:scale\\(0\\.97\\)\\}`));
  assert.match(r.css, new RegExp(`\\.n${hero.id}\\{transition:opacity 300ms cubic-bezier\\(\\.34,1\\.56,\\.64,1\\)`));
  assert.match(r.css, new RegExp(`\\.n${t.id}\\{animation:fx-float 4s ease-in-out infinite\\}`));
  assert.match(r.css, /@keyframes fx-float\{/);
  assert.match(r.css, new RegExp(`\\.n${t.id}\\{--fx-ps:0\\.3\\}`));
  assert.match(r.css, new RegExp(`@supports \\(animation-timeline: view\\(\\)\\)\\{@media \\(prefers-reduced-motion: no-preference\\)\\{\\.n${t.id}\\{animation:fx-sc-${t.id}-base linear both;animation-timeline:view\\(\\)`));
  assert.match(r.html, new RegExp(`<h1 class="n${t.id}" data-fx="s p">`));
  // the ticker: its children twice in a track, the copy hidden from readers
  assert.match(r.html, new RegExp(`<header class="n${head.id}"><div class="fx-track"><div class="fx-set">.*</div><div class="fx-set" aria-hidden="true">`));
  assert.match(r.css, new RegExp(`\\.n${head.id}>\\.fx-track\\{animation:fx-ticker 25s linear infinite\\}`));
  // every movement is under prefers-reduced-motion: no-preference
  const motionFree = r.css.replace(/@media [^{]*prefers-reduced-motion: no-preference\)\{([^{}]*\{[^{}]*\})*\}/g, '').replace(/@supports[^]*?\}\}\}/g, '');
  assert.doesNotMatch(motionFree, /animation:fx-|transition:/);
  // the editor (final state): no movement, no hover; an instance in its « Survol » look keeps it (.fx-hold)
  const ed = R.render(doc, { editor: true });
  assert.doesNotMatch(ed.css, /:hover|animation:|transition:/);
  assert.match(ed.css, new RegExp(`\\.n${hero.id}\\.fx-hold\\{`));
  assert.doesNotMatch(ed.html, /fx-track/);
  assert.match(R.render(doc, { editor: true, hold: [hero.id] }).html, new RegExp(`class="n${hero.id} fx-hold"`));
});

test('components: create (Ctrl Alt K), insert instances, edit the primary (every instance follows), overrides kept, detach', () => {
  let doc = D.startDoc('Awa');
  const sec = nodeOf(doc, 'Section');
  const r0 = A.createComponent(doc, [sec.id], 'Carte');
  doc = r0.doc;
  const comp = doc.components[r0.compId];
  assert.equal(comp.name, 'Carte');
  const prim = A.primaryRoot(doc, comp.id);
  assert.equal(doc.nodes[sec.id].instance.of, comp.id);
  assert.equal(doc.nodes[sec.id].master, prim.id);
  assert.equal(doc.pages.length, 1, 'the primary is not a page of the site');
  assert.equal(D.pageOf(doc, 'comp:' + comp.id).root, comp.page);
  // a second instance at the end of the page
  const made = A.makeInstance(doc, comp.id);
  doc = D.insertNodes(doc, doc.pages[0].root, made);
  const inst2 = made[0].id;
  assert.equal(A.instancesOf(doc, comp.id).length, 2);
  // an override of a text in the second instance
  const title2 = D.subtree(doc, inst2).map((x) => doc.nodes[x]).find((n) => n.tag === 'h2');
  doc = D.updateNode(doc, title2.id, { text: 'Nos soins' });
  assert.equal(doc.nodes[title2.id].over.text, 'Nos soins');
  // nothing else changes in an instance: no restyle, no insert, no move, a delete hides
  assert.equal(D.setStyle(doc, [title2.id], 'base', { size: 99 }), doc);
  assert.equal(D.insertNodes(doc, title2.id === inst2 ? inst2 : inst2, [D.makeNode('text', doc.nodes)]), doc);
  const hid = D.removeNodes(doc, [title2.id]);
  assert.equal(hid.nodes[title2.id].hidden, true); assert.equal(hid.nodes[title2.id].over.hidden, true);
  // the primary changes: its title's size and its text, a new text
  const ph2 = D.subtree(doc, prim.id).map((x) => doc.nodes[x]).find((n) => n.tag === 'h2');
  const before = doc;
  doc = D.setStyle(doc, [ph2.id], 'base', { size: 44 });
  doc = D.updateNode(doc, ph2.id, { text: 'Notre histoire' });
  doc = D.insertNodes(doc, prim.id, [D.makeNode('text', doc.nodes, { text: 'Nouveau' })]);
  doc = A.syncComponents(doc, before);
  for (const i of A.instancesOf(doc, comp.id)) {
    const kids = D.subtree(doc, i.id).map((x) => doc.nodes[x]);
    assert.equal(kids.length, D.subtree(doc, prim.id).length, 'the new text is in every instance');
    assert.equal(kids.find((n) => n.tag === 'h2').style.base.size, 44);
  }
  assert.equal(doc.nodes[title2.id].text, 'Nos soins', 'the override stays');
  assert.equal(doc.nodes[D.subtree(doc, sec.id).map((x) => doc.nodes[x]).find((n) => n.tag === 'h2').id].text, 'Notre histoire');
  assert.equal(A.syncComponents(doc, doc), doc, 'nothing to do: the same document');
  // the instance's own place is kept (absolute), the rest follows the primary
  doc = D.setStyle(doc, [inst2], 'base', { padT: 1, maxW: 500 });
  assert.equal(doc.nodes[inst2].style.base.padT, 96, 'padding comes from the primary');
  assert.equal(doc.nodes[inst2].style.base.maxW, 500, 'its size is its own');
  // rendered as ordinary markup
  const html = R.render(doc).html;
  assert.equal((html.match(/Notre histoire/g) ?? []).length, 1); assert.match(html, /Nos soins/);
  // reset an override, detach
  doc = A.resetOverride(doc, title2.id, 'text');
  assert.equal(doc.nodes[title2.id].text, 'Notre histoire');
  doc = A.detachInstance(doc, inst2);
  assert.equal(doc.nodes[inst2].instance, undefined); assert.equal(doc.nodes[title2.id].master, undefined);
  assert.equal(A.instancesOf(doc, comp.id).length, 1);
  // variant « Survol »: the primary root's hover, held by an instance
  const pr = A.primaryRoot(doc, comp.id);
  const b2 = doc;
  doc = A.syncComponents(D.setStyle(doc, [pr.id], 'base', { hover: { fill: '#F5E6D3' } }), b2);
  doc = A.setVariant(doc, sec.id, 'hover');
  assert.match(R.render(doc).html, new RegExp(`class="n${sec.id} fx-hold"`));
  assert.match(R.css(doc), new RegExp(`\\.n${sec.id}:hover,\\.n${sec.id}\\.fx-hold\\{background-color:#F5E6D3\\}`));
  // delete: its instances are detached, its primary goes
  doc = A.removeComponent(doc, comp.id);
  assert.equal(doc.components, undefined); assert.equal(doc.nodes[pr.id], undefined); assert.equal(doc.nodes[sec.id].instance, undefined);
  // never an instance inside a primary, never the page
  assert.equal(A.createComponent(D.startDoc('x'), [D.startDoc('x').pages[0].root]).compId, null);
});

test('text styles and colour tokens: applied, changed everywhere (classes and CSS variables), detached; deleting writes back', () => {
  let doc = D.startDoc('Awa');
  const t = titleOf(doc), h2 = Object.values(doc.nodes).find((n) => n.tag === 'h2');
  let r = A.addTextStyle(doc, t, 'Grand titre');
  doc = r.doc; const ts = r.id;
  assert.equal(doc.textStyles[0].size, 64); assert.equal(doc.textStyles[0].tablet.size, 52); assert.equal(doc.textStyles[0].phone.size, 38);
  doc = A.applyTextStyle(doc, [t.id, h2.id], ts);
  assert.equal(doc.nodes[h2.id].style.base.size, undefined, 'its own size goes: the style shows');
  let out = R.render(doc);
  assert.match(out.html, new RegExp(`<h2 class="n${h2.id} ts-${ts}">`));
  assert.match(out.css, new RegExp(`\\.ts-${ts}\\{font-family:'Poppins', sans-serif;font-weight:600;font-size:64px`));
  assert.match(out.css, new RegExp(`@media \\(max-width: 809px\\)\\{\\.ts-${ts}\\{font-size:38px`));
  assert.ok(out.css.indexOf(`.ts-${ts}{`) < out.css.indexOf(`.n${h2.id}{`), 'the style first: her own values win');
  doc = A.updateTextStyle(doc, ts, { size: 70 });
  assert.match(R.css(doc), new RegExp(`\\.ts-${ts}\\{[^}]*font-size:70px`));
  // a colour token
  const c = A.addColor(doc, '#7A4B2A', 'Cacao');
  doc = c.doc;
  doc = D.setStyle(doc, [h2.id], 'base', { color: A.tokenRef(c.id) });
  doc = D.setStyle(doc, [nodeOf(doc, 'Bannière').id], 'base', { fill: A.tokenRef(c.id), hover: { fill: A.tokenRef(c.id) } });
  doc = A.updateTextStyle(doc, ts, { color: A.tokenRef(c.id) });
  out = R.render(doc);
  assert.match(out.css, new RegExp(`:root\\{--c-${c.id}:#7A4B2A\\}`));
  assert.match(out.css, new RegExp(`\\.n${h2.id}\\{[^}]*color:var\\(--c-${c.id}\\)`));
  assert.match(out.css, new RegExp(`\\.ts-${ts}\\{[^}]*color:var\\(--c-${c.id}\\)`));
  doc = A.updateColor(doc, c.id, { value: '#123456' });
  assert.match(R.css(doc), new RegExp(`--c-${c.id}:#123456`));
  assert.equal(A.colorUses(doc, c.id), 4);
  assert.equal(A.colorValue(doc, A.tokenRef(c.id)), '#123456');
  // detach the text style: its values are the text's own
  doc = A.detachTextStyle(doc, [h2.id]);
  assert.equal(doc.nodes[h2.id].textStyle, undefined); assert.equal(doc.nodes[h2.id].style.base.size, 70); assert.equal(doc.nodes[h2.id].style.phone.size, 38);
  // deleting the token writes its value back everywhere
  doc = A.removeColor(doc, c.id);
  assert.equal(doc.colors, undefined);
  assert.equal(doc.nodes[nodeOf(doc, 'Bannière').id].style.base.fill, '#123456');
  assert.equal(doc.nodes[nodeOf(doc, 'Bannière').id].style.base.hover.fill, '#123456');
  assert.doesNotMatch(R.css(doc), /var\(--c-/);
  // a deleted style: its texts keep the look
  doc = A.removeTextStyle(doc, ts);
  assert.equal(doc.nodes[t.id].style.base.size, 70); assert.equal(doc.textStyles, undefined);
});

test('code: the « Code » panel gives a node\'s HTML and CSS; custom CSS is made safe; tracking only from checked IDs', () => {
  let doc = D.startDoc('Awa');
  const hero = nodeOf(doc, 'Bannière');
  const code = R.nodeCode(doc, hero.id);
  assert.match(code.html, /^<section class="n\w+">\n  <h1 class="n\w+">Awa<\/h1>/);
  assert.match(code.css, new RegExp(`^\\.n${hero.id} \\{\\n  display: flex;`));
  assert.match(code.css, /@media \(max-width: 809px\) \{\n  \.n\w+ \{\n    padding: /);
  assert.doesNotMatch(code.html, /data-sid/);
  // sanitised CSS
  const bad = 'body{color:red}</style><script>alert(1)</script>@import url("http://evil.test/x.css");@import url("https://fonts.googleapis.com/css2?family=Inter");.a{width:expression(alert(1));background:url(javascript:alert(1));behavior:url(x.htc)}';
  const s = A.sanitizeCss(bad);
  assert.doesNotMatch(s.css, /<|\/style|http:\/\/evil|expression\(|javascript:|behavior/i);
  assert.match(s.css, /@import url\("https:\/\/fonts\.googleapis\.com/);
  assert.match(s.css, /body\{color:red\}/);
  assert.ok(s.removed.includes('</style>') && s.removed.includes('@import') && s.removed.includes('expression()'));
  doc = A.setCode(doc, { css: bad });
  const page = R.renderPage(doc, { title: 'Awa' });
  assert.doesNotMatch(page, /<script>alert|http:\/\/evil|expression\(/);
  assert.match(page, /<style>@import url\("https:\/\/fonts\.googleapis\.com\/css2\?family=Inter"\);\*,/, 'an https @import goes first');
  assert.match(page, /body\{color:red\}[^<]*<\/style><\/head>/);
  // even a document written by hand is cleaned when drawn
  assert.doesNotMatch(R.renderPage({ ...doc, code: { css: 'a{}</style><script>x()</script>' } }, { title: 'Awa' }), /<script>x/);
  // tracking: checked IDs only, never in the preview
  assert.equal(A.validTrackingId('ga4', 'G-AB12CD34EF'), true);
  assert.equal(A.validTrackingId('ga4', "G-1');alert(1)//"), false);
  assert.equal(A.validTrackingId('metaPixel', '123456789012345'), true);
  assert.equal(A.validTrackingId('tiktokPixel', 'C4ABCDEF1234567890'), true);
  doc = A.setCode(doc, { ga4: 'g-ab12cd34ef', metaPixel: '123456789012345', tiktokPixel: 'nope<script>' });
  assert.deepEqual([doc.code.ga4, doc.code.metaPixel, doc.code.tiktokPixel], ['G-AB12CD34EF', '123456789012345', undefined]);
  const pub = R.renderPage(doc, { title: 'Awa' });
  assert.match(pub, /googletagmanager\.com\/gtag\/js\?id=G-AB12CD34EF/);
  assert.match(pub, /fbq\('init','123456789012345'\)/);
  assert.doesNotMatch(pub, /ttq\.load/);
  assert.doesNotMatch(R.renderPage({ ...doc, code: { ga4: "G-X');alert(1);//" } }, { title: 'Awa' }), /alert/);
  assert.doesNotMatch(R.pageAt(doc, '/', { title: 'Awa' }), /googletagmanager|fbq/, 'never in the preview');
});

test('format 4: a version 3 document opens unchanged (no effects, no resources); a version 4 one keeps its resources', () => {
  const v3 = JSON.parse(JSON.stringify(D.startDoc('Awa'))); v3.version = 3;
  const d = D.readDoc(v3);
  assert.equal(d.version, 8); assert.deepEqual(d.nodes, v3.nodes);
  assert.equal(d.components, undefined); assert.equal(d.textStyles, undefined); assert.equal(d.colors, undefined); assert.equal(d.code, undefined);
  let doc = D.startDoc('Awa');
  doc = A.createComponent(doc, [nodeOf(doc, 'Section').id], 'Bloc').doc;
  doc = A.addColor(doc, '#ABCDEF', 'Ciel').doc;
  doc = A.addTextStyle(doc, titleOf(doc)).doc;
  doc = A.setCode(doc, { css: '.x{color:red}' });
  const back = D.readDoc(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(back.components, doc.components); assert.deepEqual(back.colors, doc.colors); assert.deepEqual(back.textStyles, doc.textStyles); assert.deepEqual(back.code, doc.code);
  assert.equal(D.readDoc({ ...JSON.parse(JSON.stringify(doc)), colors: [{ id: 'abcdef', name: 'x', value: 'red;}' }] }).colors, undefined, 'a broken colour is dropped');
});

/* ------------------------------------------------------------------ chantier 5 */
const pageWith = (made, style = {}) => {
  const doc = D.blankDoc();
  const root = doc.pages[0].root;
  const n = { ...made, style: { base: { ...made.style?.base, ...style } } };
  doc.nodes[n.id] = n;
  doc.nodes[root] = { ...doc.nodes[root], children: [n.id] };
  return { doc, n };
};
const ruleOf = (css, id, extra = '') => { const m = new RegExp(`\\.n${id}${extra.replace(/[>]/g, '\\>')}\\{([^}]*)\\}`).exec(css); return m ? m[1] : ''; };
const balanced = (css) => { let d = 0; for (const ch of css) { if (ch === '{') d++; if (ch === '}') d--; if (d < 0) return false; } return d === 0; };
const cleanCss = (css) => balanced(css) && !/undefined|NaN|\[object|;;|:;/.test(css);

test('vectors: an oval, a polygon, a star and a pen path are ONE inline SVG path (0–100 box, stretched, outline kept); fill and stroke on the path', () => {
  const v = (vector, style = {}) => pageWith(D.makeNode('vector', {}, { vector }), style);
  assert.equal(V.vectorPath({ kind: 'oval' }), 'M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z');
  const hex = V.vectorPath({ kind: 'polygon', sides: 6 });
  assert.equal((hex.match(/L/g) ?? []).length, 5, 'six corners');
  assert.match(hex, /^M50 0L/, 'the first corner at the top');
  const star = V.vectorPath({ kind: 'star', points: 5, depth: 40 });
  assert.equal((star.match(/L/g) ?? []).length, 9, 'ten corners: five points, five hollows');
  assert.match(star, /Z$/);
  const pts = [{ x: 0, y: 100 }, { x: 50, y: 0, ix: 20, iy: 0, ox: 80, oy: 0 }, { x: 100, y: 100 }];
  assert.equal(V.pointsPath(pts, false), 'M0 100C0 100 20 0 50 0C80 0 100 100 100 100');
  assert.equal(V.pointsPath(pts, true), 'M0 100C0 100 20 0 50 0C80 0 100 100 100 100L0 100Z');
  assert.equal(V.vectorPath({ kind: 'path', pts: [{ x: 'a', y: 1 }, { x: 1, y: 2 }, null] }), 'M1 2', 'points that are not figures are dropped');
  const f = V.fitPoints([{ x: 100, y: 50 }, { x: 300, y: 250, ix: 200, iy: 300 }]);
  assert.deepEqual([f.left, f.top, f.w, f.h], [100, 50, 200, 250]);
  assert.deepEqual(f.pts[1], { x: 100, y: 80, ix: 50, iy: 100 });
  const { doc, n } = v({ kind: 'star', points: 5 }, { fills: [{ kind: 'solid', color: '#E8467C' }], stroke: { width: 2, color: '#111111', style: 'dashed' } });
  const r = R.render(doc);
  assert.match(r.html, new RegExp(`<span class="n${n.id}"><svg class="vx" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M50 0L[^"]+Z" vector-effect="non-scaling-stroke"/></svg></span>`));
  const path = ruleOf(r.css, n.id, '>svg>path');
  assert.match(path, /fill:#E8467C/); assert.match(path, /stroke:#111111/); assert.match(path, /stroke-width:2px/); assert.match(path, /stroke-dasharray:6px 4px/);
  assert.doesNotMatch(ruleOf(r.css, n.id), /background-color|border/, 'a vector\'s colours are its path\'s, not a box');
  const ed = R.render(D.readDoc(JSON.parse(JSON.stringify(v({ kind: 'path', pts, closed: true }).doc))), { editor: true });
  assert.match(ed.html, /data-pts="\[\{&quot;x&quot;:0/, 'the canvas knows a path\'s points (to edit them)');
  assert.match(ed.html, /data-closed="1"/);
  assert.ok(cleanCss(r.css));
});

test('fills: several layers (the first on top), a linear and a radial gradient, an image (fit, tile, focal point), a video behind the content; a hidden layer is not drawn; an old document keeps its colour', () => {
  const box = D.makeNode('stack', {});
  const { doc } = pageWith(box, { fills: [
    { kind: 'linear', angle: 90, stops: [{ c: '#FF000080', p: 0 }, { c: '#0000FF', p: 100 }] },
    { kind: 'image', src: 'https://img.exemple.com/a.jpg', fit: 'tile', fx: 20, fy: 80 },
    { kind: 'radial', stops: [{ c: '#FFFFFF', p: 0 }], fx: 30, fy: 40, off: true },
    { kind: 'video', src: 'https://cdn.exemple.com/fond.mp4' },
    { kind: 'solid', color: '#F5F5F3' },
  ] });
  const r = R.render(doc);
  const d = ruleOf(r.css, box.id);
  assert.match(d, /background-color:#F5F5F3/, 'the bottom plain colour is the background colour (a hover colour still changes it)');
  assert.match(d, /background-image:linear-gradient\(90deg,#FF000080 0%,#0000FF 100%\),url\("https:\/\/img\.exemple\.com\/a\.jpg"\)/);
  assert.match(d, /background-size:auto,auto/); assert.match(d, /background-position:0 0,20% 80%/); assert.match(d, /background-repeat:repeat,repeat/);
  assert.doesNotMatch(d, /radial/, 'a hidden layer is not drawn');
  assert.match(d, /isolation:isolate/);
  assert.match(r.html, /<video class="fv" src="https:\/\/cdn\.exemple\.com\/fond\.mp4" autoplay muted loop playsinline preload="metadata" aria-hidden="true"><\/video>/);
  const { doc: d2 } = pageWith(D.makeNode('stack', {}), { fills: [{ kind: 'radial', stops: [{ c: '#111111', p: 0 }, { c: '#F5F5F3', p: 100 }], fx: 30, fy: 70 }, { kind: 'image', src: 'javascript:alert(1)' }] });
  const c2 = R.render(d2).css;
  assert.match(c2, /radial-gradient\(circle at 30% 70%,#111111 0%,#F5F5F3 100%\)/);
  assert.doesNotMatch(c2, /javascript/);
  const old = D.startDoc('Awa');
  const hero = Object.values(old.nodes).find((x) => x.name === 'Bannière');
  assert.match(ruleOf(R.render(old).css, hero.id), /background-color:#F5F5F3/, 'a version 4 fill still draws');
  assert.ok(cleanCss(r.css) && cleanCss(c2));
});

test('stroke: inside (a border), centre and outside (an outline that never moves the content), dashed or dotted, per side; shadows (inner, outer, on a text), blur, backdrop blur, corners one by one', () => {
  const css = (style, type = 'frame') => { const n = D.makeNode(type, {}); return ruleOf(R.render(pageWith(n, style).doc).css, n.id); };
  assert.match(css({ stroke: { width: 2, color: '#111111' } }), /border:2px solid #111111/);
  const c = css({ stroke: { width: 4, color: '#3657FF', align: 'center', style: 'dotted' } });
  assert.match(c, /outline:4px dotted #3657FF/); assert.match(c, /outline-offset:-2px/);
  assert.match(css({ stroke: { width: 3, align: 'outside', style: 'dashed' } }), /outline:3px dashed #111111;outline-offset:0px/);
  const sides = css({ stroke: { sides: [0, 2, 4, 0], color: '#E3E3E3' } });
  assert.match(sides, /border-style:solid;border-color:#E3E3E3;border-width:0px 2px 4px 0px/);
  const fx = css({ shadows: [{ x: 0, y: 8, blur: 24, color: '#0000002E' }, { x: 0, y: 0, blur: 0, spread: 1, color: '#FFFFFF', inset: true }, { x: 9, off: true }], blur: 4, backdrop: 12, radii: [16, 16, 0, 0] });
  assert.match(fx, /box-shadow:0px 8px 24px 0px #0000002E,inset 0px 0px 0px 1px #FFFFFF/);
  assert.doesNotMatch(fx, /9px/, 'a hidden shadow is not drawn');
  assert.match(fx, /filter:blur\(4px\)/); assert.match(fx, /backdrop-filter:blur\(12px\)/); assert.match(fx, /-webkit-backdrop-filter:blur\(12px\)/);
  assert.match(fx, /border-radius:16px 16px 0px 0px/);
  assert.match(css({ shadows: [{ x: 1, y: 2, blur: 3, color: '#000000' }, { inset: true, blur: 9 }] }, 'text'), /text-shadow:1px 2px 3px #000000[;}]?/, 'a text: text-shadow, no inner shadow');
  assert.match(css({ borderWidth: 1, borderColor: '#111111' }), /border:1px solid #111111/, 'an old border still draws');
});

test('position, size, text, cursor, transforms: pins (right, bottom, centre), vw / vh, overflow, underline, small caps, balance, max lines, a custom cursor, rotate / scale / flip / skew / perspective / origin', () => {
  const css = (style, type = 'frame') => { const n = D.makeNode(type, {}); return ruleOf(R.render(pageWith(n, style).doc).css, n.id); };
  const br = css({ position: 'absolute', pin: 'br', right: 24, bottom: 16 });
  assert.match(br, /right:24px/); assert.match(br, /bottom:16px/); assert.doesNotMatch(br, /left:|top:/);
  const mc = css({ position: 'fixed', pin: 'mc', left: 10, top: 0 });
  assert.match(mc, /left:calc\(50% \+ 10px\)/); assert.match(mc, /top:calc\(50% \+ 0px\)/); assert.match(mc, /translate:-50% -50%/);
  const vw = css({ widthMode: 'vw', width: 50, heightMode: 'vh', height: 100 });
  assert.match(vw, /width:50vw/); assert.match(vw, /height:100vh/);
  assert.match(css({ overflow: 'scroll' }), /overflow:auto/);
  assert.match(css({ overflow: 'hidden' }), /overflow:hidden/);
  const t = css({ italic: true, deco: 'underline', caps: 'small', balance: true, maxLines: 2 }, 'text');
  assert.match(t, /display:-webkit-box/); assert.match(t, /font-style:italic/); assert.match(t, /text-decoration-line:underline/); assert.match(t, /font-variant-caps:small-caps/);
  assert.match(t, /text-wrap:balance/); assert.match(t, /-webkit-line-clamp:2/); assert.match(t, /-webkit-box-orient:vertical/);
  assert.match(css({ caps: 'upper', deco: 'line-through' }, 'text'), /text-decoration-line:line-through;text-transform:uppercase|text-transform:uppercase/);
  assert.match(css({ cursor: 'custom', cursorImg: 'https://img.exemple.com/c.png' }), /cursor:url\("https:\/\/img\.exemple\.com\/c\.png"\) 8 8, auto/);
  assert.doesNotMatch(css({ cursor: 'custom', cursorImg: 'javascript:x' }), /cursor/);
  assert.match(css({ cursor: 'pointer' }), /cursor:pointer/);
  const tr = css({ rotate: 15, scaleX: 120, flipH: true, skewX: 10, persp: 800, origin: 'tl' });
  assert.match(tr, /rotate:15deg/); assert.match(tr, /scale:-1\.2 1/); assert.match(tr, /transform:perspective\(800px\) skew\(10deg, 0deg\)/); assert.match(tr, /transform-origin:left top/);
  assert.match(css({ flipV: true }), /scale:1 -1/);
});

test('rich text: bold, italic, underline, strike, a link on part of a text, lists, a quote — kept as data, drawn escaped, links made safe, junk dropped', () => {
  const rich = RT.cleanRich([
    { k: 'p', s: [{ t: 'Du ' }, { t: 'karité', b: true }, { t: ' <b>pur</b>', i: true }, { t: ' ici', href: 'https://awa.com/karite' }, { t: ' et là', href: 'javascript:alert(1)' }] },
    { k: 'li', list: 'ul', s: [{ t: 'Un', u: true }] }, { k: 'li', list: 'ul', s: [{ t: 'Deux', s: true }] },
    { k: 'li', list: 'ol', s: [{ t: 'Premier' }] },
    { k: 'quote', s: [{ t: '« Le meilleur »' }] },
    { k: 'script', s: [{ t: 'x' }] }, { k: 'p', s: [{ t: 3 }, null, { t: '', b: true }] }, 'junk',
  ]);
  assert.equal(rich.length, 5, 'unknown blocks go, and an empty last line');
  const text = D.makeNode('text', {}, { text: RT.richText(rich), rich, tag: 'h2' });
  const { doc } = pageWith(text);
  const html = R.render(doc).html;
  assert.match(html, new RegExp(`<div class="n${text.id} rt"><p>Du <strong>karité</strong><em> &lt;b&gt;pur&lt;/b&gt;</em><a href="https://awa.com/karite"> ici</a> et là</p>`), 'escaped, the unsafe link is gone (its words stay)');
  assert.match(html, /<ul><li><u>Un<\/u><\/li><li><s>Deux<\/s><\/li><\/ul><ol><li>Premier<\/li><\/ol><blockquote>« Le meilleur »<\/blockquote>/);
  assert.doesNotMatch(html, /javascript|<b>|<script/);
  // inline only: the text keeps its own tag
  const inline = D.makeNode('text', {}, { text: 'Bonjour Awa', tag: 'h1', rich: [{ k: 'p', s: [{ t: 'Bonjour ' }, { t: 'Awa', b: true }] }] });
  assert.match(R.render(pageWith(inline).doc).html, new RegExp(`<h1 class="n${inline.id} rt">Bonjour <strong>Awa</strong></h1>`));
  assert.equal(RT.isRich([{ k: 'p', s: [{ t: 'plain' }] }]), false);
  assert.equal(RT.richText(rich).split('\n')[0], 'Du karité <b>pur</b> ici et là');
  assert.match(R.BASE_CSS, /\.rt a\{text-decoration:underline/);
});

test('overlays: a trigger opens its panel (the browser\'s popover: hidden until opened, Échap, a click outside), dimmed, its way in; one tiny known script; nothing in a page without one', () => {
  const doc = D.startDoc('Awa');
  const header = Object.values(doc.nodes).find((x) => x.tag === 'header');
  const sec = Object.values(doc.nodes).find((x) => x.name === 'Section');
  const contact = Object.values(doc.nodes).find((x) => x.name === 'Contact' && x.href);
  let d = D.updateNode(doc, contact.id, { href: undefined, overlay: { trigger: 'click', target: sec.id, kind: 'panel', anim: 'slide', dim: true } });
  const html = R.renderPage(d, { title: 'Awa' });
  assert.match(html, new RegExp(`<section class="n${sec.id} ov ov-panel ov-slide ov-dim" id="ov-${sec.id}" popover="auto" role="dialog">`));
  assert.match(html, new RegExp(`<p class="n${contact.id}" data-ov="ov-${sec.id}" data-ov-on="click" aria-haspopup="dialog" aria-controls="ov-${sec.id}" role="button" tabindex="0">Contact</p>`));
  assert.match(html, /\.ov:not\(:popover-open\)\{display:none!important\}/);
  assert.match(html, /\.ov-dim::backdrop\{background:rgba\(0,0,0,\.45\)\}/);
  assert.ok(html.includes(`<script>${R.OV_JS}</script>`), 'the one known script');
  assert.equal((html.match(/<script/g) ?? []).length, 1);
  d = D.updateNode(d, contact.id, { overlay: { trigger: 'hover', target: sec.id, outside: false } });
  assert.match(R.renderPage(d, { title: 'Awa' }), /popover="manual"/);
  assert.match(R.renderPage(d, { title: 'Awa' }), /data-ov-on="hover"/);
  // the canvas: shown in its place, marked; no popover
  const ed = R.render(d, { editor: true }).html;
  assert.doesNotMatch(ed, /popover=/); assert.match(ed, /data-ov-target=""/);
  // a target that is the trigger's own ancestor, the page, or gone: nothing
  const bad = D.updateNode(doc, contact.id, { overlay: { trigger: 'click', target: header.id } });
  assert.doesNotMatch(R.renderPage(bad, { title: 'Awa' }), /popover=|<script/, 'its own ancestor is never an overlay');
  assert.doesNotMatch(R.renderPage(doc, { title: 'Awa' }), /popover|OV_|data-ov/, 'nothing in a page without an overlay');
});

test('accessibility: semantic tags (article, button, a with a link), aria-label, a new tab; warnings: low contrast, a small click target, an image without its words', () => {
  const doc = D.startDoc('Awa');
  const sec = Object.values(doc.nodes).find((x) => x.name === 'Section');
  let d = D.updateNode(doc, sec.id, { tag: 'article', aria: 'À propos de <nous>' });
  const t = Object.values(d.nodes).find((x) => x.text === 'À propos');
  d = D.updateNode(d, t.id, { href: 'mailto:awa@exemple.com', newTab: true });
  let html = R.render(d).html;
  assert.match(html, new RegExp(`<article class="n${sec.id}" aria-label="À propos de &lt;nous&gt;">`));
  assert.match(html, /<a href="mailto:awa@exemple\.com" target="_blank" rel="noopener">À propos<\/a>/);
  const btn = D.makeNode('stack', {}, { tag: 'button' });
  html = R.render(pageWith(btn).doc).html;
  assert.match(html, new RegExp(`<button class="n${btn.id}" type="button">`));
  const a = D.makeNode('stack', {}, { tag: 'a' });
  assert.match(R.render(pageWith(a).doc).html, new RegExp(`<div class="n${a.id}">`), 'a without a link stays a block');
  // warnings
  const grey = D.updateNode(doc, t.id, {});
  const low = D.setStyle(grey, [t.id], 'base', { color: '#BBBBBB' });
  const w = AY.a11yWarnings(low, t.id, 'base');
  assert.equal(w.length, 1); assert.equal(w[0].kind, 'contrast'); assert.match(w[0].text, /Contraste faible : 1,9:1/);
  assert.equal(AY.a11yWarnings(doc, t.id, 'base').length, 0, 'black on white: fine');
  const big = D.setStyle(low, [t.id], 'base', { color: '#8A8A8A', size: 36 });
  assert.equal(AY.a11yWarnings(big, t.id, 'base').length, 0, 'a big text: 3:1 is enough');
  const foot = Object.values(doc.nodes).find((x) => x.name === 'Copyright');
  assert.equal(AY.a11yWarnings(D.setStyle(doc, [foot.id], 'base', { color: '#3D3D3D' }), foot.id, 'base')[0]?.kind, 'contrast', 'its parent\'s dark background counts');
  const link = D.updateNode(doc, t.id, { href: '#x' });
  assert.equal(AY.a11yWarnings(link, t.id, 'base', { w: 80, h: 24 })[0].kind, 'target');
  assert.match(AY.a11yWarnings(link, t.id, 'base', { w: 80, h: 24 })[0].text, /80 × 24/);
  const img = D.makeNode('image', {}, { src: 'https://img.exemple.com/a.jpg', alt: '' });
  const pi = pageWith(img).doc;
  assert.equal(AY.a11yWarnings(pi, img.id, 'base')[0].kind, 'alt');
  assert.equal(AY.a11yWarnings(D.updateNode(pi, img.id, { alt: 'Un pot' }), img.id, 'base').length, 0);
  assert.ok(Math.abs(AY.contrast([0, 0, 0], [255, 255, 255]) - 21) < 0.01);
});

test('media: the site\'s images, videos and files (sent here, or used), where each is used, replaced everywhere, removed (its uses emptied); version 5 keeps them, version 4 opens as 5', () => {
  let doc = D.startDoc('Awa');
  const hero = Object.values(doc.nodes).find((x) => x.name === 'Bannière');
  const img = D.makeNode('image', {}, { src: 'https://cdn.exemple.com/a.webp', alt: 'A' });
  doc = D.insertNodes(doc, hero.id, [img]);
  doc = D.setStyle(doc, [hero.id], 'base', { fills: [{ kind: 'image', src: 'https://cdn.exemple.com/a.webp' }, { kind: 'solid', color: '#FFFFFF' }] });
  doc = D.setPageMeta(doc, doc.pages[0].id, { image: 'https://cdn.exemple.com/a.webp' });
  doc = L.addMedia(doc, { url: 'https://cdn.exemple.com/a.webp', kind: 'image', name: 'karite.jpg', size: 245760 });
  doc = L.addMedia(doc, { url: 'https://cdn.exemple.com/b.mp4', kind: 'video', name: 'fond.mp4', size: 3 * 1024 * 1024 });
  doc = L.addMedia(doc, { url: 'https://cdn.exemple.com/a.webp', kind: 'image', name: 'twice' });
  const list = L.mediaOf(doc);
  assert.deepEqual(list.map((m) => [m.name, m.uses]), [['fond.mp4', 0], ['karite.jpg', 3]]);
  assert.equal(L.weight(245760), '240 Ko'); assert.equal(L.weight(3 * 1024 * 1024), '3,0 Mo');
  const swapped = L.replaceMedia(doc, 'https://cdn.exemple.com/a.webp', { url: 'https://cdn.exemple.com/c.webp', kind: 'image', name: 'neuf.jpg', size: 1000 });
  assert.equal(swapped.nodes[img.id].src, 'https://cdn.exemple.com/c.webp');
  assert.equal(swapped.nodes[hero.id].style.base.fills[0].src, 'https://cdn.exemple.com/c.webp');
  assert.equal(swapped.pages[0].meta.image, 'https://cdn.exemple.com/c.webp');
  assert.deepEqual(swapped.media.map((m) => m.name), ['fond.mp4', 'neuf.jpg']);
  const gone = L.removeMedia(swapped, 'https://cdn.exemple.com/c.webp');
  assert.equal(gone.nodes[img.id].src, ''); assert.equal(gone.nodes[hero.id].style.base.fills.length, 1); assert.equal(gone.pages[0].meta, undefined);
  assert.equal(L.usesOf(gone, 'https://cdn.exemple.com/c.webp'), 0);
  // the format
  const back = D.readDoc(JSON.parse(JSON.stringify(doc)));
  assert.equal(back.version, 8); assert.deepEqual(back.media, doc.media);
  assert.equal(D.readDoc({ ...JSON.parse(JSON.stringify(doc)), media: [{ id: 'x', url: 'javascript:1', kind: 'image', name: 'x' }] }).media, undefined, 'a broken media is dropped');
  const v4 = JSON.parse(JSON.stringify(D.startDoc('Awa'))); v4.version = 4;
  const up = D.readDoc(v4);
  assert.equal(up.version, 8); assert.deepEqual(up.nodes, v4.nodes);
  assert.equal(D.readDoc({ ...v4, version: 7 }).pages.length, 1, 'an unknown version: an empty page');
});

test('the published CSS stays clean and valid with every chantier 5 key at every size', () => {
  let doc = D.startDoc('Awa');
  const hero = Object.values(doc.nodes).find((x) => x.name === 'Bannière');
  const title = Object.values(doc.nodes).find((x) => x.tag === 'h1');
  const vec = D.makeNode('vector', {}, { vector: { kind: 'polygon', sides: 6 } });
  doc = D.insertNodes(doc, hero.id, [vec]);
  doc = D.setStyle(doc, [hero.id], 'base', { fills: [{ kind: 'linear', stops: [{ c: '#111111', p: 0 }, { c: 'token:zzzzzz', p: 100 }] }], shadows: [{ y: 4, blur: 10 }], radii: [1, 2, 3, 4], stroke: { sides: [1, 0, 1, 0] }, overflow: 'scroll' });
  doc = D.setStyle(doc, [hero.id], 'phone', { fills: [], shadows: [], stroke: { width: 0 }, radii: undefined, radius: 8 });
  doc = D.setStyle(doc, [title.id], 'tablet', { rotate: -4, scaleX: 90, caps: 'upper', maxLines: 3, cursor: 'text' });
  doc = D.setStyle(doc, [vec.id], 'phone', { fills: [{ kind: 'solid', color: '#E8467C80' }], stroke: { width: 1, style: 'dotted' }, position: 'absolute', pin: 'bc' });
  const site = R.renderSite(doc, { title: 'Awa' });
  const css = /<style>(.*?)<\/style>/s.exec(site.pages['/'])[1];
  assert.ok(cleanCss(css), 'balanced, nothing undefined');
  assert.match(css, /@media \(max-width: 809px\)\{[^@]*\.n\w+>svg>path\{fill:#E8467C80/);
  assert.doesNotMatch(css, /token:/);
});

/* ------------------------------------------------------------------ chantier 6: insert complete */
const STORE6 = {
  slug: 'awa-beaute', promos: [{ code: 'BIENVENUE10', kind: 'percent', value: 10, endsAt: null }], serviceCats: ['Cils'],
  fiche: { store: { name: 'Awa Beauté', currency: 'XOF', whatsapp: '+225 07 07 07 07 07', address: 'Cocody Riviera 3, Abidjan', social: { instagram: 'awa.beaute', tiktok: 'awabeaute' } },
    products: [{ id: 'p1', name: 'Beurre de karité', price: 7000, image: 'https://img.exemple.com/karite.jpg', category: 'Soins' }, { id: 'p2', name: 'Savon noir', price: 2500, image: 'https://img.exemple.com/savon.jpg', category: 'Soins' }] },
};
const SITE6 = 'aaaaaaaa-1111-4222-8333-444444444444';
/** a page made of what « Insérer » gives for these ids (each in its own section) */
function inserted(ids, data = STORE6) {
  let doc = D.blankDoc();
  const out = {};
  for (const id of ids) { const made = B.build(id, doc.nodes, data); doc = D.insertNodes(doc, doc.pages[0].root, made); out[id] = made[0]; }
  return { doc, out };
}
const bodyOf = (html) => html.slice(html.indexOf('<body>') + 6, html.lastIndexOf('</body>'));
const styleOf = (html) => /<style>(.*?)<\/style>/s.exec(html)[1];
/** a tiny HTML check: every opened tag is closed in order (void elements aside), no <p>/<div> inside a <button> or <summary> */
function validHtml(html) {
  const VOID = new Set(['img', 'br', 'meta', 'link', 'input', 'source', 'hr']);
  const stack = [];
  for (const m of html.matchAll(/<(\/?)([a-z][a-z0-9]*)\b[^>]*?>/g)) {
    const [all, close, tag] = m;
    if (VOID.has(tag) || all.endsWith('/>')) continue;
    if (close) { if (stack.pop() !== tag) return `closing ${tag} out of order`; continue; }
    if ((tag === 'p' || tag === 'div' || tag === 'section' || tag === 'h2') && stack.some((t) => t === 'button' || t === 'summary')) return `<${tag}> inside a button or a summary`;
    stack.push(tag);
  }
  return stack.length ? `unclosed ${stack.join(',')}` : '';
}

test('format 6: the interactive blocks (widget, part) are kept; a version 5 document opens as 6 unchanged', () => {
  const { doc } = inserted(['form', 'tabs', 'accordion', 'carousel', 'counter', 'links']);
  const back = D.readDoc(JSON.parse(JSON.stringify(doc)));
  assert.equal(back.version, 8); assert.deepEqual(back.nodes, JSON.parse(JSON.stringify(doc.nodes)));
  const v5 = JSON.parse(JSON.stringify(D.startDoc('Awa'))); v5.version = 5;
  const up = D.readDoc(v5);
  assert.equal(up.version, 8); assert.deepEqual(up.nodes, v5.nodes);
  assert.ok(Object.values(doc.nodes).some((n) => n.widget?.kind === 'form') && Object.values(doc.nodes).some((n) => n.part === 'slide'));
});

test('a form: its fields (labels tied to them, required, kinds), its button, the honeypot, its message, the site id; WhatsApp from her number; « Recevoir par e-mail » asks for the e-mail (FORM_MAIL on)', () => {
  let { doc, out } = inserted(['form']);
  const f = out.form;
  const fields = [...f.widget.fields, W.makeField('select', f.widget.fields), W.makeField('checkbox', [...f.widget.fields, { id: 'f5' }]), W.makeField('radio', [{ id: 'f5' }, { id: 'f6' }, { id: 'f1' }, { id: 'f2' }, { id: 'f3' }, { id: 'f4' }], { required: true }), W.makeField('date', [{ id: 'f1' }, { id: 'f2' }, { id: 'f3' }, { id: 'f4' }, { id: 'f5' }, { id: 'f6' }, { id: 'f7' }]), W.makeField('file', [{ id: 'f1' }, { id: 'f2' }, { id: 'f3' }, { id: 'f4' }, { id: 'f5' }, { id: 'f6' }, { id: 'f7' }, { id: 'f8' }])];
  assert.deepEqual(fields.map((x) => x.kind), ['text', 'email', 'tel', 'textarea', 'select', 'checkbox', 'radio', 'date', 'file']);
  assert.equal(new Set(fields.map((x) => x.id)).size, 9, 'each field its own id');
  doc = D.updateNode(doc, f.id, { widget: { ...f.widget, fields: [...fields, { id: '<x>', kind: 'text', label: 'junk' }, { id: 'zz', kind: 'script', label: 'x' }], wa: true, waText: 'Bonjour Awa !', mail: true } });
  const html = R.renderPage(doc, { title: 'Awa', data: STORE6, site: SITE6 });
  const body = bodyOf(html);
  assert.match(body, new RegExp(`<form class="n${f.id}" data-wf="${f.id}" novalidate data-name="Contact" data-page="/" data-ok="Merci ! Votre message est bien arrivé\\." data-err="Envoi impossible\\. Réessayez\\." data-site="${SITE6}" data-wa="https://wa\\.me/2250707070707" data-wa-text="Bonjour Awa !" data-mail="">`));
  assert.match(body, / data-mail=""/, 'FORM_MAIL is on: the e-mail is asked');
  assert.match(body, /<label for="f\w+-f1">Nom<span aria-hidden="true"> \*<\/span><\/label><input id="f\w+-f1" name="f1" type="text" maxlength="200" placeholder="Votre nom" required aria-describedby="f\w+-f1-e">/);
  assert.match(body, /type="email" autocomplete="email"/); assert.match(body, /type="tel" autocomplete="tel"/);
  assert.match(body, /<textarea id="f\w+-f4" name="f4" rows="4" maxlength="5000"/);
  assert.match(body, /<select id="f\w+-f5" name="f5" aria-describedby="[^"]+"><option value="">Choisir<\/option><option>Une commande<\/option>/);
  assert.match(body, /<fieldset class="wf-f"[^>]*><legend>Vos envies<\/legend><label class="wf-c"><input type="checkbox" name="f6" value="Option 1"/);
  assert.match(body, /<input type="radio" name="f7" value="Oui" required/);
  assert.match(body, /type="date"/); assert.match(body, /type="file" accept="image\/jpeg,image\/png,image\/webp,application\/pdf"/);
  assert.doesNotMatch(body, /junk|script"/, 'a broken field is left out');
  assert.match(body, /<button class="n\w+" type="submit"><span class="n\w+">Envoyer<\/span><\/button><input class="wf-hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true"><p class="wf-msg" role="status"><\/p><\/form>/);
  assert.equal(validHtml(body), '');
  assert.match(html, /<script>\(function\(\)\{var d=document,h=d\.documentElement;h\.classList\.add\('wjs'\)/, 'the one known script');
  assert.match(html, /rest\/v1\/rpc\/studio_form_submit/);
  assert.match(styleOf(html), /\.wf-hp\{position:absolute!important;left:-9999px!important/);
  assert.ok(cleanCss(styleOf(html)));
  // without her number: no WhatsApp; in the canvas: the fields are inert, the « Envoyé » and « Erreur » looks
  const no = R.renderPage(doc, { title: 'Awa', data: { ...STORE6, fiche: { ...STORE6.fiche, store: { name: 'Awa' } } } });
  assert.doesNotMatch(no, /data-wa=/); assert.doesNotMatch(no, /data-site=/, 'no site id: none sent');
  const ed = R.render(doc, { editor: true, data: STORE6 }).html;
  assert.match(ed, /class="wf-f" data-field data-label="Nom"[^>]* inert>/);
  assert.doesNotMatch(ed, /wf-hp|<form/);
  assert.match(R.render(doc, { editor: true, data: STORE6, show: { [f.id]: 1 } }).html, new RegExp(`class="n${f.id} wf-done"[^>]*>[\\s\\S]*<p class="wf-msg" role="status" data-k="ok">Merci !`));
  assert.match(R.render(doc, { editor: true, data: STORE6, show: { [f.id]: 2 } }).html, /<p class="wf-msg" role="status" data-k="err">Envoi impossible\. Réessayez\.<\/p>/);
});

test('tabs, accordion, carousel: roles and pairs (tab ↔ panel), <details> / <summary> (one open at a time), slides and dots; the canvas shows the chosen one', () => {
  const { doc, out } = inserted(['tabs', 'accordion', 'carousel']);
  const body = bodyOf(R.renderPage(doc, { title: 'Awa', data: STORE6 }));
  assert.equal(validHtml(body), '');
  // tabs
  const tabs = [...body.matchAll(/<button class="n\w+" type="button" role="tab" id="t-(\w+)" aria-controls="p-(\w+)" aria-selected="(true|false)" tabindex="(0|-1)" data-tab=""( data-on="")?>/g)];
  assert.equal(tabs.length, 3);
  assert.deepEqual(tabs.map((m) => m[3]), ['true', 'false', 'false']);
  for (const m of tabs) assert.match(body, new RegExp(`role="tabpanel" id="p-${m[2]}" aria-labelledby="t-${m[1]}" tabindex="0" data-panel=""`));
  assert.match(body, /role="tablist" aria-label="Onglets"/);
  assert.doesNotMatch(body, /role="tabpanel"[^>]* hidden/, 'no panel hidden without the script');
  // accordion: native, keyboard ready, one open
  const items = [...body.matchAll(/<details class="n\w+" data-item="" name="a-(\w+)"( open)?><summary class="n\w+" data-q="">([^<]+)<\/summary>/g)];
  assert.equal(items.length, 4); assert.equal(items[0][2], ' open'); assert.equal(items[1][2], undefined);
  assert.equal(items[0][3], 'Comment passer commande ?');
  // carousel
  assert.match(body, /data-wc="" role="region" aria-roledescription="carrousel" aria-label="Carrousel"/);
  assert.match(body, /data-track="" tabindex="0" aria-label="Diapositives"/);
  assert.equal((body.match(/aria-roledescription="diapositive"/g) ?? []).length, 3);
  assert.match(body, /aria-label="1 \/ 3"/);
  assert.match(body, /<button class="n\w+" type="button" data-prev="" aria-label="Précédent"><span class="n\w+" aria-hidden="true"><svg/);
  assert.equal((body.match(/aria-label="Diapositive \d"/g) ?? []).length, 3);
  assert.match(body, /src="https:\/\/img\.exemple\.com\/karite\.jpg"/, 'her photos in the slides');
  const css = R.css(doc);
  assert.match(css, /\[data-track\]\{overflow-x:auto;overflow-y:hidden;scroll-snap-type:x mandatory;scrollbar-width:none/);
  assert.match(css, /prefers-reduced-motion:no-preference\)\{\[data-track\]\{scroll-behavior:smooth\}/, 'a smooth slide only without reduced motion');
  assert.match(css, /\.wjs \[data-panel\]:not\(\[data-on\]\)\{display:none!important\}/);
  // several at once: their width, one on a phone
  const pv = D.updateNode(doc, out.carousel.id, { widget: { ...out.carousel.widget, perView: 3, auto: 5 } });
  const track = Object.values(pv.nodes).find((n) => n.part === 'track');
  const css3 = R.css(pv);
  assert.match(css3, new RegExp(`\\.n${track.id}>\\[data-slide\\]\\{flex:0 0 calc\\(\\(100% - 32px\\) / 3\\)`));
  assert.match(media(css3, '(max-width: 809px)'), new RegExp(`\\.n${track.id}>\\[data-slide\\]\\{flex:0 0 100%`));
  assert.match(R.renderPage(pv, { title: 'A' }), /data-auto="5"/);
  // the canvas: the second tab, the third question, the second slide
  const tabRoot = out.tabs.id, acc = out.accordion.id, car = out.carousel.id;
  const ed = R.render(doc, { editor: true, show: { [tabRoot]: 1, [acc]: 2, [car]: 1 } }).html;
  assert.equal((ed.match(/data-panel="" style="display:none"/g) ?? []).length, 2);
  assert.match(ed, /<p class="n\w+"[^>]* data-tab=""><\/?|data-tab="" data-on="">Onglet 2/);
  assert.equal((ed.match(/data-item="" data-open=""/g) ?? []).length, 1);
  assert.equal((ed.match(/data-answer="" style="display:none"/g) ?? []).length, 3);
  assert.equal((ed.match(/data-slide="" style="display:none"/g) ?? []).length, 1);
  assert.match(ed, /<span aria-current="false"><\/span><span aria-current="true"><\/span>/);
  assert.doesNotMatch(ed, /<details|<summary|role="tab"/, 'the canvas draws plain elements');
});

test('a counter (its final number in the page, counted once in view), social links (handles and addresses made safe, an unknown one left out), a space', () => {
  let { doc, out } = inserted(['counter', 'links', 'spacer']);
  doc = D.updateNode(doc, out.counter.id, { widget: { ...out.counter.widget, from: 0, to: 12500, prefix: '', suffix: ' clientes' } });
  doc = D.updateNode(doc, out.links.id, { widget: { kind: 'links', links: [{ kind: 'instagram', url: '@awa.beaute' }, { kind: 'whatsapp', url: '+225 07 07 07 07 07' }, { kind: 'x', url: 'javascript:alert(1)' }, { kind: 'youtube', url: 'https://evil.com/x' }, { kind: 'snapchat', url: 'awa_b' }, { kind: 'facebook', url: 'https://www.facebook.com/awa.beaute' }] } });
  const html = R.renderPage(doc, { title: 'Awa' });
  assert.match(html, /<p class="n\w+" data-count="12500" data-from="0" data-dur="1600" data-suf=" clientes">12 500 clientes<\/p>/);
  assert.match(html, /<a class="wl" href="https:\/\/www\.instagram\.com\/awa\.beaute\/" target="_blank" rel="noopener noreferrer" aria-label="Instagram"><svg/);
  assert.match(html, /href="https:\/\/wa\.me\/2250707070707"/);
  assert.match(html, /href="https:\/\/www\.snapchat\.com\/add\/awa_b"/);
  assert.match(html, /href="https:\/\/www\.facebook\.com\/awa\.beaute"/);
  assert.doesNotMatch(html, /javascript:|evil\.com|aria-label="X"|aria-label="YouTube"/);
  assert.equal(W.socialUrl('tiktok', 'https://www.tiktok.com/@awabeaute'), 'https://www.tiktok.com/@awabeaute');
  assert.equal(W.socialUrl('x', 'twitter.com/awa'), 'https://twitter.com/awa');
  assert.equal(W.socialUrl('youtube', '@AwaBeaute'), 'https://www.youtube.com/@AwaBeaute');
  assert.equal(W.socialUrl('whatsapp', '123'), '');
  assert.doesNotMatch(W.socialUrl('instagram', 'https://instagram.com/"onmouseover'), /["<>]/);
  // her store's networks come in first
  assert.deepEqual(B.storeLinks(STORE6).map((l) => l.kind), ['instagram', 'tiktok', 'whatsapp']);
  const sp = Object.values(doc.nodes).find((n) => n.name === 'Espace');
  assert.match(R.css(doc), new RegExp(`\\.n${sp.id}\\{display:block;align-self:stretch;width:auto;height:64px;flex-shrink:0\\}`), 'a space: its height, no colour');
  assert.equal(validHtml(bodyOf(html)), '');
});

test('embeds: Calendly and « Intégration » only from known hosts (https, sandboxed, lazy); YouTube without cookies; anything else gives no iframe', () => {
  assert.equal(E.embedSrc('calendly', 'https://calendly.com/awa-beaute/pose-de-cils'), 'https://calendly.com/awa-beaute/pose-de-cils?embed_type=Inline&hide_gdpr_banner=1');
  assert.equal(E.embedSrc('calendly', 'calendly.com/awa'), 'https://calendly.com/awa?embed_type=Inline&hide_gdpr_banner=1');
  assert.equal(E.embedSrc('calendly', 'https://calendly.evil.com/awa'), null);
  assert.equal(E.embedSrc('iframe', 'https://docs.google.com/forms/d/e/1FAIpQL/viewform?embedded=true'), 'https://docs.google.com/forms/d/e/1FAIpQL/viewform?embedded=true');
  assert.equal(E.embedSrc('iframe', 'https://tally.so/embed/w4b8'), 'https://tally.so/embed/w4b8');
  for (const bad of ['https://evil.com/x', 'http://docs.google.com/x', 'javascript:alert(1)', 'https://docs.google.com.evil.com/x', 'https://user:pw@docs.google.com/x', 'https://docs.google.com:8443/x', 'data:text/html,<script>']) assert.equal(E.embedSrc('iframe', bad), null, bad);
  assert.equal(E.embedSrc('youtube', 'https://youtu.be/dQw4w9WgXcQ'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  let { doc, out } = inserted(['iframe', 'calendly']);
  doc = D.updateNode(doc, out.iframe.id, { embed: { kind: 'iframe', url: 'https://tally.so/embed/w4b8' } });
  doc = D.updateNode(doc, out.calendly.id, { embed: { kind: 'calendly', url: 'https://calendly.com/awa' } });
  const html = R.renderPage(doc, { title: 'A' });
  assert.match(html, /<iframe class="n\w+" src="https:\/\/tally\.so\/embed\/w4b8" title="Intégration" loading="lazy"[^>]* sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"><\/iframe>/);
  assert.match(html, /<iframe class="n\w+" src="https:\/\/calendly\.com\/awa\?embed_type=Inline&amp;hide_gdpr_banner=1" title="Calendly" loading="lazy"/);
  const bad = R.renderPage(D.updateNode(doc, out.iframe.id, { embed: { kind: 'iframe', url: 'https://evil.com/"><script>' } }), { title: 'A' });
  assert.equal((bad.match(/<iframe/g) ?? []).length, 1, 'a host not in the list: no iframe at all');
  assert.doesNotMatch(bad, /evil|<script>alert/);
});

test('« Insérer › Sections »: each of the 17 inserts real nodes (a section, short French placeholders, her store\'s data), sized for tablet and phone, valid HTML and CSS', () => {
  assert.equal(B.SECTION_ITEMS.length, 17);
  assert.deepEqual(B.SECTION_ITEMS.map((x) => x.label), ['Héros centré', 'Héros et photo', 'Héros plein écran', 'Produits en vedette', 'Nos prestations', 'Témoignages', 'FAQ', 'Galerie', 'Avant / après', 'Packs', 'Vidéos courtes', 'Contact', 'Newsletter', 'Pied de page', 'Bandeau promo', 'À propos', 'Chiffres']);
  for (const it of B.SECTION_ITEMS) {
    const made = B.build(it.id, {}, STORE6);
    assert.ok(made.length > 1 || it.id === 'promoBand', it.id);
    const root = made[0];
    assert.equal(new Set(made.map((n) => n.id)).size, made.length, `${it.id}: unique ids`);
    if (it.id !== 'promoBand') assert.ok(root.tag === 'section' || root.tag === 'footer', `${it.id}: a section`);
    if (!['promoBand'].includes(it.id)) assert.ok(made.some((n) => n.style.phone), `${it.id}: its phone size`);
    const text = made.map((n) => n.text ?? '').join(' ');
    assert.doesNotMatch(text, /lorem|ipsum/i, it.id);
    for (const n of made) if (n.type === 'text' && !n.widget && !n.role) assert.ok((n.text ?? '').length <= 90, `${it.id}: a short text (${n.text})`);
    let doc = D.blankDoc(); doc = D.insertNodes(doc, doc.pages[0].root, made);
    const html = R.renderPage(doc, { title: 'Awa', data: STORE6 });
    assert.equal(validHtml(bodyOf(html)), '', it.id);
    assert.ok(cleanCss(styleOf(html)), it.id);
  }
  // her store in them
  const feat = B.build('featured', {}, STORE6);
  assert.deepEqual(feat.find((n) => n.block)?.block, { kind: 'products', source: 'all', limit: 4 });
  const contact = B.build('contact', {}, STORE6);
  assert.ok(contact.some((n) => n.widget?.kind === 'form') && contact.some((n) => n.block?.kind === 'whatsapp') && contact.some((n) => n.widget?.kind === 'links'));
  assert.equal(contact.find((n) => n.type === 'embed').embed.url, 'Cocody Riviera 3, Abidjan');
  assert.ok(B.build('heroSplit', {}, STORE6).some((n) => n.src === 'https://img.exemple.com/karite.jpg'));
  assert.equal(B.build('promoBand', {}, STORE6)[0].block.promo, 'BIENVENUE10');
  assert.ok(B.build('numbers', {}, STORE6).some((n) => n.widget?.kind === 'counter' && n.widget.to === 2), 'her number of products');
  assert.ok(B.build('heroCenter', {}, STORE6).some((n) => n.text === 'Awa Beauté'));
  assert.ok(B.build('heroCenter', {}, null).some((n) => n.text === 'Votre boutique'), 'no store: a placeholder, never a fake store');
});

test('« Exemple de site »: Accueil, Boutique, Contact from the sections, her header and footer on every page, bound to her store; its links lead to its pages', () => {
  const doc = S.sampleDoc('Awa Beauté', STORE6);
  assert.deepEqual(doc.pages.map((p) => [p.title, p.path]), [['Accueil', '/'], ['Boutique', '/boutique/'], ['Contact', '/contact/']]);
  assert.equal(doc.shared.top.length, 1); assert.equal(doc.shared.bottom.length, 1);
  for (const p of doc.pages) { const kids = doc.nodes[p.root].children; assert.equal(kids[0], doc.shared.top[0]); assert.equal(kids.at(-1), doc.shared.bottom[0]); }
  const all = Object.values(doc.nodes);
  assert.ok(all.some((n) => n.block?.kind === 'products' && n.block.limit === 4), 'featured on the home page');
  assert.ok(all.some((n) => n.block?.kind === 'products' && !n.block.limit), 'her whole catalogue on Boutique');
  assert.ok(all.some((n) => n.block?.kind === 'promo' && n.block.promo === 'BIENVENUE10'), 'her active code');
  assert.ok(all.some((n) => n.block?.kind === 'services') && all.some((n) => n.block?.kind === 'booking'), 'she takes bookings');
  assert.ok(all.some((n) => n.block?.kind === 'cart'));
  assert.doesNotMatch(all.map((n) => n.text ?? '').join(' '), /lorem|ipsum|Boutique Démo|exemple de boutique/i);
  assert.equal(D.readDoc(JSON.parse(JSON.stringify(doc))).pages.length, 3);
  const site = R.renderSite(doc, { title: 'Awa Beauté', data: STORE6, site: SITE6 });
  assert.deepEqual(Object.keys(site.pages), ['/', '/boutique/', '/contact/']);
  for (const [path, html] of Object.entries(site.pages)) { assert.equal(validHtml(bodyOf(html)), '', path); assert.ok(cleanCss(styleOf(html)), path); }
  assert.match(site.pages['/'], /<a href="\/boutique\/">Boutique<\/a>/);
  assert.match(site.pages['/'], /href="\/contact\/#contact"/);
  assert.match(site.pages['/contact/'], /<form class="n\w+" data-wf="\w+" novalidate data-name="Contact"[^>]* data-site="aaaaaaaa-1111-4222-8333-444444444444"/);
  assert.match(site.pages['/contact/'], /maps\?q=Cocody%20Riviera%203%2C%20Abidjan/);
  assert.match(site.pages['/'], /<form [^>]*data-name="Newsletter"/);
  // without bookings nor codes: neither
  const plain = S.sampleDoc('Awa', { ...STORE6, promos: [], serviceCats: [] });
  assert.ok(!Object.values(plain.nodes).some((n) => n.block?.kind === 'promo' || n.block?.kind === 'booking' || n.block?.kind === 'services'));
});

test('« Entrées » exported: one line per entry, a column per question, Excel-ready (« ; », accents), formulas made harmless', () => {
  const csv = W.entriesCsv([
    { id: 'e1', form: 'abc123', name: 'Contact', page: '/contact/', createdAt: '2026-12-04T10:00:00Z', data: { Nom: 'Awa', 'E-mail': 'awa@exemple.com', Message: 'Bonjour ; ça va ?\nMerci' }, files: [{ label: 'Fichier', name: 'photo.jpg', type: 'image/jpeg' }] },
    { id: 'e2', form: 'abc123', name: 'Contact', page: '/', createdAt: '2026-12-04T11:00:00Z', data: { Nom: '=HYPERLINK("x")' }, files: [] },
  ]);
  const lines = csv.split('\r\n');
  assert.equal(csv[0], '﻿');
  assert.equal(lines[0], '﻿Date;Formulaire;Page;Nom;E-mail;Message;Fichiers');
  assert.match(lines[1], /;Contact;\/contact\/;Awa;awa@exemple\.com;"Bonjour ; ça va \? Merci";photo\.jpg$/);
  assert.match(lines[2], /;"'=HYPERLINK\(""x""\)";;;$/);
  assert.equal(W.entryTitle({ data: { Message: 'x', Nom: 'Awa' } }), 'Awa');
});

/* ------------------------------------------------------------------ chantier 7: the CMS */
/** a collection « Journal » with a field of each kind, and a second one (« Autrices ») it refers to */
function cmsDoc() {
  let doc = D.startDoc('Awa');
  let r = C.addCollection(doc, 'Autrices'); doc = r.doc; const aut = r.id;
  r = C.addItem(doc, aut, { title: 'Awa' }); doc = C.updateItem(r.doc, aut, r.id, { draft: false });
  const awa = r.id;
  r = C.addCollection(doc, 'Journal'); doc = r.doc; const j = r.id;
  const add = (kind, name, ref) => { const x = C.addField(doc, j, kind, name, ref); doc = x.doc; return x.id; };
  const f = {
    num: add('number', 'Prix'), date: add('date', 'Date'), bool: add('bool', 'À la une'), color: add('color', 'Couleur'), choice: add('choice', 'Rubrique'),
    gal: add('gallery', 'Galerie'), link: add('link', 'Lien'), file: add('file', 'Fichier'), ref: add('ref', 'Autrice', aut), refs: add('refs', 'Coautrices', aut),
  };
  doc = C.updateField(doc, j, f.choice, { options: ['Soins', 'Cheveux', 'Conseils'] });
  doc = C.updateField(doc, j, f.num, { money: true });
  const items = [
    ['Le karité, mode d’emploi', 1500, '2026-11-02', true, 'Soins'],
    ['Cheveux crépus : la routine', 3000, '2026-11-20', false, 'Cheveux'],
    ['Savon noir, vrai ou faux', 500, '2026-10-05', true, 'Soins'],
    ['Brouillon caché', 9000, '2026-12-01', true, 'Soins'],
  ];
  const ids = items.map(([title, prix, date, une, rub], i) => {
    const x = C.addItem(doc, j, { title }); doc = x.doc;
    doc = C.updateItem(doc, j, x.id, { draft: i === 3, values: { [f.num]: prix, [f.date]: date, [f.bool]: une, [f.choice]: rub, image: `https://img.exemple.com/j${i}.jpg`, resume: `Résumé ${i + 1}`, [f.ref]: awa, [f.refs]: [awa], [f.gal]: ['https://img.exemple.com/a.jpg', 'https://img.exemple.com/b.jpg'] } });
    return x.id;
  });
  return { doc, j, aut, awa, f, ids };
}

test('CMS: a collection and its fields (every kind; the title stays first and cannot go); kept by readDoc; a version 6 document is a version 7 one without them', () => {
  const { doc, j, aut, f } = cmsDoc();
  const c = doc.cms.find((x) => x.id === j);
  assert.equal(c.name, 'Journal'); assert.equal(c.slug, 'journal');
  assert.deepEqual(c.fields.map((x) => x.kind), ['text', 'image', 'text', 'rich', 'number', 'date', 'bool', 'color', 'choice', 'gallery', 'link', 'file', 'ref', 'refs']);
  assert.equal(c.fields[0].id, 'title');
  assert.equal(C.fieldOf(c, f.ref).ref, aut);
  assert.deepEqual(C.fieldOf(c, f.choice).options, ['Soins', 'Cheveux', 'Conseils']);
  assert.equal(C.removeField(doc, j, 'title'), doc, 'the title never goes');
  assert.equal(C.moveField(doc, j, 'title', 1), doc);
  const gone = C.removeField(doc, j, f.num);
  assert.ok(!gone.cms.find((x) => x.id === j).fields.some((x) => x.id === f.num));
  assert.ok(gone.cms.find((x) => x.id === j).items.every((it) => !(f.num in it.values)), 'its values go with it');
  const back = D.readDoc(JSON.parse(JSON.stringify(doc)));
  assert.equal(back.version, 8); assert.deepEqual(back.cms, JSON.parse(JSON.stringify(doc.cms)));
  const v6 = JSON.parse(JSON.stringify(D.startDoc('Awa'))); v6.version = 6; v6.cms = doc.cms;
  const up = D.readDoc(v6);
  assert.equal(up.version, 8); assert.equal(up.cms, undefined, 'a version 6 document has no CMS'); assert.deepEqual(up.nodes, v6.nodes);
  // a « Page de collection » whose collection is gone becomes an ordinary page
  const t = D.addPage(doc, { title: 'Journal', root: B.cmsPageNodes(doc.nodes, c), kind: 'cms', coll: j });
  const bad = JSON.parse(JSON.stringify(t.doc)); bad.cms = bad.cms.filter((x) => x.id !== j);
  assert.equal(D.readDoc(bad).pages.find((p) => p.id === t.id).kind, undefined);
  assert.equal(C.removeCollection(t.doc, j).pages.some((p) => p.id === t.id), false, 'deleting a collection deletes its page');
});

test('CMS: items — add (a draft, a free address), change, duplicate, reorder, delete; « Annuler » brings it back', () => {
  let { doc, j, ids, f } = cmsDoc();
  let h = H.createHistory(doc);
  const a = C.addItem(doc, j, { title: 'Le karité, mode d’emploi' });
  const it = a.doc.cms.find((x) => x.id === j).items.find((x) => x.id === a.id);
  assert.equal(it.draft, true); assert.equal(it.slug, 'le-karite-mode-d-emploi-2', 'a free address');
  doc = C.updateItem(a.doc, j, a.id, { slug: 'Savon noir, vrai ou faux', values: { [f.num]: 2500, resume: '' } });
  const it2 = doc.cms.find((x) => x.id === j).items.find((x) => x.id === a.id);
  assert.equal(it2.slug, 'savon-noir-vrai-ou-faux-2'); assert.equal(it2.values[f.num], 2500); assert.equal('resume' in it2.values, false);
  const dup = C.duplicateItem(doc, j, ids[0]);
  const list = dup.doc.cms.find((x) => x.id === j).items;
  assert.equal(list[1].id, dup.id, 'just after it'); assert.equal(list[1].values.title, 'Le karité, mode d’emploi (copie)'); assert.equal(list[1].draft, true);
  const moved = C.moveItem(doc, j, ids[2], -2);
  assert.deepEqual(moved.cms.find((x) => x.id === j).items.slice(0, 3).map((x) => x.id), [ids[2], ids[0], ids[1]]);
  h = H.push(h, doc);
  h = H.push(h, C.removeItems(h.present, j, [ids[1]]));
  assert.ok(!h.present.cms.find((x) => x.id === j).items.some((x) => x.id === ids[1]));
  h = H.undo(h);
  assert.ok(h.present.cms.find((x) => x.id === j).items.some((x) => x.id === ids[1]), '« Annuler »');
});

test('CMS: CSV — exported (« ; », every kind, formulas harmless) and imported back into an empty copy: the same items; a mapping by column name; an address updates its item', () => {
  const { doc, j } = cmsDoc();
  const c = doc.cms.find((x) => x.id === j);
  let d = C.updateItem(doc, j, c.items[0].id, { values: { resume: 'Une ligne ; avec "guillemets"\net un retour', lien: '=HYPERLINK("x")' } });
  const csv = C.toCsv(d.cms.find((x) => x.id === j), d.cms);
  assert.ok(csv.startsWith('﻿Adresse;Statut;Titre;Image;Résumé;Contenu;Prix;'));
  assert.match(csv, /"Une ligne ; avec ""guillemets""\net un retour"/);
  assert.match(csv, /;"'=HYPERLINK\(""x""\)";/);
  const rows = C.parseCsv(csv);
  assert.equal(rows.length, 5);
  // into an empty copy of the collection (same fields)
  const copy = { ...d.cms.find((x) => x.id === j), id: 'zzzzzz', slug: 'copie', items: [] };
  const d2 = { ...d, cms: [...d.cms, copy] };
  const map = C.autoMapping(copy, rows[0]);
  assert.deepEqual(map.slice(0, 3), ['slug', 'status', 'title']);
  const r = C.importRows(d2, 'zzzzzz', rows.slice(1), map);
  assert.equal(r.added, 4); assert.equal(r.updated, 0);
  const strip = (it) => ({ slug: it.slug, draft: !!it.draft, values: Object.fromEntries(Object.entries(it.values).map(([k, v]) => [k, k === 'contenu' ? undefined : v]).filter(([, v]) => v !== undefined)) });
  assert.deepEqual(r.doc.cms.find((x) => x.id === 'zzzzzz').items.map(strip), d.cms.find((x) => x.id === j).items.map(strip), 'the same items, values and states');
  // again: the same addresses change their items (nothing added)
  const again = C.importRows(r.doc, 'zzzzzz', rows.slice(1).map((x) => { const y = [...x]; y[2] = y[2] + ' !'; return y; }), map);
  assert.equal(again.added, 0); assert.equal(again.updated, 4);
  // a sheet of her own: « , », its own column names, French dates and numbers, a new choice
  const own = C.parseCsv('Titre,Prix,Date,Rubrique,À la une\r\n"Huile, de coco",2 500,05/12/2026,Nouveautés,oui\r\n');
  const m2 = C.autoMapping(copy, own[0]);
  assert.deepEqual(m2.map((x) => !!x), [true, true, true, true, true]);
  const r2 = C.importRows(d2, 'zzzzzz', own.slice(1), m2);
  const got = r2.doc.cms.find((x) => x.id === 'zzzzzz');
  const n = got.items[0];
  assert.equal(n.values.title, 'Huile, de coco'); assert.equal(n.values[got.fields.find((x) => x.name === 'Prix').id], 2500);
  assert.equal(n.values[got.fields.find((x) => x.name === 'Date').id], '2026-12-05');
  assert.ok(got.fields.find((x) => x.name === 'Rubrique').options.includes('Nouveautés'), 'a new choice is added');
  assert.equal(n.draft, undefined, 'imported without a status: published');
});

test('CMS: Jehre\'s collections (Produits, Prestations, Codes promo) come from her store and cannot be changed in the Studio', () => {
  const data = { ...DATA, services: J.servicesOf([{ id: 's1', name: 'Pose de cils', desc: 'Volume russe.', price: 15000, duration: 90, category: 'Cils' }, { bad: true }]) };
  const [prod, serv, promo] = C.builtinCollections(data);
  assert.deepEqual([prod.name, serv.name, promo.name], ['Produits', 'Prestations', 'Codes promo']);
  assert.ok(prod.builtin && prod.edit === '/admin/produits/' && serv.edit === '/admin/prestations/' && promo.edit === '/admin/promos/');
  assert.deepEqual(prod.items.map((x) => x.id), ['p1', 'p2', 'p3'], 'her products, without the hidden one');
  const vc = { currency: 'XOF', colls: [prod] };
  assert.equal(C.valueText(C.fieldOf(prod, 'prix'), prod.items[1].values.prix, vc), J.formatPrice(2500, 'XOF'));
  assert.equal(prod.items[2].values.stock, false, 'out of stock');
  assert.deepEqual(serv.items.map((x) => [x.values.title, x.values.duree]), [['Pose de cils', '1 h 30']]);
  assert.deepEqual(promo.items.map((x) => [x.values.title, x.values.remise]), [['BIENVENUE10', J.promoAmount(DATA.promos[0])]], 'only her active codes');
  const doc = D.startDoc('Awa');
  for (const id of ['@produits', '@prestations', '@promos']) {
    assert.equal(C.updateItem(doc, id, 'p1', { values: { title: 'x' } }), doc);
    assert.equal(C.removeItems(doc, id, ['p1']), doc);
    assert.equal(C.addItem(doc, id).doc, doc);
    assert.equal(C.addField(doc, id, 'text').doc, doc);
    assert.equal(C.removeCollection(doc, id), doc);
  }
});

test('CMS: a « Liste CMS » — bound card (title, picture, a line), sorted, filtered, limited; its empty state; « Voir plus » (one tiny script, nothing hidden without it); the products of her store', () => {
  let { doc, j, f } = cmsDoc();
  const c = doc.cms.find((x) => x.id === j);
  const root = doc.pages[0].root;
  const list = B.cmsListNodes(doc.nodes, c, false);
  doc = D.insertNodes(doc, root, list);
  const lid = list[0].id;
  // sorted by price (most first), only « Soins », at most 2 (the draft is never shown)
  doc = D.updateNode(doc, lid, { cmsList: { ...doc.nodes[lid].cmsList, sort: { field: f.num, dir: 'desc' }, filters: [{ field: f.choice, op: 'eq', value: 'Soins' }], limit: 2 } });
  let html = R.renderPage(doc, { title: 'Awa', data: DATA });
  const cards = html.match(/<div class="n\w+" data-cms-item="">.*?<\/div>/g) ?? [];
  assert.equal(cards.length, 2);
  assert.match(cards[0], /<h3 class="n\w+">Le karité, mode d’emploi<\/h3>/);
  assert.match(cards[0], /<img class="n\w+" src="https:\/\/img\.exemple\.com\/j0\.jpg" alt="Le karité, mode d’emploi"/);
  assert.match(cards[1], /Savon noir, vrai ou faux/);
  assert.match(html, /<p class="n\w+">Résumé 1<\/p>/, 'the line under it: the first text field');
  assert.doesNotMatch(html, /Brouillon caché|Cheveux crépus/);
  assert.doesNotMatch(html, /Rien pour l’instant/, 'no empty state when there are items');
  assert.doesNotMatch(html.split('<body>')[1], /data-cms-more|data-cms-mode|<script/);
  // « À la une » only, a date after November
  doc = D.updateNode(doc, lid, { cmsList: { ...doc.nodes[lid].cmsList, sort: { field: f.date, dir: 'asc' }, filters: [{ field: f.bool, op: 'yes' }, { field: f.date, op: 'gt', value: '2026-11-01' }], limit: undefined } });
  html = R.renderPage(doc, { title: 'Awa', data: DATA });
  assert.deepEqual((html.match(/<h3 class="n\w+">([^<]+)<\/h3>/g) ?? []).map((x) => x.replace(/<[^>]+>/g, '')), ['Le karité, mode d’emploi']);
  // nothing matches: its empty state
  doc = D.updateNode(doc, lid, { cmsList: { ...doc.nodes[lid].cmsList, filters: [{ field: f.choice, op: 'eq', value: 'Conseils' }] } });
  html = R.renderPage(doc, { title: 'Awa', data: DATA });
  assert.match(html, /data-cms-empty="">Rien pour l’instant\.<\/p>/);
  assert.doesNotMatch(html.split('<body>')[1], /data-cms-item/);
  // all, « Voir plus » every 2
  doc = D.updateNode(doc, lid, { cmsList: { coll: j, layout: 'grid', more: 'more', perPage: 2 } });
  html = R.renderPage(doc, { title: 'Awa', data: DATA });
  assert.equal((html.match(/data-cms-item=""/g) ?? []).length, 3, 'every item is in the page (search engines, no script)');
  assert.doesNotMatch(html, /data-cms-item="" hidden/);
  assert.match(html, new RegExp(`class="n${lid}" data-cms="2" data-cms-mode="more"`));
  assert.match(html, /<button class="n\w+" data-cms-more="" hidden type="button"><span class="n\w+">Voir plus<\/span><\/button>/);
  assert.ok(html.includes(`<script>${R.CMS_JS}</script>`));
  // pages: a <nav> the script fills
  doc = D.updateNode(doc, lid, { cmsList: { coll: j, more: 'pages', perPage: 2 } });
  assert.match(R.renderPage(doc, { title: 'Awa', data: DATA }), /<nav class="n\w+" data-cms-more="" data-cms-pages="" hidden aria-label="Pages de la liste">/);
  // the canvas: the same cards, each carrying the card's id
  const ed = R.render(doc, { editor: true, data: DATA });
  assert.equal((ed.html.match(new RegExp(`data-sid="${list[1].id}"`, 'g')) ?? []).length, 3);
  // her products (Jehre's « Produits »): in stock only, cheapest first; the card leads to her product page when she has one
  let d2 = D.startDoc('Awa');
  const prods = C.builtinCollections(DATA)[0];
  const pl = B.cmsListNodes(d2.nodes, prods, false);
  d2 = D.insertNodes(d2, d2.pages[0].root, pl);
  d2 = D.addPage(d2, { title: 'Page produit', root: B.productPageNodes(d2.nodes), path: '/produits/', kind: 'product' }).doc;
  d2 = B.setListCollection(d2, pl[0].id, prods);          // her product page now exists: the card leads there
  d2 = D.updateNode(d2, pl[0].id, { cmsList: { ...d2.nodes[pl[0].id].cmsList, sort: { field: 'prix', dir: 'asc' }, filters: [{ field: 'stock', op: 'yes' }] } });
  const ph = R.renderPage(d2, { title: 'Awa', data: DATA });
  assert.deepEqual((ph.match(/<h3 class="n\w+">([^<]+)<\/h3>/g) ?? []).map((x) => x.replace(/<[^>]+>/g, '')), ['Savon noir', 'Beurre de karité']);
  assert.match(ph, /<a class="n\w+" data-cms-item="" href="\/produits\/p2\/">/);
  assert.ok(ph.includes(J.formatPrice(2500, 'XOF')));
});

test('CMS: a « Page de collection » — one page per published item at /journal/<slug>/, its <head> from its fields (title, description, image), the items before and after; the preview reaches it; the sitemap lists it; her store\'s model site is never touched', () => {
  let { doc, j } = cmsDoc();
  const c = doc.cms.find((x) => x.id === j);
  const t = D.addPage(doc, { title: 'Journal', root: B.cmsPageNodes(doc.nodes, c), kind: 'cms', coll: j });
  doc = t.doc;
  const tp = doc.pages.find((p) => p.id === t.id);
  assert.equal(tp.path, '/journal/'); assert.equal(tp.kind, 'cms');
  // an ordinary page may share its beginning (an index page), never another template
  const idx = D.addPage(doc, { title: 'Journal' });
  assert.equal(doc.pages.find((p) => p.id === t.id).path, '/journal/');
  assert.equal(idx.doc.pages.find((p) => p.id === idx.id).path, '/journal/', 'the index page /journal/');
  doc = idx.doc;
  // a list on the index page, its cards leading to the items' pages
  const list = B.cmsListNodes(doc.nodes, c, B.hasItemPage(doc, j));
  doc = D.insertNodes(doc, doc.pages.find((p) => p.id === idx.id).root, list);
  const site = R.renderSite(doc, { title: 'Awa', data: DATA, origin: 'https://awa-beaute.store.jehre.com' });
  const items = Object.keys(site.pages).filter((p) => p.startsWith('/journal/') && p !== '/journal/');
  assert.deepEqual(items.sort(), ['/journal/cheveux-crepus-la-routine/', '/journal/le-karite-mode-d-emploi/', '/journal/savon-noir-vrai-ou-faux/'], 'the draft has no page');
  assert.ok(site.pages['/journal/'], 'the index page');
  assert.match(site.pages['/journal/'], /<a class="n\w+" data-cms-item="" href="\/journal\/le-karite-mode-d-emploi\/">/);
  const p = site.pages['/journal/cheveux-crepus-la-routine/'];
  assert.match(p, /<title>Cheveux crépus : la routine · Awa<\/title>/);
  assert.match(p, /<meta name="description" content="Résumé 2">/);
  assert.match(p, /<meta property="og:image" content="https:\/\/img\.exemple\.com\/j1\.jpg">/);
  assert.match(p, /<meta property="og:type" content="article">/);
  assert.match(p, /<link rel="canonical" href="https:\/\/awa-beaute\.store\.jehre\.com\/journal\/cheveux-crepus-la-routine\/">/);
  assert.match(p, /<h1 class="n\w+">Cheveux crépus : la routine<\/h1>/);
  assert.match(p, /<p class="n\w+"><a href="\/journal\/le-karite-mode-d-emploi\/">Le karité, mode d’emploi<\/a><\/p>/, 'the item before');
  assert.match(p, /<a href="\/journal\/savon-noir-vrai-ou-faux\/">Savon noir, vrai ou faux<\/a>/, 'the item after');
  const first = site.pages['/journal/le-karite-mode-d-emploi/'];
  assert.equal(((first.split('<nav')[1] ?? '').split('</nav>')[0].match(/<a /g) ?? []).length, 1, 'the first has nothing before it');
  // SEO from other fields
  doc = D.updatePage(doc, t.id, { seo: { title: 'resume' } });
  assert.match(R.renderSite(doc, { title: 'Awa', data: DATA }).pages['/journal/cheveux-crepus-la-routine/'], /<title>Résumé 2 · Awa<\/title>/);
  // the sitemap: every published address but the noindex ones
  assert.ok(site.sitemap.includes('/journal/savon-noir-vrai-ou-faux/') && site.sitemap.includes('/'));
  const xml = R.sitemapXml('https://awa-beaute.store.jehre.com', site.sitemap);
  assert.match(xml, /<loc>https:\/\/awa-beaute\.store\.jehre\.com\/journal\/savon-noir-vrai-ou-faux\/<\/loc>/);
  // « Aperçu »: an item's address (a draft too: she checks it before publishing)
  assert.match(R.pageAt(doc, '/journal/brouillon-cache/', { title: 'Awa', data: DATA }) ?? '', /<h1 class="n\w+">Brouillon caché<\/h1>/);
  assert.equal(R.pageAt(doc, '/journal/inconnu/', { title: 'Awa', data: DATA }), null);
  // valid: no link in a link, no editor attribute, every bound text escaped
  const nested = (h) => { let depth = 0; for (const m of h.matchAll(/<a\s|<\/a>/g)) { if (m[0] === '</a>') depth--; else { if (depth > 0) return true; depth++; } } return false; };
  for (const html of Object.values(site.pages)) { assert.equal(nested(html), false, 'no link inside a link'); assert.doesNotMatch(html, /data-sid|data-type=/); }
  // her store's model site: the published fiche given to the connector is the Studio's, never touched here
  assert.ok(!Object.keys(site.pages).some((k) => k.startsWith('/pages/')));
});

test('CMS: over 40 pages — the publish says which collection overflows (and how many items), never more than 40, never silently; a page over 2 Mo is said too', () => {
  let doc = D.startDoc('Awa');
  let r = C.addCollection(doc, 'Recettes'); doc = r.doc; const j = r.id;
  for (let i = 0; i < 45; i++) { const x = C.addItem(doc, j, { title: `Recette ${i + 1}` }); doc = C.updateItem(x.doc, j, x.id, { draft: false }); }
  const c = doc.cms.find((x) => x.id === j);
  doc = D.addPage(doc, { title: 'Recettes', root: B.cmsPageNodes(doc.nodes, c), kind: 'cms', coll: j }).doc;
  doc = D.addPage(doc, { title: 'Page produit', root: B.productPageNodes(doc.nodes), path: '/produits/', kind: 'product' }).doc;
  const site = R.renderSite(doc, { title: 'Awa', data: DATA });
  assert.ok(Object.keys(site.pages).length <= 40);
  assert.equal(Object.keys(site.pages).length, 40);
  assert.deepEqual(site.overflow, [{ coll: j, name: 'Recettes', count: 7 }], '1 home + 38 recipes + /produits/ = 40: 7 recipes left without a page');
  assert.equal(site.mode, 'one', 'her products share one page');
  assert.ok(site.pages['/produits/']);
  // a huge page: said, not sent
  const big = D.addPage(doc, { title: 'Grande' });
  let d2 = big.doc;
  const txt = D.makeNode('text', d2.nodes, { text: 'x'.repeat(2_100_000) });
  d2 = D.insertNodes(d2, d2.pages.find((p) => p.id === big.id).root, [txt]);
  const s2 = R.renderSite(d2, { title: 'Awa', data: DATA });
  assert.deepEqual(s2.tooBig, ['/grande/']); assert.equal(s2.pages['/grande/'], undefined);
});

/* ------------------------------------------------------------------ chantier 8: settings, redirections, languages, warnings */
const I = await import(join(dir, 'i18n.ts'));
const RD = await import(join(dir, 'redirects.ts'));
const CK = await import(join(dir, 'checks.ts'));

test('format 8: the site\'s settings and languages are kept (only their right shape); a version 7 document opens as 8 without them', () => {
  let doc = D.startDoc('Awa');
  doc = D.setSettings(doc, {
    redirects: [{ id: 'r1', from: '/blog/*', to: '/journal/*', code: 301 }, { id: 'r2', from: 3, to: '/x/', code: 301 }],
    seo: { template: '%s — Awa', description: 'Des soins faits main.', noindex: 'oui', sitemap: false, canonical: 'http://evil.test' },
    social: [{ kind: 'instagram', url: 'awa.beaute' }, { kind: 'myspace', url: 'x' }], forms: { mail: true, wa: 'oui' },
    locales: [{ code: 'en', name: 'English' }, { code: 'EN!', name: 'x' }, { code: 'en', name: 'twice' }], tr: { en: { nodes: { a: 'Hello', b: 3 } }, de: { nodes: { a: 'Hallo' } } },
  });
  const back = D.readDoc(JSON.parse(JSON.stringify(doc)));
  assert.equal(back.version, 8);
  assert.deepEqual(back.redirects, [{ id: 'r1', from: '/blog/*', to: '/journal/*', code: 301 }]);
  assert.deepEqual(back.seo, { template: '%s — Awa', description: 'Des soins faits main.', sitemap: false }, 'a canonical address must be https; noindex a yes / no');
  assert.deepEqual(back.social, [{ kind: 'instagram', url: 'awa.beaute' }]);
  assert.deepEqual(back.forms, { mail: true });
  assert.deepEqual(back.locales, [{ code: 'en', name: 'English' }]);
  assert.deepEqual(back.tr, { en: { nodes: { a: 'Hello' } } }, 'only the languages of the site, only words');
  const v7 = JSON.parse(JSON.stringify(doc)); v7.version = 7;
  const up = D.readDoc(v7);
  assert.equal(up.version, 8); assert.equal(up.redirects, undefined); assert.equal(up.locales, undefined); assert.deepEqual(up.nodes, v7.nodes);
});

test('redirections: exact, a beginning with * (what it took put back), the longer beginning wins, a final slash or not; loops and bad forms are said', () => {
  const list = [
    { id: 'a', from: '/ancienne/', to: '/nouvelle/', code: 301 },
    { id: 'b', from: '/blog/*', to: '/journal/*', code: 301 },
    { id: 'c', from: '/blog/archives/*', to: '/journal/', code: 302 },
    { id: 'd', from: '/promo/', to: 'https://wa.me/2250707070707', code: 302 },
  ];
  assert.deepEqual(RD.matchRedirect(list, '/ancienne'), { to: '/nouvelle/', code: 301, id: 'a' });
  assert.deepEqual(RD.matchRedirect(list, '/blog/cheveux/routine/'), { to: '/journal/cheveux/routine/', code: 301, id: 'b' });
  assert.deepEqual(RD.matchRedirect(list, '/blog'), { to: '/journal/', code: 301, id: 'b' });
  assert.deepEqual(RD.matchRedirect(list, '/blog/archives/2025/'), { to: '/journal/', code: 302, id: 'c' }, 'the longer beginning');
  assert.equal(RD.matchRedirect(list, '/blogue/'), null);
  assert.deepEqual(RD.resolveRedirect(list, '/promo/'), { to: 'https://wa.me/2250707070707', code: 302 });
  // a chain is followed; a loop is not
  const chain = [{ id: 'x', from: '/a/', to: '/b/', code: 301 }, { id: 'y', from: '/b/', to: '/c/', code: 301 }];
  assert.deepEqual(RD.resolveRedirect(chain, '/a/'), { to: '/c/', code: 301 });
  const loop = [{ id: 'x', from: '/a/', to: '/b/', code: 301 }, { id: 'y', from: '/b/', to: '/a/', code: 301 }];
  assert.equal(RD.resolveRedirect(loop, '/a/'), 'loop');
  assert.deepEqual(RD.checkRedirects(loop), { x: 'loop', y: 'loop' });
  const wloop = [{ id: 'x', from: '/blog/*', to: '/journal/*', code: 301 }, { id: 'y', from: '/journal/*', to: '/blog/*', code: 301 }];
  assert.deepEqual(RD.checkRedirects(wloop), { x: 'loop', y: 'loop' }, 'two beginnings that send to each other');
  assert.deepEqual(RD.checkRedirects([
    { id: 'p', from: 'pas-une-adresse', to: '/x/', code: 301 }, { id: 'q', from: '/x/', to: 'javascript:alert(1)', code: 301 }, { id: 'r', from: '/y/', to: '/y/', code: 301 },
    { id: 's', from: '/z/', to: '/zz/*', code: 301 }, { id: 't', from: '/', to: '/home/', code: 301 }, { id: 'u', from: '/k/', to: '/l/', code: 301 }, { id: 'v', from: '/k/', to: '/m/', code: 301 },
  ]), { p: 'from', q: 'to', r: 'same', s: 'star', t: 'from', v: 'twice' });
  assert.equal(RD.cleanFrom('Ancienne Page'), '/ancienne-page/');
  assert.equal(RD.cleanFrom('https://awa.com/blog/*'), '/blog/*');
  assert.equal(RD.cleanTo('http://awa.com/x'), 'https://awa.com/x');
});

test('référencement: a title template, a default description and share image, noindex for the whole site, another canonical address, no sitemap', () => {
  let doc = D.addPage(D.startDoc('Awa'), { title: 'À propos' }).doc;
  doc = D.setSettings(doc, { seo: { template: '%s — Awa Beauté', description: 'Des soins faits main, à Dakar comme à Abidjan.', image: 'https://img.exemple.com/partage.jpg', canonical: 'https://www.awa.com' } });
  const o = { title: 'Awa Beauté', origin: 'https://awa-beaute.store.jehre.com' };
  const about = R.renderPage(doc, { ...o, pageId: 'a-propos' });
  assert.match(about, /<title>À propos — Awa Beauté<\/title>/);
  assert.match(about, /<meta name="description" content="Des soins faits main, à Dakar comme à Abidjan\.">/);
  assert.match(about, /<meta property="og:image" content="https:\/\/img\.exemple\.com\/partage\.jpg">/);
  assert.match(about, /<link rel="canonical" href="https:\/\/www\.awa\.com\/a-propos\/">/);
  assert.doesNotMatch(about, /noindex/);
  assert.match(R.renderPage(doc, { ...o }), /<title>Awa Beauté<\/title>/, 'the home page keeps the site\'s name');
  // her own title and description still win
  const own = D.setPageMeta(doc, 'a-propos', { title: 'Notre histoire', description: 'Depuis 2019.' });
  assert.match(R.renderPage(own, { ...o, pageId: 'a-propos' }), /<title>Notre histoire<\/title><meta name="description" content="Depuis 2019\.">/);
  // the whole site hidden; no sitemap
  const hidden = D.setSettings(doc, { seo: { ...doc.seo, noindex: true } });
  const s1 = R.renderSite(hidden, { title: 'Awa', origin: o.origin });
  assert.ok(Object.values(s1.pages).every((h) => h.includes('<meta name="robots" content="noindex">')));
  assert.deepEqual(s1.sitemap, []);
  const nomap = R.renderSite(D.setSettings(doc, { seo: { sitemap: false } }), { title: 'Awa', origin: o.origin });
  assert.deepEqual(nomap.sitemap, []); assert.doesNotMatch(nomap.pages['/'], /noindex/);
  assert.deepEqual(R.renderSite(doc, { title: 'Awa', origin: o.origin }).sitemap, ['/', '/a-propos/']);
});

test('languages: words translated per language (else the default ones), /en/ pages with lang, hreflang and their own links, the « Langue » block, translated CMS fields and page names', () => {
  let doc = D.addPage(D.startDoc('Awa'), { title: 'Contact' }).doc;
  doc = I.addLocale(I.addLocale(doc, 'en'), 'wo');
  assert.deepEqual(doc.locales, [{ code: 'en', name: 'English' }, { code: 'wo', name: 'Wolof' }]);
  assert.equal(I.addLocale(doc, 'fr'), doc, 'the default language is not added');
  const home = doc.nodes[doc.pages[0].root];
  const title = Object.values(doc.nodes).find((n) => n.tag === 'h1');
  const sub = Object.values(doc.nodes).find((n) => n.text === 'Une phrase qui dit ce que vous faites.');
  doc = I.setNodeText(doc, 'en', title.id, 'Awa Beauty');
  doc = I.setPageTr(doc, 'en', 'contact', { title: 'Contact us', description: 'Write to us.' });
  // a link to the contact page, and the « Langue » block
  const link = D.makeNode('text', doc.nodes, { text: 'Écrire', href: 'page:contact' });
  doc = D.insertNodes(doc, home.id, [link]);
  doc = D.insertNodes(doc, home.id, B.build('langs', doc.nodes, null, doc));
  // what is missing
  assert.equal(I.isMissing(doc, 'en', title.id), false); assert.equal(I.isMissing(doc, 'en', sub.id), true);
  const cov = I.coverage(doc, 'en');
  assert.ok(cov.missingNodes.includes(sub.id) && !cov.missingNodes.includes(title.id)); assert.ok(cov.done >= 1 && cov.total > cov.done);
  // localize: the translated words, the default ones elsewhere; the document itself never changes
  const en = I.localize(doc, 'en');
  assert.equal(en.nodes[title.id].text, 'Awa Beauty'); assert.equal(en.nodes[sub.id].text, sub.text);
  assert.equal(doc.nodes[title.id].text, 'Awa');
  // published: every page in each language, under /en/ and /wo/
  const site = R.renderSite(doc, { title: 'Awa', origin: 'https://awa.store.jehre.com' });
  assert.deepEqual(Object.keys(site.pages).sort(), ['/', '/contact/', '/en/', '/en/contact/', '/wo/', '/wo/contact/']);
  const enHome = site.pages['/en/'];
  assert.match(enHome, /<html lang="en">/); assert.match(enHome, /<h1[^>]*>Awa Beauty<\/h1>/);
  assert.ok(enHome.includes('Une phrase qui dit ce que vous faites.'), 'not translated: the default words');
  assert.match(enHome, /<a href="\/en\/contact\/">Écrire<\/a>/, 'her links stay in the language');
  assert.match(enHome, /<link rel="canonical" href="https:\/\/awa\.store\.jehre\.com\/en\/">/);
  for (const [l, p] of [['fr', '/'], ['en', '/en/'], ['wo', '/wo/'], ['x-default', '/']]) assert.ok(enHome.includes(`<link rel="alternate" hreflang="${l}" href="https://awa.store.jehre.com${p}">`), l);
  assert.match(site.pages['/'], /<html lang="fr">/); assert.match(site.pages['/'], /<h1[^>]*>Awa<\/h1>/);
  // the « Langue » block: a link to this page in each language, the one shown marked
  assert.match(enHome, /<nav class="n[a-z0-9]{6}" aria-label="Langue"><a class="wlg" href="\/" hreflang="fr" lang="fr">Français<\/a><a class="wlg" href="\/en\/" hreflang="en" lang="en" aria-current="page">English<\/a><a class="wlg" href="\/wo\/" hreflang="wo" lang="wo">Wolof<\/a><\/nav>/);
  // per-language page name and description
  assert.match(site.pages['/en/contact/'], /<title>Contact us · Awa<\/title><meta name="description" content="Write to us\.">/);
  assert.match(site.pages['/wo/contact/'], /<title>Contact · Awa<\/title>/);
  assert.deepEqual(site.langOverflow, []);
  // the preview reads /en/ too
  assert.match(R.pageAt(doc, '/en/contact/', { title: 'Awa' }), /<html lang="en">/);
  // a CMS text field translated; its item's page in English
  let c = C.addCollection(doc, 'Journal'); doc = c.doc;
  const it = C.addItem(doc, c.id, { title: 'Le karité' }); doc = C.updateItem(it.doc, c.id, it.id, { draft: false });
  doc = D.addPage(doc, { title: 'Journal', root: B.cmsPageNodes(doc.nodes, doc.cms[0]), kind: 'cms', coll: c.id }).doc;
  doc = I.setCmsText(doc, 'en', I.cmsKey(c.id, it.id, 'title'), 'Shea butter');
  const s2 = R.renderSite(doc, { title: 'Awa', origin: 'https://awa.store.jehre.com' });
  const slug = doc.cms[0].items[0].slug;
  assert.match(s2.pages[`/en/journal/${slug}/`], /Shea butter/);
  assert.match(s2.pages[`/journal/${slug}/`], /Le karité/);
  // a language removed takes its words with it
  const gone = I.removeLocale(doc, 'en');
  assert.deepEqual(gone.locales, [{ code: 'wo', name: 'Wolof' }]); assert.equal(gone.tr?.en, undefined);
});

test('languages: over 40 pages, what does not fit is said by language', () => {
  let doc = D.startDoc('Awa');
  for (let i = 0; i < 24; i++) doc = D.addPage(doc, { title: `Page ${i}` }).doc;
  doc = I.addLocale(doc, 'en');
  const s = R.renderSite(doc, { title: 'Awa' });
  assert.equal(Object.keys(s.pages).length, 40);
  assert.deepEqual(s.langOverflow, [{ code: 'en', name: 'English', count: 10 }]);
});

test('networks: a « Réseaux sociaux » block with none of its own shows the site\'s; a new form takes the site\'s destination', () => {
  let doc = D.setSettings(D.startDoc('Awa'), { social: [{ kind: 'instagram', url: 'awa.beaute' }, { kind: 'whatsapp', url: '+225 07 07 07 07 07' }], forms: { wa: true } });
  const made = B.build('links', doc.nodes, null, doc);
  assert.deepEqual(made[0].widget, { kind: 'links', links: [] });
  doc = D.insertNodes(doc, doc.pages[0].root, made);
  const html = R.renderPage(doc, { title: 'Awa' });
  assert.ok(html.includes('href="https://www.instagram.com/awa.beaute/"')); assert.ok(html.includes('href="https://wa.me/2250707070707"'));
  const form = B.build('form', doc.nodes, null, doc)[0];
  assert.equal(form.widget.mail, false); assert.equal(form.widget.wa, true);
  assert.equal(B.build('form', doc.nodes, null, D.startDoc('Awa'))[0].widget.mail, true, 'no default: as before');
});

test('statistics: a published page with no connector counts its visit (one known line); never with the connector, never in the preview', () => {
  const doc = D.startDoc('Awa');
  const s = R.renderSite(doc, { title: 'Awa', data: { slug: 'awa-beaute', fiche: null, promos: [], serviceCats: [] } });
  assert.ok(s.pages['/'].includes(`${R.visitScript('awa-beaute')}</body>`));
  assert.match(R.visitScript('awa-beaute'), /^<script>try\{if\(window\.parent===window\)navigator\.sendBeacon\('https:\/\/jehre\.com\/api\/visit',JSON\.stringify\(\{slug:'awa-beaute',path:location\.pathname\}\)\)\}catch\(e\)\{\}<\/script>$/);
  assert.equal(R.visitScript('<x>'), '');
  assert.doesNotMatch(R.pageAt(doc, '/', { title: 'Awa', data: { slug: 'awa-beaute', fiche: null, promos: [], serviceCats: [] } }), /api\/visit/);
  const withBlocks = D.insertNodes(doc, doc.pages[0].root, B.build('products', doc.nodes, DATA));
  const s2 = R.renderSite(withBlocks, { title: 'Awa', data: DATA });
  assert.doesNotMatch(s2.pages['/'], /api\/visit/); assert.match(s2.pages['/'], /jeere-connect\.js/);
});

test('before publishing: links to a deleted page or section, images without words, pages without a description, an empty collection page, a form that only keeps its answers, redirections in a loop', () => {
  let doc = D.addPage(D.startDoc('Awa'), { title: 'Contact' }).doc;
  const home = doc.pages[0].root;
  const a = D.makeNode('text', doc.nodes, { text: 'Vers contact', href: 'page:contact' });
  const b = D.makeNode('text', { ...doc.nodes, [a.id]: 1 }, { text: 'Vers section', href: 'page:accueil#nulle-part' });
  const img = D.makeNode('image', { ...doc.nodes, [a.id]: 1, [b.id]: 1 }, { src: 'https://img.exemple.com/karite.svg', alt: '' });
  doc = D.insertNodes(D.insertNodes(D.insertNodes(doc, home, [a]), home, [b]), home, [img]);
  doc = D.removePage(doc, 'contact');
  const f = B.build('form', doc.nodes); f[0].widget = { ...f[0].widget, mail: false, wa: false };
  doc = D.insertNodes(doc, home, f);
  let c = C.addCollection(doc, 'Journal'); doc = c.doc;
  doc = D.addPage(doc, { title: 'Journal', root: B.cmsPageNodes(doc.nodes, doc.cms[0]), kind: 'cms', coll: c.id }).doc;
  doc = D.setSettings(doc, { redirects: [{ id: 'r1', from: '/a/', to: '/b/', code: 301 }, { id: 'r2', from: '/b/', to: '/a/', code: 301 }] });
  const site = R.renderSite(doc, { title: 'Awa' });
  const w = CK.publishWarnings(doc, site, null);
  const by = (k) => w.filter((x) => x.kind === k);
  assert.deepEqual(by('link').map((x) => [x.node, x.page]), [[a.id, 'accueil']]);
  assert.match(by('link')[0].text, /^Lien « Vers contact » vers une page supprimée\.$/);
  assert.deepEqual(by('anchor').map((x) => x.node), [b.id]);
  assert.deepEqual(by('alt').map((x) => x.node), [img.id]);
  assert.deepEqual(by('form').map((x) => x.node), [f[0].id]);
  assert.deepEqual(by('desc').map((x) => x.page), ['accueil']);
  assert.deepEqual(by('cms').map((x) => x.page), [doc.pages.find((p) => p.kind === 'cms').id]);
  assert.deepEqual(by('redirect').map((x) => [x.text, x.where]), [['2 redirections en boucle.', 'redirects']]);
  // fixed: nothing more to say about them
  let ok = D.updateNode(D.updateNode(doc, img.id, { alt: 'Un pot de karité' }), a.id, { href: undefined });
  ok = D.setSettings(D.setPageMeta(ok, 'accueil', { description: 'Soins.' }), { redirects: [] });
  const w2 = CK.publishWarnings(ok, R.renderSite(ok, { title: 'Awa' }), null);
  assert.deepEqual(w2.map((x) => x.kind).sort(), ['anchor', 'cms', 'form']);
  assert.equal(CK.pageOfNode(doc, img.id), 'accueil');
});

const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed} / ${results.length} tests passés`);
process.exit(failed ? 1 : 0);
