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
for (const [from, to] of [['studio/doc.ts', 'doc.ts'], ['studio/history.ts', 'history.ts'], ['studio/render.ts', 'render.ts'], ['fonts.ts', 'fonts.ts']]) {
  writeFileSync(join(dir, to), readFileSync(SRC + from, 'utf8').replace(/from '\.\/doc'/g, "from './doc.ts'").replace(/from '\.\.\/fonts'/g, "from './fonts.ts'"));
}
const D = await import(join(dir, 'doc.ts'));
const H = await import(join(dir, 'history.ts'));
const R = await import(join(dir, 'render.ts'));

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

const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed} / ${results.length} tests passés`);
process.exit(failed ? 1 : 0);
