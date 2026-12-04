/* Jehre Studio — what each size of the canvas runs: a sandboxed iframe (scripts only, no access to the editor's
   page, its storage or its session) holding the page drawn by render.ts, and this small bridge. The editor and the
   bridge talk by postMessage only; the document itself never carries a script.

   editor → frame   { t: 'render', html, css, fonts }            the page, drawn again (the frame is not reloaded)
                    { t: 'select', ids, scope, active, tool }   the selection (blue frame; handles where `active`),
                                                                `scope`: the ids a click may pick children of
                    { t: 'hover', id }                          an element pointed in « Calques »
                    { t: 'edit', id }                           write in this text, in place
   frame → editor   { t: 'ready' } · { t: 'size', h }
                    { t: 'down', id, deep, shift, x, y, rx, ry }  a press (id: what a click picks, deep: the deepest)
                    { t: 'dbl', id, deep }                      a double click
                    { t: 'text', id, text } · { t: 'editing', id }
                    { t: 'resize', id, w, h, left, top, axis }  handles let go
                    { t: 'move', id, left, top }                a free element let go
                    { t: 'reorder', id, index }                 an element of a stack or a grid let go at a new place
                    { t: 'wheel', dx, dy, ctrl, x, y } · { t: 'key', key, code, ctrl, shift, alt }
*/

const BRIDGE = String.raw`(function(){
'use strict';
var P = window.parent, BLUE = '#3657FF';
var sel = [], scope = [], active = false, tool = 'select', editing = null, hoverId = null, extHover = null;
function post(m){ P.postMessage(Object.assign({ jehreStudio: 1 }, m), '*'); }
var ui = document.createElement('div'); ui.id = '__studio'; ui.setAttribute('aria-hidden','true');
ui.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none';
document.documentElement.appendChild(ui);
var css = document.getElementById('__css'), fonts = document.getElementById('__fonts');
function q(id){ return id ? document.querySelector('[data-sid="'+id+'"]') : null; }
function sidOf(el){ var n = el && el.closest ? el.closest('[data-sid]') : null; return n; }
function pathOf(el){ var out = []; var n = sidOf(el); while (n) { out.unshift(n.getAttribute('data-sid')); n = n.parentElement ? sidOf(n.parentElement) : null; } return out; }
/* what a click picks: the deepest element whose parent is the page, the selection, or one of their ancestors */
function pick(path){ var best = path[1] || path[0]; for (var i = 1; i < path.length; i++) if (scope.indexOf(path[i-1]) >= 0) best = path[i]; return best; }
function box(r, color, width, dashed){ var d = document.createElement('div'); d.style.cssText = 'position:absolute;box-sizing:border-box;left:'+(r.left+scrollX)+'px;top:'+(r.top+scrollY)+'px;width:'+r.width+'px;height:'+r.height+'px;border:'+width+'px '+(dashed?'dashed':'solid')+' '+color; ui.appendChild(d); return d; }
var HANDLES = ['nw','n','ne','e','se','s','sw','w'];
function draw(){
  ui.textContent = '';
  var hv = extHover || hoverId;
  if (hv && sel.indexOf(hv) < 0 && !editing) { var he = q(hv); if (he) box(he.getBoundingClientRect(), BLUE, 1); }
  sel.forEach(function(id){
    var el = q(id); if (!el) return;
    var r = el.getBoundingClientRect();
    box(r, BLUE, editing === id ? 1 : 1.5);
    if (!active || sel.length !== 1 || editing) return;
    HANDLES.forEach(function(h){
      var x = h.indexOf('w') >= 0 ? r.left : h.indexOf('e') >= 0 ? r.right : r.left + r.width/2;
      var y = h.indexOf('n') >= 0 ? r.top : h.indexOf('s') >= 0 ? r.bottom : r.top + r.height/2;
      var d = document.createElement('div'); d.setAttribute('data-handle', h);
      d.style.cssText = 'position:absolute;width:8px;height:8px;margin:-4px 0 0 -4px;left:'+(x+scrollX)+'px;top:'+(y+scrollY)+'px;background:#fff;border:1.5px solid '+BLUE+';border-radius:2px;box-sizing:border-box;pointer-events:auto;cursor:'+h+'-resize';
      ui.appendChild(d);
    });
    var lab = document.createElement('div');
    lab.textContent = Math.round(r.width) + ' × ' + Math.round(r.height);
    lab.style.cssText = 'position:absolute;left:'+(r.left+r.width/2+scrollX)+'px;top:'+(r.bottom+scrollY+8)+'px;transform:translateX(-50%);padding:2px 6px;border-radius:4px;background:'+BLUE+';color:#fff;font:500 11px/1.3 Poppins,system-ui,sans-serif;white-space:nowrap;font-variant-numeric:tabular-nums';
    ui.appendChild(lab);
  });
}
var lastH = 0;
function size(){ var h = Math.ceil(Math.max(document.body.scrollHeight, document.documentElement.scrollHeight)); if (Math.abs(h - lastH) > 1) { lastH = h; post({ t: 'size', h: h }); } draw(); }
new ResizeObserver(size).observe(document.body);
addEventListener('load', size);
document.fonts && document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', size);

addEventListener('message', function(e){
  if (e.source !== P) return;
  var m = e.data || {};
  if (m.t === 'render') {
    if (editing) return;
    css.textContent = m.css;
    if (fonts.getAttribute('href') !== m.fonts) fonts.setAttribute('href', m.fonts);
    document.body.innerHTML = m.html;
    size();
  } else if (m.t === 'select') { sel = m.ids || []; scope = m.scope || []; active = !!m.active; tool = m.tool || 'select'; document.documentElement.style.cursor = tool === 'select' ? '' : 'crosshair'; draw(); }
  else if (m.t === 'hover') { extHover = m.id || null; draw(); }
  else if (m.t === 'edit') startEdit(m.id);
});

/* writing in a text, in place: Entrée or a click elsewhere keeps it, Échap too, Maj+Entrée goes to the line */
function startEdit(id){
  var el = q(id); if (!el || editing) return;
  editing = id;
  try { el.contentEditable = 'plaintext-only'; } catch (x) { el.contentEditable = 'true'; }
  if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
  el.style.outline = 'none'; el.style.cursor = 'text';
  el.focus();
  var r = document.createRange(); r.selectNodeContents(el); var s = getSelection(); s.removeAllRanges(); s.addRange(r);
  post({ t: 'editing', id: id });
  draw();
  function done(){
    el.removeEventListener('blur', done); el.removeEventListener('keydown', key);
    el.removeAttribute('contenteditable'); el.style.outline = ''; el.style.cursor = '';
    editing = null;
    post({ t: 'text', id: id, text: el.innerText.replace(/\n$/, '') });
    draw();
  }
  function key(ev){
    ev.stopPropagation();
    if (ev.key === 'Escape' || (ev.key === 'Enter' && !ev.shiftKey)) { ev.preventDefault(); el.blur(); }
  }
  el.addEventListener('blur', done); el.addEventListener('keydown', key);
}

/* a press: tell the editor; then, if what is under it is selected, a drag can begin */
var drag = null;
addEventListener('pointerdown', function(e){
  if (editing && q(editing) && q(editing).contains(e.target)) return;
  var h = e.target.getAttribute && e.target.getAttribute('data-handle');
  if (h) { startResize(e, h); return; }
  var path = pathOf(e.target); if (!path.length) return;
  var id = (e.metaKey || e.ctrlKey) ? path[path.length-1] : pick(path);
  var el = q(id), r = el ? el.getBoundingClientRect() : { left: 0, top: 0 };
  /* where the press is inside each element of the path (to place a new element there) */
  var offs = path.map(function(p){ var b = q(p).getBoundingClientRect(); return [Math.round(e.clientX - b.left), Math.round(e.clientY - b.top)]; });
  post({ t: 'down', id: id, deep: path[path.length-1], path: path, offs: offs, shift: e.shiftKey, x: e.clientX + scrollX, y: e.clientY + scrollY, rx: e.clientX - r.left, ry: e.clientY - r.top });
  if (tool !== 'select' || e.button !== 0) return;
  drag = { x: e.clientX, y: e.clientY, path: path, pid: e.pointerId, on: false };
});
addEventListener('pointermove', function(e){
  if (drag) { dragMove(e); return; }
  if (resize) return;
  var path = pathOf(e.target);
  var id = path.length ? ((e.metaKey || e.ctrlKey) ? path[path.length-1] : pick(path)) : null;
  if (id !== hoverId) { hoverId = id; draw(); }
});
addEventListener('pointerleave', function(){ hoverId = null; draw(); });
addEventListener('pointerup', function(e){ if (drag) dragEnd(e); });
addEventListener('dblclick', function(e){
  var path = pathOf(e.target); if (!path.length) return;
  post({ t: 'dbl', id: pick(path), deep: path[path.length-1] });
});
addEventListener('click', function(e){ var a = e.target.closest && e.target.closest('a'); if (a) e.preventDefault(); }, true);
addEventListener('wheel', function(e){ e.preventDefault(); post({ t: 'wheel', dx: e.deltaX, dy: e.deltaY, ctrl: e.ctrlKey || e.metaKey, x: e.clientX + scrollX, y: e.clientY + scrollY }); }, { passive: false });
addEventListener('keydown', function(e){
  if (editing) return;
  var k = e.key;
  if (k === 'Tab') return;
  e.preventDefault();
  post({ t: 'key', key: k, code: e.code, ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey, alt: e.altKey });
});

function flowKids(parent, el){ return [].filter.call(parent.children, function(c){ if (c === el || !c.hasAttribute('data-sid')) return false; var p = getComputedStyle(c).position; return p !== 'absolute' && p !== 'fixed'; }); }
function dragMove(e){
  var d = drag;
  if (!d.on) {
    if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) < 5) return;
    var id = null;
    for (var i = d.path.length - 1; i >= 0; i--) if (sel.indexOf(d.path[i]) >= 0) { id = d.path[i]; break; }
    var el = q(id);
    if (!el || el.getAttribute('data-type') === 'page' || sel.length !== 1) { drag = null; return; }
    var cs = getComputedStyle(el);
    d.on = true; d.id = id; d.el = el;
    d.mode = (cs.position === 'absolute' || cs.position === 'fixed') ? 'move' : 'reorder';
    d.left = parseFloat(cs.left) || 0; d.top = parseFloat(cs.top) || 0;
    el.style.opacity = '.45';
    try { document.documentElement.setPointerCapture && el.setPointerCapture(d.pid); } catch (x) {}
  }
  if (d.mode === 'move') {
    d.nl = Math.round(d.left + e.clientX - d.x); d.nt = Math.round(d.top + e.clientY - d.y);
    d.el.style.left = d.nl + 'px'; d.el.style.top = d.nt + 'px';
    draw(); return;
  }
  var parent = d.el.parentElement, pcs = getComputedStyle(parent);
  var kids = flowKids(parent, d.el), grid = pcs.display.indexOf('grid') >= 0, row = !grid && pcs.display.indexOf('flex') >= 0 && pcs.flexDirection.indexOf('row') === 0;
  var idx = 0;
  kids.forEach(function(c){
    var r = c.getBoundingClientRect();
    var before = grid ? (r.bottom < e.clientY || (r.top <= e.clientY && e.clientY <= r.bottom && r.left + r.width/2 < e.clientX)) : row ? (r.left + r.width/2 < e.clientX) : (r.top + r.height/2 < e.clientY);
    if (before) idx++;
  });
  d.index = idx;
  draw();
  var pr = parent.getBoundingClientRect(), line;
  var ref = kids[idx], prev = kids[idx-1];
  if (row || grid) {
    var x = ref ? ref.getBoundingClientRect().left - 2 : prev ? prev.getBoundingClientRect().right + 2 : pr.left + 4;
    var rr = (ref || prev || parent).getBoundingClientRect();
    line = { left: x - 1, top: rr.top, width: 2, height: rr.height };
  } else {
    var y = ref ? ref.getBoundingClientRect().top - 2 : prev ? prev.getBoundingClientRect().bottom + 2 : pr.top + 4;
    line = { left: pr.left, top: y - 1, width: pr.width, height: 2 };
  }
  var l = document.createElement('div'); l.setAttribute('data-drop', '');
  l.style.cssText = 'position:absolute;left:'+(line.left+scrollX)+'px;top:'+(line.top+scrollY)+'px;width:'+line.width+'px;height:'+line.height+'px;background:'+BLUE+';border-radius:1px';
  ui.appendChild(l);
}
function dragEnd(){
  var d = drag; drag = null;
  if (!d.on) return;
  d.el.style.opacity = '';
  if (d.mode === 'move') { if (d.nl !== undefined) post({ t: 'move', id: d.id, left: d.nl, top: d.nt }); }
  else if (d.index !== undefined) post({ t: 'reorder', id: d.id, index: d.index });
  draw();
}

var resize = null;
function startResize(e, h){
  e.preventDefault(); e.stopPropagation();
  var el = q(sel[0]); if (!el) return;
  var r = el.getBoundingClientRect(), cs = getComputedStyle(el);
  resize = { h: h, el: el, x: e.clientX, y: e.clientY, w: r.width, hh: r.height, left: parseFloat(cs.left) || 0, top: parseFloat(cs.top) || 0, abs: cs.position === 'absolute' || cs.position === 'fixed' };
  e.target.setPointerCapture(e.pointerId);
  function move(ev){
    var R = resize, dx = ev.clientX - R.x, dy = ev.clientY - R.y;
    var w = R.w, hh = R.hh, l = R.left, t = R.top;
    if (R.h.indexOf('e') >= 0) w = R.w + dx;
    if (R.h.indexOf('w') >= 0) { w = R.w - dx; if (R.abs) l = R.left + dx; }
    if (R.h.indexOf('s') >= 0) hh = R.hh + dy;
    if (R.h.indexOf('n') >= 0) { hh = R.hh - dy; if (R.abs) t = R.top + dy; }
    R.nw = Math.max(1, Math.round(w)); R.nh = Math.max(1, Math.round(hh)); R.nl = Math.round(l); R.nt = Math.round(t);
    var axisW = /[ew]/.test(R.h), axisH = /[ns]/.test(R.h);
    if (axisW) { R.el.style.width = R.nw + 'px'; R.el.style.flex = 'none'; }
    if (axisH) R.el.style.height = R.nh + 'px';
    if (R.abs) { R.el.style.left = R.nl + 'px'; R.el.style.top = R.nt + 'px'; }
    draw();
  }
  function up(ev){
    e.target.removeEventListener('pointermove', move); e.target.removeEventListener('pointerup', up);
    var R = resize; resize = null;
    if (R.nw === undefined) { draw(); return; }
    var axis = (/[ew]/.test(R.h) ? 'w' : '') + (/[ns]/.test(R.h) ? 'h' : '');
    post({ t: 'resize', id: sel[0], w: R.nw, h: R.nh, left: R.abs ? R.nl : null, top: R.abs ? R.nt : null, axis: axis });
  }
  e.target.addEventListener('pointermove', move); e.target.addEventListener('pointerup', up);
}
addEventListener('scroll', draw);
post({ t: 'ready' });
})();`;

/** The iframe's own page: an empty body, the stylesheet and the fonts to come, and the bridge. `minH`: the height
 *  a page shows at least (the page's own « 100vh » would grow with the frame). */
export function frameDoc(minH: number): string {
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<link id="__fonts" rel="stylesheet" href="">'
    + '<style id="__css"></style>'
    + `<style>[data-type="page"]{min-height:${minH}px!important}html,body{overflow:hidden}[data-type="stack"]:empty,[data-type="grid"]:empty,[data-type="frame"]:empty{outline:1px dashed #C8C8C8;outline-offset:-1px}[contenteditable]{caret-color:#3657FF}</style>`
    + `</head><body></body><script>${BRIDGE}</script></html>`;
}
