'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Select, TextArea } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { NumberField } from '@/components/ui/NumberField';
import { ColorField } from '@/components/ui/ColorField';
import { Icon, type IconName } from '@/components/ui/Icon';
import { useCrea } from '@/components/crea/CreaContext';
import { QuoteDoc, totalsOf, type DocQuote } from '@/components/crea/QuoteDoc';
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
  const [busy, setBusy] = useState<'' | 'save' | 'model' | 'image'>('');
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(null);
  const [dirty, setDirty] = useState(false);
  const imgInput = useRef<HTMLInputElement>(null);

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
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  /** every change goes through here: kept for « Annuler » (the layout of now is read from a ref: no side effect
   *  inside a state updater) */
  const cur = useRef<Layout | null>(null);
  cur.current = layout;
  const change = useCallback((next: Layout | ((l: Layout) => Layout), keep = true) => {
    const now = cur.current; if (!now) return;
    const n = typeof next === 'function' ? next(now) : next;
    if (keep) { setPast((p) => [...p.slice(-60), now]); setFuture([]); }
    cur.current = n; setLayout(n); setDirty(true);
  }, []);
  const setBlock = useCallback((id: string, patch: Partial<Block>, keep = true) => change((l) => ({ ...l, blocks: l.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)) }), keep), [change]);
  const undo = () => { const now = cur.current; if (!past.length || !now) return; setFuture((f) => [now, ...f]); setLayout(past[past.length - 1]!); setPast((p) => p.slice(0, -1)); };
  const redo = () => { const now = cur.current; if (!future.length || !now) return; setPast((p) => [...p, now]); setLayout(future[0]!); setFuture((f) => f.slice(1)); };

  // the page fits the space it has
  const stage = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.7);
  useEffect(() => {
    const el = stage.current; if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(1, (el.clientWidth - 32) / A4.w)));
    ro.observe(el); return () => ro.disconnect();
  }, [layout === null]);   // eslint-disable-line react-hooks/exhaustive-deps

  // moving and resizing: in the page's own pixels, snapped to 4 px
  const drag = useRef<{ id: string; mode: 'move' | 'size'; x0: number; y0: number; b: Block; moved: boolean } | null>(null);
  function down(e: RPointerEvent<HTMLDivElement>) {
    if (locked || !layout) return;
    const handle = (e.target as HTMLElement).closest('[data-handle]');
    const el = (e.target as HTMLElement).closest('[data-id]') as HTMLElement | null;
    if (!el) { setSel(null); return; }
    const b = layout.blocks.find((x) => x.id === el.dataset.id); if (!b) return;
    setSel(b.id);
    drag.current = { id: b.id, mode: handle ? 'size' : 'move', x0: e.clientX, y0: e.clientY, b, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    e.preventDefault();
  }
  function move(e: RPointerEvent<HTMLDivElement>) {
    const d = drag.current; if (!d) return;
    const dx = (e.clientX - d.x0) / scale, dy = (e.clientY - d.y0) / scale;
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
    if (!d.moved) { const now = cur.current; if (now) { setPast((p) => [...p.slice(-60), now]); setFuture([]); } d.moved = true; }
    if (d.mode === 'move') setBlock(d.id, { x: Math.max(-d.b.w + 24, Math.min(A4.w - 24, snap(d.b.x + dx))), y: Math.max(0, snap(d.b.y + dy)) }, false);
    else setBlock(d.id, { w: Math.max(24, Math.min(A4.w, snap(d.b.w + dx))), h: Math.max(16, snap(d.b.h + dy)) }, false);
  }
  function up() { drag.current = null; }

  // the keyboard: arrows move it (shift: 10 px), Delete removes it, Ctrl Z undoes
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (!sel || !layout || locked) return;
      const b = layout.blocks.find((x) => x.id === sel); if (!b) return;
      const step = e.shiftKey ? 10 : 1;
      const mv: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (mv[e.key]) { e.preventDefault(); setBlock(b.id, { x: b.x + mv[e.key]![0], y: Math.max(0, b.y + mv[e.key]![1]) }); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(b.id); }
      else if (e.key === 'Escape') setSel(null);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  function add(kind: BlockKind) {
    const id = DATA_KINDS.includes(kind) ? kind : newBlockId();
    const base: Block = { id, kind, x: 56, y: 120, w: kind === 'shape' ? 682 : 300, h: kind === 'text' ? 60 : kind === 'shape' ? 6 : 160 };
    const d = defaultLayout().blocks.find((b) => b.kind === kind);
    const b: Block = kind === 'text' ? { ...base, text: 'Votre texte', size: 14 } : kind === 'shape' ? { ...base, radius: 0 } : d ?? base;
    change((l) => ({ ...l, blocks: [...l.blocks, b] }));
    setSel(id);
    if (kind === 'image') setTimeout(() => imgInput.current?.click(), 50);
  }
  function remove(id: string) { change((l) => ({ ...l, blocks: l.blocks.filter((b) => b.id !== id) })); setSel(null); }
  function order(id: string, front: boolean) {
    change((l) => { const b = l.blocks.find((x) => x.id === id)!; const rest = l.blocks.filter((x) => x.id !== id); return { ...l, blocks: front ? [...rest, b] : [b, ...rest] }; });
  }
  async function pickImage(f: File | undefined) {
    if (!f || !sel) return;
    setBusy('image');
    const img = await toJpeg(f, 1600);
    const r = img ? await uploadMedia(img.blob, img.ext) : { ok: false as const, message: 'Cette image ne s’ouvre pas.' };
    setBusy('');
    if (r.ok) setBlock(sel, { src: r.url }); else setMsg({ tone: 'error', text: r.message });
  }

  async function save(asModel: boolean) {
    if (!layout) return;
    setBusy(asModel ? 'model' : 'save'); setMsg(null);
    let ok = true;
    if (quote && !asModel) {
      const r = await saveQuote({ client_id: quote.client_id, client: quote.client, title: quote.title, lines: quote.lines, discount: quote.discount, currency: quote.currency, deposit_percent: quote.deposit_percent, delay: quote.delay, revisions: quote.revisions, terms: quote.terms, valid_until: quote.valid_until, layout }, quote.id);
      ok = r.ok; if (r.quote) setQuote(r.quote);
    }
    if (asModel || !quote) ok = (await saveDefaultTemplate(layout)) && ok;
    setBusy('');
    if (ok) { setDirty(false); setMsg({ tone: 'ok', text: asModel || !quote ? 'C’est votre modèle : vos prochains devis partent de cette mise en page.' : 'La mise en page de ce devis est enregistrée.' }); }
    else setMsg({ tone: 'error', text: 'L’enregistrement n’a pas abouti. Réessayez.' });
  }

  if (!layout) return <p className={styles.wait}>Chargement…</p>;
  const b = layout.blocks.find((x) => x.id === sel) ?? null;
  const missing = DATA_KINDS.filter((k) => !layout.blocks.some((x) => x.kind === k));
  const docQuote: DocQuote = quote ?? SAMPLE;
  const docProfile = { name: profile?.name || 'Studio Awa', job: profile?.job || 'Web & graphic designer', logo: profile?.logo ?? '', email: profile?.email || 'bonjour@studio-awa.com', phone: profile?.phone ?? '', address: profile?.address ?? '', terms: profile?.terms ?? '' };

  return (
    <div className={styles.editor}>
      <header className={styles.bar}>
        <ButtonLink variant="quiet" icon="back" href={quote ? `/crea/devis/?id=${quote.id}` : '/crea/'}>{quote ? `Devis n° ${quote.number}` : 'Devis'}</ButtonLink>
        <span className={styles.barTitle}>{quote ? 'Mise en page de ce devis' : 'Mon modèle de devis'}</span>
        <div className={styles.barActs}>
          <button type="button" className={styles.tool} aria-label="Annuler" disabled={!past.length} onClick={undo}><Icon name="undo" size={18} /></button>
          <button type="button" className={styles.tool} aria-label="Rétablir" disabled={!future.length} onClick={redo}><Icon name="redo" size={18} /></button>
          {!locked ? <>
            {quote ? <Button variant="secondary" busy={busy === 'model'} onClick={() => void save(true)}>En faire mon modèle</Button> : null}
            <Button busy={busy === 'save'} onClick={() => void save(false)}>Enregistrer</Button>
          </> : null}
        </div>
      </header>
      {msg ? <div className={styles.msg}><Notice tone={msg.tone}>{msg.text}</Notice></div> : null}
      {locked ? <div className={styles.msg}><Notice tone="info">Ce devis est signé : sa page ne change plus.</Notice></div> : null}

      <div className={styles.body}>
        <div className={styles.stage} ref={stage} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <QuoteDoc layout={layout} quote={docQuote} profile={docProfile} scale={scale}
            overlay={(x) => (x.id === sel && !locked ? (
              <span className={styles.sel} style={{ borderWidth: 1.5 / scale }}>
                <span className={styles.tag} style={{ transform: `scale(${1 / scale})` }}>{BLOCK_NAMES[x.kind]}</span>
                <span data-handle="" className={styles.handle} style={{ width: 12 / scale, height: 12 / scale, right: -6 / scale, bottom: -6 / scale, borderWidth: 1.5 / scale }} />
              </span>
            ) : <span className={styles.hover} style={{ borderWidth: 1 / scale }} />)} />
          {!quote ? <p className={styles.sample}>Exemple de devis : vos vrais devis prennent cette mise en page.</p> : null}
        </div>

        <aside className={styles.panel} aria-label="Réglages">
          {b && !locked ? (
            <section>
              <div className={styles.panelHead}><b>{BLOCK_NAMES[b.kind]}</b><button type="button" className={styles.tool} aria-label="Désélectionner" onClick={() => setSel(null)}><Icon name="close" size={16} /></button></div>
              {b.kind === 'text' ? <TextArea label="Texte" rows={4} maxLength={2000} value={b.text ?? ''} onChange={(e) => setBlock(b.id, { text: e.target.value }, false)} /> : null}
              {b.kind === 'title' ? <Select label="Mot du titre" value={b.text || 'Devis'} options={['Devis', 'Proposition', 'Estimation', 'Offre']} onChange={(e) => setBlock(b.id, { text: e.target.value })} /> : null}
              {b.kind === 'image' ? <Button block variant="secondary" icon="upload" busy={busy === 'image'} onClick={() => imgInput.current?.click()}>{b.src ? 'Changer l’image' : 'Choisir une image'}</Button> : null}
              <div className={styles.two}>
                <NumberField label="X" value={b.x} min={-400} max={A4.w} onChange={(v) => setBlock(b.id, { x: v ?? 0 })} />
                <NumberField label="Y" value={b.y} min={0} max={A4.h * 3} onChange={(v) => setBlock(b.id, { y: v ?? 0 })} />
                <NumberField label="Largeur" value={b.w} min={24} max={A4.w} onChange={(v) => setBlock(b.id, { w: v ?? b.w })} />
                <NumberField label="Hauteur" value={b.h} min={8} max={A4.h * 2} onChange={(v) => setBlock(b.id, { h: v ?? b.h })} />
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
                <button type="button" className={styles.tool} aria-label="Mettre devant" onClick={() => order(b.id, true)}><Icon name="bringFront" size={16} /></button>
                <button type="button" className={styles.tool} aria-label="Mettre derrière" onClick={() => order(b.id, false)}><Icon name="sendBack" size={16} /></button>
                <Button variant="quiet" icon="trash" onClick={() => remove(b.id)}>Retirer</Button>
              </div>
            </section>
          ) : (
            <section>
              <div className={styles.panelHead}><b>La page</b></div>
              <p className={styles.hint}>{locked ? 'Ce devis est signé.' : 'Touchez un bloc pour le déplacer, le redimensionner par son coin, ou changer son style.'}</p>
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
              <Button variant="quiet" icon="refresh" onClick={() => { change(defaultLayout()); setSel(null); }}>Revenir à la mise en page de départ</Button>
            </section>
          ) : null}
        </aside>
      </div>
      <input ref={imgInput} type="file" accept="image/*" hidden onChange={(e) => { void pickImage(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}
