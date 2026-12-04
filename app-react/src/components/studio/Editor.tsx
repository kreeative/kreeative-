'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Icon, Logo, type IconName } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import {
  BREAKPOINTS, cloneTree, COMP_PAGE, duplicateNodes, editingRoot, homePage, insertNodes, isContainer, makeNode, moveNode, pageOf, parentOf, pathTo, readDoc, removeNodes,
  reorder, resolveStyle, setStyle, subtree, updateNode, wrapInStack, type Breakpoint, type SiteDoc, type Style, type StudioNode,
} from '@/lib/studio/doc';
import { build, type InsertId } from '@/lib/studio/blocks';
import { type StoreData } from '@/lib/studio/jehre';
import { canRedo, canUndo, createHistory, push, redo, reset, undo, type History } from '@/lib/studio/history';
import { nodeCode, pageAt, renderSite } from '@/lib/studio/render';
import { createComponent, isCompPage, makeInstance, primaryRoot, syncComponents } from '@/lib/studio/assets';
import {
  fetchStoreData, getSite, getVersion, listVersions, publishSite, saveSite, saveSiteOnLeave, saveVersion, siteAddress, since, unpublishSite, type StudioVersion,
} from '@/lib/studio/api';
import { AccessGate, Gate, SmallScreen, useStudioAccess, useWide } from './Gate';
import { Canvas, type FrameMsg } from './Canvas';
import { Layers } from './Layers';
import { Inspector } from './Inspector';
import { Resources } from './Resources';
import { Insert } from './Insert';
import { IconBtn, Seg, kit } from './Kit';
import { Pages } from './Pages';
import { PageSettings, SiteSettings } from './PageSettings';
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
/** a text whose words come from her store (or a promo's {code}): written in the panel, not in place */
const LIVE_ROLES = ['name', 'price', 'desc', 'count', 'promo'];
export const editableInPlace = (n: StudioNode | undefined): boolean => n?.type === 'text' && !LIVE_ROLES.includes(n.role ?? '');
/** what is put straight on the page goes into a section of its own (the page's margins), except these */
const NO_SECTION: InsertId[] = ['promo', 'frame', 'stack', 'grid', 'divider'];

export const SHORTCUTS: [string, string][] = [
  ['V', 'Sélection'], ['H · Espace', 'Main'], ['F', 'Cadre'], ['S', 'Stack'], ['Maj G', 'Grille'], ['T', 'Texte'], ['Maj I', 'Image'], ['R', 'Rectangle'],
  ['Ctrl Z', 'Annuler'], ['Ctrl Maj Z', 'Rétablir'], ['Ctrl C · Ctrl V', 'Copier, coller'], ['Ctrl D', 'Dupliquer'], ['Suppr', 'Supprimer'],
  ['Ctrl G', 'Mettre dans une stack'], [']  [', 'Avancer, reculer'], ['Flèches', 'Déplacer (Maj : 10 px)'], ['Entrée', 'Modifier le texte'],
  ['Échap', 'Sélectionner le parent'], ['Ctrl Alt K', 'Créer un composant'], ['Ctrl +  Ctrl −', 'Zoom'], ['Maj 1', 'Tout voir'], ['Ctrl 0', 'Zoom 100 %'], ['?', 'Raccourcis'],
];

type SaveState = 'saved' | 'saving' | 'dirty' | 'conflict' | 'error';
interface Meta { name: string; slug: string; storeId: string; customDomain: string | null; publishedAt: string | null }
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
  const [meta, setMeta] = useState<Meta>({ name: '', slug: '', storeId: '', customDomain: null, publishedAt: null });
  const base = useRef<string | null>(null);
  const saved = useRef<{ doc: SiteDoc | null; name: string }>({ doc: null, name: '' });
  useEffect(() => {
    void getSite(id).then((s) => {
      if (s === null) { setState('missing'); return; }
      const doc = readDoc(s.doc);
      base.current = s.updatedAt;
      saved.current = { doc, name: s.name };
      setMeta({ name: s.name, slug: s.slug, storeId: s.storeId, customDomain: s.customDomain, publishedAt: s.publishedAt });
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
  /* the page in the canvas (« Pages »): one gone (undo, delete) gives the home page */
  const [pageWanted, setPageWanted] = useState<string>(() => homePage(doc).id);
  const page = pageOf(doc, pageWanted);
  const pageId = page.id;
  const root = doc.nodes[page.root]!;
  editingRoot(root.id);
  const [selRaw, setSel] = useState<string[]>([]);
  const setPage = useCallback((id: string) => { setPageWanted(id); setSel([]); }, []);
  const sel = useMemo(() => selRaw.filter((i) => doc.nodes[i]), [selRaw, doc]);
  const [bp, setBp] = useState<Breakpoint>('base');
  const [tool, setTool] = useState<Tool>('select');
  const [left, setLeft] = useState<'pages' | 'layers' | 'insert' | 'res'>('layers');
  /* « Lire les effets »: the frames play the effects (else: their final state) */
  const [play, setPlay] = useState(false);
  /* a component being edited (the canvas shows its primary): the page to come back to, the variant shown */
  const editingComp = isCompPage(pageId) ? pageId.slice(5) : null;
  const backTo = useRef<string>(homePage(doc).id);
  const [variant, setVariant] = useState<'default' | 'hover' | 'phone'>('default');
  const [codeOf, setCodeOf] = useState<string | null>(null);
  /* her store (the Jehre blocks): read once, never written */
  const [data, setData] = useState<StoreData | null>(null);
  useEffect(() => { let on = true; void fetchStoreData(meta.slug, meta.storeId).then((d) => { if (on) setData(d); }); return () => { on = false; }; }, [meta.slug, meta.storeId]);
  const [zoom, setZoom] = useState(0.4);
  const [pan, setPan] = useState({ x: 40, y: 72 });
  const [editReq, setEditReq] = useState<{ id: string; bp: Breakpoint; n: number } | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'' | 'publish' | 'versions' | 'help' | 'page' | 'site' | 'code'>('');
  const [settingsOf, setSettingsOf] = useState<string>('');
  const [save, setSave] = useState<SaveState>('saved');
  const [space, setSpace] = useState(false);
  const fitRef = useRef<() => void>(() => {});

  /* every change: the instances of a changed component follow its primary */
  const change = useCallback((fn: (d: SiteDoc) => SiteDoc, key: string | null = null) => {
    setHist((h) => (h ? push(h, syncComponents(fn(h.present), h.present), key) : h));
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
  /** Puts an element (or a block) into `container`: placed freely in a free frame (at `off`), else in the flow (at
   *  `index`, the end when none). `size`: a box drawn on the canvas. */
  const insertItem = useCallback((id: InsertId, container: string, o: { off?: [number, number]; size?: { w: number; h: number }; index?: number; icon?: string; made?: StudioNode[] } = {}) => {
    const c = doc.nodes[container]; if (!c || !isContainer(c)) return;
    const made = o.made ?? build(id, doc.nodes, data);
    if (!made.length) return;
    const top = made[0]!;
    if (o.icon) top.icon = o.icon;
    const cs = resolveStyle(c, 'base');
    const free = (cs.layout ?? 'none') === 'none' && c.type !== 'page';
    const b = top.style.base;
    if (free) top.style.base = { ...b, position: 'absolute', left: Math.max(0, o.off?.[0] ?? 20), top: Math.max(0, o.off?.[1] ?? 20) };
    else if (id === 'frame') top.style.base = { ...b, widthMode: 'fill', heightMode: 'fixed', height: 320 };
    if ((id === 'stack' || id === 'grid') && !o.size) top.style.base = { ...top.style.base, minH: 120 };
    if (o.size) {
      const sized: Style = { widthMode: 'fixed', width: o.size.w };
      if (top.type !== 'text') Object.assign(sized, { heightMode: 'fixed', height: o.size.h, minH: undefined });
      top.style.base = { ...top.style.base, ...sized };
    }
    let nodes = made;
    // what is put straight on the page goes into a section of its own, with the page's margins
    if (c.type === 'page' && !NO_SECTION.includes(id) && !o.size && !o.made) {
      const sec = makeNode('stack', { ...doc.nodes, ...Object.fromEntries(made.map((n) => [n.id, 1])) }, { name: 'Section', tag: 'section' });
      sec.style = { base: { ...sec.style.base, padT: 64, padB: 64, padL: 40, padR: 40, gap: 16 }, phone: { padL: 20, padR: 20, padT: 48, padB: 48 } };
      sec.children = [top.id];
      nodes = [sec, ...made];
    }
    change((d) => insertNodes(d, container, nodes, o.index));
    setSel([top.id]); setTool('select');
    if (top.type === 'text') setEditReq({ id: top.id, bp, n: Date.now() });
  }, [doc, change, bp, data]);
  /** where « Insérer » puts a new element: into the selected container, just after the selected element, else at the
   *  end of the page */
  const insertTarget = useCallback((): { container: string; index?: number } => {
    // in a component: into its primary (never beside it on its page)
    const home = editingComp ? primaryRoot(doc, editingComp)?.id ?? root.id : root.id;
    let one = sel.length === 1 ? doc.nodes[sel[0]!] : undefined;
    // inside an instance: just after the instance
    while (one?.master && !one.instance) one = parentOf(doc, one.id);
    if (!one || one.type === 'page') return { container: home };
    if (isContainer(one) && !one.block && !one.role && !one.instance) return { container: one.id };
    const p = parentOf(doc, one.id);
    return p ? { container: p.id, index: p.children!.indexOf(one.id) + 1 } : { container: home };
  }, [sel, doc, root.id, editingComp]);
  /** an instance of a component, where « Insérer » puts things */
  const insertInstance = useCallback((compId: string) => {
    if (editingComp) return;
    const t = insertTarget();
    insertItem('stack', t.container, { index: t.index, made: makeInstance(doc, compId) });
  }, [editingComp, insertTarget, insertItem, doc]);
  /** « Créer un composant » (Ctrl Alt K) */
  const makeComponent = useCallback(() => {
    const ids = sel.filter((i) => doc.nodes[i] && doc.nodes[i]!.type !== 'page');
    if (!ids.length || editingComp) return;
    const r = createComponent(doc, ids);
    if (!r.id) return;
    change(() => r.doc);
    setSel([r.id]);
    setLeft('res');
  }, [sel, doc, editingComp, change]);
  /** « Modifier le composant »: its primary in the canvas */
  const editComponent = useCallback((compId: string) => {
    if (!doc.components?.[compId]) return;
    if (!editingComp) backTo.current = pageId;
    setVariant('default'); setBp('base');
    setPageWanted(COMP_PAGE + compId);
    const pr = primaryRoot(doc, compId);
    setSel(pr ? [pr.id] : []);
  }, [doc, editingComp, pageId]);
  const leaveComponent = useCallback(() => { setPageWanted(backTo.current); setSel([]); setVariant('default'); }, []);
  const insertFromPanel = useCallback((id: InsertId, icon?: string) => { const t = insertTarget(); insertItem(id, t.container, { index: t.index, icon }); }, [insertTarget, insertItem]);
  /** with an insertion tool, a click on the grey canvas: into the selected container, else the page */
  const insertHere = useCallback(() => {
    if (!INSERT.includes(tool)) return false;
    const one = sel.length === 1 ? doc.nodes[sel[0]!] : undefined;
    const target = one ? (isContainer(one) ? one.id : parentOf(doc, one.id)?.id ?? root.id) : root.id;
    insertItem(tool as InsertId, target);
    return true;
  }, [tool, sel, doc, root.id, insertItem]);

  /** an index among the children in the flow (the canvas counts only those, at its size) → an index among all */
  const flowAt = useCallback((d: SiteDoc, parent: string, moving: string | null, index: number, fbp: Breakpoint): number => {
    const others = d.nodes[parent]!.children!.filter((c) => c !== moving);
    const flow = others.filter((c) => { const n = d.nodes[c]; if (!n || n.hidden) return false; const st = resolveStyle(n, fbp); return st.position !== 'absolute' && st.position !== 'fixed' && st.visible !== false; });
    return index < flow.length ? others.indexOf(flow[index]!) : flow.length ? others.indexOf(flow[flow.length - 1]!) + 1 : others.length;
  }, []);

  /* ------------------------------------------------------------ what the canvas says */
  const onFrame = useCallback((fbp: Breakpoint, m: FrameMsg) => {
    if (m.t === 'down') {
      setBp(fbp);
      if (INSERT.includes(tool)) {
        let i = m.path.length - 1;
        while (i > 0 && !isContainer(doc.nodes[m.path[i]!])) i--;
        insertItem(tool as InsertId, m.path[i]!, { off: m.offs[i] });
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
      if (editableInPlace(doc.nodes[deep])) setEditReq({ id: deep, bp: fbp, n: Date.now() });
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
      const at = flowAt(doc, p.id, m.id, m.index, fbp);
      if (p.children!.indexOf(m.id) === at) return;
      change((d) => moveNode(d, m.id, p.id, at));
    } else if (m.t === 'reparent') {
      // into another container: in its flow (its own sizes' positions go), or placed freely where it was let go
      if (!doc.nodes[m.parent] || !doc.nodes[m.id]) return;
      change((d) => {
        const at = m.free ? undefined : flowAt(d, m.parent, m.id, m.index, fbp);
        let x = moveNode(d, m.id, m.parent, at);
        if (x === d) return d;
        const off: Style = { position: undefined, left: undefined, top: undefined, right: undefined, bottom: undefined };
        x = setStyle(x, [m.id], 'base', m.free ? { ...off, position: 'absolute', left: Math.max(0, m.left), top: Math.max(0, m.top) } : off);
        for (const b of ['tablet', 'phone'] as const) if (x.nodes[m.id]!.style[b]) x = setStyle(x, [m.id], b, off);
        return x;
      });
      setSel([m.id]);
    } else if (m.t === 'draw') {
      // a box drawn with an insertion tool: the element at that size, there
      if (!INSERT.includes(tool)) return;
      insertItem(tool as InsertId, m.parent, { off: [m.x, m.y], size: { w: m.w, h: m.h }, index: flowAt(doc, m.parent, null, m.index, fbp) });
    } else if (m.t === 'key') keyRef.current({ key: m.key, code: m.code, ctrl: m.ctrl, shift: m.shift, alt: m.alt });
  }, [tool, doc, insertItem, change, flowAt]);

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
  keyRef.current = ({ key, code, ctrl, shift, alt }) => {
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
    if (ctrl && alt && lower === 'k') { makeComponent(); return; }
    if (ctrl) return;
    if (key === 'Delete' || key === 'Backspace') { const ids = sel.filter((i) => doc.nodes[i]?.type !== 'page'); if (ids.length) { change((d) => removeNodes(d, ids)); setSel([]); } return; }
    if (key === 'Escape') {
      if (tool !== 'select') { setTool('select'); return; }
      if (editingComp && (!sel.length || sel.includes(primaryRoot(doc, editingComp)?.id ?? ''))) { leaveComponent(); return; }
      const p = sel.length ? parentOf(doc, sel[0]!) : undefined;
      setSel(p ? [p.id] : []);
      return;
    }
    if (key === 'Enter') {
      const one = sel.length === 1 ? doc.nodes[sel[0]!] : undefined;
      if (one && editableInPlace(one)) setEditReq({ id: one.id, bp, n: Date.now() });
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
  /* « Aperçu »: a new tab showing the page being edited; its links between pages work (each page is drawn when it
     is asked, in a fresh frame, as her address would serve it), an address of the web opens in another tab */
  const preview = () => {
    const w = window.open('', '_blank');
    if (!w) return;
    const o = { title: meta.name, data: data ?? { slug: meta.slug, fiche: null, promos: [], serviceCats: [] }, withStore: true };
    const d0 = doc;
    w.document.write('<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Aperçu</title>'
      + '<style>html,body{margin:0;height:100%;background:#fff}iframe{display:block;width:100%;height:100%;border:0}</style></head><body></body></html>');
    w.document.close();
    const show = (address: string, current: string) => {
      const u = new URL(address, 'https://site.invalid' + current);
      const html = pageAt(d0, u.pathname + u.search, o) ?? pageAt(d0, '/', o)!;
      const path = pageAt(d0, u.pathname + u.search, o) ? u.pathname : '/';
      const t = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '';
      w.document.title = t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
      const old = w.document.querySelector('iframe');
      const fr = w.document.createElement('iframe');
      fr.title = 'Aperçu';
      fr.srcdoc = html;
      fr.addEventListener('load', () => {
        const cd = fr.contentDocument; if (!cd) return;
        if (u.hash) cd.getElementById(u.hash.slice(1))?.scrollIntoView();
        cd.addEventListener('click', (ev) => {
          const a = (ev.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
          if (!a || ev.defaultPrevented) return;
          const href = a.getAttribute('href') ?? '';
          if (href.startsWith('#')) return;
          ev.preventDefault();
          if (/^(https?:|mailto:|tel:)/i.test(href)) { w.open(href, '_blank', 'noopener'); return; }
          const to = new URL(href, 'https://site.invalid' + path);
          if (to.pathname === path && !to.search && to.hash) { cd.getElementById(to.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }); return; }
          show(href, path);
        });
      });
      w.document.body.appendChild(fr);
      old?.remove();
    };
    show(page.kind === 'product' ? `/produits/${page.preview ? `?p=${encodeURIComponent(page.preview)}` : ''}` : page.path, '/');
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
          <button type="button" role="tab" aria-selected={left === 'insert'} onClick={() => setLeft('insert')}>Insérer</button>
          <button type="button" role="tab" aria-selected={left === 'res'} onClick={() => setLeft('res')}>Ressources</button>
        </div>
        {left === 'res' ? (
          <Resources doc={doc} change={change} sel={sel} editing={editingComp} onInsert={insertInstance} onEdit={editComponent} onCreate={makeComponent} />
        ) : left === 'insert' ? <Insert data={data} onInsert={(it) => insertFromPanel(it)} onIcon={(name) => insertFromPanel('icon', name)} /> : left === 'pages' ? (
          <Pages doc={doc} pageId={pageId} setPage={setPage} change={change} data={data}
            onSettings={(pid) => { setSettingsOf(pid); setSheet('page'); }} onSite={() => setSheet('site')} />
        ) : <Layers doc={doc} pageId={pageId} sel={sel} setSel={setSel} change={change} onHover={setHover} />}
      </aside>

      <Canvas doc={doc} pageId={pageId} sel={sel} scope={scope} bp={bp} setBp={setBp} tool={space ? 'hand' : tool} zoom={zoom} setZoom={setZoom} pan={pan} setPan={setPan}
        onFrame={onFrame} editReq={editReq} hover={hover} fitRef={fitRef} onBackground={() => { if (!insertHere()) setSel([]); }} data={data}
        play={play} hold={editingComp && variant === 'hover' ? [primaryRoot(doc, editingComp)?.id ?? ''] : []}>
        {editingComp ? (
          <div className={e.compBar} role="region" aria-label="Composant en cours">
            <Icon name="template" size={16} />
            <b>{doc.components?.[editingComp]?.name}</b>
            <Seg label="Variante" value={variant} onChange={(v) => { setVariant(v); setBp(v === 'phone' ? 'phone' : 'base'); const pr = primaryRoot(doc, editingComp); if (pr) setSel([pr.id]); }}
              options={[{ value: 'default', label: 'Défaut' }, { value: 'hover', label: 'Survol' }, { value: 'phone', label: 'Téléphone' }]} />
            <button type="button" className={`${kit.btn} ${kit.btnPrimary}`} onClick={leaveComponent}>Terminer</button>
          </div>
        ) : null}
        <div className={e.toolbar} role="toolbar" aria-label="Outils">
          {TOOLS.map((t, i) => (
            <span key={t.id} style={{ display: 'contents' }}>
              {i === 2 ? <span className={e.tsep} /> : null}
              <button type="button" className={e.tool} aria-pressed={tool === t.id} aria-label={t.label} title={`${t.label} (${t.key})`} onClick={() => setTool(t.id)}><Icon name={t.icon} size={18} /></button>
            </span>
          ))}
          <span className={e.tsep} />
          <button type="button" className={e.tool} aria-pressed={play} aria-label="Lire les effets" title="Lire les effets" onClick={() => setPlay((v) => !v)}><Icon name="sparkle" size={18} /></button>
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
        <Inspector doc={doc} sel={sel} bp={bp} setBp={setBp} change={change} data={data} select={setSel} pageId={pageId} onPageSettings={() => { setSettingsOf(pageId); setSheet('page'); }}
          onCode={() => { if (sel.length === 1) { setCodeOf(sel[0]!); setSheet('code'); } }} onEditComp={editComponent} />
      </aside>

      {sheet === 'publish' ? <PublishSheet id={id} doc={doc} meta={meta} data={data} onPublished={(at) => setMeta((m) => ({ ...m, publishedAt: at }))} onClose={() => setSheet('')} /> : null}
      {sheet === 'page' ? <PageSettings doc={doc} pageId={settingsOf || pageId} change={change} data={data} siteName={meta.name} address={siteAddress(meta)} onClose={() => setSheet('')} /> : null}
      {sheet === 'site' ? <SiteSettings doc={doc} change={change} onClose={() => setSheet('')} /> : null}
      {sheet === 'code' && codeOf && doc.nodes[codeOf] ? <CodeSheet doc={doc} id={codeOf} pageId={pageId} data={data} onClose={() => setSheet('')} /> : null}
      {sheet === 'versions' ? <VersionsSheet id={id} doc={doc} onRestore={(d) => { setHist((h) => (h ? reset(h, d) : h)); setSel([]); }} onClose={() => setSheet('')} /> : null}
      {sheet === 'help' ? (
        <Sheet title="Raccourcis" onClose={() => setSheet('')}>
          <dl className={`${kit.root} ${e.keys}`}>{SHORTCUTS.map(([k, v]) => <div key={k}><dt>{v}</dt><dd><span className={kit.kbd}>{k}</span></dd></div>)}</dl>
        </Sheet>
      ) : null}
    </div>
  );
}

/** « Code »: what an element gives once published, its HTML and its CSS; read only, to copy. */
function CodeSheet({ doc, id, pageId, data, onClose }: { doc: SiteDoc; id: string; pageId: string; data: StoreData | null; onClose: () => void }) {
  const code = useMemo(() => nodeCode(doc, id, { pageId, data }), [doc, id, pageId, data]);
  const [copied, setCopied] = useState('');
  const copy = (what: 'HTML' | 'CSS', text: string) => { void navigator.clipboard?.writeText(text).then(() => setCopied(what), () => setCopied('')); };
  return (
    <Sheet title="Code" sub={doc.nodes[id]?.name} onClose={onClose} expandable>
      <div className={`${kit.root} ${e.codeSheet}`}>
        {(['HTML', 'CSS'] as const).map((k) => (
          <section key={k} aria-label={k}>
            <div className={e.codeHead}><h3>{k}</h3><button type="button" className={kit.btn} onClick={() => copy(k, k === 'HTML' ? code.html : code.css)}><Icon name="copy" size={14} />{copied === k ? 'Copié' : 'Copier'}</button></div>
            <textarea className={e.code} readOnly spellCheck={false} aria-label={`${k} généré`} value={k === 'HTML' ? code.html : code.css} rows={k === 'HTML' ? 10 : 14} />
          </section>
        ))}
        <p className={kit.hint}>Lecture seule : il change avec le design.</p>
      </div>
    </Sheet>
  );
}

function PublishSheet({ id, doc, meta, data, onPublished, onClose }: { id: string; doc: SiteDoc; meta: Meta; data: StoreData | null; onPublished: (at: string | null) => void; onClose: () => void }) {
  const [state, setState] = useState<'ask' | 'busy' | 'done' | 'error'>('ask');
  const address = siteAddress(meta);
  const site = useMemo(() => renderSite(doc, { title: meta.name, data: data ?? { slug: meta.slug, fiche: null, promos: [], serviceCats: [] }, origin: `https://${address}` }), [doc, meta.name, meta.slug, data, address]);
  const count = Object.keys(site.pages).length;
  const products = Object.keys(site.pages).filter((p) => p.startsWith('/produits/') && p !== '/produits/').length;
  async function go() {
    setState('busy');
    const at = await publishSite(id, doc, site.pages);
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
            <p className={e.muted}>{count} page{count > 1 ? 's' : ''}{products ? `, dont ${products} page${products > 1 ? 's' : ''} produit` : ''}.{site.mode === 'one' ? ' Plus de 40 : les produits partagent une page.' : ''}</p>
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
