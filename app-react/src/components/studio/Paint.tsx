'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { usePresence } from '@/lib/motion';
import { Icon } from '@/components/ui/Icon';
import { colorValue, tokenOf, tokenRef, TOKEN_RE } from '@/lib/studio/assets';
import { mediaOf } from '@/lib/studio/library';
import type { Fill, GradStop, SiteDoc } from '@/lib/studio/doc';
import { Num, Pick, Seg, Text, kit } from './Kit';
import p from './paint.module.css';

/* Jehre Studio — choosing a colour, the house way (never the browser's picker, never rows of swatches): a field of
   light and strength, a band of hues, a band of opacity, its code in HEX, RGB or HSL, the eyedropper where the browser
   has one, the site's colours (« Ressources ») and the colours chosen lately. A fill adds its gradients (stops dragged
   on a bar), its image (fit, tile, focal point) and its video. */

/* ---------------------------------------------------------------- colour arithmetic */
export interface HSVA { h: number; s: number; v: number; a: number }
const clamp = (n: number, a = 0, b = 1) => Math.min(b, Math.max(a, n));
export function parseHex(v: string | undefined): [number, number, number, number] | null {
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.exec(v ?? ''); if (!m) return null;
  let h = m[1]!; if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
}
export function toHsva(v: string | undefined): HSVA {
  const c = parseHex(v) ?? [229, 57, 53, 1];
  const [r, g, b] = [c[0] / 255, c[1] / 255, c[2] / 255];
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max, a: c[3] };
}
function rgbOf({ h, s, v }: HSVA): [number, number, number] {
  const f = (k: number) => { const x = (k + h / 60) % 6; return v - v * s * Math.max(0, Math.min(x, 4 - x, 1)); };
  return [f(5), f(3), f(1)].map((c) => Math.round(c * 255)) as [number, number, number];
}
const hex2 = (n: number) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, '0').toUpperCase();
export function toHex(c: HSVA): string {
  const [r, g, b] = rgbOf(c);
  return `#${hex2(r)}${hex2(g)}${hex2(b)}${c.a < 0.995 ? hex2(c.a * 255) : ''}`;
}
function hslOf(c: HSVA): [number, number, number] {
  const l = c.v * (1 - c.s / 2), s = l === 0 || l === 1 ? 0 : (c.v - l) / Math.min(l, 1 - l);
  return [Math.round(c.h), Math.round(s * 100), Math.round(l * 100)];
}
function fromHsl(h: number, s: number, l: number, a: number): HSVA {
  const S2 = s / 100, L = l / 100, v = L + S2 * Math.min(L, 1 - L);
  return { h: ((h % 360) + 360) % 360, s: v ? 2 * (1 - L / v) : 0, v, a };
}
const opaque = (v: string) => v.slice(0, 7);
/** the opacity of a colour, in % */
export const alphaOf = (v: string | undefined): number => Math.round((parseHex(v)?.[3] ?? 1) * 100);

/* the colours chosen lately (this computer), with their opacity */
const RECENT = 'jehre-studio-recent-colors';
function readRecent(): string[] { try { const v = JSON.parse(window.localStorage.getItem(RECENT) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && parseHex(x)).slice(0, 8) : []; } catch { return []; } }
export function remember(v: string): void {
  if (!parseHex(v)) return;
  try { window.localStorage.setItem(RECENT, JSON.stringify([v.toUpperCase(), ...readRecent().filter((x) => x.toUpperCase() !== v.toUpperCase())].slice(0, 8))); } catch { /* this visit only */ }
}

/* ---------------------------------------------------------------- a floating card next to its field */
/** the card's place beside the style panel (kept while it plays its way out), and its ways to close (only while
 *  it is open: Échap, a click elsewhere) */
/** the room kept between a card, its field, the panel and the window's edges */
const GAP = 8;
function usePop(open: boolean, anchor: React.RefObject<HTMLElement | null>, card: React.RefObject<HTMLDivElement | null>, onClose: () => void, mounted = open) {
  const [pos, setPos] = useState<{ left: number; top: number; transformOrigin: string } | null>(null);
  useLayoutEffect(() => {
    if (!mounted) { setPos(null); return; }
    if (!open) return;
    const place = () => {
      const a = anchor.current?.getBoundingClientRect(), c = card.current; if (!a || !c) return;
      const w = c.offsetWidth, h = c.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
      const side = anchor.current?.closest('aside')?.getBoundingClientRect();
      // beside the style panel at 8 px (never over it), its top level with the field; no room on that side: the
      // other side of the field; then moved just enough to stay 8 px inside the window
      let left = (side ? side.left : a.left) - w - GAP;
      if (left < GAP) left = (side ? side.right : a.right) + GAP;
      const L = Math.max(GAP, Math.min(left, vw - w - GAP)), T = Math.max(GAP, Math.min(a.top, vh - h - GAP));
      // it grows from the field that opened it
      setPos({ left: L, top: T, transformOrigin: `${a.left + a.width / 2 > L + w / 2 ? '100%' : '0'} ${Math.round(Math.min(h, Math.max(0, a.top + a.height / 2 - T)))}px` });
    };
    place();
    const ro = new ResizeObserver(place); if (card.current) ro.observe(card.current);
    return () => ro.disconnect();
  }, [open, mounted, anchor, card]);
  // closed (Échap, its X) while the focus was in it: the focus goes back to the field that opened it
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) {
      const f = document.activeElement;
      if (!f || f === document.body || card.current?.contains(f)) anchor.current?.focus({ preventScroll: true });
    }
    wasOpen.current = open;
  }, [open, anchor, card]);
  useEffect(() => {
    if (!open) return;
    const away = (ev: MouseEvent) => { const t = ev.target as Node; if (!card.current?.contains(t) && !anchor.current?.contains(t) && !(t as Element).closest?.('[role="listbox"]')) onClose(); };
    const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && !document.querySelector('[role="listbox"]')) { ev.stopPropagation(); onClose(); anchor.current?.focus(); } };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key, true); };
  }, [open, anchor, card, onClose]);
  return pos;
}
function Card({ title, children, cardRef, pos, onClose, closing }: { title: string; children: ReactNode; cardRef: React.RefObject<HTMLDivElement | null>; pos: { left: number; top: number; transformOrigin: string } | null; onClose: () => void; closing?: boolean }) {
  return createPortal(
    <div ref={cardRef} className={`${kit.root} ${p.card} jk-noflash`} role={closing ? undefined : 'dialog'} aria-label={title} style={{ left: pos?.left ?? -9999, top: pos?.top ?? 0, visibility: pos ? undefined : 'hidden', transformOrigin: pos?.transformOrigin, '--m-dir': '0px' } as React.CSSProperties}
      data-m="" data-m-pop={pos ? '' : undefined} data-closing={closing || undefined} aria-hidden={closing || undefined} inert={closing || undefined}>
      <div className={p.cardHead}><b>{title}</b><button type="button" className={kit.iconbtn} aria-label="Fermer" onClick={onClose}><Icon name="close" size={16} /></button></div>
      {children}
    </div>, document.body);
}

/* ---------------------------------------------------------------- the body: field, hue, opacity, code, eyedropper, site, recent */
type Fmt = 'hex' | 'rgb' | 'hsl';
/** a thumb, a stop, a colour point: placed on the inner course of its band (its own size taken off), so at 0 % and
 *  100 % it touches the band's edge and never passes it */
const THUMB = 16;
const along = (v: number, size = THUMB) => `calc(${v} * (100% - ${size}px))`;
function drag(el: HTMLElement, ev: React.PointerEvent, at: (x: number, y: number, first: boolean) => void, inset = 0) {
  ev.preventDefault();
  // a press outside the square (or past its edge while dragging) goes on, held at the edge
  const go = (m: { clientX: number; clientY: number }, first = false) => { const r = el.getBoundingClientRect(); at(clamp((m.clientX - r.left - inset) / Math.max(1, r.width - 2 * inset)), clamp((m.clientY - r.top - inset) / Math.max(1, r.height - 2 * inset)), first); };
  go(ev, true);
  el.setPointerCapture(ev.pointerId);
  const move = (m: PointerEvent) => go(m);
  const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
  el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}
export function ColorBody({ doc, label, value, onChange, tokens = true, onToken }: {
  doc?: SiteDoc; label: string; value: string; onChange: (hex: string, key?: string) => void; tokens?: boolean; onToken?: (ref: string) => void;
}) {
  const [c, setC] = useState<HSVA>(() => toHsva(value));
  const [fmt, setFmt] = useState<Fmt>('hex');
  const last = useRef(value);
  // a change from outside (another stop, an undo): follow it
  useEffect(() => { if (value !== last.current) { last.current = value; setC(toHsva(value)); } }, [value]);
  const key = useRef('');
  const put = (n: HSVA, first?: boolean) => { if (first || !key.current) key.current = `color-${label}-${Date.now()}`; setC(n); const hex = toHex(n); last.current = hex; onChange(hex, key.current); };
  const hex = toHex(c), [r, g, b] = rgbOf(c), [hh, ss, ll] = hslOf(c);
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => setRecent(readRecent()), []);
  const keep = () => { remember(toHex(c)); };
  const canDrop = typeof window !== 'undefined' && 'EyeDropper' in window;
  const pickScreen = async () => {
    try {
      const ED = (window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;
      const res = await new ED().open();
      const n = { ...toHsva(res.sRGBHex), a: c.a };
      put(n, true); remember(toHex(n));
    } catch { /* she closed it */ }
  };
  const site = tokens && doc ? doc.colors ?? [] : [];
  return (
    <div className={p.body} onPointerUp={keep}>
      <div className={p.sv} style={{ background: `hsl(${c.h} 100% 50%)` }} onPointerDown={(ev) => drag(ev.currentTarget, ev, (x, y, first) => put({ ...c, s: x, v: 1 - y }, first), THUMB / 2)}>
        <span className={p.svThumb} role="slider" tabIndex={0} aria-label={`${label} : clarté et intensité`} aria-valuetext={hex} aria-valuenow={Math.round(c.s * 100)} aria-valuemin={0} aria-valuemax={100}
          style={{ left: along(c.s), top: along(1 - c.v), background: opaque(hex) }}
          onKeyDown={(ev) => { const d: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }; const m = d[ev.key]; if (!m) return; ev.preventDefault(); const st = ev.shiftKey ? 0.1 : 0.01; put({ ...c, s: clamp(c.s + m[0] * st), v: clamp(c.v + m[1] * st) }); }} />
      </div>
      <div className={p.hue} onPointerDown={(ev) => drag(ev.currentTarget, ev, (x, _y, first) => put({ ...c, h: Math.min(359.9, x * 360) }, first), THUMB / 2)}>
        <span className={p.thumb} role="slider" tabIndex={0} aria-label={`${label} : teinte`} aria-valuenow={Math.round(c.h)} aria-valuemin={0} aria-valuemax={360} style={{ left: along(c.h / 360), background: `hsl(${c.h} 100% 50%)` }}
          onKeyDown={(ev) => { if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return; ev.preventDefault(); put({ ...c, h: (c.h + (ev.key === 'ArrowRight' ? 1 : -1) * (ev.shiftKey ? 10 : 1) + 360) % 360 }); }} />
      </div>
      <div className={p.alpha} style={{ '--c': opaque(hex) } as React.CSSProperties} onPointerDown={(ev) => drag(ev.currentTarget, ev, (x, _y, first) => put({ ...c, a: Math.round(x * 100) / 100 }, first), THUMB / 2)}>
        <span className={p.thumb} role="slider" tabIndex={0} aria-label={`${label} : opacité`} aria-valuenow={Math.round(c.a * 100)} aria-valuemin={0} aria-valuemax={100} style={{ left: along(c.a) }}
          onKeyDown={(ev) => { if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return; ev.preventDefault(); put({ ...c, a: clamp(Math.round((c.a + (ev.key === 'ArrowRight' ? 1 : -1) * (ev.shiftKey ? 0.1 : 0.01)) * 100) / 100) }); }} />
      </div>
      <div className={p.codeRow}>
        <div className={p.fmt}><Pick label={`${label} : format`} value={fmt} onChange={(v) => setFmt(v as Fmt)} options={[{ value: 'hex', label: 'HEX' }, { value: 'rgb', label: 'RGB' }, { value: 'hsl', label: 'HSL' }]} /></div>
        {fmt === 'hex' ? (
          <div className={p.hexIn}><Text label={`${label} : code`} value={opaque(hex).slice(1)} onChange={(v) => { const t = '#' + v.replace(/[^0-9a-fA-F]/g, '').slice(0, 6); if (/^#[0-9a-fA-F]{6}$/.test(t)) { put({ ...toHsva(t), a: c.a }, true); remember(toHex({ ...toHsva(t), a: c.a })); } }} /></div>
        ) : fmt === 'rgb' ? (
          <div className={p.triple}>
            <Num label="Rouge" value={r} min={0} max={255} onChange={(v) => put({ ...toHsva(`#${hex2(v ?? 0)}${hex2(g)}${hex2(b)}`), a: c.a }, true)} />
            <Num label="Vert" value={g} min={0} max={255} onChange={(v) => put({ ...toHsva(`#${hex2(r)}${hex2(v ?? 0)}${hex2(b)}`), a: c.a }, true)} />
            <Num label="Bleu" value={b} min={0} max={255} onChange={(v) => put({ ...toHsva(`#${hex2(r)}${hex2(g)}${hex2(v ?? 0)}`), a: c.a }, true)} />
          </div>
        ) : (
          <div className={p.triple}>
            <Num label="Teinte (degrés)" value={hh} min={0} max={360} onChange={(v) => put(fromHsl(v ?? 0, ss, ll, c.a), true)} />
            <Num label="Saturation (%)" value={ss} min={0} max={100} onChange={(v) => put(fromHsl(hh, v ?? 0, ll, c.a), true)} />
            <Num label="Luminosité (%)" value={ll} min={0} max={100} onChange={(v) => put(fromHsl(hh, ss, v ?? 0, c.a), true)} />
          </div>
        )}
        <div className={p.alphaIn}><Num label={`${label} : opacité en %`} unit="%" value={Math.round(c.a * 100)} min={0} max={100} onChange={(v) => put({ ...c, a: (v ?? 100) / 100 }, true)} /></div>
        {canDrop ? <button type="button" className={kit.iconbtn} aria-label="Pipette" title="Pipette : prendre une couleur à l’écran" onClick={() => void pickScreen()}><Icon name="eyedropper" size={16} /></button> : null}
      </div>
      {site.length && onToken ? (
        <div className={p.sec}>
          <span className={p.cap}>Couleurs du site</span>
          <div className={p.tokens} role="group" aria-label={`${label} : couleurs du site`}>
            {site.map((t) => <button key={t.id} type="button" className={p.tokenBtn} aria-label={`${label} : ${t.name}`} title={`${t.name} · ${t.value}`} onClick={() => onToken(tokenRef(t.id))}><i style={{ background: t.value }} /><span>{t.name}</span></button>)}
          </div>
        </div>
      ) : null}
      {recent.length ? (
        <div className={p.sec}>
          <span className={p.cap}>Récentes</span>
          <div className={p.recent} role="group" aria-label={`${label} : couleurs récentes`}>
            {recent.map((v) => <button key={v} type="button" aria-label={v} title={v} onClick={() => put(toHsva(v), true)}><i style={{ background: v }} /></button>)}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------- the colour field of a panel */
/** A colour: its swatch and code (or its token's name) in the panel; touched, the house card opens beside the panel. */
export function ColorPop({ doc, label, value, onChange, noneLabel = 'Aucune' }: { doc: SiteDoc; label: string; value: string | undefined; onChange: (v: string | undefined, key?: string) => void; noneLabel?: string }) {
  const [open, setOpen] = useState(false);
  const shownCard = usePresence(open);
  const btn = useRef<HTMLButtonElement>(null), card = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  const pos = usePop(open, btn, card, close, shownCard.mounted);
  const tok = tokenOf(doc, value);
  const shown = colorValue(doc, value);
  const name = tok ? tok.name : TOKEN_RE.test(value ?? '') ? 'Couleur supprimée' : shown ? opaque(shown).toUpperCase() : noneLabel;
  const a = shown ? alphaOf(shown) : 100;
  return (
    <>
      <div className={p.fieldRow}>
        <button ref={btn} type="button" className={p.field} aria-haspopup="dialog" aria-expanded={open} aria-label={`${label} : ${name}`} onClick={() => setOpen((v) => !v)}>
          <i className={p.sw} style={shown ? { '--c': shown } as React.CSSProperties : undefined} data-none={shown ? undefined : ''} />
          <b>{name}</b>{shown && a < 100 ? <span>{a} %</span> : null}
        </button>
        {tok ? <button type="button" className={kit.iconbtn} aria-label={`Détacher la couleur : ${label}`} title="Détacher la couleur" onClick={() => onChange(colorValue(doc, value))}><Icon name="link" size={14} /></button> : null}
        {value && !tok ? <button type="button" className={kit.iconbtn} aria-label={`Retirer : ${label}`} title={noneLabel} onClick={() => onChange(undefined)}><Icon name="minus" size={14} /></button> : null}
      </div>
      {shownCard.mounted ? (
        <Card title={label} cardRef={card} pos={pos} onClose={close} closing={shownCard.closing}>
          <ColorBody doc={doc} label={label} value={shown ?? '#111111'} onChange={(hex, key) => onChange(hex, key)} onToken={(ref) => { onChange(ref); close(); }} />
        </Card>
      ) : null}
    </>
  );
}

/* ---------------------------------------------------------------- a gradient: its stops on a bar */
export function gradientCss(f: Fill): string {
  const st = [...(f.stops ?? [])].sort((x, y) => x.p - y.p).map((s) => `${s.c} ${s.p}%`).join(',');
  return st ? `linear-gradient(90deg,${st})` : '#EEE';
}
const STOP_W = 16;
export function GradientBar({ stops, on, setOn, onChange }: { stops: GradStop[]; on: number; setOn: (i: number) => void; onChange: (s: GradStop[], key?: string) => void }) {
  const bar = useRef<HTMLDivElement>(null);
  const css = gradientCss({ kind: 'linear', stops });
  const colorAt = (pp: number): string => {
    const s = [...stops].sort((a, b) => a.p - b.p);
    const lo = [...s].reverse().find((x) => x.p <= pp) ?? s[0]!, hi = s.find((x) => x.p >= pp) ?? s[s.length - 1]!;
    if (lo === hi || hi.p === lo.p) return lo.c;
    const t = (pp - lo.p) / (hi.p - lo.p), A = parseHex(lo.c)!, B = parseHex(hi.c)!;
    return toHex({ ...toHsva(`#${[0, 1, 2].map((i) => hex2(A[i]! + (B[i]! - A[i]!) * t)).join('')}`), a: A[3] + (B[3] - A[3]) * t });
  };
  // the bar keeps half a stop at each end: a stop's place is read and drawn on the course between them
  const at = (x: number, r: DOMRect) => Math.round(clamp((x - r.left - STOP_W / 2) / Math.max(1, r.width - STOP_W)) * 100);
  const down = (ev: React.PointerEvent<HTMLDivElement>) => {
    const el = bar.current!, r = el.getBoundingClientRect();
    const t = ev.target as HTMLElement;
    let i = t.dataset.stop !== undefined ? Number(t.dataset.stop) : -1;
    let list = stops;
    const key = `stops-${Date.now()}`;
    if (i < 0) {
      // a new stop where the bar was pressed, in the colour there
      const pp = at(ev.clientX, r);
      list = [...stops, { c: colorAt(pp), p: pp }];
      i = list.length - 1;
      onChange(list, key);
    }
    setOn(i);
    ev.preventDefault();
    el.setPointerCapture(ev.pointerId);
    el.dataset.dragging = String(i);
    const move = (m: PointerEvent) => {
      const pp = at(m.clientX, r);
      const off = Math.abs(m.clientY - (r.top + r.height / 2)) > 40 && list.length > 2;   // dragged away: removed
      const next = off ? list.filter((_, j) => j !== i) : list.map((s, j) => (j === i ? { ...s, p: pp } : s));
      onChange(next, key);
      if (off) { setOn(0); el.removeEventListener('pointermove', move); delete el.dataset.dragging; }
    };
    const up = () => { delete el.dataset.dragging; el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  return (
    <div className={p.gbar} ref={bar} onPointerDown={down} role="group" aria-label="Arrêts du dégradé" style={{ '--g': css } as React.CSSProperties}>
      {stops.map((s, i) => (
        <span key={i} className={p.stop} data-stop={i} data-on={i === on || undefined} role="slider" tabIndex={0} aria-label={`Arrêt ${i + 1}`} aria-valuenow={s.p} aria-valuemin={0} aria-valuemax={100}
          style={{ left: along(s.p / 100, STOP_W), '--c': s.c } as React.CSSProperties}
          onKeyDown={(ev) => {
            if (ev.key === 'Delete' || ev.key === 'Backspace') { if (stops.length > 2) { ev.preventDefault(); onChange(stops.filter((_, j) => j !== i)); setOn(0); } return; }
            if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
            ev.preventDefault(); onChange(stops.map((x, j) => (j === i ? { ...x, p: clamp(x.p + (ev.key === 'ArrowRight' ? 1 : -1) * (ev.shiftKey ? 10 : 1), 0, 100) } : x)));
          }} onFocus={() => setOn(i)} />
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- a fill: plain, gradient, image, video */
export const FILL_KIND: Record<Fill['kind'], string> = { solid: 'Uni', linear: 'Linéaire', radial: 'Radial', image: 'Image', video: 'Vidéo' };
export function fillLabel(doc: SiteDoc, f: Fill): string {
  if (f.kind === 'solid') { const t = tokenOf(doc, f.color); const v = colorValue(doc, f.color); return t ? t.name : v ? `${opaque(v).toUpperCase()}${alphaOf(v) < 100 ? ` · ${alphaOf(v)} %` : ''}` : 'Aucune'; }
  if (f.kind === 'linear') return `Dégradé linéaire · ${Math.round(f.angle ?? 180)}°`;
  if (f.kind === 'radial') return 'Dégradé radial';
  return f.src ? `${FILL_KIND[f.kind]} · ${decodeURIComponent((f.src.split('/').pop() ?? '').slice(0, 24))}` : FILL_KIND[f.kind];
}
export function fillPreview(doc: SiteDoc, f: Fill): React.CSSProperties {
  if (f.kind === 'solid') { const v = colorValue(doc, f.color); return v ? { '--c': v } as React.CSSProperties : {}; }
  if (f.kind === 'linear' || f.kind === 'radial') return { background: gradientCss({ ...f, stops: (f.stops ?? []).map((s) => ({ ...s, c: colorValue(doc, s.c) ?? '#000000' })) }) };
  if (f.kind === 'image' && f.src) return { background: `#EEE url("${f.src.replace(/"/g, '%22')}") center/cover` };
  return { background: '#111' };
}
const STOPS: GradStop[] = [{ c: '#111111', p: 0 }, { c: '#F5F5F3', p: 100 }];
export function FillPop({ doc, fill, onChange, onClose, anchor, upload, closing }: {
  doc: SiteDoc; fill: Fill; onChange: (f: Fill, key?: string) => void; onClose: () => void; anchor: React.RefObject<HTMLElement | null>;
  upload: (f: File, kind: 'image' | 'video') => Promise<string | null>;
  /** playing its way out */
  closing?: boolean;
}) {
  const card = useRef<HTMLDivElement>(null);
  const pos = usePop(!closing, anchor, card, onClose, true);
  const [on, setOn] = useState(0);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<Fill>, key?: string) => onChange({ ...fill, ...patch }, key);
  const kind = (k: Fill['kind']) => {
    if (k === fill.kind) return;
    const base = fill.kind === 'solid' ? colorValue(doc, fill.color) ?? '#111111' : fill.stops?.[0]?.c ?? '#111111';
    if (k === 'solid') onChange({ kind: 'solid', color: base, off: fill.off });
    else if (k === 'linear' || k === 'radial') onChange({ kind: k, stops: fill.stops?.length ? fill.stops : [{ c: base, p: 0 }, { c: STOPS[1]!.c, p: 100 }], angle: fill.angle ?? 180, off: fill.off });
    else onChange({ kind: k, src: fill.kind === k ? fill.src : '', fit: 'fill', off: fill.off });
  };
  const send = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    const url = await upload(f, fill.kind === 'video' ? 'video' : 'image');
    setBusy(false);
    if (url) set({ src: url });
  };
  const images = mediaOf(doc).filter((m) => m.kind === (fill.kind === 'video' ? 'video' : 'image')).slice(0, 12);
  const stops = fill.stops?.length ? fill.stops : STOPS;
  return (
    <Card title="Remplissage" cardRef={card} pos={pos} onClose={onClose} closing={closing}>
      <div className={p.kinds}><Seg label="Type de remplissage" value={fill.kind} onChange={kind} options={(['solid', 'linear', 'radial', 'image', 'video'] as const).map((k) => ({ value: k, label: FILL_KIND[k] }))} /></div>
      {fill.kind === 'solid' ? <ColorBody doc={doc} label="Couleur du remplissage" value={colorValue(doc, fill.color) ?? '#D9D9D9'} onChange={(hex, key) => set({ color: hex }, key)} onToken={(ref) => set({ color: ref })} /> : null}
      {fill.kind === 'linear' || fill.kind === 'radial' ? (
        <>
          <GradientBar stops={stops} on={Math.min(on, stops.length - 1)} setOn={setOn} onChange={(s, key) => set({ stops: s }, key)} />
          <div className={p.gRow}>
            {fill.kind === 'linear' ? <Num label="Angle du dégradé" pre="∠" unit="°" min={0} max={360} value={fill.angle ?? 180} onChange={(v, key) => set({ angle: v ?? 180 }, key)} /> : (
              <div className={kit.cols}><Num label="Centre X" pre="X" unit="%" min={0} max={100} value={fill.fx ?? 50} onChange={(v, key) => set({ fx: v }, key)} /><Num label="Centre Y" pre="Y" unit="%" min={0} max={100} value={fill.fy ?? 50} onChange={(v, key) => set({ fy: v }, key)} /></div>
            )}
            <span className={kit.hint}>Cliquez la barre pour ajouter. Glissez dehors pour retirer.</span>
          </div>
          <ColorBody doc={doc} label={`Arrêt ${Math.min(on, stops.length - 1) + 1}`} value={colorValue(doc, stops[Math.min(on, stops.length - 1)]!.c) ?? '#111111'} tokens={false}
            onChange={(hex, key) => set({ stops: stops.map((s, j) => (j === Math.min(on, stops.length - 1) ? { ...s, c: hex } : s)) }, key)} />
        </>
      ) : null}
      {fill.kind === 'image' || fill.kind === 'video' ? (
        <div className={p.media}>
          {fill.kind === 'image' ? (
            <div className={p.focal} style={fill.src ? { backgroundImage: `url("${fill.src.replace(/"/g, '%22')}")` } : undefined} role="group" aria-label="Point focal"
              onPointerDown={(ev) => { if (!fill.src) return; const key = `focal-${Date.now()}`; drag(ev.currentTarget, ev, (x, y) => set({ fx: Math.round(x * 100), fy: Math.round(y * 100) }, key), THUMB / 2); }}>
              {fill.src ? <span className={p.focalDot} style={{ left: along((fill.fx ?? 50) / 100), top: along((fill.fy ?? 50) / 100) }} aria-label={`Point focal : ${fill.fx ?? 50} %, ${fill.fy ?? 50} %`} /> : <span className={kit.hint}>Aucune image.</span>}
            </div>
          ) : null}
          <button type="button" className={`${kit.btn} ${kit.btnBlock}`} disabled={busy} onClick={() => file.current?.click()}><Icon name="upload" size={14} />{busy ? 'Envoi…' : fill.kind === 'video' ? 'Envoyer une vidéo' : 'Envoyer une image'}</button>
          <input ref={file} type="file" hidden accept={fill.kind === 'video' ? 'video/mp4,video/webm' : 'image/jpeg,image/png,image/webp'} aria-label="Choisir un fichier" onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; void send(f); }} />
          <Text label={fill.kind === 'video' ? 'Adresse de la vidéo du remplissage' : 'Adresse de l’image du remplissage'} placeholder="https://…" value={fill.src ?? ''} onChange={(v) => set({ src: v.trim() })} />
          {fill.kind === 'image' ? <Seg label="Ajustement du remplissage" value={fill.fit ?? 'fill'} onChange={(v) => set({ fit: v })} options={[{ value: 'fill', label: 'Remplir' }, { value: 'fit', label: 'Ajuster' }, { value: 'tile', label: 'Mosaïque' }]} /> : null}
          {images.length ? (
            <div className={p.sec}>
              <span className={p.cap}>Médias du site</span>
              <div className={p.thumbs}>
                {images.map((m) => <button key={m.url} type="button" aria-label={`Utiliser ${m.name}`} title={m.name} aria-pressed={fill.src === m.url} onClick={() => set({ src: m.url })}>{m.kind === 'image' ? <img src={m.url} alt="" /> : <Icon name="video" size={16} />}</button>)}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
