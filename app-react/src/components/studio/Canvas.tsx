'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BREAKPOINTS, type Breakpoint, type Guides, type PathPoint, type SiteDoc } from '@/lib/studio/doc';
import { BOOKING_SRC, blocksOf, CONNECT_SRC, scriptsFor, studioFiche, type StoreData } from '@/lib/studio/jehre';
import { FX_JS, render } from '@/lib/studio/render';
import { frameDoc } from '@/lib/studio/frame';
import { stopTween, tween } from '@/lib/motion';
import type { RichBlock } from '@/lib/studio/doc';
import type { Tool } from './Editor';
import e from './editor.module.css';

export interface Rect { x: number; y: number; w: number; h: number }
export interface Measured { x: number; y: number; w: number; h: number; px: number; py: number; pw: number; ph: number }
export type FrameMsg =
  | { t: 'ready' } | { t: 'size'; h: number }
  | { t: 'down'; id: string; deep: string; path: string[]; offs: [number, number][]; shift: boolean; prod?: string }
  | { t: 'dbl'; id: string; deep: string; prod?: string }
  | { t: 'editing'; id: string } | { t: 'text'; id: string; text: string; rich?: RichBlock[] }
  | { t: 'marks'; b: boolean; i: boolean; u: boolean; s: boolean; ul: boolean; ol: boolean; q: boolean }
  | { t: 'resize'; id: string; w: number; h: number; left: number | null; top: number | null; axis: string }
  | { t: 'rotate'; id: string; deg: number }
  | { t: 'move'; id: string; left: number; top: number }
  | { t: 'reorder'; id: string; index: number }
  | { t: 'reparent'; id: string; parent: string; index: number; left: number; top: number; free: boolean }
  | { t: 'draw'; parent: string; index: number; x: number; y: number; w: number; h: number; path: string[] }
  | { t: 'wheel'; dx: number; dy: number; ctrl: boolean; x: number; y: number }
  | { t: 'key'; key: string; code: string; ctrl: boolean; shift: boolean; alt: boolean }
  | { t: 'menu'; id: string; x: number; y: number }
  | { t: 'picked'; ids: string[]; add: boolean }
  | { t: 'rects'; req: number; rects: Record<string, Measured> }
  | { t: 'drop'; files: File[]; url: string; path: string[]; offs: [number, number][] }
  | { t: 'pen'; parent: string; left: number; top: number; w: number; h: number; pts: PathPoint[]; closed: boolean }
  | { t: 'path'; id: string; left: number; top: number; w: number; h: number; pts: PathPoint[]; closed: boolean; abs: boolean }
  | { t: 'selrect'; r: Rect | null } | { t: 'busy'; on: boolean } | { t: 'pathing'; id: string | null }
  | { t: 'ptr'; x: number | null; y: number | null };

export const GAP = 120;
const MIN_H: Record<Breakpoint, number> = { base: 800, tablet: 1080, phone: 844 };
/** where each size sits on the canvas (its left edge, in canvas pixels at 100 %) */
export const X: Record<Breakpoint, number> = { base: 0, tablet: 1200 + GAP, phone: 1200 + GAP + 810 + GAP };
const TOTAL_W = 1200 + GAP + 810 + GAP + 390;
const RULER = 20;

export type { Guides };
/** what the editor asks the frames */
export interface FrameApi {
  send: (b: Breakpoint, m: object) => void;
  /** the boxes of some elements in a frame (its pixels): align, distribute */
  measure: (b: Breakpoint, ids: string[]) => Promise<Record<string, Measured>>;
}

interface Props {
  doc: SiteDoc; pageId: string; sel: string[]; scope: string[]; bp: Breakpoint; setBp: (b: Breakpoint) => void; tool: Tool;
  zoom: number; setZoom: React.Dispatch<React.SetStateAction<number>>; pan: { x: number; y: number }; setPan: React.Dispatch<React.SetStateAction<{ x: number; y: number }>>;
  onFrame: (bp: Breakpoint, m: FrameMsg) => void; editReq: { id: string; bp: Breakpoint; n: number } | null; hover: string | null;
  fitRef: React.MutableRefObject<() => void>; onBackground: () => void; children?: ReactNode;
  /** her store: the Jehre blocks show her real products and services (null: none linked, or not read yet) */
  data: StoreData | null;
  /** « Lire les effets »: the frames play the effects (else: their final state) */
  play?: boolean;
  /** the nodes shown in their « Survol » look (a component's « Survol » variant) */
  hold?: string[];
  /** the tab, question or slide each interactive block shows */
  show?: Record<string, number>;
  /** the rulers (Maj R) and their guides (kept in the site's document: doc.guides) */
  rulers: boolean; siteId: string;
  guides: Guides; onGuides: (g: Guides) => void;
  /** Alt is held: the distances show */
  alt: boolean;
  apiRef: React.MutableRefObject<FrameApi | null>;
  /** the selection's box in the frame being edited (the rulers show it) */
  selBox: Rect | null;
  /** texts marked on the page (a language: those not translated yet) */
  mark?: string[];
  /** drawn on the canvas, in its own pixels (the others' cursors and selections, the comments' pins) */
  overlay?: ReactNode;
  /** the pointer on the canvas, in its pixels (null: gone) */
  onPointer?: (p: { x: number; y: number } | null) => void;
  /** « Une taille »: only the size being edited, as big as the canvas allows (always so under 1024 px) */
  solo?: boolean;
}

/** The grey canvas: the three sizes side by side (Ordinateur 1200, Tablette 810, Téléphone 390), each in its own
 *  sandboxed iframe, panned and zoomed together; its rulers and guides; a rectangle drawn on it selects. */
export function Canvas({ doc, pageId, sel, scope, bp, setBp, tool, zoom, setZoom, pan, setPan, onFrame, editReq, hover, fitRef, onBackground, children, data, play = false, hold, show, rulers, guides, onGuides, alt, apiRef, selBox, mark, overlay, onPointer, solo = false }: Props) {
  const soloRef = useRef(solo); soloRef.current = solo;
  const area = useRef<HTMLDivElement>(null);
  const frames = useRef<Partial<Record<Breakpoint, HTMLIFrameElement | null>>>({});
  const ready = useRef<Set<Breakpoint>>(new Set());
  const editing = useRef<Breakpoint | null>(null);
  const [heights, setHeights] = useState<Record<Breakpoint, number>>({ base: MIN_H.base, tablet: MIN_H.tablet, phone: MIN_H.phone });
  const srcdoc = useMemo(() => Object.fromEntries(BREAKPOINTS.map((b) => [b.id, frameDoc(MIN_H[b.id])])) as Record<Breakpoint, string>, []);
  /* her store, live in the frames (the connector, and the booking script when a booking block is there). A new
     booking area, once that script runs, needs a fresh frame: its key changes. */
  const need = useMemo(() => scriptsFor(doc, pageId), [doc, pageId]);
  const fiche = useMemo(() => studioFiche(data?.fiche), [data]);
  const live = useMemo(() => (data?.slug && need.connect ? { slug: data.slug, fiche, connect: need.connect, booking: need.booking, connectSrc: CONNECT_SRC, bookingSrc: BOOKING_SRC } : null), [data, fiche, need]);
  /* her store changed after it was first read (a product saved from « Modifier le produit »): the connector of the
     frames read the old one, so they start again with the new one */
  const firstFiche = useRef<string | null>(null);
  const ficheRev = useMemo(() => {
    if (!fiche || !need.connect) return '';
    const sig = JSON.stringify(fiche);
    let h = 0; for (let i = 0; i < sig.length; i++) h = (h * 31 + sig.charCodeAt(i)) | 0;
    const k = String(h >>> 0);
    if (firstFiche.current === null) firstFiche.current = k;
    return k === firstFiche.current ? '' : `|${k}`;
  }, [fiche, need.connect]);
  const liveKey = useMemo(() => pageId + '|' + (need.booking ? `${data?.slug ?? ''}:${blocksOf(doc, pageId).filter((n) => ['booking', 'appointment', 'services', 'hours'].includes(n.block!.kind)).map((n) => n.id).join(',')}:${fiche ? 1 : 0}` : 'x') + ficheRev, [doc, need, data, fiche, pageId, ficheRev]);
  const holdKey = (hold ?? []).join(',');
  const showKey = JSON.stringify(show ?? {});
  const markKey = (mark ?? []).join(',');
  const page = useMemo(() => {
    const r = render(doc, { editor: true, data, pageId, fx: play ? 'play' : 'final', hold: holdKey ? holdKey.split(',') : [], show: JSON.parse(showKey) });
    // a text still to translate: a thin dashed line around it (the page in edition: its own blue)
    const marks = markKey ? `${markKey.split(',').map((id) => `[data-sid="${id}"]`).join(',')}{outline:1.5px dashed rgba(54,87,255,.6)!important;outline-offset:3px}` : '';
    return { ...r, css: r.css + marks, live, fx: play, fxJs: play ? FX_JS : '', pageId };
  }, [doc, data, live, pageId, play, holdKey, showKey, markKey]);
  useEffect(() => { ready.current.clear(); }, [liveKey]);

  /* the guides (in canvas pixels: x from the desktop's left edge, y from the top): the document's (doc.guides) */
  const keepGuides = (g: Guides) => onGuides(g);
  const guidesFor = useCallback((b: Breakpoint, g: Guides) => ({ x: g.x.map((x) => x - X[b]), y: g.y }), []);

  const send = (b: Breakpoint, m: object) => frames.current[b]?.contentWindow?.postMessage(m, '*');
  const latest = useRef({ page, sel, scope, bp, tool, onFrame, zoom, pan, hover, guides, alt, onPointer });
  latest.current = { page, sel, scope, bp, tool, onFrame, zoom, pan, hover, guides, alt, onPointer };
  /* `vb`: the lowest line of this frame still clear of the bottom bar (its pixels): a selection's size goes above
     the selection under it */
  const viewBottom = (b: Breakpoint) => { const f = frames.current[b]; if (!f) return null; const r = f.getBoundingClientRect(), k = r.width / (f.offsetWidth || 1); return k ? Math.round((window.innerHeight - 72 - r.top) / k) : null; };
  const selectMsg = (b: Breakpoint) => { const L = latest.current; return { t: 'select', ids: L.sel, scope: L.scope, active: L.bp === b, tool: L.tool, zoom: L.zoom, guides: guidesFor(b, L.guides), alt: L.alt, vb: viewBottom(b) }; };
  const sendAll = useCallback((b: Breakpoint) => {
    const L = latest.current;
    if (editing.current !== b) send(b, { t: 'render', ...L.page });
    send(b, selectMsg(b));
    send(b, { t: 'hover', id: L.hover });
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { ready.current.forEach((b) => { if (editing.current !== b) send(b, { t: 'render', ...page }); }); }, [page]);
  useEffect(() => { ready.current.forEach((b) => send(b, selectMsg(b))); }, [sel, scope, bp, tool, zoom, guides, alt, pan]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { ready.current.forEach((b) => send(b, { t: 'hover', id: hover })); }, [hover]);
  useEffect(() => { if (editReq) send(editReq.bp, { t: 'edit', id: editReq.id }); }, [editReq]);

  /* the editor's requests to the frames: a message, the boxes of some elements */
  const waiting = useRef(new Map<number, (r: Record<string, Measured>) => void>());
  const reqN = useRef(0);
  apiRef.current = {
    send,
    measure: (b, ids) => new Promise((resolve) => {
      const req = ++reqN.current;
      waiting.current.set(req, resolve);
      send(b, { t: 'measure', ids, req });
      window.setTimeout(() => { if (waiting.current.delete(req)) resolve({}); }, 1500);
    }),
  };

  /* zoom around a point of the screen (the pointer), the grey canvas follows */
  const zoomAt = useCallback((k: number, cx: number, cy: number) => {
    const { zoom: z, pan: p } = latest.current;
    const nz = Math.min(4, Math.max(0.05, z * k));
    setZoom(nz);
    setPan({ x: cx - (cx - p.x) * (nz / z), y: cy - (cy - p.y) * (nz / z) });
  }, [setZoom, setPan]);
  const wheel = useCallback((dx: number, dy: number, ctrl: boolean, cx: number, cy: number) => {
    stopTween('view');
    if (ctrl) zoomAt(Math.exp(-dy / 300), cx, cy);
    else setPan((p) => ({ x: p.x - dx, y: p.y - dy }));
  }, [zoomAt, setPan]);
  /* « Tout voir »: the frames between the floating panels (their width is read: --pl, --pr of the shell); asked by
     a key or the menu it moves there (200 ms, ease-out); the first time it is just there */
  const stopFit = useRef<() => void>(() => {});
  const fit = useCallback((animate = true) => {
    const el = area.current; const r = el?.getBoundingClientRect(); if (!el || !r) return;
    const cs = getComputedStyle(el);
    const L = parseFloat(cs.getPropertyValue('--pl')) || 0, R = parseFloat(cs.getPropertyValue('--pr')) || 0, T = parseFloat(cs.getPropertyValue('--pt')) || 0;
    const avail = r.width - L - R;
    /* under 1024 px (a tablet, a phone): the size being edited alone, as wide as the screen allows */
    const one = r.width < 1024 || soloRef.current ? BREAKPOINTS.find((x) => x.id === latest.current.bp) : undefined;
    const z1 = one ? Math.round(Math.max(0.05, Math.min(1, (avail - 24) / one.width)) * 1000) / 1000 : Math.round(Math.max(0.05, Math.min(1, (avail - 60) / TOTAL_W)) * 1000) / 1000;
    const p1 = one ? { x: L + (avail - one.width * z1) / 2 - X[one.id] * z1, y: T + 40 } : { x: L + (avail - TOTAL_W * z1) / 2, y: T + 56 };
    stopFit.current();
    if (!animate) { setZoom(z1); setPan(p1); return; }
    const { zoom: z0, pan: p0 } = latest.current;
    stopFit.current = tween(200, (t) => {
      const z = z0 * Math.pow(z1 / z0, t), k = z1 === z0 ? t : (z - z0) / (z1 - z0);
      setZoom(z); setPan({ x: p0.x + (p1.x - p0.x) * k, y: p0.y + (p1.y - p0.y) * k });
    }, () => { setZoom(z1); setPan(p1); }, 'view');
  }, [setZoom, setPan]);
  fitRef.current = () => fit(true);
  useEffect(() => { fit(false); }, [fit]);
  /* under 1024 px, another size chosen: the canvas goes to it */
  const firstBp = useRef(true);
  useEffect(() => {
    if (firstBp.current) { firstBp.current = false; return; }
    if ((area.current?.getBoundingClientRect().width ?? 1024) < 1024 || soloRef.current) fit(true);
  }, [bp, fit, solo]);
  /* the zoom's figure: shown while the zoom changes, gone 600 ms after it stops */
  const [zoomTip, setZoomTip] = useState(false);
  const firstZoom = useRef(true);
  useEffect(() => {
    if (firstZoom.current) { firstZoom.current = false; return; }
    setZoomTip(true);
    const t = window.setTimeout(() => setZoomTip(false), 600);
    return () => window.clearTimeout(t);
  }, [zoom]);

  /* the room between the floating panels (the rulers sit there) */
  const [room, setRoom] = useState({ l: 284, r: 308, t: 62, w: 1440, h: 900 });
  useEffect(() => {
    const el = area.current; if (!el) return;
    const read = () => { const cs = getComputedStyle(el), r = el.getBoundingClientRect(); setRoom({ l: parseFloat(cs.getPropertyValue('--pl')) || 0, r: parseFloat(cs.getPropertyValue('--pr')) || 0, t: parseFloat(cs.getPropertyValue('--pt')) || 0, w: r.width, h: r.height }); };
    read();
    const ro = new ResizeObserver(read); ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      const m = ev.data as FrameMsg & { jehreStudio?: number };
      if (!m || m.jehreStudio !== 1) return;
      const b = BREAKPOINTS.find((x) => frames.current[x.id]?.contentWindow === ev.source)?.id;
      if (!b) return;
      if (m.t === 'ready') { ready.current.add(b); sendAll(b); return; }
      if (m.t === 'size') { setHeights((h) => (h[b] === Math.max(MIN_H[b], m.h) ? h : { ...h, [b]: Math.max(MIN_H[b], m.h) })); return; }
      if (m.t === 'editing') editing.current = b;
      if (m.t === 'text') editing.current = null;
      if (m.t === 'ptr') { latest.current.onPointer?.(m.x === null || m.y === null ? null : { x: X[b] + m.x, y: m.y }); return; }
      if (m.t === 'rects') { const f = waiting.current.get(m.req); if (f) { waiting.current.delete(m.req); f(m.rects); } return; }
      if (m.t === 'selrect' && b !== latest.current.bp) return;
      if (m.t === 'wheel') {
        const fr = frames.current[b]!.getBoundingClientRect(), ar = area.current!.getBoundingClientRect();
        const z = latest.current.zoom;
        wheel(m.dx, m.dy, m.ctrl, fr.left - ar.left + m.x * z, fr.top - ar.top + m.y * z);
        return;
      }
      latest.current.onFrame(b, m);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [sendAll, wheel]);

  // the wheel on the grey canvas: pan; with Ctrl (or a pinch of the trackpad), zoom; Safari's own pinch too
  useEffect(() => {
    const el = area.current; if (!el) return;
    const on = (ev: WheelEvent) => { ev.preventDefault(); const r = el.getBoundingClientRect(); wheel(ev.deltaX, ev.deltaY, ev.ctrlKey || ev.metaKey, ev.clientX - r.left, ev.clientY - r.top); };
    let last = 1;
    const gs = (ev: Event) => { ev.preventDefault(); last = 1; };
    const gc = (ev: Event) => { ev.preventDefault(); const g = ev as unknown as { scale: number; clientX: number; clientY: number }; const r = el.getBoundingClientRect(); zoomAt(g.scale / last, g.clientX - r.left, g.clientY - r.top); last = g.scale; };
    el.addEventListener('wheel', on, { passive: false });
    el.addEventListener('gesturestart', gs as EventListener); el.addEventListener('gesturechange', gc as EventListener);
    return () => { el.removeEventListener('wheel', on); el.removeEventListener('gesturestart', gs as EventListener); el.removeEventListener('gesturechange', gc as EventListener); };
  }, [wheel, zoomAt]);

  // the hand: drag to move the canvas
  const grab = (ev: React.PointerEvent<HTMLDivElement>) => {
    stopTween('view');
    const x0 = ev.clientX, y0 = ev.clientY, p0 = latest.current.pan, el = ev.currentTarget;
    el.setPointerCapture(ev.pointerId); el.dataset.grabbing = '';
    const move = (m: PointerEvent) => setPan({ x: p0.x + m.clientX - x0, y: p0.y + m.clientY - y0 });
    const up = () => { delete el.dataset.grabbing; el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up);
  };

  /* a rectangle drawn on the grey canvas: the elements inside it (in the size it covers most); a click: nothing */
  const [marq, setMarq] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  /* a finger on the grey canvas: one moves the canvas, two pinch to zoom, a tap empties the selection */
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const touch = (ev: React.PointerEvent<HTMLDivElement>) => {
    stopTween('view');
    const el = area.current!, id = ev.pointerId, t = fingers.current;
    try { el.setPointerCapture(id); } catch { /* gone */ }
    t.set(id, { x: ev.clientX, y: ev.clientY });
    let moved = t.size > 1;
    const x0 = ev.clientX, y0 = ev.clientY;
    const move = (m: PointerEvent) => {
      if (m.pointerId !== id) return;
      const prev = t.get(id); if (!prev) return;
      if (!moved && Math.abs(m.clientX - x0) + Math.abs(m.clientY - y0) < 8) return;
      moved = true;
      const other = [...t.entries()].find(([k]) => k !== id)?.[1];
      if (other) {
        const d0 = Math.hypot(prev.x - other.x, prev.y - other.y), d1 = Math.hypot(m.clientX - other.x, m.clientY - other.y);
        const r = el.getBoundingClientRect();
        if (d0 > 0) zoomAt(d1 / d0, (m.clientX + other.x) / 2 - r.left, (m.clientY + other.y) / 2 - r.top);
      } else setPan((p) => ({ x: p.x + m.clientX - prev.x, y: p.y + m.clientY - prev.y }));
      t.set(id, { x: m.clientX, y: m.clientY });
    };
    const up = (m: PointerEvent) => {
      if (m.pointerId !== id) return;
      t.delete(id);
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      if (!moved && !t.size) onBackground();
    };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const background = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (ev.target !== ev.currentTarget) return;
    if (ev.pointerType === 'touch') { ev.preventDefault(); touch(ev); return; }
    if (tool === 'hand' || ev.button !== 0) return;
    if (tool !== 'select') { onBackground(); return; }
    ev.preventDefault();   // no text of the frames selected by the drag
    const ar = area.current!.getBoundingClientRect();
    const x0 = ev.clientX - ar.left, y0 = ev.clientY - ar.top, add = ev.shiftKey;
    let cur = { x0, y0, x1: x0, y1: y0 };
    const el = area.current!;
    el.setPointerCapture(ev.pointerId);
    const move = (m: PointerEvent) => { cur = { x0, y0, x1: m.clientX - ar.left, y1: m.clientY - ar.top }; if (Math.abs(cur.x1 - x0) + Math.abs(cur.y1 - y0) > 4) setMarq(cur); };
    const up = () => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up);
      setMarq(null);
      if (Math.abs(cur.x1 - x0) + Math.abs(cur.y1 - y0) <= 4) { onBackground(); return; }
      const { zoom: z, pan: p } = latest.current;
      const l = Math.min(cur.x0, cur.x1), r = Math.max(cur.x0, cur.x1), t = Math.min(cur.y0, cur.y1), btm = Math.max(cur.y0, cur.y1);
      let best: { b: Breakpoint; area: number } | null = null;
      for (const b of BREAKPOINTS) {
        const fl = p.x + X[b.id] * z, ft = p.y, fr = fl + b.width * z, fb = ft + heights[b.id] * z;
        const a = Math.max(0, Math.min(r, fr) - Math.max(l, fl)) * Math.max(0, Math.min(btm, fb) - Math.max(t, ft));
        if (a > 0 && (!best || a > best.area)) best = { b: b.id, area: a };
      }
      if (!best) { if (!add) onBackground(); return; }
      const fl = p.x + X[best.b] * z, ft = p.y;
      if (best.b !== latest.current.bp) setBp(best.b);
      send(best.b, { t: 'marquee', add, r: { l: (l - fl) / z, t: (t - ft) / z, r: (r - fl) / z, b: (btm - ft) / z } });
    };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up);
  };

  /* the rulers: figures of the size being edited (from its top left corner), its selection shown; drag a guide out
     of one, drag a guide back into it to remove it */
  const [gDrag, setGDrag] = useState<{ axis: 'x' | 'y'; i: number; v: number; out: boolean } | null>(null);
  const rTop = { left: room.l + 4, top: room.t + 4, width: Math.max(0, room.w - room.l - room.r - 8), height: RULER };
  const rLeft = { left: room.l + 4, top: room.t + 4 + RULER + 2, width: RULER, height: Math.max(0, room.h - room.t - RULER - 92) };
  const onRuler = (x: number, y: number) => (x >= rTop.left && x <= rTop.left + rTop.width && y >= rTop.top - 6 && y <= rTop.top + RULER + 6) || (x >= rLeft.left - 6 && x <= rLeft.left + RULER + 6 && y >= rLeft.top && y <= rLeft.top + rLeft.height);
  const dragGuide = (ev: React.PointerEvent<HTMLElement>, axis: 'x' | 'y', i: number) => {
    ev.preventDefault(); ev.stopPropagation();
    const ar = area.current!.getBoundingClientRect();
    // (captured, so the frames do not take the pointer; the window listens: the guide being dragged is not drawn
    // while it is over a ruler, so its element may go, and the events still come)
    ev.currentTarget.setPointerCapture(ev.pointerId);
    const world = (m: { clientX: number; clientY: number }) => { const { zoom: z, pan: p } = latest.current; return Math.round(axis === 'x' ? (m.clientX - ar.left - p.x) / z : (m.clientY - ar.top - p.y) / z); };
    const g0 = latest.current.guides;
    const list = [...g0[axis]];
    const idx = i < 0 ? list.length : i;
    setGDrag({ axis, i: idx, v: world(ev), out: false });
    const move = (m: PointerEvent) => setGDrag({ axis, i: idx, v: world(m), out: !onRuler(m.clientX - ar.left, m.clientY - ar.top) });
    const up = (m: PointerEvent) => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      setGDrag(null);
      const next = [...latest.current.guides[axis]];
      if (i >= 0) next.splice(i, 1);
      if (!onRuler(m.clientX - ar.left, m.clientY - ar.top)) next.push(world(m));
      keepGuides({ ...latest.current.guides, [axis]: next });
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const ox = pan.x + X[bp] * zoom, oy = pan.y;   // the edited size's top left corner on the screen
  const ticks = (len: number, origin: number, start: number) => {
    const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
    const step = steps.find((s) => s * zoom >= 64) ?? 5000;
    const out: { at: number; v: number; major: boolean }[] = [];
    const first = Math.floor((start - origin) / zoom / (step / 2)) * (step / 2);
    for (let v = first; (origin + v * zoom) - start <= len; v += step / 2) out.push({ at: origin + v * zoom - start, v, major: Math.round(v / step) * step === v });
    return out;
  };
  const shownGuides = (axis: 'x' | 'y'): { v: number; i: number }[] => {
    const list = guides[axis].map((v, i) => ({ v, i })).filter((g) => !(gDrag && gDrag.axis === axis && gDrag.i === g.i));
    if (gDrag && gDrag.axis === axis && gDrag.out) list.push({ v: gDrag.v, i: gDrag.i });
    return list;
  };

  return (
    <div className={e.canvas} ref={area} onPointerDown={background} data-tool={tool}
      onPointerMove={onPointer ? (ev) => { if (ev.target !== ev.currentTarget && (ev.target as HTMLElement).dataset?.world === undefined) return; const r = area.current!.getBoundingClientRect(); const { zoom: z, pan: p } = latest.current; onPointer({ x: Math.round((ev.clientX - r.left - p.x) / z), y: Math.round((ev.clientY - r.top - p.y) / z) }); } : undefined}
      onPointerLeave={onPointer ? () => onPointer(null) : undefined}
      onDragOver={(ev) => { if (ev.dataTransfer.types.includes('Files')) ev.preventDefault(); }} onDrop={(ev) => ev.preventDefault()}>
      <div className={e.world} data-world="" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, ['--z' as string]: zoom }} onPointerDown={background}>
        {BREAKPOINTS.map((b) => (
          <section key={b.id} className={e.board} style={{ left: X[b.id], width: b.width, ...(solo && bp !== b.id ? { visibility: 'hidden' as const } : {}) }} data-active={bp === b.id || undefined}>
            <button type="button" className={e.boardLabel} style={{ fontSize: 12 / zoom, top: -26 / zoom, height: 22 / zoom }} onClick={() => setBp(b.id)} aria-pressed={bp === b.id}>
              {b.label} <span>{b.width}</span>
            </button>
            <iframe key={liveKey} ref={(el) => { frames.current[b.id] = el; }} title={`${b.label}, ${b.width} px`} sandbox="allow-scripts" srcDoc={srcdoc[b.id]}
              className={e.frame} style={{ width: b.width, height: heights[b.id] }} data-bp={b.id} />
          </section>
        ))}
        {overlay}
      </div>
      {marq ? <div className={e.marquee} data-marquee="" style={{ left: Math.min(marq.x0, marq.x1), top: Math.min(marq.y0, marq.y1), width: Math.abs(marq.x1 - marq.x0), height: Math.abs(marq.y1 - marq.y0) }} /> : null}
      {rulers ? (
        <>
          {shownGuides('x').map((g) => (
            <div key={`x${g.i}`} className={e.guideX} data-guide-x={g.v} style={{ left: pan.x + g.v * zoom - 3 }} onPointerDown={(ev) => dragGuide(ev, 'x', g.i)} title="Glisser sur la règle pour retirer" />
          ))}
          {shownGuides('y').map((g) => (
            <div key={`y${g.i}`} className={e.guideY} data-guide-y={g.v} style={{ top: pan.y + g.v * zoom - 3 }} onPointerDown={(ev) => dragGuide(ev, 'y', g.i)} title="Glisser sur la règle pour retirer" />
          ))}
          {gDrag && gDrag.out ? <span className={e.guideTip} style={gDrag.axis === 'x' ? { left: pan.x + gDrag.v * zoom + 6, top: rTop.top + RULER + 8 } : { left: rLeft.left + RULER + 8, top: pan.y + gDrag.v * zoom + 6 }}>{gDrag.axis === 'x' ? gDrag.v - X[bp] : gDrag.v}</span> : null}
          <div className={e.ruler} role="presentation" aria-label="Règle horizontale" data-ruler="x" style={rTop} onPointerDown={(ev) => dragGuide(ev, 'y', -1)}>
            <svg width={rTop.width} height={RULER} aria-hidden="true">
              {selBox ? <rect x={ox + selBox.x * zoom - rTop.left} y={0} width={selBox.w * zoom} height={RULER} className={e.rulerSel} /> : null}
              {ticks(rTop.width, ox, rTop.left).map((t) => (
                <g key={t.v}><line x1={t.at} x2={t.at} y1={t.major ? 9 : 14} y2={RULER} />{t.major ? <text x={t.at + 3} y={10}>{t.v}</text> : null}</g>
              ))}
            </svg>
          </div>
          <div className={e.ruler} role="presentation" aria-label="Règle verticale" data-ruler="y" style={rLeft} onPointerDown={(ev) => dragGuide(ev, 'x', -1)}>
            <svg width={RULER} height={rLeft.height} aria-hidden="true">
              {selBox ? <rect x={0} y={oy + selBox.y * zoom - rLeft.top} width={RULER} height={selBox.h * zoom} className={e.rulerSel} /> : null}
              {ticks(rLeft.height, oy, rLeft.top).map((t) => (
                <g key={t.v}><line y1={t.at} y2={t.at} x1={t.major ? 9 : 14} x2={RULER} />{t.major ? <text transform={`translate(10 ${t.at + 3}) rotate(-90)`} textAnchor="end">{t.v}</text> : null}</g>
              ))}
            </svg>
          </div>
        </>
      ) : null}
      {tool === 'hand' ? <div className={e.grab} onPointerDown={grab} aria-hidden="true" /> : null}
      <span className={e.zoomTip} data-on={zoomTip || undefined} aria-hidden="true">{Math.round(zoom * 100)} %</span>
      {children}
    </div>
  );
}
