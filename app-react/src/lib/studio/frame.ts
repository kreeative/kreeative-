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
                    { t: 'select', ids, scope, active, tool, zoom, guides: { x, y }, alt }   the selection (blue frame;
                                                                handles and the rotation handle where `active`), `scope`:
                                                                the ids a click may pick children of; `guides`: the
                                                                rulers' guides in this frame's pixels (a move snaps to
                                                                them); `alt`: Alt is held (the distances show)
                    { t: 'hover', id }                          an element pointed in « Calques »
                    { t: 'alt', on }                            Alt pressed or let go in the editor
                    { t: 'edit', id }                           write in this text, in place (with its marks: Ctrl B, I, U)
                    { t: 'cmd', cmd, arg } · { t: 'hold' } · { t: 'endEdit' }   the text being written: a mark, a list,
                                                                a quote, a link (`hold`: the editor takes the focus for a
                                                                moment, the writing goes on after), done
                    { t: 'marquee', r: { l, t, r, b }, add }    the elements inside a rectangle drawn on the grey canvas
                    { t: 'measure', ids, req }                  their boxes (align, distribute)
                    { t: 'editPath', id, pts, closed }          « Modifier les points » of a vector (its points, 0–100)
                    { t: 'penEnd', cancel }                     Entrée or Échap pressed in the editor while drawing
   frame → editor   { t: 'ready' } · { t: 'size', h }
                    { t: 'down', id, deep, shift, x, y, rx, ry }  a press (id: what a click picks, deep: the deepest)
                    { t: 'dbl', id, deep, prod }                a double click (prod: the product of the card)
                    { t: 'text', id, text, rich } · { t: 'editing', id } · { t: 'marks', b, i, u, s, ul, ol, q }
                    { t: 'resize', id, w, h, left, top, axis }  handles let go (Alt: from the centre; Maj: its proportions)
                    { t: 'rotate', id, deg }                    the rotation handle let go (Maj: by 15°)
                    { t: 'move', id, left, top }                a free element let go
                    { t: 'reorder', id, index }                 an element of a stack or a grid let go at a new place
                    { t: 'reparent', id, parent, index, left, top, free }   let go inside ANOTHER container (a blue
                                                                outline and, in a stack or a grid, the line where it goes)
                    { t: 'draw', parent, index, x, y, w, h, path }   a box drawn with an insertion tool (a click
                                                                stays a 'down': the element at its default size)
                    { t: 'menu', id, x, y }                     a right click (the editor opens its menu there)
                    { t: 'picked', ids, add } · { t: 'rects', req, rects }
                    { t: 'drop', files, url, path, offs }       images, videos or PDF dropped from the computer (File objects),
                                                                or a media of « Ressources » (its address)
                    { t: 'pen', parent, left, top, w, h, pts, closed }   a path drawn with the pen (P): click a corner,
                                                                drag a curve, click the first point to close; Entrée ends
                    { t: 'path', id, left, top, w, h, pts, closed, abs }   its points changed (double click a path)
                    { t: 'selrect', r } · { t: 'busy', on } · { t: 'pathing', id }
                    { t: 'ptr', x, y }                          the pointer over the page (null: gone), for the others

   While a free element moves or any element is resized, its edges and centre snap to its siblings' and its
   parent's (6 screen pixels), to the guides, and to equal gaps between siblings: thin blue lines show which, on the
   size being edited only (only that frame has handles; a move starts where the press was). With Alt held (or while
   moving), the distances to its parent (or to the element pointed) show in blue.
                    { t: 'wheel', dx, dy, ctrl, x, y } · { t: 'key', key, code, ctrl, shift, alt }
*/

const BRIDGE = String.raw`(function(){
'use strict';
var P = window.parent, BLUE = '#3657FF';
var sel = [], scope = [], active = false, tool = 'select', editing = null, hoverId = null, extHover = null, zoom = 1, alt = false, gx = [], gy = [];
var INSERT_TOOLS = ['frame','stack','grid','text','image','rect','oval','polygon','star'];
var guides = [], target = null, dropOn = null, rotLabel = null, viewBottom = null;
function post(m){ P.postMessage(Object.assign({ jehreStudio: 1 }, m), '*'); }
var ui = document.createElement('div'); ui.id = '__studio'; ui.setAttribute('aria-hidden','true');
ui.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none';
document.documentElement.appendChild(ui);
var css = document.getElementById('__css'), fonts = document.getElementById('__fonts');
function q(id){ return id ? document.querySelector('[data-sid="'+id+'"]') : null; }
function sidOf(el){ var n = el && el.closest ? el.closest('[data-sid]') : null; return n; }
function prodOf(el){ var c = el && el.closest ? el.closest('[data-jeere-product]') : null; return c ? c.getAttribute('data-jeere-product') || '' : ''; }
function pathOf(el){ var out = []; var n = sidOf(el); while (n) { out.unshift(n.getAttribute('data-sid')); n = n.parentElement ? sidOf(n.parentElement) : null; } return out; }
function isBox(el){ var t = el && el.getAttribute('data-type'); return t === 'page' || t === 'frame' || t === 'stack' || t === 'grid'; }
function px(n){ return Math.round(n * 100) / 100; }
function S(n){ return n / (zoom || 1); }   /* screen pixels → this frame's pixels */
/* the areas a Jehre script fills: nothing is dropped into them */
var LIVE = '[data-jeere-booking],[data-jeere-appointment],[data-jeere-services],[data-jeere-hours],[data-jeere-social]';
/* what a click picks: the deepest element whose parent is the page, the selection, or one of their ancestors */
function pick(path){ var best = path[1] || path[0]; for (var i = 1; i < path.length; i++) if (scope.indexOf(path[i-1]) >= 0) best = path[i]; return best; }
function box(r, color, width, dashed){ var d = document.createElement('div'); d.style.cssText = 'position:absolute;box-sizing:border-box;left:'+(r.left+scrollX)+'px;top:'+(r.top+scrollY)+'px;width:'+r.width+'px;height:'+r.height+'px;border:'+width+'px '+(dashed?'dashed':'solid')+' '+color; ui.appendChild(d); return d; }
function rect(l, t, w, h, bg){ var d = document.createElement('div'); d.style.cssText = 'position:absolute;left:'+(l+scrollX)+'px;top:'+(t+scrollY)+'px;width:'+Math.max(w,0)+'px;height:'+Math.max(h,0)+'px;background:'+bg; ui.appendChild(d); return d; }
function label(text, x, y){ var lab = document.createElement('div'); lab.textContent = text; lab.style.cssText = 'position:absolute;left:'+(x+scrollX)+'px;top:'+(y+scrollY)+'px;translate:-50% -50%;padding:'+S(1)+'px '+S(5)+'px;border-radius:'+S(4)+'px;background:'+BLUE+';color:#fff;font:500 '+S(10)+'px/1.3 Poppins,system-ui,sans-serif;white-space:nowrap;font-variant-numeric:tabular-nums'; ui.appendChild(lab); return lab; }
/* motion (the owner's spec): what the overlay draws is drawn again at each change, so an appearance is kept by its
   key: a selection box or its handles fade in (100 ms, from .98), a guide in 80 ms, a distance 100 ms after it; a
   redraw in the middle carries on from where it was (a negative delay). Reduce motion: fades only (frameDoc's CSS). */
var seenNow = {}, seenWas = {};
function appear(el, key, anim, delay){ var now = performance.now(); var t0 = seenWas[key]; if (t0 === undefined) t0 = now; seenNow[key] = t0; var d = t0 + (delay || 0) - now; if (d < -400) return el; el.style.animation = anim + ' ' + Math.round(d) + 'ms both'; return el; }
/* an element's inner box (its content and padding: where its children are placed) */
function inner(el){ var pr = el.getBoundingClientRect(), bl = el.clientLeft || 0, bt = el.clientTop || 0; var o = { left: pr.left + bl, top: pr.top + bt, right: pr.left + bl + el.clientWidth, bottom: pr.top + bt + el.clientHeight }; o.width = o.right - o.left; o.height = o.bottom - o.top; return o; }
function parentBox(el){ var p = el.parentElement ? sidOf(el.parentElement) : null; return p; }
/* the place of a free element in its parent, as seen (a centred pin has a translate) */
function posOf(el){ var cs = getComputedStyle(el); if (cs.translate && cs.translate !== 'none' && !/^0(px)? 0(px)?$|^0px$/.test(cs.translate)) { var p = parentBox(el); if (p) { var r = el.getBoundingClientRect(), i = inner(p); return { left: r.left - i.left, top: r.top - i.top }; } } return { left: parseFloat(cs.left) || 0, top: parseFloat(cs.top) || 0 }; }
var HANDLES = ['nw','n','ne','e','se','s','sw','w'];
/* the handles (the owner's « Nettoyage UI »): ONE look, 8 screen px whatever the zoom (counter-scaled), a white
   square with a 1 px blue edge (an inset shadow: a border thinner than a pixel of the frame would be rounded up), centred on the outline; the rotation: a 24 px stem from the top of the middle
   handle to a 10 px circle; hidden on an element too small on the screen */
var HANDLE = 8, ROT = 10, STEM = 24;
var CURSOR = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };
var lastSel = '';
function draw(){
  ui.textContent = '';
  seenWas = seenNow; seenNow = {};
  var hs = S(HANDLE);
  var hv = extHover || hoverId;
  if (hv && sel.indexOf(hv) < 0 && !editing && !pathEdit) { var he = q(hv); if (he) box(he.getBoundingClientRect(), BLUE, S(1)); }
  if (dropOn) { var de = q(dropOn); if (de) box(de.getBoundingClientRect(), BLUE, S(2)); }
  var union = null;
  var dl = distances(), showDist = dl.length > 0;
  sel.forEach(function(id){
    var el = q(id); if (!el) return;
    var r = el.getBoundingClientRect();
    union = union ? { left: Math.min(union.left, r.left), top: Math.min(union.top, r.top), right: Math.max(union.right, r.right), bottom: Math.max(union.bottom, r.bottom) } : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    if (pathEdit && pathEdit.id === id) return;
    /* the outline: one continuous line, its middle on the element's edge (where the handles' middles are) */
    var ow = editing === id ? S(1) : S(1.5);
    appear(box({ left: r.left - ow/2, top: r.top - ow/2, width: r.width + ow, height: r.height + ow }, BLUE, ow), 'sel:' + id + (editing === id ? ':w' : ''), editing === id ? 's-fade 120ms ease-out' : 's-in 100ms ease-out');
    if (!active || sel.length !== 1 || editing || tool !== 'select') return;
    HANDLES.forEach(function(h){
      var x = h.indexOf('w') >= 0 ? r.left : h.indexOf('e') >= 0 ? r.right : r.left + r.width/2;
      var y = h.indexOf('n') >= 0 ? r.top : h.indexOf('s') >= 0 ? r.bottom : r.top + r.height/2;
      var d = document.createElement('div'); d.setAttribute('data-handle', h);
      d.style.cssText = 'position:absolute;width:'+hs+'px;height:'+hs+'px;margin:'+(-hs/2)+'px 0 0 '+(-hs/2)+'px;left:'+(x+scrollX)+'px;top:'+(y+scrollY)+'px;background:#fff;box-shadow:inset 0 0 0 '+S(1)+'px '+BLUE+';border-radius:'+S(2)+'px;box-sizing:border-box;pointer-events:auto;cursor:'+CURSOR[h];
      appear(d, 'sel:' + id + ':' + h, 's-in 100ms ease-out');
      ui.appendChild(d);
    });
    if (el.getAttribute('data-type') !== 'page' && Math.max(r.width, r.height) >= S(STEM) && Math.min(r.width, r.height) >= S(12)) {
      /* the rotation handle: its stem starts at the outer edge of the middle handle, the circle at its end */
      var rx = r.left + r.width/2, stemBottom = r.top - hs/2, stemTop = stemBottom - S(STEM), rs = S(ROT);
      var rh = document.createElement('div'); rh.setAttribute('data-handle', 'rot'); rh.title = 'Rotation';
      rh.style.cssText = 'position:absolute;width:'+rs+'px;height:'+rs+'px;left:'+(rx - rs/2 + scrollX)+'px;top:'+(stemTop - rs + scrollY)+'px;background:#fff;box-shadow:inset 0 0 0 '+S(1)+'px '+BLUE+';border-radius:50%;box-sizing:border-box;pointer-events:auto;cursor:grab';
      appear(rh, 'sel:' + id + ':rot', 's-in 100ms ease-out');
      ui.appendChild(rh);
      /* the stem is drawn inside a box as wide as the middle handle and placed like it, so the browser rounds both
         the same way: its line is exactly on the handle's and the circle's centre (a lone 1 px box could land a pixel off) */
      var lw = S(1), stem = rect(rx - hs/2, stemTop, hs, stemBottom - stemTop, 'linear-gradient(90deg,transparent calc(50% - '+(lw/2)+'px),'+BLUE+' calc(50% - '+(lw/2)+'px),'+BLUE+' calc(50% + '+(lw/2)+'px),transparent calc(50% + '+(lw/2)+'px))');
      stem.setAttribute('data-stem', '');
      appear(stem, 'sel:' + id + ':stem', 's-fade 100ms ease-out');
    }
    if (showDist) return;   /* the distances take the place of its size (nothing on top of another) */
    /* its size: a pill centred on the selection, 8 px under it (over it when the bottom of the view is too near) */
    var lab = document.createElement('div'); lab.setAttribute('data-size', '');
    lab.textContent = Math.round(r.width) + ' × ' + Math.round(r.height);
    var below = viewBottom === null || r.bottom + scrollY + S(8 + 24) <= viewBottom;
    lab.style.cssText = 'position:absolute;left:'+(r.left+r.width/2+scrollX)+'px;top:'+(below ? r.bottom+scrollY+S(8) : r.top+scrollY-S(8))+'px;translate:-50% '+(below ? '0' : '-100%')+';padding:'+S(2)+'px '+S(6)+'px;border-radius:'+S(4)+'px;background:'+BLUE+';color:#fff;font:500 '+S(11)+'px/1.3 Poppins,system-ui,sans-serif;white-space:nowrap;font-variant-numeric:tabular-nums';
    appear(lab, 'sel:' + id + ':size', 's-fade 100ms ease-out');
    ui.appendChild(lab);
  });
  /* the guides of a move or a resize, the box being drawn, the container a drag goes into, the distances */
  guides.concat(dl).forEach(function(g){
    if (g.k === 'v') { var d = rect(g.x - S(.5), g.a, S(1), g.b - g.a, BLUE); d.setAttribute('data-guide', 'v'); appear(d, 'g:v:' + Math.round(g.x), 's-fade 80ms ease-out'); }
    else if (g.k === 'h') { var d2 = rect(g.a, g.y - S(.5), g.b - g.a, S(1), BLUE); d2.setAttribute('data-guide', 'h'); appear(d2, 'g:h:' + Math.round(g.y), 's-fade 80ms ease-out'); }
    else if (g.k === 'gap') { var d3 = rect(g.l, g.t, g.w, g.h, 'rgba(54,87,255,.16)'); d3.setAttribute('data-guide', 'gap'); appear(d3, 'g:gap:' + Math.round(g.l) + ':' + Math.round(g.t), 's-fade 80ms ease-out'); appear(label(String(Math.round(g.v)), g.l + g.w/2, g.t + g.h/2), 'g:gapl:' + Math.round(g.l) + ':' + Math.round(g.t), 's-fade 100ms ease-out', 100); }
    else if (g.k === 'draw') { var d4 = box(g.r, BLUE, S(1)); d4.style.background = 'rgba(54,87,255,.06)'; d4.setAttribute('data-guide', 'draw'); label(Math.round(g.r.width) + ' × ' + Math.round(g.r.height), g.r.left + g.r.width/2, g.r.bottom + S(12)); }
    else if (g.k === 'dist') {
      var hz = Math.abs(g.y2 - g.y1) < .5;
      var d5 = hz ? rect(Math.min(g.x1, g.x2), g.y1 - S(.5), Math.abs(g.x2 - g.x1), S(1), BLUE) : rect(g.x1 - S(.5), Math.min(g.y1, g.y2), S(1), Math.abs(g.y2 - g.y1), BLUE);
      d5.setAttribute('data-guide', 'dist'); appear(d5, 'd:' + (hz ? 'h' : 'v') + (g.x1 < g.x2 ? 1 : 0) + (g.y1 < g.y2 ? 1 : 0), 's-fade 80ms ease-out');
      var l5 = label(String(g.v), (g.x1 + g.x2)/2, (g.y1 + g.y2)/2); l5.setAttribute('data-dist', String(g.v)); appear(l5, 'dl:' + (hz ? 'h' : 'v') + (g.x1 < g.x2 ? 1 : 0) + (g.y1 < g.y2 ? 1 : 0), 's-fade 100ms ease-out', 100);
    }
  });
  if (target) {
    var te = q(target.id);
    if (te) { var tb = box(te.getBoundingClientRect(), BLUE, S(2)); tb.setAttribute('data-drop-target', target.id); }
    if (target.line) { var l = rect(target.line.left, target.line.top, target.line.width, target.line.height, BLUE); l.setAttribute('data-drop', ''); l.style.borderRadius = '1px'; appear(l, 'drop:' + Math.round(target.line.left) + ':' + Math.round(target.line.top), (target.line.width > target.line.height ? 's-grow-x' : 's-grow-y') + ' 120ms ease-out'); }
  }
  if (rotLabel) label(rotLabel.text, rotLabel.x, rotLabel.y);
  drawPen(); drawPathEdit();
  /* where the selection is (the editor puts its bar above it, zooms to it) */
  var sr = union && active ? JSON.stringify({ x: px(union.left + scrollX), y: px(union.top + scrollY), w: px(union.right - union.left), h: px(union.bottom - union.top) }) : 'null';
  if (sr !== lastSel) { lastSel = sr; post({ t: 'selrect', r: JSON.parse(sr) }); }
}
/* the distances to show: Alt held (to the element pointed, else to its parent), or a free element moving */
function distances(){
  if (sel.length !== 1 || editing || pathEdit || pen) return [];
  var el = q(sel[0]); if (!el || el.getAttribute('data-type') === 'page') return [];
  var moving = drag && drag.on && drag.mode === 'move' && !drag.into;
  if (!alt && !moving) return [];
  var a = el.getBoundingClientRect(), hv = !moving && hoverId && hoverId !== sel[0] ? q(hoverId) : null;
  if (hv && !hv.contains(el) && !el.contains(hv)) return dist(a, hv.getBoundingClientRect(), false);
  var p = hv && hv.contains(el) ? hv : parentBox(el);
  return p ? dist(a, inner(p), true) : [];
}
function dist(a, b, inside){
  var out = [];
  if (inside) {
    var cy = a.top + a.height/2, cx = a.left + a.width/2;
    out.push({ x1: b.left, y1: cy, x2: a.left, y2: cy }, { x1: a.right, y1: cy, x2: b.right, y2: cy }, { x1: cx, y1: b.top, x2: cx, y2: a.top }, { x1: cx, y1: a.bottom, x2: cx, y2: b.bottom });
  } else {
    var o1 = Math.max(a.top, b.top), o2 = Math.min(a.bottom, b.bottom), y = o1 < o2 ? (o1 + o2)/2 : a.top + a.height/2;
    if (b.left >= a.right) out.push({ x1: a.right, y1: y, x2: b.left, y2: y }); else if (a.left >= b.right) out.push({ x1: b.right, y1: y, x2: a.left, y2: y });
    var p1 = Math.max(a.left, b.left), p2 = Math.min(a.right, b.right), x = p1 < p2 ? (p1 + p2)/2 : a.left + a.width/2;
    if (b.top >= a.bottom) out.push({ x1: x, y1: a.bottom, x2: x, y2: b.top }); else if (a.top >= b.bottom) out.push({ x1: x, y1: b.bottom, x2: x, y2: a.top });
  }
  return out.filter(function(l){ return Math.abs(l.x2 - l.x1) + Math.abs(l.y2 - l.y1) >= 1; }).map(function(l){ l.k = 'dist'; l.v = Math.round(Math.abs(l.x2 - l.x1) + Math.abs(l.y2 - l.y1)); return l; });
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

/* motion of the elements themselves (never in the published page: only this frame does it) */
var shownPage = null;
var SOFT = 'linear(0, .046, .136, .255, .38, .493, .602, .695, .769, .833, .883, .919, .949, .97, .984, .994, 1, 1.004, 1.006, 1.007, 1.007, 1.006, 1.006, 1.005, 1)';
var LESS = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
/* deleted (or cut, or undone): a copy of how it looked fades and shrinks to .97 in 140 ms where it was */
function ghost(ids){
  ids.forEach(function(id){
    var el = q(id); if (!el) return;
    var r = el.getBoundingClientRect(); if (!r.width && !r.height) return;
    var c = el.cloneNode(true);
    [c].concat([].slice.call(c.querySelectorAll('*'))).forEach(function(x){ x.removeAttribute('data-sid'); x.removeAttribute('id'); x.removeAttribute('contenteditable'); });
    c.setAttribute('data-ghost', ''); c.setAttribute('aria-hidden', 'true');
    c.style.cssText += ';position:absolute;margin:0;left:'+(r.left+scrollX)+'px;top:'+(r.top+scrollY)+'px;width:'+r.width+'px;height:'+r.height+'px;pointer-events:none;z-index:2147483646;translate:none;rotate:none';
    document.documentElement.appendChild(c);
    var a = c.animate(LESS ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.97)' }], { duration: LESS ? 120 : 140, easing: 'cubic-bezier(.55,0,1,.45)', fill: 'forwards' });
    a.onfinish = function(){ c.remove(); };
    setTimeout(function(){ c.remove(); }, 400);
  });
}
/* new (a copy, a drop, an undo): it fades in (120 ms); dropped, it also grows from .98 with the soft spring */
function appearNodes(ids, how){
  ids.forEach(function(id){
    var el = q(id); if (!el) return;
    if (LESS) { el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' }); return; }
    if (how === 'drop') el.animate([{ opacity: .7, scale: '.98' }, { opacity: 1, scale: '1' }], { duration: 400, easing: SOFT });
    else el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' });
  });
}
addEventListener('message', function(e){
  if (e.source !== P) return;
  var m = e.data || {};
  if (m.t === 'render') {
    if (editing || pathEdit) return;
    var kept = keepLive();
    css.textContent = m.css;
    if (fonts.getAttribute('href') !== m.fonts) fonts.setAttribute('href', m.fonts);
    document.body.innerHTML = m.html;
    putLive(kept);
    loadLive(m.live);
    playFx(m.fx, m.fxJs);
    /* another page: it comes in with a 150 ms fade */
    if (m.pageId !== shownPage) { if (shownPage !== null) document.body.animate([{ opacity: 0 }, { opacity: 1 }], { duration: LESS ? 120 : 150, easing: 'ease-out' }); shownPage = m.pageId; }
    size();
  } else if (m.t === 'ghost') ghost(m.ids || []);
  else if (m.t === 'appear') appearNodes(m.ids || [], m.how);
  else if (m.t === 'select') {
    sel = m.ids || []; scope = m.scope || []; active = !!m.active; tool = m.tool || 'select'; zoom = m.zoom || 1; viewBottom = typeof m.vb === 'number' ? m.vb : null;
    gx = (m.guides && m.guides.x) || []; gy = (m.guides && m.guides.y) || []; alt = !!m.alt;
    if (tool !== 'pen' && pen) { pen = null; }
    document.documentElement.style.cursor = tool === 'select' ? '' : tool === 'hand' ? 'grab' : 'crosshair';
    draw();
  }
  else if (m.t === 'hover') { extHover = m.id || null; draw(); }
  else if (m.t === 'alt') { alt = !!m.on; draw(); }
  else if (m.t === 'edit') startEdit(m.id);
  else if (m.t === 'cmd') runCmd(m.cmd, m.arg);
  else if (m.t === 'hold') { hold = true; }
  else if (m.t === 'endEdit') { if (editing) { hold = false; var ee = q(editing); ee && ee.blur(); } }
  else if (m.t === 'marquee') marquee(m.r, !!m.add);
  else if (m.t === 'measure') measure(m.ids || [], m.req);
  else if (m.t === 'editPath') startPathEdit(m.id, m.pts, m.closed);
  else if (m.t === 'penEnd') { if (pen) penFinish(false, !!m.cancel); else if (pathEdit) endPathEdit(); }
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

/* ------------------------------------------------------------ writing in a text, in place, with its marks
   Entrée or a click elsewhere keeps it (Entrée in a list: a new item), Échap too, Maj+Entrée goes to the line.
   What is written is read back into blocks (toRich): only known marks, lists and quotes; a paste is plain text. */
var hold = false, saved = null;
function startEdit(id){
  var el = q(id); if (!el || editing) return;
  editing = id;
  el.contentEditable = 'true';
  el.style.outline = 'none'; el.style.cursor = 'text';
  el.focus();
  var r = document.createRange(); r.selectNodeContents(el); var s = getSelection(); s.removeAllRanges(); s.addRange(r);
  post({ t: 'editing', id: id });
  draw(); marks();
  function done(){
    if (hold) { var s2 = getSelection(); saved = s2.rangeCount ? s2.getRangeAt(0).cloneRange() : null; return; }
    el.removeEventListener('blur', done); el.removeEventListener('keydown', key); el.removeEventListener('paste', paste); document.removeEventListener('selectionchange', marks);
    el.removeAttribute('contenteditable'); el.style.outline = ''; el.style.cursor = '';
    editing = null;
    post({ t: 'text', id: id, text: el.innerText.replace(/\n$/, ''), rich: toRich(el) });
    draw();
  }
  function key(ev){
    ev.stopPropagation();
    var inList = (function(){ var s3 = getSelection(); var n = s3.anchorNode; n = n && (n.nodeType === 3 ? n.parentNode : n); return !!(n && n.closest && n.closest('li')); })();
    if (ev.key === 'Escape' || (ev.key === 'Enter' && !ev.shiftKey && !inList)) { ev.preventDefault(); hold = false; el.blur(); }
  }
  function paste(ev){ ev.preventDefault(); var t = (ev.clipboardData && ev.clipboardData.getData('text/plain')) || ''; document.execCommand('insertText', false, t); }
  el.addEventListener('blur', done); el.addEventListener('keydown', key); el.addEventListener('paste', paste);
  document.addEventListener('selectionchange', marks);
}
function marks(){
  if (!editing) return;
  var st = function(c){ try { return document.queryCommandState(c); } catch (x) { return false; } };
  var s = getSelection(), n = s.anchorNode; n = n && (n.nodeType === 3 ? n.parentNode : n);
  post({ t: 'marks', b: st('bold'), i: st('italic'), u: st('underline'), s: st('strikeThrough'), ul: st('insertUnorderedList'), ol: st('insertOrderedList'), q: !!(n && n.closest && n.closest('blockquote')) });
}
function runCmd(cmd, arg){
  if (!editing) return;
  var el = q(editing); if (!el) return;
  hold = false;
  el.focus();
  if (saved) { var s = getSelection(); s.removeAllRanges(); s.addRange(saved); saved = null; }
  if (cmd === 'quote') { var s2 = getSelection(), n = s2.anchorNode; n = n && (n.nodeType === 3 ? n.parentNode : n); document.execCommand('formatBlock', false, n && n.closest && n.closest('blockquote') ? 'div' : 'blockquote'); }
  else if (cmd === 'link') { if (arg) document.execCommand('createLink', false, arg); else document.execCommand('unlink'); }
  else if (/^(bold|italic|underline|strikeThrough|insertUnorderedList|insertOrderedList)$/.test(cmd)) document.execCommand(cmd);
  marks();
}
/* the text's DOM → blocks { k: 'p' | 'li' | 'quote', list, s: [{ t, b, i, u, s, href }] } */
function toRich(root){
  var blocks = [], cur = null;
  function block(k, list){ cur = { k: k, s: [] }; if (list) cur.list = list; blocks.push(cur); return cur; }
  function add(t, m, qt){ if (!t) return; if (!cur) block(qt ? 'quote' : 'p'); var s = { t: t }; if (m.b) s.b = true; if (m.i) s.i = true; if (m.u) s.u = true; if (m.s) s.s = true; if (m.href) s.href = m.href; cur.s.push(s); }
  function walk(n, m, qt){
    if (n.nodeType === 3) { add(n.nodeValue.replace(/ /g, ' ').replace(/\n/g, ' '), m, qt); return; }
    if (n.nodeType !== 1) return;
    var tag = n.tagName, st = n.style || {};
    if (tag === 'BR') { if (!cur) block(qt ? 'quote' : 'p'); cur = null; return; }
    var fw = st.fontWeight;
    var mm = { b: m.b || tag === 'B' || tag === 'STRONG' || fw === 'bold' || +fw >= 600, i: m.i || tag === 'I' || tag === 'EM' || st.fontStyle === 'italic',
      u: m.u || tag === 'U' || /underline/.test(st.textDecoration || ''), s: m.s || tag === 'S' || tag === 'STRIKE' || tag === 'DEL' || /line-through/.test(st.textDecoration || ''), href: tag === 'A' ? (n.getAttribute('href') || '') : m.href };
    if (tag === 'UL' || tag === 'OL') { cur = null; [].forEach.call(n.children, function(li){ block('li', tag === 'OL' ? 'ol' : 'ul'); [].forEach.call(li.childNodes, function(c){ walk(c, mm, false); }); cur = null; }); return; }
    if (tag === 'BLOCKQUOTE') { cur = null; [].forEach.call(n.childNodes, function(c){ walk(c, mm, true); }); cur = null; return; }
    var blk = n !== root && (tag === 'DIV' || tag === 'P' || /^H[1-6]$/.test(tag) || tag === 'LI');
    if (blk && cur && cur.s.length) cur = null;
    [].forEach.call(n.childNodes, function(c){ walk(c, mm, qt); });
    if (blk) cur = null;
  }
  walk(root, {}, false);
  while (blocks.length && !blocks[blocks.length-1].s.length) blocks.pop();
  return blocks;
}

/* ------------------------------------------------------------ snapping */
var SNAP = 6;
function T(){ return SNAP / (zoom || 1); }
/* the lines an element may snap to: its parent's edges and centre, its siblings', the guides */
function snapTargets(el){
  var parent = el.parentElement, out = { x: [], y: [], sibs: [] };
  if (!parent) return out;
  var pin = inner(parent);
  [pin].concat([].filter.call(parent.children, function(c){ return c !== el && c.hasAttribute('data-sid') && getComputedStyle(c).display !== 'none'; }).map(function(c){ var r = c.getBoundingClientRect(); out.sibs.push(r); return r; }))
    .forEach(function(r){
      out.x.push({ v: r.left, r: r }, { v: r.left + r.width/2, r: r }, { v: r.right, r: r });
      out.y.push({ v: r.top, r: r }, { v: r.top + r.height/2, r: r }, { v: r.bottom, r: r });
    });
  var H = document.documentElement.scrollHeight, W = document.documentElement.scrollWidth;
  gx.forEach(function(x){ out.x.push({ v: x - scrollX, r: { top: -scrollY, bottom: H - scrollY, left: x, right: x } }); });
  gy.forEach(function(y){ out.y.push({ v: y - scrollY, r: { left: -scrollX, right: W - scrollX, top: y, bottom: y } }); });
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
  var dx = sx ? sx.d : 0, dy = sy ? sy.d : 0, gxx = null, gyy = null;
  if (!sx) { gxx = equalGap(r, tg.sibs, 'x'); if (gxx) dx = gxx.d; }
  if (!sy) { gyy = equalGap(r, tg.sibs, 'y'); if (gyy) dy = gyy.d; }
  var n = { left: r.left + dx, top: r.top + dy, right: r.right + dx, bottom: r.bottom + dy, width: r.width, height: r.height };
  if (sx) guides.push({ k: 'v', x: sx.v, a: Math.min(n.top, sx.r.top), b: Math.max(n.bottom, sx.r.bottom) });
  if (sy) guides.push({ k: 'h', y: sy.v, a: Math.min(n.left, sy.r.left), b: Math.max(n.right, sy.r.right) });
  if (gxx) { var t1 = Math.max(n.top, gxx.lo.top), b1 = Math.min(n.bottom, gxx.lo.bottom), t2 = Math.max(n.top, gxx.hi.top), b2 = Math.min(n.bottom, gxx.hi.bottom);
    guides.push({ k: 'gap', l: gxx.lo.right, t: t1, w: n.left - gxx.lo.right, h: Math.max(1, b1 - t1), v: gxx.g }, { k: 'gap', l: n.right, t: t2, w: gxx.hi.left - n.right, h: Math.max(1, b2 - t2), v: gxx.g }); }
  if (gyy) { var l1 = Math.max(n.left, gyy.lo.left), r1 = Math.min(n.right, gyy.lo.right), l2 = Math.max(n.left, gyy.hi.left), r2 = Math.min(n.right, gyy.hi.right);
    guides.push({ k: 'gap', l: l1, t: gyy.lo.bottom, w: Math.max(1, r1 - l1), h: n.top - gyy.lo.bottom, v: gyy.g }, { k: 'gap', l: l2, t: n.bottom, w: Math.max(1, r2 - l2), h: gyy.hi.top - n.bottom, v: gyy.g }); }
  return { dx: dx, dy: dy };
}

/* ------------------------------------------------------------ a press: tell the editor; then, if what is under it is selected, a drag can begin */
var drag = null, drawing = null;
/* a finger (a phone, a tablet): a tap chooses (or inserts with a tool), one finger moves the canvas, two pinch to zoom;
   a finger never drags an element (the « Style » panel places it) */
var fingers = {}, tap = null;
function nFingers(){ return Object.keys(fingers).length; }
addEventListener('pointerdown', function(e){
  if (e.pointerType !== 'touch') return;
  if (editing && q(editing) && q(editing).contains(e.target)) return;
  if (e.target.getAttribute && e.target.getAttribute('data-handle')) return;
  e.stopImmediatePropagation();
  fingers[e.pointerId] = { sx: e.screenX, sy: e.screenY, cx: e.clientX, cy: e.clientY };
  tap = nFingers() === 1 ? { e: e, pid: e.pointerId, sx: e.screenX, sy: e.screenY, moved: false } : (tap && (tap.moved = true), tap);
}, true);
addEventListener('pointermove', function(e){
  var f = fingers[e.pointerId];
  if (e.pointerType !== 'touch' || !f) return;
  e.stopImmediatePropagation();
  var ids = Object.keys(fingers);
  if (ids.length === 1) {
    if (tap && !tap.moved && Math.abs(e.screenX - tap.sx) + Math.abs(e.screenY - tap.sy) < 8) return;
    if (tap) tap.moved = true;
    post({ t: 'wheel', dx: f.sx - e.screenX, dy: f.sy - e.screenY, ctrl: false, x: 0, y: 0 });
  } else {
    var o = fingers[ids[0] == e.pointerId ? ids[1] : ids[0]];
    var d0 = Math.hypot(f.cx - o.cx, f.cy - o.cy), d1 = Math.hypot(e.clientX - o.cx, e.clientY - o.cy);
    if (d0 > 0 && d1 > 0) post({ t: 'wheel', dx: 0, dy: -300 * Math.log(d1 / d0), ctrl: true, x: (e.clientX + o.cx) / 2 + scrollX, y: (e.clientY + o.cy) / 2 + scrollY });
  }
  f.sx = e.screenX; f.sy = e.screenY; f.cx = e.clientX; f.cy = e.clientY;
}, true);
function fingerUp(e){
  if (e.pointerType !== 'touch' || !fingers[e.pointerId]) return;
  e.stopImmediatePropagation();
  delete fingers[e.pointerId];
  if (nFingers()) return;
  var t = tap; tap = null;
  if (!t || t.moved || e.type === 'pointercancel') return;
  press(t.e);
  if (drawing) drawEnd(e); else if (drag) dragEnd(e);
}
addEventListener('pointerup', fingerUp, true);
addEventListener('pointercancel', fingerUp, true);
function press(e){
  if (editing && q(editing) && q(editing).contains(e.target)) return;
  var h = e.target.getAttribute && e.target.getAttribute('data-handle');
  if (h === 'rot') { startRotate(e); return; }
  if (h) { startResize(e, h); return; }
  if (pathEdit) { pathDown(e); return; }
  var path = pathOf(e.target);
  /* the pen: a point (a press on its own drawing too: closing it on its first point) */
  if (tool === 'pen' && e.button === 0 && (pen || path.length)) { penDown(e, path.length ? path : pathOf(document.elementFromPoint(e.clientX, e.clientY))); return; }
  if (!path.length) return;
  var id = (e.metaKey || e.ctrlKey) ? path[path.length-1] : pick(path);
  var el = q(id), r = el ? el.getBoundingClientRect() : { left: 0, top: 0 };
  /* where the press is inside each element of the path (to place a new element there) */
  var offs = path.map(function(p){ var b = q(p).getBoundingClientRect(); return [Math.round(e.clientX - b.left), Math.round(e.clientY - b.top)]; });
  var down = { t: 'down', id: id, deep: path[path.length-1], path: path, offs: offs, prod: prodOf(e.target), shift: e.shiftKey, x: e.clientX + scrollX, y: e.clientY + scrollY, rx: e.clientX - r.left, ry: e.clientY - r.top };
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
}
addEventListener('pointerdown', press);
/* the pointer, for the others editing the site with her (chantier 9): at most 25 a second */
var ptrAt = 0;
addEventListener('pointermove', function(e){ var now = Date.now(); if (now - ptrAt > 40) { ptrAt = now; post({ t: 'ptr', x: Math.round(e.clientX + scrollX), y: Math.round(e.clientY + scrollY) }); } }, true);
addEventListener('pointermove', function(e){
  if (pen) { penMove(e); return; }
  if (pathDrag) { pathMove(e); return; }
  if (drawing) { drawMove(e); return; }
  if (drag) { dragMove(e); return; }
  if (resize || rot) return;
  var path = pathOf(e.target);
  var id = path.length ? ((e.metaKey || e.ctrlKey) ? path[path.length-1] : pick(path)) : null;
  if (e.altKey !== alt) alt = e.altKey;
  if (id !== hoverId) { hoverId = id; draw(); } else if (alt) draw();
});
addEventListener('pointerleave', function(){ hoverId = null; draw(); post({ t: 'ptr', x: null, y: null }); });
addEventListener('pointerup', function(e){ if (pen) penUp(e); else if (pathDrag) pathUp(e); else if (drawing) drawEnd(e); else if (drag) dragEnd(e); });
addEventListener('dblclick', function(e){
  if (pen) { penFinish(false, false); return; }
  if (pathEdit) return;
  var path = pathOf(e.target); if (!path.length) return;
  post({ t: 'dbl', id: pick(path), deep: path[path.length-1], prod: prodOf(e.target) });
});
addEventListener('contextmenu', function(e){
  e.preventDefault();
  if (editing || pen || pathEdit) return;
  var path = pathOf(e.target); if (!path.length) return;
  var id = (e.metaKey || e.ctrlKey) ? path[path.length-1] : pick(path);
  post({ t: 'menu', id: sel.indexOf(id) >= 0 ? id : id, x: e.clientX, y: e.clientY });
});
addEventListener('click', function(e){ var a = e.target.closest && e.target.closest('a'); if (a) e.preventDefault(); }, true);
addEventListener('wheel', function(e){ e.preventDefault(); post({ t: 'wheel', dx: e.deltaX, dy: e.deltaY, ctrl: e.ctrlKey || e.metaKey, x: e.clientX + scrollX, y: e.clientY + scrollY }); }, { passive: false });
addEventListener('keydown', function(e){
  if (editing) return;
  var k = e.key;
  if (k === 'Tab') return;
  if (k === 'Alt') { alt = true; draw(); }
  if (pen && (k === 'Enter' || k === 'Escape')) { e.preventDefault(); penFinish(false, k === 'Escape' && pen.pts.length < 2); return; }
  if (pen && k === 'Backspace') { e.preventDefault(); pen.pts.pop(); if (!pen.pts.length) pen = null; draw(); return; }
  if (pathEdit) {
    e.preventDefault();
    if (k === 'Enter' || k === 'Escape') endPathEdit();
    else if ((k === 'Delete' || k === 'Backspace') && pathEdit.on >= 0 && pathEdit.pts.length > 2) { pathEdit.pts.splice(pathEdit.on, 1); pathEdit.on = -1; livePath(); draw(); }
    return;
  }
  e.preventDefault();
  post({ t: 'key', key: k, code: e.code, ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey, alt: e.altKey });
});
addEventListener('keyup', function(e){ if (e.key === 'Alt') { alt = false; draw(); } });
addEventListener('blur', function(){ if (alt) { alt = false; draw(); } });

/* ------------------------------------------------------------ drawing a box with an insertion tool */
function drawMove(e){
  var D = drawing;
  if (!D.on && Math.abs(e.clientX - D.x) + Math.abs(e.clientY - D.y) < 5) return;
  D.on = true;
  var r = { left: Math.min(D.x, e.clientX), top: Math.min(D.y, e.clientY), width: Math.abs(e.clientX - D.x), height: Math.abs(e.clientY - D.y) };
  if (e.shiftKey) { var m = Math.max(r.width, r.height); if (e.clientX < D.x) r.left = D.x - m; if (e.clientY < D.y) r.top = D.y - m; r.width = r.height = m; }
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
    var p0 = posOf(el); d.left = p0.left; d.top = p0.top;
    d.r0 = el.getBoundingClientRect();
    d.tg = snapTargets(el);
    /* the ghost: the element itself, half seen, while it moves; a shadow grows under it (150 ms) */
    el.style.opacity = '.45'; el.style.pointerEvents = 'none';
    lift = document.createElement('div'); lift.setAttribute('data-lift', ''); lift.setAttribute('aria-hidden', 'true');
    lift.style.cssText = 'position:absolute;pointer-events:none;z-index:2147483645;border-radius:'+cs.borderTopLeftRadius+';box-shadow:0 '+S(10)+'px '+S(28)+'px rgba(0,0,0,.18),0 '+S(2)+'px '+S(6)+'px rgba(0,0,0,.10);opacity:0;transition:opacity 150ms ease-out';
    document.documentElement.appendChild(lift); placeLift(el); void lift.offsetWidth; lift.style.opacity = '1';
    if (cs.translate && cs.translate !== 'none') el.style.translate = '0 0';
    try { document.documentElement.setPointerCapture && el.setPointerCapture(d.pid); } catch (x) {}
    post({ t: 'busy', on: true });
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
    d.el.style.left = d.nl + 'px'; d.el.style.top = d.nt + 'px'; d.el.style.right = 'auto'; d.el.style.bottom = 'auto';
    placeLift(d.el);
    draw(); return;
  }
  d.index = flowIndex(home, d.el, e.clientX, e.clientY);
  target = { id: null, line: dropLine(home, d.el, d.index) };
  draw();
}
var lift = null;
function placeLift(el){ if (!lift) return; var r = el.getBoundingClientRect(); lift.style.left = (r.left+scrollX)+'px'; lift.style.top = (r.top+scrollY)+'px'; lift.style.width = r.width+'px'; lift.style.height = r.height+'px'; }
function dropLift(){ if (!lift) return; var l = lift; lift = null; l.style.transition = 'opacity 120ms ease-in'; l.style.opacity = '0'; setTimeout(function(){ l.remove(); }, 160); }
function dragEnd(){
  var d = drag; drag = null;
  var t = target; target = null; guides = [];
  dropLift();
  if (!d.on) return;
  d.el.style.opacity = ''; d.el.style.pointerEvents = '';
  post({ t: 'busy', on: false });
  if (d.into) post({ t: 'reparent', id: d.id, parent: d.into.id, index: d.into.index, left: d.into.left, top: d.into.top, free: d.into.free });
  else if (d.mode === 'move') { if (d.nl !== undefined) post({ t: 'move', id: d.id, left: d.nl, top: d.nt }); }
  else if (d.index !== undefined) post({ t: 'reorder', id: d.id, index: d.index });
  draw();
}

/* ------------------------------------------------------------ resizing, its edges snapped (Alt: from the centre, Maj: its proportions) */
var resize = null;
function startResize(e, h){
  e.preventDefault(); e.stopPropagation();
  var el = q(sel[0]); if (!el) return;
  var r = el.getBoundingClientRect(), cs = getComputedStyle(el), p0 = posOf(el);
  resize = { h: h, el: el, x: e.clientX, y: e.clientY, w: r.width, hh: r.height, r0: r, left: p0.left, top: p0.top, abs: cs.position === 'absolute' || cs.position === 'fixed', tg: snapTargets(el) };
  if (resize.abs && cs.translate && cs.translate !== 'none') el.style.translate = '0 0';
  post({ t: 'busy', on: true });
  /* the handle is drawn again at each step: the move is followed on the window */
  function move(ev){
    var R = resize, dx = ev.clientX - R.x, dy = ev.clientY - R.y;
    var E = R.h.indexOf('e') >= 0, W = R.h.indexOf('w') >= 0, Sx = R.h.indexOf('s') >= 0, N = R.h.indexOf('n') >= 0;
    /* the edges that move, snapped to the lines around (not from the centre, nor in proportion) */
    guides = [];
    var r0 = R.r0;
    if (!ev.altKey && !ev.shiftKey) {
      if (E) { var se = nearest([r0.right + dx], R.tg.x); if (se) { dx += se.d; guides.push({ k: 'v', x: se.v, a: Math.min(r0.top, se.r.top), b: Math.max(r0.bottom, se.r.bottom) }); } }
      if (W) { var sw = nearest([r0.left + dx], R.tg.x); if (sw) { dx += sw.d; guides.push({ k: 'v', x: sw.v, a: Math.min(r0.top, sw.r.top), b: Math.max(r0.bottom, sw.r.bottom) }); } }
      if (Sx) { var ss = nearest([r0.bottom + dy], R.tg.y); if (ss) { dy += ss.d; guides.push({ k: 'h', y: ss.v, a: Math.min(r0.left, ss.r.left), b: Math.max(r0.right, ss.r.right) }); } }
      if (N) { var sn = nearest([r0.top + dy], R.tg.y); if (sn) { dy += sn.d; guides.push({ k: 'h', y: sn.v, a: Math.min(r0.left, sn.r.left), b: Math.max(r0.right, sn.r.right) }); } }
    }
    var w = R.w, hh = R.hh;
    if (E) w = R.w + dx; if (W) w = R.w - dx; if (Sx) hh = R.hh + dy; if (N) hh = R.hh - dy;
    if (ev.altKey) { if (E || W) w = R.w + 2 * (w - R.w); if (Sx || N) hh = R.hh + 2 * (hh - R.hh); }
    R.both = false;
    if (ev.shiftKey && R.w > 0 && R.hh > 0) {
      var k = (E || W) && (Sx || N) ? Math.max(w / R.w, hh / R.hh) : (E || W) ? w / R.w : hh / R.hh;
      w = R.w * k; hh = R.hh * k; R.both = true;
    }
    w = Math.max(1, w); hh = Math.max(1, hh);
    var l = R.left, t = R.top;
    if (R.abs) {
      if (ev.altKey) { l = R.left - (w - R.w) / 2; t = R.top - (hh - R.hh) / 2; }
      else {
        if (W) l = R.left + (R.w - w); else if (R.both && !E) l = R.left - (w - R.w) / 2;
        if (N) t = R.top + (R.hh - hh); else if (R.both && !Sx) t = R.top - (hh - R.hh) / 2;
      }
    }
    R.nw = Math.round(w); R.nh = Math.round(hh); R.nl = Math.round(l); R.nt = Math.round(t);
    var axisW = E || W || R.both, axisH = N || Sx || R.both;
    if (axisW) { R.el.style.width = R.nw + 'px'; R.el.style.flex = 'none'; }
    if (axisH) R.el.style.height = R.nh + 'px';
    if (R.abs) { R.el.style.left = R.nl + 'px'; R.el.style.top = R.nt + 'px'; R.el.style.right = 'auto'; R.el.style.bottom = 'auto'; }
    draw();
  }
  function up(){
    removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true);
    var R = resize; resize = null; guides = [];
    post({ t: 'busy', on: false });
    if (R.nw === undefined) { draw(); return; }
    var axis = (/[ew]/.test(R.h) || R.both ? 'w' : '') + (/[ns]/.test(R.h) || R.both ? 'h' : '');
    post({ t: 'resize', id: sel[0], w: R.nw, h: R.nh, left: R.abs ? R.nl : null, top: R.abs ? R.nt : null, axis: axis });
  }
  addEventListener('pointermove', move, true); addEventListener('pointerup', up, true);
}

/* ------------------------------------------------------------ the rotation handle (Maj: by 15°) */
var rot = null;
function startRotate(e){
  e.preventDefault(); e.stopPropagation();
  var el = q(sel[0]); if (!el) return;
  var r = el.getBoundingClientRect(), cs = getComputedStyle(el);
  rot = { el: el, cx: r.left + r.width/2, cy: r.top + r.height/2, base: parseFloat(cs.rotate) || 0, a0: Math.atan2(e.clientY - (r.top + r.height/2), e.clientX - (r.left + r.width/2)) };
  post({ t: 'busy', on: true });
  function move(ev){
    var a = Math.atan2(ev.clientY - rot.cy, ev.clientX - rot.cx);
    var deg = rot.base + (a - rot.a0) * 180 / Math.PI;
    if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
    deg = ((deg + 540) % 360) - 180;
    rot.deg = Math.round(deg * 10) / 10;
    rot.el.style.rotate = rot.deg + 'deg';
    rotLabel = { text: Math.round(rot.deg) + '°', x: rot.cx, y: rot.cy };
    draw();
  }
  function up(){
    removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true);
    var R = rot; rot = null; rotLabel = null;
    post({ t: 'busy', on: false });
    if (R.deg !== undefined) post({ t: 'rotate', id: sel[0], deg: R.deg });
    draw();
  }
  addEventListener('pointermove', move, true); addEventListener('pointerup', up, true);
}

/* ------------------------------------------------------------ the rectangle drawn on the grey canvas, the boxes asked */
function marquee(r, add){
  var out = [];
  function inR(b){ return b.left >= r.l && b.right <= r.r && b.top >= r.t && b.bottom <= r.b; }
  function hit(b){ return b.right > r.l && b.left < r.r && b.bottom > r.t && b.top < r.b; }
  function walk(el){
    [].forEach.call(el.children, function(c){
      if (c.id === '__studio') return;
      if (!c.hasAttribute('data-sid')) { walk(c); return; }
      if (getComputedStyle(c).display === 'none') return;
      var b = c.getBoundingClientRect();
      if (inR(b)) out.push(c.getAttribute('data-sid')); else if (hit(b) && isBox(c)) walk(c);
    });
  }
  var page = document.querySelector('[data-type="page"]');
  if (page) walk(page);
  post({ t: 'picked', ids: out, add: add });
}
function measure(ids, req){
  var rects = {};
  ids.forEach(function(id){
    var el = q(id); if (!el) return;
    var r = el.getBoundingClientRect(), p = parentBox(el), pi = p ? inner(p) : null;
    rects[id] = { x: px(r.left), y: px(r.top), w: px(r.width), h: px(r.height), px: pi ? px(pi.left) : 0, py: pi ? px(pi.top) : 0, pw: pi ? px(pi.width) : 0, ph: pi ? px(pi.height) : 0 };
  });
  post({ t: 'rects', req: req, rects: rects });
}

/* ------------------------------------------------------------ files dropped from the computer, a media of « Ressources » */
function wanted(dt){ var t = [].slice.call((dt && dt.types) || []); return t.indexOf('Files') >= 0 || t.indexOf('application/x-jehre-media') >= 0; }
addEventListener('dragover', function(e){
  if (!wanted(e.dataTransfer)) return;
  e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
  var p = pathOf(e.target), id = p.length ? p[p.length-1] : null;
  if (id !== dropOn) { dropOn = id; draw(); }
});
addEventListener('dragleave', function(e){ if (!e.relatedTarget) { dropOn = null; draw(); } });
addEventListener('drop', function(e){
  if (!wanted(e.dataTransfer)) return;
  e.preventDefault(); dropOn = null;
  var dt = e.dataTransfer, path = pathOf(e.target); draw();
  if (!path.length) return;
  var offs = path.map(function(p){ var b = q(p).getBoundingClientRect(); return [Math.round(e.clientX - b.left), Math.round(e.clientY - b.top)]; });
  var files = [].filter.call(dt.files || [], function(f){ return /^(image|video)\//.test(f.type) || f.type === 'application/pdf'; });
  var url = ''; try { url = dt.getData('application/x-jehre-media') || ''; } catch (x) {}
  if (!files.length && !url) return;
  post({ t: 'drop', files: files, url: url, path: path, offs: offs });
});

/* ------------------------------------------------------------ the pen (P): a path, point by point */
var pen = null;
function pd(pts, closed){
  if (!pts.length) return '';
  var d = 'M' + pts[0].x + ' ' + pts[0].y;
  function seg(a, b){ if (a.ox === undefined && b.ix === undefined) return 'L' + b.x + ' ' + b.y; return 'C' + (a.ox === undefined ? a.x : a.ox) + ' ' + (a.oy === undefined ? a.y : a.oy) + ' ' + (b.ix === undefined ? b.x : b.ix) + ' ' + (b.iy === undefined ? b.y : b.iy) + ' ' + b.x + ' ' + b.y; }
  for (var i = 1; i < pts.length; i++) d += seg(pts[i-1], pts[i]);
  if (closed && pts.length > 2) d += seg(pts[pts.length-1], pts[0]) + 'Z';
  return d;
}
function svgLayer(){ var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('style', 'position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible'); ui.appendChild(s); return s; }
function svgEl(svg, tag, attrs){ var e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (var k in attrs) e.setAttribute(k, attrs[k]); svg.appendChild(e); return e; }
function anchors(svg, pts, on, all){
  /* the points and their levers: the handles' size and edge (8 screen px, 1 px) */
  var a = S(HANDLE);
  pts.forEach(function(p, i){
    if ((all || i === on) && p.ix !== undefined) { svgEl(svg, 'line', { x1: p.x, y1: p.y, x2: p.ix, y2: p.iy, stroke: BLUE, 'stroke-width': S(1) }); svgEl(svg, 'circle', { cx: p.ix, cy: p.iy, r: a/2, fill: '#fff', stroke: BLUE, 'stroke-width': S(1), 'data-ctl': i + ':i', style: 'pointer-events:auto;cursor:move' }); }
    if ((all || i === on) && p.ox !== undefined) { svgEl(svg, 'line', { x1: p.x, y1: p.y, x2: p.ox, y2: p.oy, stroke: BLUE, 'stroke-width': S(1) }); svgEl(svg, 'circle', { cx: p.ox, cy: p.oy, r: a/2, fill: '#fff', stroke: BLUE, 'stroke-width': S(1), 'data-ctl': i + ':o', style: 'pointer-events:auto;cursor:move' }); }
  });
  pts.forEach(function(p, i){ svgEl(svg, 'rect', { x: p.x - a/2, y: p.y - a/2, width: a, height: a, rx: S(2), fill: i === on ? BLUE : '#fff', stroke: BLUE, 'stroke-width': S(1), 'data-anchor': String(i), style: 'pointer-events:auto;cursor:move' }); });
}
function drawPen(){
  if (!pen || !pen.pts.length) return;
  var svg = svgLayer();
  var pts = pen.pts.slice();
  var d = pd(pts, false);
  if (pen.mouse && !pen.drag) d += ' L' + pen.mouse.x + ' ' + pen.mouse.y;
  svgEl(svg, 'path', { d: d, fill: 'none', stroke: BLUE, 'stroke-width': S(1.5) });
  anchors(svg, pts, pts.length - 1, false);
  svg.setAttribute('data-pen', String(pts.length));
}
function penDown(e, path){
  e.preventDefault();
  var x = px(e.clientX + scrollX), y = px(e.clientY + scrollY);
  if (!pen) { var ci = path.length - 1; while (ci > 0 && !isBox(q(path[ci]))) ci--; if (q(path[ci]).closest(LIVE)) ci = 0; pen = { pts: [], parent: path[ci] }; }
  if (pen.pts.length > 2) { var f = pen.pts[0]; if (Math.abs(f.x - x) + Math.abs(f.y - y) <= S(10)) { penFinish(true, false); return; } }
  var last = pen.pts[pen.pts.length - 1];
  if (last && Math.abs(last.x - x) + Math.abs(last.y - y) < S(2)) return;
  pen.pts.push({ x: x, y: y });
  pen.drag = { i: pen.pts.length - 1, x: x, y: y };
  try { document.documentElement.setPointerCapture(e.pointerId); } catch (x2) {}
  draw();
}
function penMove(e){
  var x = px(e.clientX + scrollX), y = px(e.clientY + scrollY);
  pen.mouse = { x: x, y: y };
  var D = pen.drag;
  if (D && Math.abs(x - D.x) + Math.abs(y - D.y) > S(3)) { var p = pen.pts[D.i]; p.ox = x; p.oy = y; p.ix = px(2 * p.x - x); p.iy = px(2 * p.y - y); }
  draw();
}
function penUp(){ if (pen) pen.drag = null; draw(); }
/* the path's box in its container, its points in that box (0–100) */
function fit(pts){
  var xs = [], ys = [];
  pts.forEach(function(p){ xs.push(p.x); ys.push(p.y); if (p.ix !== undefined) { xs.push(p.ix); ys.push(p.iy); } if (p.ox !== undefined) { xs.push(p.ox); ys.push(p.oy); } });
  var l = Math.min.apply(null, xs), t = Math.min.apply(null, ys), w = Math.max(1, Math.max.apply(null, xs) - l), h = Math.max(1, Math.max.apply(null, ys) - t);
  function nx(v){ return px((v - l) / w * 100); } function ny(v){ return px((v - t) / h * 100); }
  return { left: Math.round(l), top: Math.round(t), w: Math.round(w), h: Math.round(h), pts: pts.map(function(p){ var o = { x: nx(p.x), y: ny(p.y) }; if (p.ix !== undefined) { o.ix = nx(p.ix); o.iy = ny(p.iy); } if (p.ox !== undefined) { o.ox = nx(p.ox); o.oy = ny(p.oy); } return o; }) };
}
function rel(pts, el){
  var i = inner(el), ox = i.left + scrollX, oy = i.top + scrollY;
  return pts.map(function(p){ var o = { x: p.x - ox, y: p.y - oy }; if (p.ix !== undefined) { o.ix = p.ix - ox; o.iy = p.iy - oy; } if (p.ox !== undefined) { o.ox = p.ox - ox; o.oy = p.oy - oy; } return o; });
}
function penFinish(closed, cancel){
  var P0 = pen; pen = null;
  if (!P0 || cancel || P0.pts.length < 2) { draw(); return; }
  var parent = q(P0.parent) || document.querySelector('[data-type="page"]');
  var f = fit(rel(P0.pts, parent));
  post({ t: 'pen', parent: parent.getAttribute('data-sid'), left: f.left, top: f.top, w: f.w, h: f.h, pts: f.pts, closed: !!closed });
  draw();
}

/* ------------------------------------------------------------ « Modifier les points »: anchors, handles, add, remove, corner / curve */
var pathEdit = null, pathDrag = null;
function startPathEdit(id, pts, closed){
  var el = q(id); if (!el || !pts) return;
  var r = el.getBoundingClientRect();
  function X(v){ return px(r.left + scrollX + v / 100 * r.width); } function Y(v){ return px(r.top + scrollY + v / 100 * r.height); }
  pathEdit = { id: id, el: el, r: r, closed: !!closed, on: -1, pts: pts.map(function(p){ var o = { x: X(p.x), y: Y(p.y) }; if (p.ix !== undefined) { o.ix = X(p.ix); o.iy = Y(p.iy); } if (p.ox !== undefined) { o.ox = X(p.ox); o.oy = Y(p.oy); } return o; }) };
  post({ t: 'pathing', id: id });
  livePath(); draw();
}
/* the element's own path follows (in its first box: the points may go out of it, it is redrawn at the end) */
function livePath(){
  var E = pathEdit, path = E.el.querySelector('path'); if (!path) return;
  var r = E.r;
  function nx(v){ return px((v - r.left - scrollX) / (r.width || 1) * 100); } function ny(v){ return px((v - r.top - scrollY) / (r.height || 1) * 100); }
  path.setAttribute('d', pd(E.pts.map(function(p){ var o = { x: nx(p.x), y: ny(p.y) }; if (p.ix !== undefined) { o.ix = nx(p.ix); o.iy = ny(p.iy); } if (p.ox !== undefined) { o.ox = nx(p.ox); o.oy = ny(p.oy); } return o; }), E.closed));
}
function drawPathEdit(){
  if (!pathEdit) return;
  var svg = svgLayer(); svg.setAttribute('data-path-edit', pathEdit.id);
  svgEl(svg, 'path', { d: pd(pathEdit.pts, pathEdit.closed), fill: 'none', stroke: BLUE, 'stroke-width': S(1.2) });
  anchors(svg, pathEdit.pts, pathEdit.on, true);
}
/* a point on a curve at t, and the curve split there (de Casteljau) */
function lerp(a, b, t){ return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; }
function segPts(a, b){ return [{ x: a.x, y: a.y }, { x: a.ox === undefined ? a.x : a.ox, y: a.oy === undefined ? a.y : a.oy }, { x: b.ix === undefined ? b.x : b.ix, y: b.iy === undefined ? b.y : b.iy }, { x: b.x, y: b.y }]; }
function at(s, t){ var a = lerp(s[0], s[1], t), b = lerp(s[1], s[2], t), c = lerp(s[2], s[3], t), d = lerp(a, b, t), e = lerp(b, c, t); return { p: lerp(d, e, t), a: a, c: c, d: d, e: e }; }
function pathDown(e){
  e.preventDefault();
  var E = pathEdit, t = e.target, an = t.getAttribute && t.getAttribute('data-anchor'), ctl = t.getAttribute && t.getAttribute('data-ctl');
  var x = e.clientX + scrollX, y = e.clientY + scrollY;
  if (an !== null && an !== undefined) {
    var i = +an, p = E.pts[i];
    E.on = i;
    if (e.altKey) {
      /* corner ↔ curve */
      if (p.ix !== undefined || p.ox !== undefined) { delete p.ix; delete p.iy; delete p.ox; delete p.oy; }
      else {
        var n = E.pts.length, pr = E.pts[(i - 1 + n) % n], nx = E.pts[(i + 1) % n];
        var dx = (nx.x - pr.x) / 4, dy = (nx.y - pr.y) / 4;
        p.ix = px(p.x - dx); p.iy = px(p.y - dy); p.ox = px(p.x + dx); p.oy = px(p.y + dy);
      }
      livePath(); draw(); return;
    }
    pathDrag = { kind: 'a', i: i, x: x, y: y, p0: JSON.parse(JSON.stringify(p)) };
    draw(); return;
  }
  if (ctl) { var parts = ctl.split(':'); pathDrag = { kind: parts[1], i: +parts[0], x: x, y: y }; E.on = +parts[0]; draw(); return; }
  /* on the path: a new point there */
  var best = null, n2 = E.pts.length, segs = E.closed ? n2 : n2 - 1;
  for (var k = 0; k < segs; k++) {
    var s = segPts(E.pts[k], E.pts[(k + 1) % n2]);
    for (var j = 1; j < 40; j++) { var q2 = at(s, j / 40).p, dd = Math.hypot(q2.x - x, q2.y - y); if (!best || dd < best.d) best = { d: dd, k: k, t: j / 40 }; }
  }
  if (best && best.d <= S(7)) {
    var a2 = E.pts[best.k], b2 = E.pts[(best.k + 1) % n2], sp = segPts(a2, b2), cut = at(sp, best.t);
    var curve = a2.ox !== undefined || b2.ix !== undefined;
    var np = { x: px(cut.p.x), y: px(cut.p.y) };
    if (curve) { np.ix = px(cut.d.x); np.iy = px(cut.d.y); np.ox = px(cut.e.x); np.oy = px(cut.e.y); a2.ox = px(cut.a.x); a2.oy = px(cut.a.y); b2.ix = px(cut.c.x); b2.iy = px(cut.c.y); }
    E.pts.splice(best.k + 1, 0, np); E.on = best.k + 1;
    livePath(); draw(); return;
  }
  endPathEdit();
}
function pathMove(e){
  var D = pathDrag, E = pathEdit, p = E.pts[D.i], x = px(e.clientX + scrollX), y = px(e.clientY + scrollY);
  if (D.kind === 'a') {
    var dx = x - D.x, dy = y - D.y, o = D.p0;
    p.x = px(o.x + dx); p.y = px(o.y + dy);
    if (o.ix !== undefined) { p.ix = px(o.ix + dx); p.iy = px(o.iy + dy); }
    if (o.ox !== undefined) { p.ox = px(o.ox + dx); p.oy = px(o.oy + dy); }
  } else {
    var mine = D.kind, other = mine === 'i' ? 'o' : 'i';
    p[mine + 'x'] = x; p[mine + 'y'] = y;
    if (!e.altKey && p[other + 'x'] !== undefined) { p[other + 'x'] = px(2 * p.x - x); p[other + 'y'] = px(2 * p.y - y); }
  }
  livePath(); draw();
}
function pathUp(){ pathDrag = null; draw(); }
function endPathEdit(){
  var E = pathEdit; pathEdit = null; pathDrag = null;
  if (!E) return;
  post({ t: 'pathing', id: null });
  var parent = parentBox(E.el) || document.querySelector('[data-type="page"]');
  var f = fit(rel(E.pts, parent));
  var cs = getComputedStyle(E.el);
  post({ t: 'path', id: E.id, left: f.left, top: f.top, w: f.w, h: f.h, pts: f.pts, closed: E.closed, abs: cs.position === 'absolute' || cs.position === 'fixed' });
  draw();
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
    + `<style>[data-type="page"]{min-height:${minH}px!important}html,body{overflow:hidden;touch-action:none}[data-type="stack"]:empty,[data-type="grid"]:empty,[data-type="frame"]:empty{outline:1px dashed #C8C8C8;outline-offset:-1px}[contenteditable]{caret-color:#3657FF}[data-type="embed"]{overflow:hidden}[data-ov-target]{outline:1px dashed #8A8A8A;outline-offset:2px}`
    + '#__studio [data-handle]:hover{background:#3657FF!important}'
    + '@keyframes s-in{from{opacity:0;transform:scale(.98)}}@keyframes s-fade{from{opacity:0}}@keyframes s-grow-x{from{transform:scaleX(0)}}@keyframes s-grow-y{from{transform:scaleY(0)}}'
    + '@media (prefers-reduced-motion:reduce){@keyframes s-in{from{opacity:0}}@keyframes s-grow-x{from{opacity:0}}@keyframes s-grow-y{from{opacity:0}}}</style>'
    + `</head><body></body><script>${BRIDGE}</script></html>`;
}
