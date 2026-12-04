'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Icon, Logo, type IconName } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import {
  BREAKPOINTS, cloneTree, duplicateNodes, insertNodes, isContainer, makeNode, moveNode, pageRoot, parentOf, pathTo, readDoc, removeNodes,
  reorder, resolveStyle, setStyle, subtree, updateNode, wrapInStack, type Breakpoint, type NodeType, type SiteDoc, type StudioNode,
} from '@/lib/studio/doc';
import { canRedo, canUndo, createHistory, push, redo, reset, undo, type History } from '@/lib/studio/history';
import { renderPage } from '@/lib/studio/render';
import {
  getSite, getVersion, listVersions, publishSite, saveSite, saveSiteOnLeave, saveVersion, siteAddress, since, unpublishSite, type StudioVersion,
} from '@/lib/studio/api';
import { AccessGate, Gate, SmallScreen, useStudioAccess, useWide } from './Gate';
import { Canvas, type FrameMsg } from './Canvas';
import { Layers } from './Layers';
import { Inspector } from './Inspector';
import { IconBtn, kit } from './Kit';
import e from './editor.module.css';

export type Tool = 'select' | 'hand' | 'frame' | 'stack' | 'grid' | 'text' | 'image' | 'rect';
export const TOOLS: { id: Tool; label: string; icon: IconName; key: string }[] = [
  { id: 'select', label: 'Sélection', icon: 'cursor', key: 'V' },
  { id: 'hand', label: 'Main', icon: 'hand', key: 'H' },
  { id: 'frame', label: 'Cadre', icon: 'frame', key: 'F' },
  { id: 'stack', label: 'Stack', icon: 'stackRows', key: 'S' },
  { id: 'grid', label: 'Grille', icon: 'gridCells', key: 'Maj G' },
  { id: 'text', label: 'Texte', icon: 'type', key: 'T' },
  { id: 'image', label: 'Image', icon: 'image', key: 'Maj I' },
  { id: 'rect', label: 'Rectangle', icon: 'square', key: 'R' },
];
const INSERT: Tool[] = ['frame', 'stack', 'grid', 'text', 'image', 'rect'];

export const SHORTCUTS: [string, string][] = [
  ['V', 'Sélection'], ['H · Espace', 'Main'], ['F', 'Cadre'], ['S', 'Stack'], ['Maj G', 'Grille'], ['T', 'Texte'], ['Maj I', 'Image'], ['R', 'Rectangle'],
  ['Ctrl Z', 'Annuler'], ['Ctrl Maj Z', 'Rétablir'], ['Ctrl C · Ctrl V', 'Copier, coller'], ['Ctrl D', 'Dupliquer'], ['Suppr', 'Supprimer'],
  ['Ctrl G', 'Mettre dans une stack'], [']  [', 'Avancer, reculer'], ['Flèches', 'Déplacer (Maj : 10 px)'], ['Entrée', 'Modifier le texte'],
  ['Échap', 'Sélectionner le parent'], ['Ctrl +  Ctrl −', 'Zoom'], ['Maj 1', 'Tout voir'], ['Ctrl 0', 'Zoom 100 %'], ['?', 'Raccourcis'],
];

type SaveState = 'saved' | 'saving' | 'dirty' | 'conflict' | 'error';
interface Meta { name: string; slug: string; customDomain: string | null; publishedAt: string | null }
interface Clip { roots: string[]; nodes: Record<string, StudioNode> }
const CLIP_KEY = 'jehre-studio-clipboard';

/** /studio/<id>/: the editor. */
export function Editor({ id }: { id: string }) {
  const [access, retry] = useStudioAccess();
  const wide = useWide();
  if (wide === false) return <SmallScreen />;
  if (access !== 'in') return <AccessGate state={access} retry={retry} />;
  if (wide === null) return null;
  return <Loaded id={id} />;
}

function Loaded({ id }: { id: string }) {
  const [state, setState] = useState<'loading' | 'missing' | 'error' | 'ok'>('loading');
  const [hist, setHist] = useState<History<SiteDoc> | null>(null);
  const [meta, setMeta] = useState<Meta>({ name: '', slug: '', customDomain: null, publishedAt: null });
  const base = useRef<string | null>(null);
  const saved = useRef<{ doc: SiteDoc | null; name: string }>({ doc: null, name: '' });
  useEffect(() => {
    void getSite(id).then((s) => {
      if (s === null) { setState('missing'); return; }
      const doc = readDoc(s.doc);
      base.current = s.updatedAt;
      saved.current = { doc, name: s.name };
      setMeta({ name: s.name, slug: s.slug, customDomain: s.customDomain, publishedAt: s.publishedAt });
      setHist(createHistory(doc));
      setState('ok');
    }, () => setState('error'));
  }, [id]);
  if (state === 'loading') return <CloudLoader full label="Ouverture du site…" />;
  if (state !== 'ok' || !hist) return <Gate text="Ce site est introuvable."><ButtonLink variant="secondary" href="/studio/" icon="back">Les sites</ButtonLink></Gate>;
  return <Workspace id={id} hist={hist} setHist={setHist} meta={meta} setMeta={setMeta} base={base} saved={saved} />;
}

function Workspace({ id, hist, setHist, meta, setMeta, base, saved }: {
  id: string; hist: History<SiteDoc>; setHist: React.Dispatch<React.SetStateAction<History<SiteDoc> | null>>;
  meta: Meta; setMeta: React.Dispatch<React.SetStateAction<Meta>>; base: React.MutableRefObject<string | null>; saved: React.MutableRefObject<{ doc: SiteDoc | null; name: string }>;
}) {
  const doc = hist.present;
  const root = pageRoot(doc);
  const [selRaw, setSel] = useState<string[]>([]);
  const sel = useMemo(() => selRaw.filter((i) => doc.nodes[i]), [selRaw, doc]);
  const [bp, setBp] = useState<Breakpoint>('base');
  const [tool, setTool] = useState<Tool>('select');
  const [left, setLeft] = useState<'pages' | 'layers'>('layers');
  const [zoom, setZoom] = useState(0.4);
  const [pan, setPan] = useState({ x: 40, y: 72 });
  const [editReq, setEditReq] = useState<{ id: string; bp: Breakpoint; n: number } | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'' | 'publish' | 'versions' | 'help'>('');
  const [save, setSave] = useState<SaveState>('saved');
  const [space, setSpace] = useState(false);
  const fitRef = useRef<() => void>(() => {});

  const change = useCallback((fn: (d: SiteDoc) => SiteDoc, key: string | null = null) => {
    setHist((h) => (h ? push(h, fn(h.present), key) : h));
  }, [setHist]);

  /* ------------------------------------------------------------ autosave: 800 ms after the last change, never over someone else's */
  const timer = useRef<number>(0);
  const busy = useRef(false);
  const latest = useRef({ doc, name: meta.name });
  latest.current = { doc, name: meta.name };
  const dirty = doc !== saved.current.doc || meta.name !== saved.current.name;
  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (busy.current) return;
    const { doc: d, name } = latest.current;
    if (d === saved.current.doc && name === saved.current.name) { setSave('saved'); return; }
    busy.current = true; setSave('saving');
    const r = await saveSite(id, d, name, base.current);
    busy.current = false;
    if (r.ok) {
      base.current = r.updatedAt; saved.current = { doc: d, name };
      const now = latest.current;
      if (now.doc !== d || now.name !== name) timer.current = window.setTimeout(() => void flush(), 800); else setSave('saved');
    } else setSave(r.reason === 'conflict' ? 'conflict' : 'error');
  }, [id, base, saved]);
  useEffect(() => {
    if (!dirty || save === 'conflict') return;
    setSave((s) => (s === 'saving' ? s : 'dirty'));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 800);
    return () => window.clearTimeout(timer.current);
  }, [doc, meta.name, dirty, flush]);   // eslint-disable-line react-hooks/exhaustive-deps
  // never lose work on leaving: a hidden tab saves at once; a closing page sends its last save as it goes
  useEffect(() => {
    const hide = () => { if (document.visibilityState === 'hidden') void flush(); };
    const leave = () => {
      const { doc: d, name } = latest.current;
      if ((d !== saved.current.doc || name !== saved.current.name) && !busy.current) saveSiteOnLeave(id, d, name, base.current);
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', leave);
    return () => { document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', leave); };
  }, [flush, id, base, saved]);

  /* ------------------------------------------------------------ inserting */
  const insertInto = useCallback((type: NodeType, container: string, off?: [number, number]) => {
    const c = doc.nodes[container]; if (!isContainer(c)) return;
    const n = makeNode(type, doc.nodes);
    const cs = resolveStyle(c!, 'base');
    if ((cs.layout ?? 'none') === 'none' && c!.type !== 'page') n.style.base = { ...n.style.base, position: 'absolute', left: Math.max(0, off?.[0] ?? 20), top: Math.max(0, off?.[1] ?? 20) };
    else if (type === 'frame') n.style.base = { ...n.style.base, widthMode: 'fill', heightMode: 'fixed', height: 320 };
    if (type === 'stack' || type === 'grid') n.style.base = { ...n.style.base, minH: 120 };
    change((d) => insertNodes(d, container, [n]));
    setSel([n.id]); setTool('select');
    if (type === 'text') setEditReq({ id: n.id, bp, n: Date.now() });
  }, [doc, change, bp]);
  /** with an insertion tool, a click on the grey canvas: into the selected container, else the page */
  const insertHere = useCallback(() => {
    if (!INSERT.includes(tool)) return false;
    const one = sel.length === 1 ? doc.nodes[sel[0]!] : undefined;
    const target = one ? (isContainer(one) ? one.id : parentOf(doc, one.id)?.id ?? root.id) : root.id;
    insertInto(tool as NodeType, target);
    return true;
  }, [tool, sel, doc, root.id, insertInto]);

  /* ------------------------------------------------------------ what the canvas says */
  const onFrame = useCallback((fbp: Breakpoint, m: FrameMsg) => {
    if (m.t === 'down') {
      setBp(fbp);
      if (INSERT.includes(tool)) {
        let i = m.path.length - 1;
        while (i > 0 && !isContainer(doc.nodes[m.path[i]!])) i--;
        insertInto(tool as NodeType, m.path[i]!, m.offs[i]);
        return;
      }
      if (tool === 'hand') return;
      let pick: string | undefined = m.id;
      while (pick && doc.nodes[pick]?.locked) pick = parentOf(doc, pick)?.id;
      if (!pick) return;
      const p = pick;
      if (m.shift) setSel((s) => (s.includes(p) ? s.filter((x) => x !== p) : [...s.filter((x) => doc.nodes[x]?.type !== 'page'), p]));
      else setSel((s) => (s.includes(p) ? s : [p]));
    } else if (m.t === 'dbl') {
      let deep: string | undefined = m.deep;
      while (deep && doc.nodes[deep]?.locked) deep = parentOf(doc, deep)?.id;
      if (!deep) return;
      setSel([deep]);
      if (doc.nodes[deep]?.type === 'text') setEditReq({ id: deep, bp: fbp, n: Date.now() });
    } else if (m.t === 'text') {
      setEditReq(null);
      if (doc.nodes[m.id] && doc.nodes[m.id]!.text !== m.text) change((d) => updateNode(d, m.id, { text: m.text }));
    } else if (m.t === 'resize') {
      const patch: Record<string, unknown> = {};
      if (m.axis.includes('w')) { patch.widthMode = 'fixed'; patch.width = m.w; }
      if (m.axis.includes('h')) { patch.heightMode = 'fixed'; patch.height = m.h; }
      if (m.left !== null) { patch.left = m.left; patch.top = m.top; }
      change((d) => setStyle(d, [m.id], fbp, patch));
    } else if (m.t === 'move') {
      change((d) => setStyle(d, [m.id], fbp, { left: m.left, top: m.top }));
    } else if (m.t === 'reorder') {
      const p = parentOf(doc, m.id); if (!p) return;
      const others = p.children!.filter((c) => c !== m.id);
      const flow = others.filter((c) => { const n = doc.nodes[c]; if (!n || n.hidden) return false; const st = resolveStyle(n, fbp); return st.position !== 'absolute' && st.position !== 'fixed' && st.visible !== false; });
      const at = m.index < flow.length ? others.indexOf(flow[m.index]!) : flow.length ? others.indexOf(flow[flow.length - 1]!) + 1 : others.length;
      if (others.indexOf(m.id) === -1 && p.children!.indexOf(m.id) === at) return;
      change((d) => moveNode(d, m.id, p.id, at));
    } else if (m.t === 'key') keyRef.current({ key: m.key, code: m.code, ctrl: m.ctrl, shift: m.shift, alt: m.alt });
  }, [tool, doc, insertInto, change]);

  /* ------------------------------------------------------------ the keyboard */
  const clip = useRef<Clip | null>(null);
  const copy = () => {
    const ids = sel.filter((i) => doc.nodes[i]?.type !== 'page'); if (!ids.length) return;
    const nodes: Record<string, StudioNode> = {};
    ids.forEach((r) => subtree(doc, r).forEach((x) => { nodes[x] = doc.nodes[x]!; }));
    clip.current = { roots: ids, nodes };
    try { window.localStorage.setItem(CLIP_KEY, JSON.stringify(clip.current)); } catch { /* this tab only */ }
  };
  const paste = () => {
    let c = clip.current;
    try { const v = JSON.parse(window.localStorage.getItem(CLIP_KEY) ?? 'null'); if (v?.roots) c = v; } catch { /* the tab's own */ }
    if (!c) return;
    const one = sel.length === 1 ? doc.nodes[sel[0]!] : undefined;
    const target = one ? (isContainer(one) ? one.id : parentOf(doc, one.id)!.id) : root.id;
    const at = one && !isContainer(one) ? doc.nodes[target]!.children!.indexOf(one.id) + 1 : undefined;
    const tmp: SiteDoc = { ...doc, nodes: { ...c.nodes } };
    let d = doc; const made: string[] = [];
    c.roots.forEach((r, i) => { const copyNodes = cloneTree(tmp, r, d.nodes); d = insertNodes(d, target, copyNodes, at === undefined ? undefined : at + i); made.push(copyNodes[0]!.id); });
    change(() => d); setSel(made);
  };
  const zoomBy = useCallback((k: number) => setZoom((z) => Math.min(4, Math.max(0.05, Math.round(z * k * 100) / 100))), []);
  const keyRef = useRef<(k: { key: string; code: string; ctrl: boolean; shift: boolean; alt: boolean }) => void>(() => {});
  keyRef.current = ({ key, code, ctrl, shift }) => {
    const lower = key.toLowerCase();
    if (ctrl && lower === 'z') { setHist((h) => (h ? (shift ? redo(h) : undo(h)) : h)); return; }
    if (ctrl && lower === 'y') { setHist((h) => (h ? redo(h) : h)); return; }
    if (ctrl && (key === '+' || key === '=')) { zoomBy(1.25); return; }
    if (ctrl && (key === '-' || key === '_')) { zoomBy(0.8); return; }
    if (ctrl && key === '0') { setZoom(1); return; }
    if (shift && (code === 'Digit1' || key === '!')) { fitRef.current(); return; }
    if (ctrl && lower === 'c') { copy(); return; }
    if (ctrl && lower === 'x') { copy(); change((d) => removeNodes(d, sel)); setSel([]); return; }
    if (ctrl && lower === 'v') { paste(); return; }
    if (ctrl && lower === 'd') { const r = duplicateNodes(doc, sel.filter((i) => doc.nodes[i]?.type !== 'page')); if (r.ids.length) { change(() => r.doc); setSel(r.ids); } return; }
    if (ctrl && lower === 'g') { const r = wrapInStack(doc, sel.filter((i) => doc.nodes[i]?.type !== 'page')); if (r.id) { change(() => r.doc); setSel([r.id]); } return; }
    if (ctrl) return;
    if (key === 'Delete' || key === 'Backspace') { const ids = sel.filter((i) => doc.nodes[i]?.type !== 'page'); if (ids.length) { change((d) => removeNodes(d, ids)); setSel([]); } return; }
    if (key === 'Escape') {
      if (tool !== 'select') { setTool('select'); return; }
      const p = sel.length ? parentOf(doc, sel[0]!) : undefined;
      setSel(p ? [p.id] : []);
      return;
    }
    if (key === 'Enter') {
      const one = sel.length === 1 ? doc.nodes[sel[0]!] : undefined;
      if (one?.type === 'text') setEditReq({ id: one.id, bp, n: Date.now() });
      else if (one?.children?.length) setSel([one.children[0]!]);
      return;
    }
    if (key === ']' || key === '[') { if (sel.length === 1) change((d) => reorder(d, sel[0]!, key === ']' ? 1 : -1)); return; }
    if (key.startsWith('Arrow')) {
      const step = shift ? 10 : 1;
      const dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0, dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0;
      const free = sel.filter((i) => { const p = resolveStyle(doc.nodes[i]!, bp).position; return p === 'absolute' || p === 'fixed'; });
      if (free.length) change((d) => free.reduce((acc, i) => { const s = resolveStyle(acc.nodes[i]!, bp); return setStyle(acc, [i], bp, { left: (s.left ?? 0) + dx, top: (s.top ?? 0) + dy }); }, d), 'nudge');
      else if (sel.length === 1 && (dx || dy)) change((d) => reorder(d, sel[0]!, dx + dy > 0 ? 1 : -1));
      return;
    }
    if (key === '?') { setSheet('help'); return; }
    if (shift && lower === 'g') { setTool('grid'); return; }
    if (shift && lower === 'i') { setTool('image'); return; }
    const t: Record<string, Tool> = { v: 'select', h: 'hand', f: 'frame', s: 'stack', t: 'text', r: 'rect' };
    if (!shift && t[lower]) setTool(t[lower]!);
  };
  useEffect(() => {
    const typing = (el: Element | null) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable);
    const down = (ev: KeyboardEvent) => {
      if (typing(ev.target as Element) || typing(document.activeElement) || document.querySelector('[role="dialog"]')) return;
      if (ev.key === ' ' && !ev.repeat) { setSpace(true); ev.preventDefault(); return; }
      const mine = ['Delete', 'Backspace', 'Escape', 'Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ']', '[', '?'].includes(ev.key) || ev.ctrlKey || ev.metaKey || /^[a-zA-Z!]$/.test(ev.key);
      if (!mine) return;
      if (ev.ctrlKey || ev.metaKey || ev.key.startsWith('Arrow') || ev.key === 'Backspace') ev.preventDefault();
      keyRef.current({ key: ev.key, code: ev.code, ctrl: ev.ctrlKey || ev.metaKey, shift: ev.shiftKey, alt: ev.altKey });
    };
    const up = (ev: KeyboardEvent) => { if (ev.key === ' ') setSpace(false); };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, []);

  /* ------------------------------------------------------------ the bar */
  const preview = () => {
    const url = URL.createObjectURL(new Blob([renderPage(doc, { title: meta.name })], { type: 'text/html' }));
    window.open(url, '_blank', 'noopener');
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  const status = save === 'saving' ? 'Enregistrement…' : save === 'dirty' ? 'Modifications…' : save === 'error' ? 'Non enregistré' : save === 'conflict' ? 'Modifié ailleurs' : 'Enregistré';
  const scope = useMemo(() => { const s = new Set<string>([root.id]); sel.forEach((i) => pathTo(doc, i).forEach((x) => s.add(x))); return [...s]; }, [sel, doc, root.id]);

  return (
    <div className={`${kit.root} ${e.shell}`}>
      <header className={e.bar}>
        <div className={e.barLeft}>
          <a href="/studio/" className={e.home} aria-label="Les sites" title="Les sites"><Logo height={22} rainbow /></a>
          <span className={e.sep} />
          <input className={e.name} aria-label="Nom du site" value={meta.name} maxLength={80} spellCheck={false}
            onChange={(ev) => setMeta((m) => ({ ...m, name: ev.target.value }))} onBlur={() => { if (!meta.name.trim()) setMeta((m) => ({ ...m, name: saved.current.name })); }}
            onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === 'Escape') (ev.target as HTMLInputElement).blur(); }} />
          <span className={e.status} role="status" data-state={save}>{status}</span>
        </div>
        <div className={e.barMid}>
          <IconBtn icon="undo" label="Annuler" kbd="Ctrl Z" disabled={!canUndo(hist)} onClick={() => setHist((h) => (h ? undo(h) : h))} />
          <IconBtn icon="redo" label="Rétablir" kbd="Ctrl Maj Z" disabled={!canRedo(hist)} onClick={() => setHist((h) => (h ? redo(h) : h))} />
        </div>
        <div className={e.barRight}>
          <button type="button" className={`${kit.btn} ${kit.btnGhost}`} onClick={() => setSheet('versions')}><Icon name="refresh" size={14} />Versions</button>
          <button type="button" className={`${kit.btn} ${kit.btnGhost}`} onClick={preview}><Icon name="eye" size={14} />Aperçu</button>
          <Button className={e.publish} onClick={() => setSheet('publish')}>Publier</Button>
          <IconBtn icon="help" label="Raccourcis" kbd="?" onClick={() => setSheet('help')} />
        </div>
      </header>

      <aside className={e.left} aria-label="Pages et calques">
        <div className={e.tabs} role="tablist">
          <button type="button" role="tab" aria-selected={left === 'pages'} onClick={() => setLeft('pages')}>Pages</button>
          <button type="button" role="tab" aria-selected={left === 'layers'} onClick={() => setLeft('layers')}>Calques</button>
        </div>
        {left === 'pages' ? (
          <ul className={e.pages}>
            {doc.pages.map((p) => <li key={p.id}><button type="button" aria-current="page" className={e.pageRow}><Icon name="home" size={14} /><span>{p.title}</span><small>/</small></button></li>)}
          </ul>
        ) : <Layers doc={doc} sel={sel} setSel={setSel} change={change} onHover={setHover} />}
      </aside>

      <Canvas doc={doc} sel={sel} scope={scope} bp={bp} setBp={setBp} tool={space ? 'hand' : tool} zoom={zoom} setZoom={setZoom} pan={pan} setPan={setPan}
        onFrame={onFrame} editReq={editReq} hover={hover} fitRef={fitRef} onBackground={() => { if (!insertHere()) setSel([]); }}>
        <div className={e.toolbar} role="toolbar" aria-label="Outils">
          {TOOLS.map((t, i) => (
            <span key={t.id} style={{ display: 'contents' }}>
              {i === 2 ? <span className={e.tsep} /> : null}
              <button type="button" className={e.tool} aria-pressed={tool === t.id} aria-label={t.label} title={`${t.label} (${t.key})`} onClick={() => setTool(t.id)}><Icon name={t.icon} size={18} /></button>
            </span>
          ))}
          <span className={e.tsep} />
          <button type="button" className={e.tool} aria-label="Zoom arrière" title="Zoom arrière (Ctrl −)" onClick={() => zoomBy(0.8)}><Icon name="minus" size={18} /></button>
          <button type="button" className={e.zoom} aria-label="Tout voir" title="Tout voir (Maj 1)" onClick={() => fitRef.current()}>{Math.round(zoom * 100)} %</button>
          <button type="button" className={e.tool} aria-label="Zoom avant" title="Zoom avant (Ctrl +)" onClick={() => zoomBy(1.25)}><Icon name="plus" size={18} /></button>
        </div>
        {save === 'conflict' ? (
          <div className={e.conflict}><Notice tone="warn" title="Ce site a été modifié ailleurs." action={<Button variant="ink" icon="refresh" onClick={() => window.location.reload()}>Recharger</Button>}>Vos dernières modifications ne sont pas enregistrées.</Notice></div>
        ) : null}
      </Canvas>

      <aside className={e.right} aria-label="Style">
        <Inspector doc={doc} sel={sel} bp={bp} setBp={setBp} change={change} />
      </aside>

      {sheet === 'publish' ? <PublishSheet id={id} doc={doc} meta={meta} onPublished={(at) => setMeta((m) => ({ ...m, publishedAt: at }))} onClose={() => setSheet('')} /> : null}
      {sheet === 'versions' ? <VersionsSheet id={id} doc={doc} onRestore={(d) => { setHist((h) => (h ? reset(h, d) : h)); setSel([]); }} onClose={() => setSheet('')} /> : null}
      {sheet === 'help' ? (
        <Sheet title="Raccourcis" onClose={() => setSheet('')}>
          <dl className={`${kit.root} ${e.keys}`}>{SHORTCUTS.map(([k, v]) => <div key={k}><dt>{v}</dt><dd><span className={kit.kbd}>{k}</span></dd></div>)}</dl>
        </Sheet>
      ) : null}
    </div>
  );
}

function PublishSheet({ id, doc, meta, onPublished, onClose }: { id: string; doc: SiteDoc; meta: Meta; onPublished: (at: string | null) => void; onClose: () => void }) {
  const [state, setState] = useState<'ask' | 'busy' | 'done' | 'error'>('ask');
  const address = siteAddress(meta);
  async function go() {
    setState('busy');
    const at = await publishSite(id, doc, { '/': renderPage(doc, { title: meta.name }) });
    if (!at) { setState('error'); return; }
    onPublished(at); setState('done');
  }
  async function off() {
    if (!window.confirm('Retirer ce site ? Le modèle de la boutique revient à son adresse.')) return;
    if (await unpublishSite(id)) onPublished(null);
  }
  return (
    <Sheet title="Publier" onClose={onClose}>
      <div className={e.sheetBody}>
        <p className={e.address}><Icon name="globe" size={18} /><b>{address}</b></p>
        {state === 'done' ? (
          <>
            <Notice tone="ok" title="Site publié.">Il est en ligne à son adresse.</Notice>
            <ButtonLink href={`https://${address}/`} target="_blank" rel="noopener" icon="external">Voir le site</ButtonLink>
          </>
        ) : (
          <>
            <p>Ce site remplacera le modèle de la boutique à son adresse.</p>
            {meta.publishedAt ? <p className={e.muted}>Publié {since(meta.publishedAt)}.</p> : null}
            {state === 'error' ? <Notice tone="error">La publication n’a pas pu se faire. Réessayez.</Notice> : null}
            <Button block busy={state === 'busy'} onClick={() => void go()}>Publier maintenant</Button>
            {meta.publishedAt ? <Button variant="quiet" onClick={() => void off()}>Retirer la publication</Button> : null}
          </>
        )}
      </div>
    </Sheet>
  );
}

function VersionsSheet({ id, doc, onRestore, onClose }: { id: string; doc: SiteDoc; onRestore: (d: SiteDoc) => void; onClose: () => void }) {
  const [list, setList] = useState<StudioVersion[] | null>(null);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const load = useCallback(() => { void listVersions(id).then((l) => setList(l ?? [])); }, [id]);
  useEffect(load, [load]);
  async function keep() {
    setBusy('save');
    const ok = await saveVersion(id, label.trim() || 'Version', doc);
    setBusy(''); setMsg(ok ? 'Version enregistrée.' : 'La version n’a pas pu être enregistrée.');
    if (ok) { setLabel(''); load(); }
  }
  async function restore(v: StudioVersion) {
    setBusy(v.id);
    const d = await getVersion(v.id);
    setBusy('');
    if (!d) { setMsg('Cette version n’a pas pu être ouverte.'); return; }
    onRestore(readDoc(d)); onClose();
  }
  return (
    <Sheet title="Versions" onClose={onClose}>
      <div className={`${kit.root} ${e.sheetBody}`}>
        <div className={e.inline}>
          <input className={`${kit.input} ${e.big}`} aria-label="Nom de la version" placeholder="Nom de la version" value={label} maxLength={80} onChange={(ev) => setLabel(ev.target.value)} onKeyDown={(ev) => { if (ev.key === 'Enter') void keep(); }} />
          <button type="button" className={`${kit.btn} ${kit.btnPrimary} ${kit.btnLg}`} disabled={busy === 'save'} onClick={() => void keep()}>Enregistrer</button>
        </div>
        {msg ? <p className={e.muted} role="status">{msg}</p> : null}
        {!list ? <CloudLoader /> : !list.length ? <p className={e.muted}>Aucune version pour l’instant.</p> : (
          <ul className={e.versions}>
            {list.map((v) => (
              <li key={v.id}>
                <span><b>{v.label || 'Version'}</b><small>{new Date(v.createdAt).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></span>
                <button type="button" className={kit.btn} disabled={busy === v.id} onClick={() => void restore(v)}>Restaurer</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

export { BREAKPOINTS };
