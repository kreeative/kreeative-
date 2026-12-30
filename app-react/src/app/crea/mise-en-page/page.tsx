'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent, type WheelEvent as RWheelEvent } from 'react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Select, TextArea } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { NumberField } from '@/components/ui/NumberField';
import { ColorField } from '@/components/ui/ColorField';
import { Icon, type IconName } from '@/components/ui/Icon';
import { useCrea } from '@/components/crea/CreaContext';
import { placed, QuoteDoc, totalsOf, type DocQuote } from '@/components/crea/QuoteDoc';
import { toJpeg } from '@/components/crea/image';
import {
  A4, BLOCK_NAMES, cleanLayout, DATA_KINDS, defaultLayout, defaultTemplateLayout, getQuote, inDays, newBlockId, QUOTE_FONTS,
  saveDefaultTemplate, saveQuote, uploadMedia, type Block, type BlockKind, type Layout, type Quote,
} from '@/lib/crea';
import styles from './editor.module.css';

/* « Mise en page »: her quote's A4 page, drawn as she wants. Every block (her logo, the title, the table of services,
   the totals, the signature…) is moved with a finger or the mouse and resized by its corner; she adds her own texts,
   pictures and shapes, chooses her colours and her font. Kept as « Mon modèle » (every new quote starts from it), or
   for one quote only (?devis=<id>). The blue is only the selection on the page; the rest is black and white. */

const SAMPLE: DocQuote = {
  number: 12, title: 'Identité visuelle', currency: 'XOF', discount: 0, deposit_percent: 50, delay: '2 semaines', revisions: 2,
  terms: 'Acompte de 50 % à la signature. Le solde à la livraison des fichiers.', valid_until: inDays(30),
  lines: [
    { label: 'Création du logo', detail: '3 propositions, fichiers sources', qty: 1, price: 150000 },
    { label: 'Charte graphique', detail: 'Couleurs, typographies, règles d’usage', qty: 1, price: 80000 },
    { label: 'Cartes de visite', detail: 'Recto verso', qty: 2, price: 15000 },
  ],
  client: { name: 'Awa Koné', company: 'Maison Awa', email: 'awa@exemple.com', whatsapp: '+225 07 07 12 34 56' },
  subtotal: 0, total: 0, deposit: 0,
};
Object.assign(SAMPLE, totalsOf(SAMPLE.lines, 0, 50));
const SNAP = 4;
const snap = (n: number) => Math.round(n / SNAP) * SNAP;
/** how close (on screen) an edge must come to a guide to stick to it */
const STICK = 6;
const MARGIN = 56;
type Dir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
const DIRS: Dir[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const CURSOR: Record<Dir, string> = { n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize' };
const ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 2];
type Guide = { axis: 'x' | 'y'; at: number };
/** the edges a block may stick to: first the page's own (sides, centre, margins), then every other block's edges and
 *  centre. The page's win when both are near. */
function targets(blocks: { id: string; x: number; top: number; w: number; height: number }[], skip: string, pageH: number) {
  const xs: number[] = [], ys: number[] = [];
  for (const o of blocks) if (o.id !== skip) { xs.push(o.x, o.x + o.w / 2, o.x + o.w); ys.push(o.top, o.top + o.height / 2, o.top + o.height); }
  return { xs: [[0, MARGIN, A4.w / 2, A4.w - MARGIN, A4.w], xs], ys: [[0, MARGIN, pageH / 2, pageH - MARGIN], ys] };
}
/** the nearest guide to any of these edges, within `tol`: how far to move, and where the guide is */
function stick(edges: number[], groups: number[][], tol: number): { d: number; at: number } | null {
  for (const lines of groups) {
    let best: { d: number; at: number } | null = null;
    for (const e of edges) for (const l of lines) { const d = l - e; if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: l }; }
    if (best) return best;
  }
  return null;
}

const ADD: { kind: BlockKind; icon: IconName; label: string }[] = [
  { kind: 'text', icon: 'text', label: 'Texte' },
  { kind: 'image', icon: 'image', label: 'Image' },
  { kind: 'shape', icon: 'square', label: 'Forme' },
];

export default function LayoutEditor() {
  const { profile } = useCrea();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [locked, setLocked] = useState(false);
  const [layout, setLayout] = useState<Layout | null>(null);
  const [past, setPast] = useState<Layout[]>([]);
  const [future, setFuture] = useState<Layout[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [busy, setBusy] = useState<'' | 'model' | 'image'>('');
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(null);
  // saved by itself a moment after each change (like Canva): « Enregistré », « Enregistrement… », or what failed
  const [saved, setSaved] = useState<'saved' | 'saving' | 'dirty' | 'error'>('saved');
  const [guides, setGuides] = useState<Guide[]>([]);
  const [live, setLive] = useState<{ w: number; h: number } | null>(null);
  const imgInput = useRef<HTMLInputElement>(null);
  // a short word goes by itself after a few seconds
  useEffect(() => { if (!msg || msg.tone === 'error') return; const t = window.setTimeout(() => setMsg(null), 4500); return () => window.clearTimeout(t); }, [msg]);
  const quoteRef = useRef<Quote | null>(null);
  quoteRef.current = quote;

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('devis');
    void (async () => {
      if (id) {
        const q = await getQuote(id);
        if (!q) { setMsg({ tone: 'error', text: 'Ce devis est introuvable.' }); setLayout(defaultLayout()); return; }
        setQuote(q); setLocked(['signe', 'acompte', 'solde'].includes(q.status));
        setLayout(cleanLayout(q.layout));
      } else setLayout(await defaultTemplateLayout());
    })();
  }, []);

  /** every change goes through here: kept for « Annuler » (the layout of now is read from a ref: no side effect
   *  inside a state updater) */
  const cur = useRef<Layout | null>(null);
  cur.current = layout;
  const change = useCallback((next: Layout | ((l: Layout) => Layout), keep = true) => {
    const now = cur.current; if (!now) return;
    const n = typeof next === 'function' ? next(now) : next;
    if (keep) { setPast((p) => [...p.slice(-80), now]); setFuture([]); }
    cur.current = n; setLayout(n); setSaved('dirty');
  }, []);
  const setBlock = useCallback((id: string, patch: Partial<Block>, keep = true) => change((l) => ({ ...l, blocks: l.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)) }), keep), [change]);
  const undo = () => { const now = cur.current; if (!past.length || !now) return; const prev = past[past.length - 1]!; setFuture((f) => [now, ...f]); cur.current = prev; setLayout(prev); setPast((p) => p.slice(0, -1)); setSaved('dirty'); if (sel && !prev.blocks.some((b) => b.id === sel)) setSel(null); };
  const redo = () => { const now = cur.current; if (!future.length || !now) return; const nx = future[0]!; setPast((p) => [...p, now]); cur.current = nx; setLayout(nx); setFuture((f) => f.slice(1)); setSaved('dirty'); if (sel && !nx.blocks.some((b) => b.id === sel)) setSel(null); };
  // a text typed in the panel: one step of « Annuler » for the whole word, not one per letter
  const typing = useRef(false);

  /* ------------------------------------------------ saved by itself */
  const writeNow = useCallback(async () => {
    const l = cur.current, q = quoteRef.current; if (!l || locked) return true;
    setSaved('saving');
    const ok = q
      ? (await saveQuote({ client_id: q.client_id, client: q.client, title: q.title, lines: q.lines, discount: q.discount, currency: q.currency, deposit_percent: q.deposit_percent, delay: q.delay, revisions: q.revisions, terms: q.terms, valid_until: q.valid_until, layout: l }, q.id)).ok
      : await saveDefaultTemplate(l);
    // changed again while it was being written: the next round writes it
    setSaved(cur.current !== l ? 'dirty' : ok ? 'saved' : 'error');
    return ok;
  }, [locked]);
  const dragging = useRef(false);
  useEffect(() => {
    if (saved !== 'dirty' || locked) return;
    const t = window.setTimeout(() => { if (!dragging.current) void writeNow(); else setSaved('dirty'); }, 800);
    return () => window.clearTimeout(t);
  }, [saved, layout, locked, writeNow]);
  useEffect(() => {
    if (saved === 'saved') return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [saved]);
  // leaving the page (another tab of her space): what is not written yet is written
  const pending = useRef(false);
  pending.current = saved === 'dirty' || saved === 'error';
  useEffect(() => () => { if (pending.current) void writeNow(); }, [writeNow]);

  /* ------------------------------------------------ zoom: fitted to the space, or her own (Ctrl + molette, Ctrl + / −) */
  const stage = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(0.7);
  const [zoom, setZoom] = useState<number | null>(null);
  const scale = zoom ?? fit;
  useEffect(() => {
    const el = stage.current; if (!el) return;
    const ro = new ResizeObserver(() => setFit(Math.max(0.2, Math.min(1, (el.clientWidth - 32) / A4.w))));
    ro.observe(el); return () => ro.disconnect();
  }, [layout === null]);   // eslint-disable-line react-hooks/exhaustive-deps
  const zoomBy = (dir: 1 | -1) => setZoom(() => {
    const s = scale;
    const n = dir > 0 ? ZOOMS.find((z) => z > s + 0.001) ?? ZOOMS[ZOOMS.length - 1]! : [...ZOOMS].reverse().find((z) => z < s - 0.001) ?? ZOOMS[0]!;
    return n;
  });
  function wheel(e: RWheelEvent<HTMLDivElement>) {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setZoom(Math.max(0.2, Math.min(2.5, scale * Math.exp(-e.deltaY * 0.0025))));
  }
  useEffect(() => {
    const el = stage.current; if (!el) return;
    const stop = (e: WheelEvent) => { if (e.ctrlKey || e.metaKey) e.preventDefault(); };
    el.addEventListener('wheel', stop, { passive: false });
    return () => el.removeEventListener('wheel', stop);
  }, [layout === null]);   // eslint-disable-line react-hooks/exhaustive-deps

  /* ------------------------------------------------ moving and resizing, in the page's own pixels */
  const drag = useRef<{ id: string; dir: Dir | null; x0: number; y0: number; b: Block; top: number; moved: boolean; lx: number; ly: number; shift: boolean } | null>(null);
  const raf = useRef(0);
  function down(e: RPointerEvent<HTMLDivElement>) {
    if (!layout || e.button > 0) return;
    const t = e.target as HTMLElement;
    if (t.closest('[data-zoom]')) return;
    const handle = t.closest<HTMLElement>('[data-handle]');
    const el = t.closest<HTMLElement>('[data-id]');
    if (!el) { setSel(null); return; }
    if (locked) return;
    const b = layout.blocks.find((x) => x.id === el.dataset.id); if (!b) return;
    const pl = placed(layout, (quote ?? SAMPLE).lines.length).blocks.find((x) => x.id === b.id);
    // a finger: the first touch picks the block (the page still scrolls under the others), the next moves it
    if (e.pointerType === 'touch' && sel !== b.id) { setSel(b.id); return; }
    setSel(b.id);
    drag.current = { id: b.id, dir: (handle?.dataset.handle as Dir | undefined) ?? null, x0: e.clientX, y0: e.clientY, b, top: pl?.top ?? b.y, moved: false, lx: e.clientX, ly: e.clientY, shift: e.shiftKey };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    e.preventDefault();
  }
  function frame() {
    raf.current = 0;
    const d = drag.current, l = cur.current; if (!d || !l) return;
    let dx = (d.lx - d.x0) / scale, dy = (d.ly - d.y0) / scale;
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 3 / scale) return;
    if (!d.moved) { setPast((p) => [...p.slice(-80), l]); setFuture([]); d.moved = true; dragging.current = true; }
    const all = placed(l, (quoteRef.current ?? SAMPLE).lines.length);
    const { xs, ys } = targets(all.blocks, d.id, all.height);
    const tol = STICK / scale, push = d.top - d.b.y;   // a block under the table is drawn lower than its y
    const g: Guide[] = [];
    if (!d.dir) {
      // Maj : only along one axis
      if (d.shift) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      let x = d.b.x + dx, y = d.b.y + dy;
      const sx = d.shift && dx === 0 ? null : stick([x, x + d.b.w / 2, x + d.b.w], xs, tol);
      const sy = d.shift && dy === 0 ? null : stick([y + push, y + push + d.b.h / 2, y + push + d.b.h], ys, tol);
      if (sx) { x += sx.d; g.push({ axis: 'x', at: sx.at }); } else x = snap(x);
      if (sy) { y += sy.d; g.push({ axis: 'y', at: sy.at }); } else y = snap(y);
      setBlock(d.id, { x: Math.round(Math.max(-d.b.w + 24, Math.min(A4.w - 24, x))), y: Math.round(Math.max(0, y)) }, false);
      setLive(null);
    } else {
      const dir = d.dir, min = { w: 24, h: 12 };
      let { x, y, w, h } = d.b;
      if (dir.includes('e')) w += dx;
      if (dir.includes('w')) { x += dx; w -= dx; }
      if (dir.includes('s')) h += dy;
      if (dir.includes('n')) { y += dy; h -= dy; }
      // a picture or her logo keeps its shape by its corners; anything else with Maj
      const keepRatio = dir.length === 2 && (d.shift || d.b.kind === 'image' || d.b.kind === 'logo');
      if (keepRatio) {
        const r = d.b.w / d.b.h;
        h = w / r;
        if (dir.includes('n')) y = d.b.y + d.b.h - h;
      } else {
        // the edge being pulled sticks to the guides
        if (dir.includes('e')) { const s2 = stick([x + w], xs, tol); if (s2) { w += s2.d; g.push({ axis: 'x', at: s2.at }); } else w = snap(x + w) - x; }
        if (dir.includes('w')) { const s2 = stick([x], xs, tol); if (s2) { x += s2.d; w -= s2.d; g.push({ axis: 'x', at: s2.at }); } else { const nx = snap(x); w += x - nx; x = nx; } }
        if (dir.includes('s')) { const s2 = stick([y + push + h], ys, tol); if (s2) { h += s2.d; g.push({ axis: 'y', at: s2.at }); } else h = snap(y + h) - y; }
        if (dir.includes('n')) { const s2 = stick([y + push], ys, tol); if (s2) { y += s2.d; h -= s2.d; g.push({ axis: 'y', at: s2.at }); } else { const ny = snap(y); h += y - ny; y = ny; } }
      }
      if (w < min.w) { if (dir.includes('w')) x = d.b.x + d.b.w - min.w; w = min.w; }
      if (h < min.h) { if (dir.includes('n')) y = d.b.y + d.b.h - min.h; h = min.h; }
      w = Math.min(A4.w, w);
      const patch = { x: Math.round(x), y: Math.round(Math.max(0, y)), w: Math.round(w), h: Math.round(h) };
      setBlock(d.id, patch, false);
      setLive({ w: patch.w, h: patch.h });
    }
    setGuides(g);
  }
  function move(e: RPointerEvent<HTMLDivElement>) {
    const d = drag.current; if (!d) return;
    d.lx = e.clientX; d.ly = e.clientY; d.shift = e.shiftKey;
    if (!raf.current) raf.current = requestAnimationFrame(frame);
  }
  function up() {
    if (raf.current) { cancelAnimationFrame(raf.current); frame(); }
    const moved = drag.current?.moved;
    drag.current = null; dragging.current = false; setGuides([]); setLive(null);
    if (moved) setSaved('dirty');
  }
  // a double click on a text: its words, ready to be written in the panel
  function dbl(e: React.MouseEvent<HTMLDivElement>) {
    // the stage holds the pointer while a block is picked: the block is the one under it
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-id]'); if (!el || locked) return;
    const b = layout?.blocks.find((x) => x.id === el.dataset.id); if (!b) return;
    setSel(b.id);
    if (b.kind === 'image') { imgInput.current?.click(); return; }
    window.setTimeout(() => { const f = document.getElementById('crea-block-text') as HTMLTextAreaElement | HTMLSelectElement | null; f?.focus(); if (f instanceof HTMLTextAreaElement) f.select(); }, 30);
  }

  /* ------------------------------------------------ copy, paste, duplicate */
  const clip = useRef<Block | null>(null);
  function duplicate(id: string, from?: Block) {
    const src = from ?? cur.current?.blocks.find((x) => x.id === id); if (!src) return;
    if (DATA_KINDS.includes(src.kind)) { setMsg({ tone: 'info', text: `${BLOCK_NAMES[src.kind]} n’existe qu’une fois sur la page.` }); return; }
    const n: Block = { ...src, id: newBlockId(), x: Math.min(A4.w - 24, src.x + 16), y: src.y + 16 };
    change((l) => ({ ...l, blocks: [...l.blocks, n] }));
    setSel(n.id);
  }

  // the keyboard: arrows move it (Maj : 10 px), Suppr removes it, Ctrl Z undoes, Ctrl D duplicates, Ctrl C / V
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable], [role="listbox"]')) return;
      const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
      if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && k === 'y') { e.preventDefault(); redo(); return; }
      if (mod && (k === '=' || k === '+')) { e.preventDefault(); zoomBy(1); return; }
      if (mod && k === '-') { e.preventDefault(); zoomBy(-1); return; }
      if (mod && k === '0') { e.preventDefault(); setZoom(null); return; }
      if (mod && k === 's') { e.preventDefault(); void writeNow(); return; }
      if (mod && k === 'v' && clip.current && !locked) { e.preventDefault(); duplicate('', clip.current); return; }
      if (!sel || !layout || locked) return;
      const b = layout.blocks.find((x) => x.id === sel); if (!b) return;
      if (mod && k === 'd') { e.preventDefault(); duplicate(b.id); return; }
      if (mod && k === 'c') { if (!DATA_KINDS.includes(b.kind)) clip.current = b; return; }
      const step = e.shiftKey ? 10 : 1;
      const mv: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (mv[e.key]) { e.preventDefault(); setBlock(b.id, { x: b.x + mv[e.key]![0], y: Math.max(0, b.y + mv[e.key]![1]) }, !e.repeat); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(b.id); }
      else if (e.key === 'Escape') setSel(null);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  function add(kind: BlockKind) {
    const id = DATA_KINDS.includes(kind) ? kind : newBlockId();
    // a new block lands in the middle of what she sees
    const el = stage.current, page = el?.querySelector<HTMLElement>('[data-quote-page]');
    const mid = el && page ? (el.scrollTop + el.clientHeight / 2 - (page.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop)) / scale : 200;
    const w = kind === 'shape' ? 682 : 300, h = kind === 'text' ? 60 : kind === 'shape' ? 6 : 160;
    const base: Block = { id, kind, x: kind === 'shape' ? MARGIN : Math.round((A4.w - w) / 2), y: snap(Math.max(MARGIN, Math.min(A4.h - h - MARGIN, mid - h / 2))), w, h };
    const d = defaultLayout().blocks.find((b) => b.kind === kind);
    const b: Block = kind === 'text' ? { ...base, text: 'Votre texte', size: 14 } : kind === 'shape' ? { ...base, radius: 0 } : d ?? base;
    change((l) => ({ ...l, blocks: [...l.blocks, b] }));
    setSel(id);
    if (kind === 'image') setTimeout(() => imgInput.current?.click(), 50);
    if (kind === 'text') window.setTimeout(() => { const f = document.getElementById('crea-block-text') as HTMLTextAreaElement | null; f?.focus(); f?.select(); }, 60);
  }
  function remove(id: string) { change((l) => ({ ...l, blocks: l.blocks.filter((b) => b.id !== id) })); setSel(null); }
  function order(id: string, front: boolean) {
    change((l) => { const b = l.blocks.find((x) => x.id === id)!; const rest = l.blocks.filter((x) => x.id !== id); return { ...l, blocks: front ? [...rest, b] : [b, ...rest] }; });
  }
  function centre(id: string) { const b = cur.current?.blocks.find((x) => x.id === id); if (b) setBlock(id, { x: Math.round((A4.w - b.w) / 2) }); }
  async function pickImage(f: File | undefined) {
    if (!f || !sel) return;
    const id = sel;
    setBusy('image'); setMsg(null);
    const img = await toJpeg(f, 1600);
    const r = img ? await uploadMedia(img.blob, img.ext) : { ok: false as const, message: 'Cette image ne s’ouvre pas.' };
    setBusy('');
    if (!r.ok) { setMsg({ tone: 'error', text: r.message }); return; }
    // the frame takes the picture's own shape (same width)
    const b = cur.current?.blocks.find((x) => x.id === id);
    const ratio = img ? img.w / img.h : 0;
    setBlock(id, { src: r.url, ...(b && ratio ? { h: Math.max(24, Math.round(b.w / ratio)) } : {}) });
  }

  async function asModel() {
    if (!layout) return;
    setBusy('model'); setMsg(null);
    const ok = await saveDefaultTemplate(layout);
    setBusy('');
    setMsg(ok ? { tone: 'ok', text: 'C’est votre modèle : vos prochains devis partent de cette mise en page.' } : { tone: 'error', text: 'L’enregistrement n’a pas abouti. Réessayez.' });
  }

  if (!layout) return <p className={styles.wait}>Chargement…</p>;
  const b = layout.blocks.find((x) => x.id === sel) ?? null;
  const missing = DATA_KINDS.filter((k) => !layout.blocks.some((x) => x.kind === k));
  const docQuote: DocQuote = quote ?? SAMPLE;
  const docProfile = { name: profile?.name || 'Studio Awa', job: profile?.job || 'Web & graphic designer', logo: profile?.logo ?? '', email: profile?.email || 'bonjour@studio-awa.com', phone: profile?.phone ?? '', address: profile?.address ?? '', terms: profile?.terms ?? '' };
  const hs = 10 / scale, hb = 1.5 / scale;
  const pageH = placed(layout, docQuote.lines.length).height;

  return (
    <div className={styles.editor} data-picked={b && !locked ? '' : undefined}>
      <header className={styles.bar}>
        <ButtonLink variant="quiet" icon="back" href={quote ? `/crea/devis/?id=${quote.id}` : '/crea/'}>{quote ? `Devis n° ${quote.number}` : 'Devis'}</ButtonLink>
        <span className={styles.barTitle}>{quote ? 'Mise en page de ce devis' : 'Mon modèle de devis'}</span>
        <div className={styles.barActs}>
          <button type="button" className={styles.tool} aria-label="Annuler" title="Annuler (Ctrl Z)" disabled={!past.length} onClick={undo}><Icon name="undo" size={18} /></button>
          <button type="button" className={styles.tool} aria-label="Rétablir" title="Rétablir (Ctrl Maj Z)" disabled={!future.length} onClick={redo}><Icon name="redo" size={18} /></button>
          {!locked ? <>
            <span className={styles.saved} data-state={saved} role="status" aria-live="polite">
              {saved === 'error'
                ? <button type="button" onClick={() => void writeNow()}>Non enregistré · Réessayer</button>
                : saved === 'saved' ? <><Icon name="check" size={16} />Enregistré</> : 'Enregistrement…'}
            </span>
            {quote ? <Button variant="secondary" busy={busy === 'model'} onClick={() => void asModel()}>En faire mon modèle</Button> : null}
          </> : null}
        </div>
      </header>
      {msg ? <div className={styles.msg}><Notice tone={msg.tone}>{msg.text}</Notice></div> : null}
      {locked ? <div className={styles.msg}><Notice tone="info">Ce devis est signé : sa page ne change plus.</Notice></div> : null}

      <div className={styles.body}>
        <div className={styles.stageWrap}>
          <div className={styles.stage} ref={stage} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel} onDoubleClick={dbl}>
            <div className={styles.sheet}>
              <QuoteDoc layout={layout} quote={docQuote} profile={docProfile} scale={scale}
                overlay={(x) => (x.id === sel && !locked ? (
                  <span className={styles.sel} style={{ borderWidth: hb }}>
                    <span className={styles.tag} style={{ transform: `scale(${1 / scale})` }}>{BLOCK_NAMES[x.kind]}</span>
                    {live ? <span className={styles.size} style={{ transform: `translateX(-50%) scale(${1 / scale})` }}>{live.w} × {live.h}</span> : null}
                    {DIRS.map((d) => (
                      <span key={d} data-handle={d} className={styles.handle} data-dir={d}
                        style={{ width: d.length === 1 && 'ns'.includes(d) ? hs * 1.8 : hs, height: d.length === 1 && 'ew'.includes(d) ? hs * 1.8 : hs, borderWidth: hb, cursor: CURSOR[d], '--o': `${-hs / 2}px` } as React.CSSProperties} />
                    ))}
                  </span>
                ) : <span className={styles.hover} style={{ borderWidth: 1 / scale }} />)} />
              {guides.map((g, i) => (
                <span key={i} className={styles.guide} data-axis={g.axis}
                  style={g.axis === 'x' ? { left: g.at * scale, height: pageH * scale } : { top: g.at * scale, width: A4.w * scale }} />
              ))}
            </div>
            {!quote ? <p className={styles.sample}>Exemple de devis : vos vrais devis prennent cette mise en page.</p> : null}
          </div>
          <div className={styles.zoom} data-zoom="" role="group" aria-label="Zoom">
            <button type="button" aria-label="Dézoomer" title="Dézoomer (Ctrl −)" onClick={() => zoomBy(-1)}><Icon name="minus" size={16} /></button>
            <button type="button" className={styles.zoomVal} title="Ajuster à l’écran (Ctrl 0)" onClick={() => setZoom(null)}>{Math.round(scale * 100)} %</button>
            <button type="button" aria-label="Zoomer" title="Zoomer (Ctrl +)" onClick={() => zoomBy(1)}><Icon name="plus" size={16} /></button>
          </div>
        </div>

        <aside className={styles.panel} aria-label="Réglages">
          {b && !locked ? (
            <section>
              <div className={styles.panelHead}><b>{BLOCK_NAMES[b.kind]}</b><button type="button" className={styles.tool} aria-label="Désélectionner" onClick={() => setSel(null)}><Icon name="close" size={16} /></button></div>
              {b.kind === 'text' ? <TextArea id="crea-block-text" label="Texte" rows={4} maxLength={2000} value={b.text ?? ''} onFocus={() => { typing.current = false; }} onBlur={() => { typing.current = false; }} onChange={(e) => { setBlock(b.id, { text: e.target.value }, !typing.current); typing.current = true; }} /> : null}
              {b.kind === 'title' ? <Select id="crea-block-text" label="Mot du titre" value={b.text || 'Devis'} options={['Devis', 'Proposition', 'Estimation', 'Offre']} onChange={(e) => setBlock(b.id, { text: e.target.value })} /> : null}
              {b.kind === 'image' ? <Button block variant="secondary" icon="upload" busy={busy === 'image'} onClick={() => imgInput.current?.click()}>{b.src ? 'Changer l’image' : 'Choisir une image'}</Button> : null}
              <div className={styles.two}>
                <NumberField label="X" value={b.x} min={-400} max={A4.w} onChange={(v) => setBlock(b.id, { x: v ?? 0 })} />
                <NumberField label="Y" value={b.y} min={0} max={A4.h * 3} onChange={(v) => setBlock(b.id, { y: v ?? 0 })} />
                <NumberField label="Largeur" value={b.w} min={24} max={A4.w} onChange={(v) => setBlock(b.id, { w: v ?? b.w })} />
                <NumberField label="Hauteur" value={b.h} min={12} max={A4.h * 2} onChange={(v) => setBlock(b.id, { h: v ?? b.h })} />
              </div>
              {b.kind !== 'image' && b.kind !== 'shape' && b.kind !== 'logo' ? <>
                <div className={styles.two}>
                  <NumberField label="Taille du texte" value={b.size} shown={13} min={8} max={96} onChange={(v) => setBlock(b.id, { size: v })} />
                  <Select label="Graisse" value={String(b.weight ?? 'Normale')} options={['Normale', '500', '600', '700']} onChange={(e) => setBlock(b.id, { weight: e.target.value === 'Normale' ? undefined : (Number(e.target.value) as Block['weight']) })} />
                </div>
              </> : null}
              {b.kind !== 'image' && b.kind !== 'shape' ? (
                <div className={styles.aligns} role="radiogroup" aria-label="Alignement">
                  {(['left', 'center', 'right'] as const).map((a) => <button key={a} type="button" role="radio" aria-checked={(b.align ?? 'left') === a} className={styles.tool} aria-label={a === 'left' ? 'À gauche' : a === 'center' ? 'Au centre' : 'À droite'} onClick={() => setBlock(b.id, { align: a })}><Icon name={a === 'left' ? 'alignLeft' : a === 'center' ? 'alignCenter' : 'alignRight'} size={16} /></button>)}
                </div>
              ) : null}
              {b.kind !== 'image' ? <ColorField label={b.kind === 'shape' ? 'Couleur' : 'Couleur du texte'} value={(b.kind === 'shape' ? b.bg : b.color) ?? ''} noneLabel="Celle de la page" base={b.kind === 'shape' ? layout.accent : layout.ink} onChange={(v) => setBlock(b.id, b.kind === 'shape' ? { bg: v } : { color: v })} /> : null}
              {b.kind !== 'shape' && b.kind !== 'image' ? <ColorField label="Fond" value={b.bg ?? ''} noneLabel="Aucun" onChange={(v) => setBlock(b.id, { bg: v })} /> : null}
              {b.kind === 'shape' || b.kind === 'image' || b.bg ? <NumberField label="Arrondi" value={b.radius} shown={0} min={0} max={400} onChange={(v) => setBlock(b.id, { radius: v })} /> : null}
              <div className={styles.row}>
                <button type="button" className={styles.tool} aria-label="Centrer sur la page" title="Centrer sur la page" onClick={() => centre(b.id)}><Icon name="alignHCentre" size={16} /></button>
                <button type="button" className={styles.tool} aria-label="Mettre devant" title="Mettre devant" onClick={() => order(b.id, true)}><Icon name="bringFront" size={16} /></button>
                <button type="button" className={styles.tool} aria-label="Mettre derrière" title="Mettre derrière" onClick={() => order(b.id, false)}><Icon name="sendBack" size={16} /></button>
                {!DATA_KINDS.includes(b.kind) ? <button type="button" className={styles.tool} aria-label="Dupliquer" title="Dupliquer (Ctrl D)" onClick={() => duplicate(b.id)}><Icon name="copy" size={16} /></button> : null}
                <Button variant="quiet" icon="trash" onClick={() => remove(b.id)}>Retirer</Button>
              </div>
            </section>
          ) : (
            <section>
              <div className={styles.panelHead}><b>La page</b></div>
              <p className={styles.hint}>{locked ? 'Ce devis est signé.' : 'Glissez un bloc pour le déplacer, tirez un bord pour le redimensionner. Double-cliquez un texte pour l’écrire.'}</p>
              {!locked ? <>
                <ColorField label="Couleur d’accent" value={layout.accent} noneLabel="Noir" onChange={(v) => change((l) => ({ ...l, accent: v ?? '#111111' }))} />
                <ColorField label="Couleur du texte" value={layout.ink} noneLabel="Noir" onChange={(v) => change((l) => ({ ...l, ink: v ?? '#111111' }))} />
                <Select label="Police du devis" value={layout.font} options={QUOTE_FONTS} onChange={(e) => change((l) => ({ ...l, font: e.target.value }))} />
              </> : null}
            </section>
          )}
          {!locked ? (
            <section>
              <div className={styles.panelHead}><b>Ajouter</b></div>
              <div className={styles.adds}>
                {ADD.map((a) => <button key={a.kind} type="button" className={styles.add} onClick={() => add(a.kind)}><Icon name={a.icon} size={18} />{a.label}</button>)}
                {missing.map((k) => <button key={k} type="button" className={styles.add} onClick={() => add(k)}><Icon name="plus" size={18} />{BLOCK_NAMES[k]}</button>)}
              </div>
              <Button variant="quiet" icon="refresh" onClick={() => { change(defaultLayout()); setSel(null); }}>Mise en page de départ</Button>
            </section>
          ) : null}
        </aside>
      </div>
      <input ref={imgInput} type="file" accept="image/*" hidden onChange={(e) => { void pickImage(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}
