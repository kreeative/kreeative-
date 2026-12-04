'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BREAKPOINTS, type Breakpoint, type SiteDoc } from '@/lib/studio/doc';
import { BOOKING_SRC, blocksOf, CONNECT_SRC, scriptsFor, studioFiche, type StoreData } from '@/lib/studio/jehre';
import { FX_JS, render } from '@/lib/studio/render';
import { frameDoc } from '@/lib/studio/frame';
import type { Tool } from './Editor';
import e from './editor.module.css';

export type FrameMsg =
  | { t: 'ready' } | { t: 'size'; h: number }
  | { t: 'down'; id: string; deep: string; path: string[]; offs: [number, number][]; shift: boolean }
  | { t: 'dbl'; id: string; deep: string }
  | { t: 'editing'; id: string } | { t: 'text'; id: string; text: string }
  | { t: 'resize'; id: string; w: number; h: number; left: number | null; top: number | null; axis: string }
  | { t: 'move'; id: string; left: number; top: number }
  | { t: 'reorder'; id: string; index: number }
  | { t: 'reparent'; id: string; parent: string; index: number; left: number; top: number; free: boolean }
  | { t: 'draw'; parent: string; index: number; x: number; y: number; w: number; h: number; path: string[] }
  | { t: 'wheel'; dx: number; dy: number; ctrl: boolean; x: number; y: number }
  | { t: 'key'; key: string; code: string; ctrl: boolean; shift: boolean; alt: boolean };

const GAP = 120;
const MIN_H: Record<Breakpoint, number> = { base: 800, tablet: 1080, phone: 844 };
const X: Record<Breakpoint, number> = { base: 0, tablet: 1200 + GAP, phone: 1200 + GAP + 810 + GAP };
const TOTAL_W = 1200 + GAP + 810 + GAP + 390;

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
}

/** The grey canvas: the three sizes side by side (Ordinateur 1200, Tablette 810, Téléphone 390), each in its own
 *  sandboxed iframe, panned and zoomed together. */
export function Canvas({ doc, pageId, sel, scope, bp, setBp, tool, zoom, setZoom, pan, setPan, onFrame, editReq, hover, fitRef, onBackground, children, data, play = false, hold }: Props) {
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
  const liveKey = useMemo(() => pageId + '|' + (need.booking ? `${data?.slug ?? ''}:${blocksOf(doc, pageId).filter((n) => ['booking', 'appointment', 'services', 'hours'].includes(n.block!.kind)).map((n) => n.id).join(',')}:${fiche ? 1 : 0}` : 'x'), [doc, need, data, fiche, pageId]);
  const holdKey = (hold ?? []).join(',');
  const page = useMemo(() => ({ ...render(doc, { editor: true, data, pageId, fx: play ? 'play' : 'final', hold: holdKey ? holdKey.split(',') : [] }), live, fx: play, fxJs: play ? FX_JS : '' }), [doc, data, live, pageId, play, holdKey]);
  useEffect(() => { ready.current.clear(); }, [liveKey]);

  const send = (b: Breakpoint, m: object) => frames.current[b]?.contentWindow?.postMessage(m, '*');
  const latest = useRef({ page, sel, scope, bp, tool, onFrame, zoom, pan, hover });
  latest.current = { page, sel, scope, bp, tool, onFrame, zoom, pan, hover };
  const sendAll = useCallback((b: Breakpoint) => {
    const L = latest.current;
    if (editing.current !== b) send(b, { t: 'render', ...L.page });
    send(b, { t: 'select', ids: L.sel, scope: L.scope, active: L.bp === b, tool: L.tool, zoom: L.zoom });
    send(b, { t: 'hover', id: L.hover });
  }, []);

  useEffect(() => { ready.current.forEach((b) => { if (editing.current !== b) send(b, { t: 'render', ...page }); }); }, [page]);
  useEffect(() => { ready.current.forEach((b) => send(b, { t: 'select', ids: sel, scope, active: bp === b, tool, zoom })); }, [sel, scope, bp, tool, zoom]);
  useEffect(() => { ready.current.forEach((b) => send(b, { t: 'hover', id: hover })); }, [hover]);
  useEffect(() => { if (editReq) send(editReq.bp, { t: 'edit', id: editReq.id }); }, [editReq]);

  /* zoom around a point of the screen (the pointer), the grey canvas follows */
  const zoomAt = useCallback((k: number, cx: number, cy: number) => {
    const { zoom: z, pan: p } = latest.current;
    const nz = Math.min(4, Math.max(0.05, z * k));
    setZoom(nz);
    setPan({ x: cx - (cx - p.x) * (nz / z), y: cy - (cy - p.y) * (nz / z) });
  }, [setZoom, setPan]);
  const wheel = useCallback((dx: number, dy: number, ctrl: boolean, cx: number, cy: number) => {
    if (ctrl) zoomAt(Math.exp(-dy / 300), cx, cy);
    else setPan((p) => ({ x: p.x - dx, y: p.y - dy }));
  }, [zoomAt, setPan]);
  /* « Tout voir »: the frames between the floating panels (their width is read: --pl, --pr of the shell) */
  const fit = useCallback(() => {
    const el = area.current; const r = el?.getBoundingClientRect(); if (!el || !r) return;
    const cs = getComputedStyle(el);
    const L = parseFloat(cs.getPropertyValue('--pl')) || 0, R = parseFloat(cs.getPropertyValue('--pr')) || 0, T = parseFloat(cs.getPropertyValue('--pt')) || 0;
    const avail = r.width - L - R;
    const z = Math.max(0.05, Math.min(1, (avail - 60) / TOTAL_W));
    setZoom(Math.round(z * 1000) / 1000);
    setPan({ x: L + (avail - TOTAL_W * z) / 2, y: T + 56 });
  }, [setZoom, setPan]);
  fitRef.current = fit;
  useEffect(() => { fit(); }, [fit]);

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      const m = ev.data as FrameMsg & { jehreStudio?: number };
      if (!m || m.jehreStudio !== 1) return;
      const b = BREAKPOINTS.find((x) => frames.current[x.id]?.contentWindow === ev.source)?.id;
      if (!b) return;
      if (m.t === 'ready') { ready.current.add(b); sendAll(b); return; }
      if (m.t === 'size') { setHeights((h) => (h[b] === Math.max(MIN_H[b], m.h) ? h : { ...h, [b]: Math.max(MIN_H[b], m.h) })); return; }
      if (m.t === 'editing') { editing.current = b; return; }
      if (m.t === 'text') editing.current = null;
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

  // the wheel on the grey canvas: pan; with Ctrl (or a pinch), zoom
  useEffect(() => {
    const el = area.current; if (!el) return;
    const on = (ev: WheelEvent) => { ev.preventDefault(); const r = el.getBoundingClientRect(); wheel(ev.deltaX, ev.deltaY, ev.ctrlKey || ev.metaKey, ev.clientX - r.left, ev.clientY - r.top); };
    el.addEventListener('wheel', on, { passive: false });
    return () => el.removeEventListener('wheel', on);
  }, [wheel]);

  // the hand: drag to move the canvas
  const grab = (ev: React.PointerEvent<HTMLDivElement>) => {
    const x0 = ev.clientX, y0 = ev.clientY, p0 = latest.current.pan, el = ev.currentTarget;
    el.setPointerCapture(ev.pointerId); el.dataset.grabbing = '';
    const move = (m: PointerEvent) => setPan({ x: p0.x + m.clientX - x0, y: p0.y + m.clientY - y0 });
    const up = () => { delete el.dataset.grabbing; el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up);
  };

  return (
    <div className={e.canvas} ref={area} onPointerDown={(ev) => { if (ev.target === ev.currentTarget && tool !== 'hand') onBackground(); }} data-tool={tool}>
      <div className={e.world} style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }} onPointerDown={(ev) => { if (ev.target === ev.currentTarget && tool !== 'hand') onBackground(); }}>
        {BREAKPOINTS.map((b) => (
          <section key={b.id} className={e.board} style={{ left: X[b.id], width: b.width }} data-active={bp === b.id || undefined}>
            <button type="button" className={e.boardLabel} style={{ fontSize: 12 / zoom, top: -26 / zoom, height: 22 / zoom }} onClick={() => setBp(b.id)} aria-pressed={bp === b.id}>
              {b.label} <span>{b.width}</span>
            </button>
            <iframe key={liveKey} ref={(el) => { frames.current[b.id] = el; }} title={`${b.label}, ${b.width} px`} sandbox="allow-scripts" srcDoc={srcdoc[b.id]}
              className={e.frame} style={{ width: b.width, height: heights[b.id] }} data-bp={b.id} />
          </section>
        ))}
      </div>
      {tool === 'hand' ? <div className={e.grab} onPointerDown={grab} aria-hidden="true" /> : null}
      {children}
    </div>
  );
}
