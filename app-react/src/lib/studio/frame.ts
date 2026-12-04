/* Jehre Studio — what each size of the canvas runs: a sandboxed iframe (scripts only, no access to the editor's
   page, its storage or its session) holding the page drawn by render.ts, and this small bridge. The editor and the
   bridge talk by postMessage only; the document itself never carries a script.

   editor → frame   { t: 'render', html, css, fonts, live, fx, fxJs }   the page, drawn again (the frame is not reloaded).
                                                                `fx`: « Lire les effets »: the effects' script
                                                                (render.ts FX_JS) runs once, <html> gets fx-on and the
                                                                page is looked at again at each render; else fx-on goes.
                                                                `live` { slug, fiche, connect, booking }: the page has
                                                                Jehre blocks; the store's connector (and the booking
                                                                script) are loaded ONCE, after the first such render,
                                                                with window.__JEHRE_STORE__ = { slug, fiche }: the
                                                                page shows her real products and services. They are
                                                                the only scripts a frame ever loads (the document never
                                                                carries one). What they drew inside the booking areas
                                                                is kept across the next renders.
                    { t: 'select', ids, scope, active, tool, zoom }   the selection (blue frame; handles where `active`),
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
                    { t: 'reparent', id, parent, index, left, top, free }   let go inside ANOTHER container (a blue
                                                                outline and, in a stack or a grid, the line where it goes)
                    { t: 'draw', parent, index, x, y, w, h, path }   a box drawn with an insertion tool (a click
                                                                stays a 'down': the element at its default size)

   While a free element moves or any element is resized, its edges and centre snap to its siblings' and its
   parent's (6 screen pixels), and to equal gaps between siblings: thin blue lines show which, on the size being
   edited only (only that frame has handles; a move starts where the press was).
                    { t: 'wheel', dx, dy, ctrl, x, y } · { t: 'key', key, code, ctrl, shift, alt }
*/

const BRIDGE = String.raw`(function(){
'use strict';
var P = window.parent, BLUE = '#3657FF';
var sel = [], scope = [], active = false, tool = 'select', editing = null, hoverId = null, extHover = null, zoom = 1;
var INSERT_TOOLS = ['frame','stack','grid','text','image','rect'];
var guides = [], target = null;
function post(m){ P.postMessage(Object.assign({ jehreStudio: 1 }, m), '*'); }
var ui = document.createElement('div'); ui.id = '__studio'; ui.setAttribute('aria-hidden','true');
ui.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none';
document.documentElement.appendChild(ui);
var css = document.getElementById('__css'), fonts = document.getElementById('__fonts');
function q(id){ return id ? document.querySelector('[data-sid="'+id+'"]') : null; }
function sidOf(el){ var n = el && el.closest ? el.closest('[data-sid]') : null; return n; }
function pathOf(el){ var out = []; var n = sidOf(el); while (n) { out.unshift(n.getAttribute('data-sid')); n = n.parentElement ? sidOf(n.parentElement) : null; } return out; }
function isBox(el){ var t = el && el.getAttribute('data-type'); return t === 'page' || t === 'frame' || t === 'stack' || t === 'grid'; }
/* the areas a Jehre script fills: nothing is dropped into them */
var LIVE = '[data-jeere-booking],[data-jeere-appointment],[data-jeere-services],[data-jeere-hours],[data-jeere-social]';
/* what a click picks: the deepest element whose parent is the page, the selection, or one of their ancestors */
function pick(path){ var best = path[1] || path[0]; for (var i = 1; i < path.length; i++) if (scope.indexOf(path[i-1]) >= 0) best = path[i]; return best; }
function box(r, color, width, dashed){ var d = document.createElement('div'); d.style.cssText = 'position:absolute;box-sizing:border-box;left:'+(r.left+scrollX)+'px;top:'+(r.top+scrollY)+'px;width:'+r.width+'px;height:'+r.height+'px;border:'+width+'px '+(dashed?'dashed':'solid')+' '+color; ui.appendChild(d); return d; }
function rect(l, t, w, h, bg){ var d = document.createElement('div'); d.style.cssText = 'position:absolute;left:'+(l+scrollX)+'px;top:'+(t+scrollY)+'px;width:'+Math.max(w,0)+'px;height:'+Math.max(h,0)+'px;background:'+bg; ui.appendChild(d); return d; }
function label(text, x, y){ var lab = document.createElement('div'); lab.textContent = text; lab.style.cssText = 'position:absolute;left:'+(x+scrollX)+'px;top:'+(y+scrollY)+'px;transform:translate(-50%,-50%);padding:1px 5px;border-radius:4px;background:'+BLUE+';color:#fff;font:500 '+Math.max(9, 10/zoom)+'px/1.3 Poppins,system-ui,sans-serif;white-space:nowrap;font-variant-numeric:tabular-nums'; ui.appendChild(lab); }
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
  /* the guides of a move or a resize, the box being drawn, the container a drag goes into */
  guides.forEach(function(g){
    if (g.k === 'v') { var d = rect(g.x - .5, g.a, 1, g.b - g.a, BLUE); d.setAttribute('data-guide', 'v'); }
    else if (g.k === 'h') { var d2 = rect(g.a, g.y - .5, g.b - g.a, 1, BLUE); d2.setAttribute('data-guide', 'h'); }
    else if (g.k === 'gap') { var d3 = rect(g.l, g.t, g.w, g.h, 'rgba(54,87,255,.16)'); d3.setAttribute('data-guide', 'gap'); label(String(Math.round(g.v)), g.l + g.w/2, g.t + g.h/2); }
    else if (g.k === 'draw') { var d4 = box(g.r, BLUE, 1); d4.style.background = 'rgba(54,87,255,.06)'; d4.setAttribute('data-guide', 'draw'); label(Math.round(g.r.width) + ' × ' + Math.round(g.r.height), g.r.left + g.r.width/2, g.r.bottom + 12); }
  });
  if (target) {
    var te = q(target.id);
    if (te) { var tb = box(te.getBoundingClientRect(), BLUE, 2); tb.setAttribute('data-drop-target', target.id); }
    if (target.line) { var l = rect(target.line.left, target.line.top, target.line.width, target.line.height, BLUE); l.setAttribute('data-drop', ''); l.style.borderRadius = '1px'; }
  }
}
var lastH = 0;
function size(){ var h = Math.ceil(Math.max(document.body.scrollHeight, document.documentElement.scrollHeight)); if (Math.abs(h - lastH) > 1) { lastH = h; post({ t: 'size', h: h }); } draw(); }
new ResizeObserver(size).observe(document.body);
addEventListener('load', size);
document.fonts && document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', size);

/* ------------------------------------------------------------ her store, live: the connector and the booking script */
var liveOn = { connect: false, booking: false };
function loadLive(live){
  if (!live || !live.slug) return;
  if (!window.__JEHRE_STORE__ && live.fiche) window.__JEHRE_STORE__ = { slug: live.slug, fiche: live.fiche };
  [['connect', live.connectSrc], ['booking', live.bookingSrc]].forEach(function(k){
    if (!live[k[0]] || liveOn[k[0]] || !k[1]) return;
    liveOn[k[0]] = true;
    var s = document.createElement('script'); s.src = k[1]; s.async = false; s.setAttribute('data-store', live.slug);
    document.head.appendChild(s);
  });
}
/* what the booking script drew stays across a render (its areas are filled by it, not by the document) */
function keepLive(){
  var B = window.JeereBooking, out = [];
  if (!B) return out;
  [].forEach.call(document.querySelectorAll('[data-jeere-booking],[data-jeere-appointment],[data-jeere-services],[data-jeere-hours]'), function(el){
    var filler = el.hasAttribute('data-jeere-services') || el.hasAttribute('data-jeere-hours');
    if (filler && !(B.config && B.config())) return;
    out.push({ id: el.getAttribute('data-sid'), html: el.innerHTML, cls: [].filter.call(el.classList, function(c){ return !/^n[a-z0-9]{6}$/.test(c); }) });
  });
  return out;
}
function putLive(kept){
  kept.forEach(function(k){ var el = q(k.id); if (!el) return; el.innerHTML = k.html; k.cls.forEach(function(c){ el.classList.add(c); }); });
  try { window.JeereConnect && window.JeereConnect.refresh(); } catch (x) { /* the page as drawn */ }
}

addEventListener('message', function(e){
  if (e.source !== P) return;
  var m = e.data || {};
  if (m.t === 'render') {
    if (editing) return;
    var kept = keepLive();
    css.textContent = m.css;
    if (fonts.getAttribute('href') !== m.fonts) fonts.setAttribute('href', m.fonts);
    document.body.innerHTML = m.html;
    putLive(kept);
    loadLive(m.live);
    playFx(m.fx, m.fxJs);
    size();
  } else if (m.t === 'select') { sel = m.ids || []; scope = m.scope || []; active = !!m.active; tool = m.tool || 'select'; zoom = m.zoom || 1; document.documentElement.style.cursor = tool === 'select' ? '' : 'crosshair'; draw(); }
  else if (m.t === 'hover') { extHover = m.id || null; draw(); }
  else if (m.t === 'edit') startEdit(m.id);
});

/* « Lire les effets »: the effects' script, once; then the page is looked at again after each render */
var fxLoaded = false;
function playFx(on, js){
  var h = document.documentElement;
  if (!on) { h.classList.remove('fx-on'); return; }
  if (!fxLoaded && js) { fxLoaded = true; window.__jehreFxStill = true; var s = document.createElement('script'); s.textContent = js; document.head.appendChild(s); }
  h.classList.add('fx-on');
  try { window.__jehreFx && window.__jehreFx.scan(); } catch (x) { /* the page as drawn */ }
  setTimeout(draw, 700); setTimeout(draw, 1400);
}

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

/* ------------------------------------------------------------ snapping */
var SNAP = 6;
function T(){ return SNAP / (zoom || 1); }
/* the lines an element may snap to: its parent's edges and centre, its siblings' */
function snapTargets(el){
  var parent = el.parentElement, out = { x: [], y: [], sibs: [] };
  if (!parent) return out;
  var pr = parent.getBoundingClientRect(), bl = parent.clientLeft || 0, bt = parent.clientTop || 0;
  var inner = { left: pr.left + bl, top: pr.top + bt, right: pr.left + bl + parent.clientWidth, bottom: pr.top + bt + parent.clientHeight };
  inner.width = inner.right - inner.left; inner.height = inner.bottom - inner.top;
  [inner].concat([].filter.call(parent.children, function(c){ return c !== el && c.hasAttribute('data-sid') && getComputedStyle(c).display !== 'none'; }).map(function(c){ var r = c.getBoundingClientRect(); out.sibs.push(r); return r; }))
    .forEach(function(r){
      out.x.push({ v: r.left, r: r }, { v: r.left + r.width/2, r: r }, { v: r.right, r: r });
      out.y.push({ v: r.top, r: r }, { v: r.top + r.height/2, r: r }, { v: r.bottom, r: r });
    });
  return out;
}
/* the best line for some of the element's edges: { d: the shift, v: the line, r: the other box } */
function nearest(edges, list){
  var best = null;
  edges.forEach(function(e){ list.forEach(function(c){ var d = c.v - e; if (Math.abs(d) <= T() && (!best || Math.abs(d) < Math.abs(best.d))) best = { d: d, v: c.v, r: c.r }; }); });
  return best;
}
/* equal gaps: the box between a sibling before it and one after it, on one axis */
function equalGap(r, sibs, axis){
  var a = axis === 'x', lo = null, hi = null;
  sibs.forEach(function(s){
    var over = a ? (s.bottom > r.top && s.top < r.bottom) : (s.right > r.left && s.left < r.right);
    if (!over) return;
    if ((a ? s.right : s.bottom) <= (a ? r.left : r.top) + T()) { if (!lo || (a ? s.right > lo.right : s.bottom > lo.bottom)) lo = s; }
    else if ((a ? s.left : s.top) >= (a ? r.right : r.bottom) - T()) { if (!hi || (a ? s.left < hi.left : s.top < hi.top)) hi = s; }
  });
  if (!lo || !hi) return null;
  var g1 = a ? r.left - lo.right : r.top - lo.bottom, g2 = a ? hi.left - r.right : hi.top - r.bottom;
  var d = (g2 - g1) / 2;
  if (Math.abs(d) > T() || g1 + d < 0) return null;
  return { d: d, lo: lo, hi: hi, g: g1 + d };
}
/* the box, snapped: returns the shift and fills « guides » */
function snapMove(r, tg){
  guides = [];
  var sx = nearest([r.left, r.left + r.width/2, r.right], tg.x), sy = nearest([r.top, r.top + r.height/2, r.bottom], tg.y);
  var dx = sx ? sx.d : 0, dy = sy ? sy.d : 0, gx = null, gy = null;
  if (!sx) { gx = equalGap(r, tg.sibs, 'x'); if (gx) dx = gx.d; }
  if (!sy) { gy = equalGap(r, tg.sibs, 'y'); if (gy) dy = gy.d; }
  var n = { left: r.left + dx, top: r.top + dy, right: r.right + dx, bottom: r.bottom + dy, width: r.width, height: r.height };
  if (sx) guides.push({ k: 'v', x: sx.v, a: Math.min(n.top, sx.r.top), b: Math.max(n.bottom, sx.r.bottom) });
  if (sy) guides.push({ k: 'h', y: sy.v, a: Math.min(n.left, sy.r.left), b: Math.max(n.right, sy.r.right) });
  if (gx) { var t1 = Math.max(n.top, gx.lo.top), b1 = Math.min(n.bottom, gx.lo.bottom), t2 = Math.max(n.top, gx.hi.top), b2 = Math.min(n.bottom, gx.hi.bottom);
    guides.push({ k: 'gap', l: gx.lo.right, t: t1, w: n.left - gx.lo.right, h: Math.max(1, b1 - t1), v: gx.g }, { k: 'gap', l: n.right, t: t2, w: gx.hi.left - n.right, h: Math.max(1, b2 - t2), v: gx.g }); }
  if (gy) { var l1 = Math.max(n.left, gy.lo.left), r1 = Math.min(n.right, gy.lo.right), l2 = Math.max(n.left, gy.hi.left), r2 = Math.min(n.right, gy.hi.right);
    guides.push({ k: 'gap', l: l1, t: gy.lo.bottom, w: Math.max(1, r1 - l1), h: n.top - gy.lo.bottom, v: gy.g }, { k: 'gap', l: l2, t: n.bottom, w: Math.max(1, r2 - l2), h: gy.hi.top - n.bottom, v: gy.g }); }
  return { dx: dx, dy: dy };
}

/* ------------------------------------------------------------ a press: tell the editor; then, if what is under it is selected, a drag can begin */
var drag = null, drawing = null;
addEventListener('pointerdown', function(e){
  if (editing && q(editing) && q(editing).contains(e.target)) return;
  var h = e.target.getAttribute && e.target.getAttribute('data-handle');
  if (h) { startResize(e, h); return; }
  var path = pathOf(e.target); if (!path.length) return;
  var id = (e.metaKey || e.ctrlKey) ? path[path.length-1] : pick(path);
  var el = q(id), r = el ? el.getBoundingClientRect() : { left: 0, top: 0 };
  /* where the press is inside each element of the path (to place a new element there) */
  var offs = path.map(function(p){ var b = q(p).getBoundingClientRect(); return [Math.round(e.clientX - b.left), Math.round(e.clientY - b.top)]; });
  var down = { t: 'down', id: id, deep: path[path.length-1], path: path, offs: offs, shift: e.shiftKey, x: e.clientX + scrollX, y: e.clientY + scrollY, rx: e.clientX - r.left, ry: e.clientY - r.top };
  /* an insertion tool: a click inserts (the 'down'), a drag draws the box */
  if (INSERT_TOOLS.indexOf(tool) >= 0 && e.button === 0) {
    var ci = path.length - 1; while (ci > 0 && !isBox(q(path[ci]))) ci--;
    drawing = { x: e.clientX, y: e.clientY, down: down, parent: path[ci], on: false };
    try { document.documentElement.setPointerCapture(e.pointerId); } catch (x) {}
    return;
  }
  post(down);
  if (tool !== 'select' || e.button !== 0) return;
  drag = { x: e.clientX, y: e.clientY, path: path, pid: e.pointerId, on: false };
});
addEventListener('pointermove', function(e){
  if (drawing) { drawMove(e); return; }
  if (drag) { dragMove(e); return; }
  if (resize) return;
  var path = pathOf(e.target);
  var id = path.length ? ((e.metaKey || e.ctrlKey) ? path[path.length-1] : pick(path)) : null;
  if (id !== hoverId) { hoverId = id; draw(); }
});
addEventListener('pointerleave', function(){ hoverId = null; draw(); });
addEventListener('pointerup', function(e){ if (drawing) drawEnd(e); else if (drag) dragEnd(e); });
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

/* ------------------------------------------------------------ drawing a box with an insertion tool */
function drawMove(e){
  var D = drawing;
  if (!D.on && Math.abs(e.clientX - D.x) + Math.abs(e.clientY - D.y) < 5) return;
  D.on = true;
  var r = { left: Math.min(D.x, e.clientX), top: Math.min(D.y, e.clientY), width: Math.abs(e.clientX - D.x), height: Math.abs(e.clientY - D.y) };
  r.right = r.left + r.width; r.bottom = r.top + r.height;
  D.r = r;
  guides = [{ k: 'draw', r: r }];
  draw();
}
function drawEnd(){
  var D = drawing; drawing = null; guides = [];
  if (!D.on) { post(D.down); draw(); return; }
  var parent = q(D.parent), pr = parent.getBoundingClientRect();
  var x = D.r.left - pr.left - (parent.clientLeft || 0), y = D.r.top - pr.top - (parent.clientTop || 0);
  post({ t: 'draw', parent: D.parent, index: flowIndex(parent, null, D.r.left + 1, D.r.top + 1), x: Math.round(x), y: Math.round(y), w: Math.max(1, Math.round(D.r.width)), h: Math.max(1, Math.round(D.r.height)), path: D.down.path });
  draw();
}

/* ------------------------------------------------------------ moving: in its place (free), among its siblings (stack, grid), or into another container */
function flowKids(parent, el){ return [].filter.call(parent.children, function(c){ if (c === el || !c.hasAttribute('data-sid')) return false; var p = getComputedStyle(c).position; return p !== 'absolute' && p !== 'fixed'; }); }
function layoutOf(parent){ var pcs = getComputedStyle(parent), grid = pcs.display.indexOf('grid') >= 0, flex = pcs.display.indexOf('flex') >= 0; return { grid: grid, flow: grid || flex, row: !grid && flex && pcs.flexDirection.indexOf('row') === 0 }; }
function flowIndex(parent, el, x, y){
  var L = layoutOf(parent), idx = 0;
  flowKids(parent, el).forEach(function(c){
    var r = c.getBoundingClientRect();
    var before = L.grid ? (r.bottom < y || (r.top <= y && y <= r.bottom && r.left + r.width/2 < x)) : L.row ? (r.left + r.width/2 < x) : (r.top + r.height/2 < y);
    if (before) idx++;
  });
  return idx;
}
function dropLine(parent, el, idx){
  var L = layoutOf(parent), kids = flowKids(parent, el), pr = parent.getBoundingClientRect();
  var ref = kids[idx], prev = kids[idx-1];
  if (L.row || L.grid) {
    var x = ref ? ref.getBoundingClientRect().left - 2 : prev ? prev.getBoundingClientRect().right + 2 : pr.left + 4;
    var rr = (ref || prev || parent).getBoundingClientRect();
    return { left: x - 1, top: rr.top, width: 2, height: rr.height };
  }
  var y = ref ? ref.getBoundingClientRect().top - 2 : prev ? prev.getBoundingClientRect().bottom + 2 : pr.top + 4;
  return { left: pr.left, top: y - 1, width: pr.width, height: 2 };
}
/* the container under the pointer the dragged element may go into (never itself or inside itself, nor a live area) */
function dropTarget(e, el){
  var under = document.elementFromPoint(e.clientX, e.clientY);
  var path = pathOf(under);
  for (var i = path.length - 1; i >= 0; i--) {
    var c = q(path[i]);
    if (!c || c === el || el.contains(c) || !isBox(c) || c.closest(LIVE)) continue;
    return c;
  }
  return null;
}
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
    d.r0 = el.getBoundingClientRect();
    d.tg = snapTargets(el);
    el.style.opacity = '.45'; el.style.pointerEvents = 'none';
    try { document.documentElement.setPointerCapture && el.setPointerCapture(d.pid); } catch (x) {}
  }
  var home = d.el.parentElement, into = dropTarget(e, d.el);
  target = null; guides = [];
  if (into && into !== home) {
    /* into another container */
    var L = layoutOf(into);
    if (d.mode === 'move') { d.el.style.left = (d.left + e.clientX - d.x) + 'px'; d.el.style.top = (d.top + e.clientY - d.y) + 'px'; }
    var ir = into.getBoundingClientRect();
    var nl = d.r0.left + e.clientX - d.x - ir.left - (into.clientLeft || 0), nt = d.r0.top + e.clientY - d.y - ir.top - (into.clientTop || 0);
    var idx = L.flow ? flowIndex(into, d.el, e.clientX, e.clientY) : 0;
    target = { id: into.getAttribute('data-sid'), index: idx, free: !L.flow && into.getAttribute('data-type') !== 'page', left: Math.round(nl), top: Math.round(nt), line: L.flow ? dropLine(into, d.el, idx) : null };
    d.into = target;
    draw(); return;
  }
  d.into = null;
  if (d.mode === 'move') {
    var r = { left: d.r0.left + e.clientX - d.x, top: d.r0.top + e.clientY - d.y, width: d.r0.width, height: d.r0.height };
    r.right = r.left + r.width; r.bottom = r.top + r.height;
    var s = snapMove(r, d.tg);
    d.nl = Math.round(d.left + e.clientX - d.x + s.dx); d.nt = Math.round(d.top + e.clientY - d.y + s.dy);
    d.el.style.left = d.nl + 'px'; d.el.style.top = d.nt + 'px';
    draw(); return;
  }
  d.index = flowIndex(home, d.el, e.clientX, e.clientY);
  target = { id: null, line: dropLine(home, d.el, d.index) };
  draw();
}
function dragEnd(){
  var d = drag; drag = null;
  var t = target; target = null; guides = [];
  if (!d.on) return;
  d.el.style.opacity = ''; d.el.style.pointerEvents = '';
  if (d.into) post({ t: 'reparent', id: d.id, parent: d.into.id, index: d.into.index, left: d.into.left, top: d.into.top, free: d.into.free });
  else if (d.mode === 'move') { if (d.nl !== undefined) post({ t: 'move', id: d.id, left: d.nl, top: d.nt }); }
  else if (d.index !== undefined) post({ t: 'reorder', id: d.id, index: d.index });
  draw();
}

/* ------------------------------------------------------------ resizing, its edges snapped */
var resize = null;
function startResize(e, h){
  e.preventDefault(); e.stopPropagation();
  var el = q(sel[0]); if (!el) return;
  var r = el.getBoundingClientRect(), cs = getComputedStyle(el);
  resize = { h: h, el: el, x: e.clientX, y: e.clientY, w: r.width, hh: r.height, r0: r, left: parseFloat(cs.left) || 0, top: parseFloat(cs.top) || 0, abs: cs.position === 'absolute' || cs.position === 'fixed', tg: snapTargets(el) };
  /* the handle is drawn again at each step: the move is followed on the window */
  function move(ev){
    var R = resize, dx = ev.clientX - R.x, dy = ev.clientY - R.y;
    /* the edges that move, snapped to the lines around */
    guides = [];
    var r0 = R.r0;
    if (R.h.indexOf('e') >= 0) { var se = nearest([r0.right + dx], R.tg.x); if (se) { dx += se.d; guides.push({ k: 'v', x: se.v, a: Math.min(r0.top, se.r.top), b: Math.max(r0.bottom, se.r.bottom) }); } }
    if (R.h.indexOf('w') >= 0) { var sw = nearest([r0.left + dx], R.tg.x); if (sw) { dx += sw.d; guides.push({ k: 'v', x: sw.v, a: Math.min(r0.top, sw.r.top), b: Math.max(r0.bottom, sw.r.bottom) }); } }
    if (R.h.indexOf('s') >= 0) { var ss = nearest([r0.bottom + dy], R.tg.y); if (ss) { dy += ss.d; guides.push({ k: 'h', y: ss.v, a: Math.min(r0.left, ss.r.left), b: Math.max(r0.right, ss.r.right) }); } }
    if (R.h.indexOf('n') >= 0) { var sn = nearest([r0.top + dy], R.tg.y); if (sn) { dy += sn.d; guides.push({ k: 'h', y: sn.v, a: Math.min(r0.left, sn.r.left), b: Math.max(r0.right, sn.r.right) }); } }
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
    removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true);
    var R = resize; resize = null; guides = [];
    if (R.nw === undefined) { draw(); return; }
    var axis = (/[ew]/.test(R.h) ? 'w' : '') + (/[ns]/.test(R.h) ? 'h' : '');
    post({ t: 'resize', id: sel[0], w: R.nw, h: R.nh, left: R.abs ? R.nl : null, top: R.abs ? R.nt : null, axis: axis });
  }
  addEventListener('pointermove', move, true); addEventListener('pointerup', up, true);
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
    + `<style>[data-type="page"]{min-height:${minH}px!important}html,body{overflow:hidden}[data-type="stack"]:empty,[data-type="grid"]:empty,[data-type="frame"]:empty{outline:1px dashed #C8C8C8;outline-offset:-1px}[contenteditable]{caret-color:#3657FF}[data-type="embed"]{overflow:hidden}</style>`
    + `</head><body></body><script>${BRIDGE}</script></html>`;
}
