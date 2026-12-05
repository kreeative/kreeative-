'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { reduced, useCollapse, useFlip } from '@/lib/motion';
import { Icon, type IconName } from '@/components/ui/Icon';
import { isContainer, isInside, isShared, moveNode, pageRoot, parentOf, updateNode, type NodeType, type SiteDoc } from '@/lib/studio/doc';
import e from './editor.module.css';

const ICON: Record<NodeType, IconName> = { page: 'pages', frame: 'frame', stack: 'stackRows', grid: 'gridCells', text: 'type', image: 'image', rect: 'square', video: 'video', embed: 'globe', icon: 'sparkle', vector: 'polygon' };
type Drop = { id: string; where: 'before' | 'after' | 'inside' } | null;

/** « Calques »: the page's tree. A click selects (Maj: several), a double click renames, a drag moves before,
 *  after or into a container; the eye hides, the lock keeps it from the canvas. */
export function Layers({ doc, pageId, sel, setSel, change, onHover, renameReq, onPick }: {
  doc: SiteDoc; pageId: string; sel: string[]; setSel: (ids: string[] | ((s: string[]) => string[])) => void;
  change: (fn: (d: SiteDoc) => SiteDoc, key?: string | null) => void; onHover: (id: string | null) => void;
  /** « Renommer » (the canvas' menu): this layer's name, ready to be written */
  renameReq?: { id: string; n: number } | null;
  /** a layer chosen here: the canvas moves to show it when it is out of view */
  onPick?: (id: string) => void;
}) {
  const root = pageRoot(doc, pageId);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [renaming, setRenaming] = useState<string | null>(null);
  useEffect(() => {
    if (!renameReq || !doc.nodes[renameReq.id]) return;
    // its parents unfold, so its row is there
    setClosed((c) => { const x = new Set(c); let p = parentOf(doc, renameReq.id); while (p) { x.delete(p.id); p = parentOf(doc, p.id); } return x; });
    setRenaming(renameReq.id);
  }, [renameReq]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop>(null);
  /* motion: rows that moved glide to their place (a drop, an undo); a selection made on the canvas brings its row
     into view and flashes it once (400 ms: the editor's limit) */
  const tree = useRef<HTMLUListElement>(null);
  useFlip(tree);
  const mine = useRef(false);
  const selKey = sel.join(',');
  const seen = useRef(false);
  useEffect(() => {
    if (!seen.current) { seen.current = true; return; }
    if (mine.current) { mine.current = false; return; }
    if (sel.length !== 1) return;
    const row = tree.current?.querySelector<HTMLElement>(`[data-flip="${CSS.escape(sel[0]!)}"]`);
    if (!row) return;
    row.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
    delete row.dataset.flash; void row.offsetWidth; row.dataset.flash = '';
    const t = window.setTimeout(() => { delete row.dataset.flash; }, 420);
    return () => window.clearTimeout(t);
  }, [selKey]);   // eslint-disable-line react-hooks/exhaustive-deps

  const where = (ev: React.DragEvent<HTMLElement>, id: string): Drop => {
    const n = doc.nodes[id]!;
    if (!drag || drag === id || isInside(doc, id, drag)) return null;
    const r = ev.currentTarget.getBoundingClientRect(), y = (ev.clientY - r.top) / r.height;
    if (n.type === 'page') return { id, where: 'inside' };
    if (isContainer(n) && y > .28 && y < .72) return { id, where: 'inside' };
    return { id, where: y < .5 ? 'before' : 'after' };
  };
  const doDrop = () => {
    if (!drag || !drop) return;
    const d0 = drag, t = drop;
    change((d) => {
      if (t.where === 'inside') return moveNode(d, d0, t.id, t.id === root.id ? undefined : 0);
      const p = parentOf(d, t.id)!;
      const others = p.children!.filter((c) => c !== d0);
      return moveNode(d, d0, p.id, others.indexOf(t.id) + (t.where === 'after' ? 1 : 0));
    });
    setSel([d0]);
  };

  const row = (id: string, depth: number): React.ReactNode => {
    const n = doc.nodes[id]; if (!n) return null;
    const kids = n.children ?? [];
    const open = !closed.has(id);
    const on = sel.includes(id);
    const dz = drop?.id === id ? drop.where : undefined;
    return (
      <li key={id} role="treeitem" aria-selected={on} aria-expanded={kids.length ? open : undefined}>
        <div className={e.layer} data-flip={id} data-on={on || undefined} data-drop={dz} data-hidden={n.hidden || undefined} data-dragging={drag === id || undefined} style={{ paddingLeft: 6 + depth * 14 }}
          draggable={n.type !== 'page' && renaming !== id}
          onDragStart={(ev) => { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', id); setDrag(id); }}
          onDragOver={(ev) => { const w = where(ev, id); if (w) { ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; } setDrop(w); }}
          onDragLeave={() => setDrop((x) => (x?.id === id ? null : x))}
          onDrop={(ev) => { ev.preventDefault(); doDrop(); setDrag(null); setDrop(null); }}
          onDragEnd={() => { setDrag(null); setDrop(null); }}
          onMouseEnter={() => onHover(id)} onMouseLeave={() => onHover(null)}
          onClick={(ev) => { mine.current = true; if (ev.shiftKey) setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id])); else { setSel([id]); onPick?.(id); } }}>
          {kids.length ? (
            <button type="button" className={e.twist} aria-label={open ? 'Replier' : 'Déplier'} onClick={(ev) => { ev.stopPropagation(); setClosed((c) => { const x = new Set(c); if (x.has(id)) x.delete(id); else x.add(id); return x; }); }}>
              <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true" style={{ transform: open ? undefined : 'rotate(-90deg)' }}><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          ) : <span className={e.twist} />}
          <Icon name={n.instance ? 'template' : n.block ? 'store' : ICON[n.type]} size={14} />
          {renaming === id ? (
            <input className={e.rename} autoFocus defaultValue={n.name} aria-label="Nom du calque" maxLength={60}
              onClick={(ev) => ev.stopPropagation()}
              onBlur={(ev) => { const v = ev.target.value.trim(); if (v && v !== n.name) change((d) => updateNode(d, id, { name: v })); setRenaming(null); }}
              onKeyDown={(ev) => { if (ev.key === 'Enter') (ev.target as HTMLInputElement).blur(); if (ev.key === 'Escape') setRenaming(null); }} />
          ) : <span className={e.layerName} onDoubleClick={(ev) => { ev.stopPropagation(); setRenaming(id); }}>{n.type === 'text' && n.name === 'Texte' && n.text ? n.text.slice(0, 40) : n.name}</span>}
          {isShared(doc, id) ? <span className={e.everywhere} title="Sur toutes les pages" aria-label="Sur toutes les pages"><Icon name="globe" size={12} /></span> : null}
          {n.type !== 'page' ? (
            <span className={e.layerTools} data-keep={n.hidden || n.locked || undefined}>
              <button type="button" aria-label={n.locked ? `Déverrouiller ${n.name}` : `Verrouiller ${n.name}`} aria-pressed={!!n.locked} onClick={(ev) => { ev.stopPropagation(); change((d) => updateNode(d, id, { locked: n.locked ? undefined : true })); }}><Icon name={n.locked ? 'lock' : 'unlock'} size={13} /></button>
              <button type="button" aria-label={n.hidden ? `Afficher ${n.name}` : `Masquer ${n.name}`} aria-pressed={!!n.hidden} onClick={(ev) => { ev.stopPropagation(); change((d) => updateNode(d, id, { hidden: n.hidden ? undefined : true })); }}><Icon name={n.hidden ? 'eyeOff' : 'eye'} size={13} /></button>
            </span>
          ) : null}
        </div>
        {kids.length ? <Kids open={open}>{kids.map((c) => row(c, depth + 1))}</Kids> : null}
      </li>
    );
  };
  return <ul ref={tree} className={e.layers} role="tree" aria-label="Calques">{row(root.id, 0)}</ul>;
}

/** a group's rows: they unfold (height and fade, 180 ms) and fold back */
function Kids({ open, children }: { open: boolean; children: ReactNode }) {
  const c = useCollapse(open);
  if (!c.render) return null;
  return <div ref={c.ref} inert={c.closing || undefined}><ul role="group" aria-hidden={c.closing || undefined}>{children}</ul></div>;
}
