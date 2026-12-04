'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Icon, Logo, type IconName } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import { Toast } from '@/components/ui/Toast';
import { DUR, reduced, tween, useLatched, usePill } from '@/lib/motion';
import {
  BREAKPOINTS, cloneTree, COMP_PAGE, duplicateNodes, editingRoot, homePage, insertNodes, isContainer, makeNode, moveNode, pageOf, parentOf, pathTo, readDoc, removeNodes,
  reorder, resolveStyle, setStyle, subtree, toEdge, updateNode, wrapInStack, type Breakpoint, type Fill, type SiteDoc, type Style, type StudioNode,
} from '@/lib/studio/doc';
import { build, SECTION_ITEMS, type InsertId } from '@/lib/studio/blocks';
import { entriesCsv, entryTitle, type FormEntry } from '@/lib/studio/widgets';
import { type StoreData } from '@/lib/studio/jehre';
import { canRedo, canUndo, createHistory, push, redo, reset, undo, type History } from '@/lib/studio/history';
import { nodeCode, pageAt, renderSite, widgetPlace } from '@/lib/studio/render';
import { createComponent, detachInstance, instanceOf, isCompPage, makeInstance, primaryRoot, syncComponents } from '@/lib/studio/assets';
import { cleanRich, isRich, richText } from '@/lib/studio/rich';
import { toPathPoints } from '@/lib/studio/vector';
import { addMedia, kindOf, replaceMedia, type MediaItem } from '@/lib/studio/library';
import { FILE_ERROR, UPLOAD_ERROR, uploadFile, uploadPhoto, uploadVideo, VIDEO_ERROR } from '@/lib/media';
import {
  deleteEntries, fetchStoreData, getSite, getVersion, listEntries, listVersions, myUserId, publishSite, saveSite, saveSiteOnLeave, saveVersion, siteAddress, since, unpublishSite, type StudioVersion,
} from '@/lib/studio/api';
import { AccessGate, Gate, SmallScreen, useStudioAccess, useWide } from './Gate';
import { Canvas, X, type FrameApi, type FrameMsg, type Rect } from './Canvas';
import { Layers } from './Layers';
import { Inspector, type AlignHow } from './Inspector';
import { Resources } from './Resources';
import { Insert } from './Insert';
import { ActionMenu, ContextMenu, IconBtn, Pick, Seg, kit, type MenuItem } from './Kit';
import { Pages } from './Pages';
import { CmsPanel, CollectionSheet } from './Cms';
import { cmsPageNodes, linkCards } from '@/lib/studio/blocks';
import { addPage, cmsTemplates, updatePage } from '@/lib/studio/doc';
import { collectionOf, publishedItems } from '@/lib/studio/cms';
import { PageSettings, SiteSettings } from './PageSettings';
import { Tooltips } from './Tooltips';
import type { Shown } from './Widgets';
import e from './editor.module.css';

export type Tool = 'select' | 'hand' | 'frame' | 'stack' | 'grid' | 'text' | 'image' | 'rect' | 'oval' | 'polygon' | 'star' | 'pen';
export const TOOLS: { id: Tool; label: string; icon: IconName; key: string }[] = [
  { id: 'select', label: 'Sélection', icon: 'cursor', key: 'V' },
  { id: 'hand', label: 'Main', icon: 'hand', key: 'H' },
  { id: 'frame', label: 'Cadre', icon: 'frame', key: 'F' },
  { id: 'stack', label: 'Stack', icon: 'stackRows', key: 'S' },
  { id: 'grid', label: 'Grille', icon: 'gridCells', key: 'Maj G' },
  { id: 'text', label: 'Texte', icon: 'type', key: 'T' },
  { id: 'image', label: 'Image', icon: 'image', key: 'Maj I' },
  { id: 'rect', label: 'Rectangle', icon: 'square', key: 'R' },
  { id: 'oval', label: 'Ovale', icon: 'oval', key: 'O' },
  { id: 'polygon', label: 'Polygone', icon: 'polygon', key: 'Maj P' },
  { id: 'star', label: 'Étoile', icon: 'star', key: 'Maj S' },
  { id: 'pen', label: 'Plume', icon: 'pen', key: 'P' },
];
const INSERT: Tool[] = ['frame', 'stack', 'grid', 'text', 'image', 'rect', 'oval', 'polygon', 'star'];
/** a text whose words come from her store (or a promo's {code}): written in the panel, not in place */
const LIVE_ROLES = ['name', 'price', 'desc', 'count', 'promo'];
export const editableInPlace = (n: StudioNode | undefined): boolean => n?.type === 'text' && !LIVE_ROLES.includes(n.role ?? '') && n.widget?.kind !== 'counter' && !n.bind?.text;
/** what is put straight on the page goes into a section of its own (the page's margins), except these (and the
 *  ready-made sections) */
const NO_SECTION: InsertId[] = ['promo', 'frame', 'stack', 'grid', 'divider', 'spacer', ...SECTION_ITEMS.map((x) => x.id)];
const isSection = (id: InsertId) => SECTION_ITEMS.some((x) => x.id === id);

export const SHORTCUTS: [string, string][] = [
  ['V', 'Sélection'], ['H · Espace', 'Main'], ['F', 'Cadre'], ['S', 'Stack'], ['Maj G', 'Grille'], ['T', 'Texte'], ['Maj I', 'Image'], ['R', 'Rectangle'], ['O', 'Ovale'], ['Maj P', 'Polygone'], ['Maj S', 'Étoile'], ['P', 'Plume'],
  ['Ctrl Z', 'Annuler'], ['Ctrl Maj Z', 'Rétablir'], ['Ctrl X · C · V', 'Couper, copier, coller'], ['Ctrl D', 'Dupliquer'], ['Suppr', 'Supprimer'],
  ['Ctrl G', 'Mettre dans une stack'], [']  [', 'Avancer, reculer'], ['Ctrl ]  Ctrl [', 'Premier plan, arrière-plan'], ['Flèches', 'Déplacer (Maj : 10 px)'], ['Entrée', 'Modifier le texte'],
  ['Ctrl B · I · U', 'Gras, italique, souligné (en écrivant)'], ['Échap', 'Sélectionner le parent'], ['Ctrl Alt K', 'Créer un composant'], ['Clic droit', 'Menu de l’élément'],
  ['Alt', 'Distances'], ['Alt + poignée', 'Depuis le centre'], ['Maj + poignée', 'Garder les proportions'],
  ['Ctrl +  Ctrl −', 'Zoom'], ['Maj 1', 'Tout voir'], ['Maj 2', 'Zoom sur la sélection'], ['Ctrl 0', 'Zoom 100 %'], ['Maj R', 'Règles'], ['Ctrl \\', 'Masquer les panneaux'], ['?', 'Raccourcis'],
];

type SaveState = 'saved' | 'saving' | 'dirty' | 'conflict' | 'error';
interface Meta { name: string; slug: string; storeId: string; customDomain: string | null; publishedAt: string | null }
interface Clip { roots: string[]; nodes: Record<string, StudioNode> }
const CLIP_KEY = 'jehre-studio-clipboard';
const RULERS_KEY = 'jehre-studio-rulers';
type Marks = { b: boolean; i: boolean; u: boolean; s: boolean; ul: boolean; ol: boolean; q: boolean };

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
  const [left, setLeft] = useState<'pages' | 'layers' | 'insert' | 'res' | 'cms'>('layers');
  /* « CMS »: the collection open in its full panel */
  const [cmsOpen, setCmsOpen] = useState<string>('');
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
  const [sheet, setSheet] = useState<'' | 'publish' | 'versions' | 'help' | 'page' | 'site' | 'code' | 'entries' | 'cms'>('');
  /* the canvas: which tab, question or slide each interactive block shows (never saved); a part selected shows its own */
  const [shown, setShown] = useState<Shown>({});
  const showAt = useCallback((wid: string, i: number) => setShown((m) => ({ ...m, [wid]: i })), []);
  const [settingsOf, setSettingsOf] = useState<string>('');
  const [save, setSave] = useState<SaveState>('saved');
  const [space, setSpace] = useState(false);
  const fitRef = useRef<() => void>(() => {});
  const apiRef = useRef<FrameApi | null>(null);
  const shell = useRef<HTMLDivElement>(null);
  /* the canvas: rulers, Alt held, the selection's box, a drag going on, a right-click menu, a text being written */
  const [rulers, setRulers] = useState(false);
  useEffect(() => { try { setRulers(window.localStorage.getItem(RULERS_KEY) === '1'); } catch { /* off */ } }, []);
  const toggleRulers = useCallback(() => setRulers((v) => { try { window.localStorage.setItem(RULERS_KEY, v ? '0' : '1'); } catch { /* this visit */ } return !v; }), []);
  const [alt, setAlt] = useState(false);
  const [selBox, setSelBox] = useState<Rect | null>(null);
  const [busyCanvas, setBusyCanvas] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [writing, setWriting] = useState<string | null>(null);
  const [marks, setMarks] = useState<Marks | null>(null);
  const [linkAsk, setLinkAsk] = useState(false);
  const [pathing, setPathing] = useState<string | null>(null);
  const [reveal, setReveal] = useState<{ group: string; n: number } | null>(null);
  const [renameReq, setRenameReq] = useState<{ id: string; n: number } | null>(null);
  const [note, setNote] = useState('');
  useEffect(() => { if (!note) return; const t = window.setTimeout(() => setNote(''), 5000); return () => window.clearTimeout(t); }, [note]);
  const shownNote = useLatched(note || null);
  /* motion on the canvas: what goes fades out where it was (a copy, 140 ms), what comes fades in (after its render) */
  const [toast, setToast] = useState<{ text: string; undo: boolean; n: number } | null>(null);
  const [appearing, setAppearing] = useState<{ ids: string[]; how: 'fade' | 'drop'; n: number } | null>(null);
  const [bare, setBare] = useState(false);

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

  /* ------------------------------------------------------------ media: sent to her storage folder, kept in « Médias » */
  const upload = useCallback(async (f: File, kind: 'image' | 'video' | 'file'): Promise<string | null> => {
    const uid = myUserId();
    const r = kind === 'video' ? await uploadVideo(f, uid) : kind === 'file' ? await uploadFile(f, uid) : await uploadPhoto(f, uid);
    if (!r.ok) { setNote((kind === 'video' ? VIDEO_ERROR : kind === 'file' ? FILE_ERROR : UPLOAD_ERROR)[r.error]); return null; }
    change((d) => addMedia(d, { url: r.url, kind, name: f.name || 'Fichier', size: f.size || undefined }));
    return r.url;
  }, [change]);
  const replaceAsset = useCallback(async (from: string, f: File) => {
    const kind = f.type.startsWith('video/') ? 'video' : 'image';
    const url = await upload(f, kind);
    if (url) change((d) => replaceMedia(d, from, { url, kind, name: f.name || 'Fichier', size: f.size || undefined }));
  }, [upload, change]);

  /* ------------------------------------------------------------ inserting */
  /** Puts an element (or a block) into `container`: placed freely in a free frame (at `off`), else in the flow (at
   *  `index`, the end when none). `size`: a box drawn on the canvas. */
  const insertItem = useCallback((id: InsertId, container: string, o: { off?: [number, number]; size?: { w: number; h: number }; index?: number; icon?: string; made?: StudioNode[] } = {}) => {
    const c = doc.nodes[container]; if (!c || !isContainer(c)) return;
    const made = o.made ?? build(id, doc.nodes, data, doc);
    if (!made.length) return;
    const top = made[0]!;
    if (o.icon) top.icon = o.icon;
    // a ready-made section: its links lead to this site's pages when it has them (Boutique, Contact)
    if (isSection(id)) {
      const pg = (w: RegExp) => doc.pages.find((x) => !x.kind && w.test(x.path))?.id;
      const shop = pg(/^\/(boutique|produits?|shop)\//), contact = pg(/^\/contact\//);
      const fix = (h?: string) => (h === '#produits' && shop ? `page:${shop}` : h === '#contact' && contact ? `page:${contact}#contact` : h);
      made.forEach((m) => { if (m.href) m.href = fix(m.href); });
    }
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
    // a new element fades in (its exact size at once: a box just drawn is measured as drawn)
    setAppearing({ ids: [nodes[0]!.id], how: 'fade', n: Date.now() });
    setSel([top.id]); setTool('select');
    if (top.type === 'text' && !top.widget) setEditReq({ id: top.id, bp, n: Date.now() });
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
  /** a media of « Ressources », where « Insérer » puts things */
  const placeMedia = useCallback((m: MediaItem) => {
    if (m.kind === 'file') return;
    const t = insertTarget();
    const n = m.kind === 'video' ? makeNode('video', doc.nodes, { src: m.url, video: { autoplay: true, loop: true, muted: true } }) : makeNode('image', doc.nodes, { src: m.url, alt: '' });
    insertItem(m.kind === 'video' ? 'video' : 'image', t.container, { index: t.index, made: [n] });
  }, [insertTarget, insertItem, doc]);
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
  const insertFromPanel = useCallback((id: InsertId, icon?: string) => {
    // a section goes on the page (or the component), just after the section that holds the selection
    if (isSection(id)) {
      const home = editingComp ? primaryRoot(doc, editingComp)?.id ?? root.id : root.id;
      const top = sel.length ? pathTo(doc, sel[0]!).find((x) => doc.nodes[home]?.children?.includes(x)) : undefined;
      insertItem(id, home, { index: top ? doc.nodes[home]!.children!.indexOf(top) + 1 : undefined });
      return;
    }
    const t = insertTarget(); insertItem(id, t.container, { index: t.index, icon });
  }, [insertTarget, insertItem, editingComp, doc, root.id, sel]);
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

  /** files (or a media of « Ressources ») dropped on the canvas: on an image, it replaces it; on an image fill, it
   *  replaces that fill; else a new image or video where it was dropped */
  const dropMedia = useCallback(async (fbp: Breakpoint, m: Extract<FrameMsg, { t: 'drop' }>) => {
    let items: { url: string; kind: 'image' | 'video' }[] = [];
    if (m.url) { const k = kindOf(m.url); if (k !== 'file') items = [{ url: m.url, kind: k }]; }
    else for (const f of m.files) { const kind = f.type.startsWith('video/') ? 'video' : 'image'; const url = await upload(f, kind); if (url) items.push({ url, kind }); }
    if (!items.length) return;
    const deep = m.path[m.path.length - 1]!;
    const made: string[] = [];
    change((d) => {
      const t = d.nodes[deep];
      const first = items[0]!;
      if (t && t.type === first.kind && !t.role && !t.master) { made.push(t.id); return updateNode(d, t.id, { src: first.url }); }
      const s = t ? resolveStyle(t, fbp) : undefined;
      const fills = s?.fills;
      if (t && first.kind === 'image' && !t.master && (fills?.some((f) => f.kind === 'image') || (!fills && s?.bgImage))) {
        made.push(t.id);
        const at = fbp;
        return fills ? setStyle(d, [t.id], at, { fills: fills.map((f, i) => (i === fills.findIndex((x) => x.kind === 'image') ? { ...f, src: first.url } : f)) as Fill[] })
          : setStyle(d, [t.id], at, { bgImage: first.url });
      }
      let ci = m.path.length - 1;
      while (ci > 0 && (!isContainer(d.nodes[m.path[ci]!]) || d.nodes[m.path[ci]!]!.block || d.nodes[m.path[ci]!]!.master)) ci--;
      const cont = d.nodes[m.path[ci]!]!;
      const free = (resolveStyle(cont, 'base').layout ?? 'none') === 'none' && cont.type !== 'page';
      let x = d;
      items.forEach((it, k) => {
        const n = it.kind === 'video' ? makeNode('video', x.nodes, { src: it.url, video: { autoplay: true, loop: true, muted: true } }) : makeNode('image', x.nodes, { src: it.url, alt: '' });
        if (free) n.style.base = { ...n.style.base, position: 'absolute', left: Math.max(0, (m.offs[ci]?.[0] ?? 20) + k * 24), top: Math.max(0, (m.offs[ci]?.[1] ?? 20) + k * 24) };
        x = insertNodes(x, cont.id, [n]);
        made.push(n.id);
      });
      return x;
    });
    window.setTimeout(() => { if (made.length) { setSel(made.slice(0, 1)); setBp(fbp); setAppearing({ ids: made, how: 'drop', n: Date.now() }); } }, 0);
  }, [upload, change]);

  /* ------------------------------------------------------------ what the canvas says */
  const onFrame = useCallback((fbp: Breakpoint, m: FrameMsg) => {
    if (m.t === 'down') {
      setBp(fbp); setMenu(null);
      if (INSERT.includes(tool)) {
        let i = m.path.length - 1;
        while (i > 0 && !isContainer(doc.nodes[m.path[i]!])) i--;
        insertItem(tool as InsertId, m.path[i]!, { off: m.offs[i] });
        return;
      }
      if (tool === 'hand' || tool === 'pen') return;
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
      const dn = doc.nodes[deep];
      if (editableInPlace(dn)) setEditReq({ id: deep, bp: fbp, n: Date.now() });
      else if (dn?.type === 'vector' && !dn.master) { const pp = toPathPoints(dn.vector); apiRef.current?.send(fbp, { t: 'editPath', id: deep, pts: pp.pts, closed: pp.closed }); }
    } else if (m.t === 'editing') {
      setWriting(m.id);
    } else if (m.t === 'marks') {
      setMarks(m);
    } else if (m.t === 'text') {
      setEditReq(null); setWriting(null); setMarks(null); setLinkAsk(false);
      const n = doc.nodes[m.id]; if (!n) return;
      const rich = cleanRich(m.rich);
      const keep = isRich(rich) ? rich : undefined;
      const text = keep ? richText(keep) : m.text;
      if (n.text !== text || JSON.stringify(n.rich ?? null) !== JSON.stringify(keep ?? null)) change((d) => updateNode(d, m.id, { text, rich: keep }));
    } else if (m.t === 'resize') {
      const patch: Record<string, unknown> = {};
      if (m.axis.includes('w')) { patch.widthMode = 'fixed'; patch.width = m.w; }
      if (m.axis.includes('h')) { patch.heightMode = 'fixed'; patch.height = m.h; if (resolveStyle(doc.nodes[m.id]!, fbp).aspect && m.axis.includes('w')) patch.aspect = undefined; }
      if (m.left !== null) Object.assign(patch, { left: m.left, top: m.top, pin: undefined, right: undefined, bottom: undefined });
      change((d) => setStyle(d, [m.id], fbp, patch));
    } else if (m.t === 'rotate') {
      change((d) => setStyle(d, [m.id], fbp, { rotate: m.deg || undefined }));
    } else if (m.t === 'move') {
      change((d) => setStyle(d, [m.id], fbp, { left: m.left, top: m.top, pin: undefined, right: undefined, bottom: undefined }));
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
        const off: Style = { position: undefined, left: undefined, top: undefined, right: undefined, bottom: undefined, pin: undefined };
        x = setStyle(x, [m.id], 'base', m.free ? { ...off, position: 'absolute', left: Math.max(0, m.left), top: Math.max(0, m.top) } : off);
        for (const b of ['tablet', 'phone'] as const) if (x.nodes[m.id]!.style[b]) x = setStyle(x, [m.id], b, off);
        return x;
      });
      setSel([m.id]);
    } else if (m.t === 'draw') {
      // a box drawn with an insertion tool: the element at that size, there
      if (!INSERT.includes(tool)) return;
      insertItem(tool as InsertId, m.parent, { off: [m.x, m.y], size: { w: m.w, h: m.h }, index: flowAt(doc, m.parent, null, m.index, fbp) });
    } else if (m.t === 'pen') {
      // a path drawn with the pen: placed where it was drawn, in the container it began in
      const parent = doc.nodes[m.parent]; if (!parent || !isContainer(parent)) return;
      const v = makeNode('vector', doc.nodes, { vector: { kind: 'path', pts: m.pts, closed: m.closed } });
      v.style = { base: { position: 'absolute', left: m.left, top: m.top, widthMode: 'fixed', width: m.w, heightMode: 'fixed', height: m.h, ...(m.closed ? { fill: '#D9D9D9' } : { fills: [] }), stroke: { width: 2, color: '#111111' } } };
      change((d) => insertNodes(d, m.parent, [v]));
      setSel([v.id]); setBp(fbp); setTool('select');
    } else if (m.t === 'path') {
      const n = doc.nodes[m.id]; if (!n) return;
      change((d) => {
        const x = updateNode(d, m.id, { vector: { ...d.nodes[m.id]!.vector, kind: 'path', pts: m.pts, closed: m.closed } });
        return setStyle(x, [m.id], fbp, { widthMode: 'fixed', width: m.w, heightMode: 'fixed', height: m.h, ...(m.abs ? { left: m.left, top: m.top, pin: undefined, right: undefined, bottom: undefined } : {}) });
      });
    } else if (m.t === 'pathing') {
      setPathing(m.id);
    } else if (m.t === 'menu') {
      setBp(fbp);
      const { pan: p, zoom: z } = view.current;
      setMenu({ x: p.x + (X[fbp] + m.x) * z, y: p.y + m.y * z });
    } else if (m.t === 'picked') {
      const ids = m.ids.filter((i) => doc.nodes[i] && !doc.nodes[i]!.locked);
      setBp(fbp);
      setSel((s) => (m.add ? [...new Set([...s.filter((x) => doc.nodes[x]?.type !== 'page'), ...ids])] : ids));
    } else if (m.t === 'selrect') {
      setSelBox(m.r);
    } else if (m.t === 'busy') {
      setBusyCanvas(m.on);
    } else if (m.t === 'drop') {
      void dropMedia(fbp, m);
    } else if (m.t === 'key') keyRef.current({ key: m.key, code: m.code, ctrl: m.ctrl, shift: m.shift, alt: m.alt });
  }, [tool, doc, insertItem, change, flowAt, dropMedia]);
  const view = useRef({ pan, zoom });
  view.current = { pan, zoom };

  /* ------------------------------------------------------------ align, distribute (free elements: to the parent, or to the selection) */
  const align = useCallback(async (how: AlignHow) => {
    const ids = sel.filter((i) => { const n = doc.nodes[i]; if (!n) return false; const p = resolveStyle(n, bp).position; return p === 'absolute' || p === 'fixed'; });
    if (!ids.length || !apiRef.current) return;
    const r = await apiRef.current.measure(bp, ids);
    const list = ids.map((id) => ({ id, ...r[id]! })).filter((x) => x.w !== undefined);
    if (!list.length) return;
    let L: number, T: number, R: number, B: number;
    if (sel.length === 1) { const a = list[0]!; L = a.px; T = a.py; R = a.px + a.pw; B = a.py + a.ph; }
    else { L = Math.min(...list.map((a) => a.x)); T = Math.min(...list.map((a) => a.y)); R = Math.max(...list.map((a) => a.x + a.w)); B = Math.max(...list.map((a) => a.y + a.h)); }
    const at: Record<string, { x?: number; y?: number }> = {};
    if (how === 'hdist' || how === 'vdist') {
      const h = how === 'hdist';
      const sorted = [...list].sort((a, b) => (h ? a.x - b.x : a.y - b.y));
      const total = sorted.reduce((k, a) => k + (h ? a.w : a.h), 0);
      const gap = ((h ? R - L : B - T) - total) / Math.max(1, sorted.length - 1);
      let cur = h ? L : T;
      for (const a of sorted) { at[a.id] = h ? { x: cur } : { y: cur }; cur += (h ? a.w : a.h) + gap; }
    } else {
      for (const a of list) {
        if (how === 'left') at[a.id] = { x: L }; else if (how === 'hcenter') at[a.id] = { x: (L + R) / 2 - a.w / 2 }; else if (how === 'right') at[a.id] = { x: R - a.w };
        else if (how === 'top') at[a.id] = { y: T }; else if (how === 'vcenter') at[a.id] = { y: (T + B) / 2 - a.h / 2 }; else at[a.id] = { y: B - a.h };
      }
    }
    change((d) => list.reduce((acc, a) => {
      const t = at[a.id]!; const s = resolveStyle(acc.nodes[a.id]!, bp);
      const patch: Style = { pin: undefined, right: undefined, bottom: undefined, left: t.x !== undefined ? Math.round(t.x - a.px) : Math.round(a.x - a.px), top: t.y !== undefined ? Math.round(t.y - a.py) : Math.round(a.y - a.py) };
      if (s.rotate) { delete patch.left; delete patch.top; if (t.x !== undefined) patch.left = Math.round((s.left ?? 0) + t.x - a.x); if (t.y !== undefined) patch.top = Math.round((s.top ?? 0) + t.y - a.y); }
      return setStyle(acc, [a.id], bp, patch);
    }, d));
  }, [sel, doc, bp, change]);

  /* ------------------------------------------------------------ the keyboard */
  const clip = useRef<Clip | null>(null);
  const copy = () => {
    const ids = sel.filter((i) => doc.nodes[i]?.type !== 'page'); if (!ids.length) return;
    const nodes: Record<string, StudioNode> = {};
    ids.forEach((r) => subtree(doc, r).forEach((x) => { nodes[x] = doc.nodes[x]!; }));
    clip.current = { roots: ids, nodes };
    try { window.localStorage.setItem(CLIP_KEY, JSON.stringify(clip.current)); } catch { /* this tab only */ }
  };
  const readClip = (): Clip | null => {
    let c = clip.current;
    try { const v = JSON.parse(window.localStorage.getItem(CLIP_KEY) ?? 'null'); if (v?.roots) c = v; } catch { /* the tab's own */ }
    return c;
  };
  const paste = () => {
    const c = readClip();
    if (!c) return;
    const one = sel.length === 1 ? doc.nodes[sel[0]!] : undefined;
    const target = one ? (isContainer(one) ? one.id : parentOf(doc, one.id)!.id) : root.id;
    const at = one && !isContainer(one) ? doc.nodes[target]!.children!.indexOf(one.id) + 1 : undefined;
    const tmp: SiteDoc = { ...doc, nodes: { ...c.nodes } };
    let d = doc; const made: string[] = [];
    c.roots.forEach((r, i) => { const copyNodes = cloneTree(tmp, r, d.nodes); d = insertNodes(d, target, copyNodes, at === undefined ? undefined : at + i); made.push(copyNodes[0]!.id); });
    change(() => d); setSel(made); setAppearing({ ids: made, how: 'fade', n: Date.now() });
  };
  const cut = () => { copy(); fx({ t: 'ghost', ids: sel }); change((d) => removeNodes(d, sel)); setSel([]); };
  const del = () => {
    const ids = sel.filter((i) => doc.nodes[i]?.type !== 'page');
    if (!ids.length) return;
    fx({ t: 'ghost', ids });
    change((d) => removeNodes(d, ids)); setSel([]);
    setToast({ text: ids.length > 1 ? `${ids.length} éléments supprimés.` : 'Élément supprimé.', undo: true, n: Date.now() });
  };
  const dup = () => { const r = duplicateNodes(doc, sel.filter((i) => doc.nodes[i]?.type !== 'page')); if (r.ids.length) { change(() => r.doc); setSel(r.ids); setAppearing({ ids: r.ids, how: 'fade', n: Date.now() }); } };
  /** undo, redo: what goes fades out, what comes back fades in (120 ms) */
  const step = (back: boolean) => {
    if (back ? !canUndo(hist) : !canRedo(hist)) return;
    const next = back ? undo(hist) : redo(hist);
    const was = doc.nodes, now = next.present.nodes;
    const gone = Object.keys(was).filter((i) => !now[i] || (now[i]!.hidden && !was[i]!.hidden));
    const come = Object.keys(now).filter((i) => !was[i] || (was[i]!.hidden && !now[i]!.hidden));
    if (gone.length) fx({ t: 'ghost', ids: gone });
    setHist(next);
    if (come.length) setAppearing({ ids: come, how: 'fade', n: Date.now() });
  };
  const group = () => { const r = wrapInStack(doc, sel.filter((i) => doc.nodes[i]?.type !== 'page')); if (r.id) { change(() => r.doc); setSel([r.id]); } };
  const edge = (front: boolean) => { const ids = sel.filter((i) => doc.nodes[i]?.type !== 'page'); if (ids.length) change((d) => toEdge(d, ids, front)); };
  /* a zoom by a button, a key or the menu moves (200 ms, ease-out) toward the pointer (else the middle between the
     panels); the wheel and a pinch stay 1:1 (Canvas) */
  const stopView = useRef<() => void>(() => {});
  const animateView = useCallback((z1: number, p1: { x: number; y: number }) => {
    stopView.current();
    const { zoom: z0, pan: p0 } = view.current;
    stopView.current = tween(200, (t) => {
      // the zoom moves geometrically, the pan so that the aimed point stays put along the way
      const z = z0 * Math.pow(z1 / z0, t);
      const k = z1 === z0 ? t : (z - z0) / (z1 - z0);
      setZoom(z); setPan({ x: p0.x + (p1.x - p0.x) * k, y: p0.y + (p1.y - p0.y) * k });
    }, () => { setZoom(z1); setPan(p1); }, 'view');
  }, []);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const zoomBy = useCallback((k: number, at?: { x: number; y: number } | null) => {
    const { zoom: z, pan: p } = view.current;
    const nz = Math.min(4, Math.max(0.05, Math.round(z * k * 100) / 100));
    const { L, R, T, W, H } = roomOf();
    const c = at ?? { x: L + (W - L - R) / 2, y: T + (H - T) / 2 };
    animateView(nz, { x: c.x - (c.x - p.x) * (nz / z), y: c.y - (c.y - p.y) * (nz / z) });
  }, [animateView]);
  /* the room between the floating panels (the shell's --pl, --pr, --pt) */
  const roomOf = () => { const el = shell.current; const cs = el ? getComputedStyle(el) : null; return { L: parseFloat(cs?.getPropertyValue('--pl') ?? '') || 284, R: parseFloat(cs?.getPropertyValue('--pr') ?? '') || 308, T: parseFloat(cs?.getPropertyValue('--pt') ?? '') || 62, W: window.innerWidth, H: window.innerHeight }; };
  /** a zoom (50, 100, 200 %): the selection stays in the middle between the panels (else the middle stays) */
  const zoomTo = useCallback((z: number) => {
    const { L, R, T, W, H } = roomOf();
    const cx = L + (W - L - R) / 2, cy = T + (H - T) / 2;
    const b = selRef.current;
    if (b && b.box) animateView(z, { x: cx - (X[b.bp] + b.box.x + b.box.w / 2) * z, y: b.box.h * z > H - T - 80 ? T + 40 - b.box.y * z : cy - (b.box.y + b.box.h / 2) * z });
    // nothing selected: the canvas keeps its corner (as before)
    else animateView(z, view.current.pan);
  }, [animateView]);
  const selRef = useRef<{ box: Rect | null; bp: Breakpoint } | null>(null);
  selRef.current = { box: selBox, bp };
  const zoomToSel = useCallback(() => {
    if (!selBox || !selBox.w) { fitRef.current(); return; }
    const { L, R, T, W, H } = roomOf();
    const aw = W - L - R - 120, ah = H - T - 160;
    const z = Math.round(Math.min(4, Math.max(0.05, Math.min(aw / selBox.w, ah / Math.max(1, selBox.h)))) * 1000) / 1000;
    animateView(z, { x: L + (W - L - R) / 2 - (X[bp] + selBox.x + selBox.w / 2) * z, y: T + (H - T) / 2 - (selBox.y + selBox.h / 2) * z });
  }, [selBox, bp, animateView]);
  /** Ctrl + backslash: the panels slide away (240 ms) and the canvas re-centres with them, on the same curve */
  const toggleBare = () => {
    const next = !bare;
    setBare(next);
    const { L, R } = roomOf();
    const shift = ((next ? 0 : L) - (next ? 0 : R) - (next ? L : 0) + (next ? R : 0)) / 2;
    const p0 = view.current.pan;
    stopView.current();
    stopView.current = tween(DUR.panel, (t) => setPan({ x: p0.x + shift * t, y: p0.y }), undefined, 'view');
  };
  const linkReveal = () => setReveal({ group: 'Lien', n: Date.now() });
  const rename = () => { if (sel.length === 1) { setLeft('layers'); setRenameReq({ id: sel[0]!, n: Date.now() }); } };
  const inst = sel.length === 1 ? instanceOf(doc, sel[0]!) : undefined;
  const keyRef = useRef<(k: { key: string; code: string; ctrl: boolean; shift: boolean; alt: boolean }) => void>(() => {});
  keyRef.current = ({ key, code, ctrl, shift, alt: altKey }) => {
    const lower = key.toLowerCase();
    if (key === 'Alt') return;
    if (tool === 'pen' && (key === 'Enter' || key === 'Escape')) { apiRef.current?.send(bp, { t: 'penEnd', cancel: false }); setTool('select'); return; }
    if (pathing && (key === 'Enter' || key === 'Escape')) { apiRef.current?.send(bp, { t: 'penEnd', cancel: false }); return; }
    if (ctrl && lower === 'z') { step(!shift); return; }
    if (ctrl && lower === 'y') { step(false); return; }
    if (ctrl && (key === '\\' || code === 'Backslash')) { toggleBare(); return; }
    if (ctrl && (key === '+' || key === '=')) { zoomBy(1.25, pointer.current); return; }
    if (ctrl && (key === '-' || key === '_')) { zoomBy(0.8, pointer.current); return; }
    if (ctrl && key === '0') { zoomTo(1); return; }
    if (shift && (code === 'Digit1' || key === '!')) { fitRef.current(); return; }
    if (shift && (code === 'Digit2' || key === '@' || key === '"')) { zoomToSel(); return; }
    if (ctrl && lower === 'c') { copy(); return; }
    if (ctrl && lower === 'x') { cut(); return; }
    if (ctrl && lower === 'v') { paste(); return; }
    if (ctrl && lower === 'd') { dup(); return; }
    if (ctrl && lower === 'g') { group(); return; }
    if (ctrl && altKey && lower === 'k') { makeComponent(); return; }
    if (ctrl && (key === ']' || key === '[')) { edge(key === ']'); return; }
    if (ctrl) return;
    if (key === 'Delete' || key === 'Backspace') { del(); return; }
    if (key === 'Escape') {
      if (menu) { setMenu(null); return; }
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
      if (free.length) change((d) => free.reduce((acc, i) => { const s = resolveStyle(acc.nodes[i]!, bp); const h = s.pin?.[1] === 'r', v = s.pin?.[0] === 'b'; return setStyle(acc, [i], bp, h || v ? { ...(h ? { right: (s.right ?? 0) - dx } : { left: (s.left ?? 0) + dx }), ...(v ? { bottom: (s.bottom ?? 0) - dy } : { top: (s.top ?? 0) + dy }) } : { left: (s.left ?? 0) + dx, top: (s.top ?? 0) + dy }); }, d), 'nudge');
      else if (sel.length === 1 && (dx || dy)) change((d) => reorder(d, sel[0]!, dx + dy > 0 ? 1 : -1));
      return;
    }
    if (key === '?') { setSheet('help'); return; }
    if (shift && lower === 'r') { toggleRulers(); return; }
    if (shift && lower === 'g') { setTool('grid'); return; }
    if (shift && lower === 'i') { setTool('image'); return; }
    if (shift && lower === 'p') { setTool('polygon'); return; }
    if (shift && lower === 's') { setTool('star'); return; }
    const t: Record<string, Tool> = { v: 'select', h: 'hand', f: 'frame', s: 'stack', t: 'text', r: 'rect', o: 'oval', p: 'pen' };
    if (!shift && t[lower]) setTool(t[lower]!);
  };
  useEffect(() => {
    const typing = (el: Element | null) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable);
    const down = (ev: KeyboardEvent) => {
      if (ev.key === 'Alt') { setAlt(true); ev.preventDefault(); return; }
      if (typing(ev.target as Element) || typing(document.activeElement) || document.querySelector('[role="dialog"]') || document.querySelector('[role="menu"]')) return;
      if (ev.key === ' ' && !ev.repeat) { setSpace(true); ev.preventDefault(); return; }
      const mine = ['Delete', 'Backspace', 'Escape', 'Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ']', '[', '?'].includes(ev.key) || ev.ctrlKey || ev.metaKey || /^[a-zA-Z!@"]$/.test(ev.key);
      if (!mine) return;
      if (ev.ctrlKey || ev.metaKey || ev.key.startsWith('Arrow') || ev.key === 'Backspace') ev.preventDefault();
      keyRef.current({ key: ev.key, code: ev.code, ctrl: ev.ctrlKey || ev.metaKey, shift: ev.shiftKey, alt: ev.altKey });
    };
    const up = (ev: KeyboardEvent) => { if (ev.key === ' ') setSpace(false); if (ev.key === 'Alt') setAlt(false); };
    const blur = () => setAlt(false);
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur); };
  }, []);
  useEffect(() => { setMenu(null); }, [pageId]);
  /* the motion messages to the three frames; what comes in fades in once its render is there (the canvas sends its
     render in its own effects, which run before these) */
  const fx = (m: object) => BREAKPOINTS.forEach((b) => apiRef.current?.send(b.id, m));
  useEffect(() => { if (appearing) BREAKPOINTS.forEach((b) => apiRef.current?.send(b.id, { t: 'appear', ids: appearing.ids, how: appearing.how })); }, [appearing]);
  // the pointer over the canvas: a zoom by the keyboard goes toward it
  useEffect(() => {
    const move = (ev: PointerEvent) => { pointer.current = { x: ev.clientX, y: ev.clientY }; };
    const out = () => { pointer.current = null; };
    window.addEventListener('pointermove', move); document.documentElement.addEventListener('pointerleave', out);
    return () => { window.removeEventListener('pointermove', move); document.documentElement.removeEventListener('pointerleave', out); };
  }, []);
  /* the tools: ONE pill slides from tool to tool (also by the keyboard); the tabs on the left: one pill too */
  const toolbarRef = useRef<HTMLDivElement>(null);
  usePill(toolbarRef, '[data-tool-btn][aria-pressed="true"]', tool);
  const tabsRef = useRef<HTMLDivElement>(null);
  usePill(tabsRef, '[role="tab"][aria-selected="true"]', left);
  const menuShown = useLatched(menu);
  /* the style panel: another selection, its content comes in with a 4 px rise (140 ms), never sideways */
  const rightRef = useRef<HTMLElement>(null);
  const selKey = sel.join(',');
  const firstSel = useRef(true);
  useEffect(() => {
    if (firstSel.current) { firstSel.current = false; return; }
    const el = rightRef.current; if (!el || reduced()) return;
    [...el.children].forEach((c) => c.animate([{ opacity: .35, transform: 'translateY(4px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 140, easing: 'cubic-bezier(.22, 1, .36, 1)' }));
  }, [selKey]);
  /* a tab, a question or a slide selected (here or in « Calques »): the canvas shows it */
  useEffect(() => {
    if (sel.length !== 1) return;
    const pl = widgetPlace(doc, sel[0]!);
    if (pl && pl.index >= 0 && pl.root.widget?.kind !== 'form' && shown[pl.root.id] !== pl.index) showAt(pl.root.id, pl.index);
  }, [selKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  /* ------------------------------------------------------------ the bar */
  /* « Aperçu »: a new tab showing the page being edited; its links between pages work (each page is drawn when it
     is asked, in a fresh frame, as her address would serve it), an address of the web opens in another tab */
  const preview = () => {
    const w = window.open('', '_blank');
    if (!w) return;
    const o = { title: meta.name, data: data ?? { slug: meta.slug, fiche: null, promos: [], serviceCats: [] }, withStore: true, site: id };
    const d0 = doc;
    w.document.write('<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Aperçu</title>'
      + '<style>html,body{margin:0;height:100%;background:#fff}iframe{display:block;width:100%;height:100%;border:0}'
      // the preview comes in: the site settles from .98 (320 ms, ease-in-out); a fade only when motion is reduced
      + 'iframe{animation:pv 320ms cubic-bezier(.65,0,.35,1) backwards}@keyframes pv{from{opacity:0;transform:scale(.98)}}'
      + '@media (prefers-reduced-motion:reduce){iframe{animation-duration:120ms}@keyframes pv{from{opacity:0}}}</style></head><body></body></html>');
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
      // its links are followed here as soon as the page is read (not at its load: a map or a video may take long)
      let bound: Document | null = null;
      const bind = () => {
        const cd = fr.contentDocument;
        if (!cd || cd === bound || cd.readyState === 'loading' || cd.URL !== 'about:srcdoc') return;
        bound = cd;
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
      };
      fr.addEventListener('load', bind);
      const poll = w.setInterval(() => { bind(); if (bound || !fr.isConnected) w.clearInterval(poll); }, 40);
      w.setTimeout(() => w.clearInterval(poll), 15000);
      w.document.body.appendChild(fr);
      old?.remove();
    };
    const cmsItem = page.kind === 'cms' ? (() => { const c = collectionOf(doc, page.coll, data); return c?.items.find((x) => x.id === page.preview) ?? (c ? publishedItems(c)[0] ?? c.items[0] : undefined); })() : undefined;
    show(page.kind === 'product' ? `/produits/${page.preview ? `?p=${encodeURIComponent(page.preview)}` : ''}` : cmsItem ? `${page.path}${cmsItem.slug}/` : page.path, '/');
  };
  const status = save === 'saving' || save === 'dirty' ? 'Enregistrement' : save === 'error' ? 'Non enregistré' : save === 'conflict' ? 'Modifié ailleurs' : 'Enregistré';
  const scope = useMemo(() => { const s = new Set<string>([root.id]); sel.forEach((i) => pathTo(doc, i).forEach((x) => s.add(x))); return [...s]; }, [sel, doc, root.id]);

  /* ------------------------------------------------------------ the bar above the selection, the right-click menu */
  const one = sel.length === 1 ? doc.nodes[sel[0]!] : undefined;
  const nonPage = sel.filter((i) => doc.nodes[i]?.type !== 'page');
  const cmd = (c: string, arg?: string) => apiRef.current?.send(bp, { t: 'cmd', cmd: c, arg });
  const editPath = () => { if (one?.type !== 'vector') return; const pp = toPathPoints(one.vector); apiRef.current?.send(bp, { t: 'editPath', id: one.id, pts: pp.pts, closed: pp.closed }); };
  const imgFile = useRef<HTMLInputElement>(null);
  const showBar = !!one && one.type !== 'page' && !!selBox && !busyCanvas && !menu && tool === 'select' && (!pathing || pathing !== one.id);
  const barPos = selBox ? (() => {
    const x = pan.x + (X[bp] + selBox.x + selBox.w / 2) * zoom, top = pan.y + selBox.y * zoom;
    const { T } = roomOf();
    return { left: x, top: top - 82 < T + 8 ? pan.y + (selBox.y + selBox.h) * zoom + 14 : top - 82 };
  })() : null;
  const menuItems: MenuItem[] = [
    { label: 'Couper', icon: 'cut', kbd: 'Ctrl X', onSelect: cut, disabled: !nonPage.length },
    { label: 'Copier', icon: 'copy', kbd: 'Ctrl C', onSelect: copy, disabled: !nonPage.length },
    { label: 'Coller', icon: 'paste', kbd: 'Ctrl V', onSelect: paste },
    { label: 'Dupliquer', icon: 'layers', kbd: 'Ctrl D', onSelect: dup, disabled: !nonPage.length },
    { label: 'Supprimer', icon: 'trash', kbd: 'Suppr', onSelect: del, disabled: !nonPage.length, danger: true },
    { label: 'Grouper dans une stack', icon: 'stackRows', kbd: 'Ctrl G', onSelect: group, disabled: !nonPage.length, sep: true },
    { label: 'Créer un composant', icon: 'component', kbd: 'Ctrl Alt K', onSelect: makeComponent, disabled: !nonPage.length || !!editingComp },
    { label: 'Premier plan', icon: 'bringFront', kbd: 'Ctrl ]', onSelect: () => edge(true), disabled: !nonPage.length, sep: true },
    { label: 'Arrière-plan', icon: 'sendBack', kbd: 'Ctrl [', onSelect: () => edge(false), disabled: !nonPage.length },
    { label: 'Ajouter un lien', icon: 'link', onSelect: linkReveal, disabled: !one || one.type === 'page' || !!one.block || !!one.role, sep: true },
    { label: 'Renommer', icon: 'edit', onSelect: rename, disabled: sel.length !== 1 },
    ...(inst ? [
      { label: 'Détacher l’instance', icon: 'link' as IconName, onSelect: () => { change((d) => detachInstance(d, inst.id)); setSel([inst.id]); }, sep: true },
      { label: 'Aller au composant principal', icon: 'component' as IconName, onSelect: () => editComponent(inst.instance!.of) },
    ] : []),
  ];

  return (
    <div ref={shell} className={`${kit.root} ${e.shell}`} data-m="" data-bare={bare || undefined}>
      <Tooltips root={shell} />
      <header className={e.bar}>
        <div className={e.barLeft}>
          <a href="/studio/" className={e.home} aria-label="Les sites" title="Les sites"><Logo height={22} rainbow /></a>
          <span className={e.sep} />
          <input className={e.name} aria-label="Nom du site" value={meta.name} maxLength={80} spellCheck={false}
            onChange={(ev) => setMeta((m) => ({ ...m, name: ev.target.value }))} onBlur={() => { if (!meta.name.trim()) setMeta((m) => ({ ...m, name: saved.current.name })); }}
            onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === 'Escape') (ev.target as HTMLInputElement).blur(); }} />
          {/* the autosave: words only; « Enregistrement » with three slow dots, then « Enregistré » fades in (no spinner,
              nothing moves) */}
          <span className={e.status} role="status" data-state={save}><span key={status} className={e.statusWord}>{status}</span>{status === 'Enregistrement' ? <span className={e.dots} aria-hidden="true"><i>.</i><i>.</i><i>.</i></span> : null}</span>
        </div>
        <div className={e.barMid}>
          <IconBtn icon="undo" label="Annuler" kbd="Ctrl Z" disabled={!canUndo(hist)} onClick={() => step(true)} />
          <IconBtn icon="redo" label="Rétablir" kbd="Ctrl Maj Z" disabled={!canRedo(hist)} onClick={() => step(false)} />
        </div>
        <div className={e.barRight}>
          <button type="button" className={`${kit.btn} ${kit.btnGhost}`} onClick={() => setSheet('entries')}><Icon name="mail" size={14} />Entrées</button>
          <button type="button" className={`${kit.btn} ${kit.btnGhost}`} onClick={() => setSheet('versions')}><Icon name="refresh" size={14} />Versions</button>
          <button type="button" className={`${kit.btn} ${kit.btnGhost}`} onClick={preview}><Icon name="eye" size={14} />Aperçu</button>
          <Button className={e.publish} onClick={() => setSheet('publish')}>Publier</Button>
          <IconBtn icon="help" label="Raccourcis" kbd="?" onClick={() => setSheet('help')} />
        </div>
      </header>

      <aside className={e.left} aria-label="Pages et calques">
        <div ref={tabsRef} className={e.tabs} role="tablist">
          <span data-pill="" className={e.tabPill} aria-hidden="true" />
          <button type="button" role="tab" aria-selected={left === 'pages'} onClick={() => setLeft('pages')}>Pages</button>
          <button type="button" role="tab" aria-selected={left === 'layers'} onClick={() => setLeft('layers')}>Calques</button>
          <button type="button" role="tab" aria-selected={left === 'insert'} onClick={() => setLeft('insert')}>Insérer</button>
          <button type="button" role="tab" aria-selected={left === 'res'} onClick={() => setLeft('res')}>Ressources</button>
          <button type="button" role="tab" aria-selected={left === 'cms'} onClick={() => setLeft('cms')}>CMS</button>
        </div>
        <div key={left} className={e.swap}>
        {left === 'res' ? (
          <Resources doc={doc} change={change} sel={sel} editing={editingComp} onInsert={insertInstance} onEdit={editComponent} onCreate={makeComponent} upload={upload} onReplace={replaceAsset} onPlace={placeMedia} />
        ) : left === 'cms' ? <CmsPanel doc={doc} change={change} data={data} onOpen={(cid) => { setCmsOpen(cid); setSheet('cms'); }} />
        : left === 'insert' ? <Insert data={data} onInsert={(it) => insertFromPanel(it)} onIcon={(name) => insertFromPanel('icon', name)} /> : left === 'pages' ? (
          <Pages doc={doc} pageId={pageId} setPage={setPage} change={change} data={data}
            onSettings={(pid) => { setSettingsOf(pid); setSheet('page'); }} onSite={() => setSheet('site')} />
        ) : <Layers doc={doc} pageId={pageId} sel={sel} setSel={setSel} change={change} onHover={setHover} renameReq={renameReq} />}
        </div>
      </aside>

      <Canvas doc={doc} pageId={pageId} sel={sel} scope={scope} bp={bp} setBp={setBp} tool={space ? 'hand' : tool} zoom={zoom} setZoom={setZoom} pan={pan} setPan={setPan}
        onFrame={onFrame} editReq={editReq} hover={hover} fitRef={fitRef} onBackground={() => { setMenu(null); if (!insertHere()) setSel([]); }} data={data}
        play={play} show={shown} hold={editingComp && variant === 'hover' ? [primaryRoot(doc, editingComp)?.id ?? ''] : []} rulers={rulers} siteId={id} alt={alt} apiRef={apiRef} selBox={selBox}>
        {editingComp ? (
          <div className={e.compBar} role="region" aria-label="Composant en cours">
            <Icon name="template" size={16} />
            <b>{doc.components?.[editingComp]?.name}</b>
            <Seg label="Variante" value={variant} onChange={(v) => { setVariant(v); setBp(v === 'phone' ? 'phone' : 'base'); const pr = primaryRoot(doc, editingComp); if (pr) setSel([pr.id]); }}
              options={[{ value: 'default', label: 'Défaut' }, { value: 'hover', label: 'Survol' }, { value: 'phone', label: 'Téléphone' }]} />
            <button type="button" className={`${kit.btn} ${kit.btnPrimary}`} onClick={leaveComponent}>Terminer</button>
          </div>
        ) : null}
        {showBar && barPos && one ? (
          <div className={e.ctxBar} role="toolbar" aria-label="Actions rapides" style={barPos}
            onPointerDown={(ev) => { if ((ev.target as HTMLElement).tagName !== 'INPUT') ev.preventDefault(); }} onMouseDown={(ev) => { if ((ev.target as HTMLElement).tagName !== 'INPUT') ev.preventDefault(); }}>
            {writing === one.id ? (
              linkAsk ? (
                <form className={e.ctxLink} onSubmit={(ev) => { ev.preventDefault(); const v = String(new FormData(ev.currentTarget).get('u') ?? '').trim(); setLinkAsk(false); cmd('link', v ? (/^(https?:|mailto:|tel:|#|\/)/i.test(v) ? v : `https://${v}`) : ''); }}>
                  <input name="u" className={kit.input} autoFocus aria-label="Adresse du lien" placeholder="https://…" onKeyDown={(ev) => { if (ev.key === 'Escape') { ev.preventDefault(); setLinkAsk(false); cmd('noop'); } }} />
                  <button type="submit" className={`${kit.btn} ${kit.btnPrimary}`}>OK</button>
                </form>
              ) : (
                <>
                  {([['bold', 'bold', 'Gras', marks?.b], ['italic', 'italic', 'Italique', marks?.i], ['underline', 'underline', 'Souligné', marks?.u], ['strikeThrough', 'strike', 'Barré', marks?.s]] as [string, IconName, string, boolean | undefined][]).map(([c, icon, label, on]) => (
                    <button key={c} type="button" className={e.ctxBtn} aria-label={label} title={label} aria-pressed={!!on} onClick={() => cmd(c)}><Icon name={icon} size={15} /></button>
                  ))}
                  <span className={e.ctxSep} />
                  <button type="button" className={e.ctxBtn} aria-label="Lien sur le texte choisi" title="Lien" onClick={() => { apiRef.current?.send(bp, { t: 'hold' }); setLinkAsk(true); }}><Icon name="link" size={15} /></button>
                  <button type="button" className={e.ctxBtn} aria-label="Liste à puces" title="Liste à puces" aria-pressed={!!marks?.ul} onClick={() => cmd('insertUnorderedList')}><Icon name="listBullet" size={15} /></button>
                  <button type="button" className={e.ctxBtn} aria-label="Liste numérotée" title="Liste numérotée" aria-pressed={!!marks?.ol} onClick={() => cmd('insertOrderedList')}><Icon name="listNumber" size={15} /></button>
                  <button type="button" className={e.ctxBtn} aria-label="Citation" title="Citation" aria-pressed={!!marks?.q} onClick={() => cmd('quote')}><Icon name="quote" size={15} /></button>
                  <span className={e.ctxSep} />
                  <button type="button" className={e.ctxText} onClick={() => apiRef.current?.send(bp, { t: 'endEdit' })}>Terminer</button>
                </>
              )
            ) : (
              <>
                {editableInPlace(one) ? <button type="button" className={e.ctxText} onClick={() => setEditReq({ id: one.id, bp, n: Date.now() })}><Icon name="edit" size={14} />Modifier le texte</button> : null}
                {one.type === 'vector' && !one.master ? <button type="button" className={e.ctxText} onClick={editPath}><Icon name="pen" size={14} />Modifier les points</button> : null}
                {one.type === 'image' && !one.role ? (
                  <>
                    <button type="button" className={e.ctxText} onClick={() => imgFile.current?.click()}><Icon name="upload" size={14} />Remplacer</button>
                    <input ref={imgFile} type="file" hidden accept="image/jpeg,image/png,image/webp" aria-label="Choisir la nouvelle image" onChange={async (ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (!f) return; const u = await upload(f, 'image'); if (u) change((d) => updateNode(d, one.id, { src: u })); }} />
                  </>
                ) : null}
                {!one.block && !one.role ? <button type="button" className={e.ctxBtn} aria-label="Ajouter un lien" title="Ajouter un lien" aria-pressed={!!one.href} onClick={linkReveal}><Icon name="link" size={15} /></button> : null}
                {!one.master && !editingComp ? <button type="button" className={e.ctxBtn} aria-label="Créer un composant" title="Créer un composant (Ctrl Alt K)" onClick={makeComponent}><Icon name="component" size={15} /></button> : null}
                {inst ? <button type="button" className={e.ctxBtn} aria-label="Aller au composant principal" title="Aller au composant principal" onClick={() => editComponent(inst.instance!.of)}><Icon name="template" size={15} /></button> : null}
                <span className={e.ctxSep} />
                <button type="button" className={e.ctxBtn} aria-label="Plus d’actions" title="Plus d’actions" onClick={(ev) => { const r = (ev.currentTarget as HTMLElement).getBoundingClientRect(); setMenu({ x: r.left, y: r.bottom + 6 }); }}><Icon name="more" size={15} /></button>
              </>
            )}
          </div>
        ) : null}
        <div ref={toolbarRef} className={e.toolbar} role="toolbar" aria-label="Outils">
          <span data-pill="" className={e.toolPill} aria-hidden="true" />
          {TOOLS.map((t, i) => (
            <span key={t.id} style={{ display: 'contents' }}>
              {i === 2 || i === 8 ? <span className={e.tsep} /> : null}
              <button type="button" className={e.tool} data-tool-btn="" aria-pressed={tool === t.id} aria-label={t.label} title={`${t.label} (${t.key})`} onClick={() => setTool(t.id)}><Icon name={t.icon} size={18} /></button>
            </span>
          ))}
          <span className={e.tsep} />
          <button type="button" className={e.tool} aria-pressed={play} aria-label="Lire les effets" title="Lire les effets" onClick={() => setPlay((v) => !v)}><Icon name="sparkle" size={18} /></button>
          <span className={e.tsep} />
          <button type="button" className={e.tool} aria-label="Zoom arrière" title="Zoom arrière (Ctrl −)" onClick={() => zoomBy(0.8)}><Icon name="minus" size={18} /></button>
          <ActionMenu label="Zoom" className={e.zoom} text={`${Math.round(zoom * 100)} %`} items={[
            { label: 'Zoom 50 %', onSelect: () => zoomTo(0.5) },
            { label: 'Zoom 100 %', onSelect: () => zoomTo(1) },
            { label: 'Zoom 200 %', onSelect: () => zoomTo(2) },
            { label: 'Tout voir · Maj 1', icon: 'expand', onSelect: () => fitRef.current() },
            { label: 'Sélection · Maj 2', icon: 'target', onSelect: zoomToSel, disabled: !selBox },
            { label: rulers ? 'Masquer les règles · Maj R' : 'Afficher les règles · Maj R', icon: 'ruler', onSelect: toggleRulers },
          ]} />
          <button type="button" className={e.tool} aria-label="Zoom avant" title="Zoom avant (Ctrl +)" onClick={() => zoomBy(1.25)}><Icon name="plus" size={18} /></button>
        </div>
        {save === 'conflict' ? (
          <div className={e.conflict}><Notice tone="warn" title="Ce site a été modifié ailleurs." action={<Button variant="ink" icon="refresh" onClick={() => window.location.reload()}>Recharger</Button>}>Vos dernières modifications ne sont pas enregistrées.</Notice></div>
        ) : null}
        {shownNote.value ? <div className={e.note} role="status" data-closing={shownNote.closing || undefined}>{shownNote.value}</div> : null}
      </Canvas>
      {menuShown.value ? <ContextMenu x={menuShown.value.x} y={menuShown.value.y} items={menuItems} onClose={() => setMenu(null)} label="Menu de l’élément" closing={menuShown.closing} /> : null}
      {toast ? (
        <Toast key={toast.n} onDone={() => setToast(null)} ms={toast.undo ? 6000 : 4000} className={e.toast}
          action={toast.undo ? <button type="button" aria-label="Annuler la suppression" onClick={() => { step(true); setToast(null); }}>Annuler</button> : undefined}>{toast.text}</Toast>
      ) : null}

      <aside ref={rightRef} className={e.right} aria-label="Style">
        <Inspector doc={doc} sel={sel} bp={bp} setBp={setBp} change={change} data={data} select={setSel} pageId={pageId} onPageSettings={() => { setSettingsOf(pageId); setSheet('page'); }}
          onCode={() => { if (sel.length === 1) { setCodeOf(sel[0]!); setSheet('code'); } }} onEditComp={editComponent}
          upload={upload} selBox={selBox} reveal={reveal} onAlign={(how) => void align(how)} onEditPath={editPath}
          show={shown} setShow={showAt} onEntries={() => setSheet('entries')} />
      </aside>

      {sheet === 'publish' ? <PublishSheet id={id} doc={doc} meta={meta} data={data} onPublished={(at) => setMeta((m) => ({ ...m, publishedAt: at }))} onClose={() => setSheet('')} /> : null}
      {sheet === 'page' ? <PageSettings doc={doc} pageId={settingsOf || pageId} change={change} data={data} siteName={meta.name} address={siteAddress(meta)} onClose={() => setSheet('')} /> : null}
      {sheet === 'site' ? <SiteSettings doc={doc} change={change} onClose={() => setSheet('')} /> : null}
      {sheet === 'code' && codeOf && doc.nodes[codeOf] ? <CodeSheet doc={doc} id={codeOf} pageId={pageId} data={data} onClose={() => setSheet('')} /> : null}
      {sheet === 'entries' ? <EntriesSheet id={id} doc={doc} onClose={() => setSheet('')} /> : null}
      {sheet === 'cms' && cmsOpen ? (
        <CollectionSheet key={cmsOpen} doc={doc} id={cmsOpen} change={change} data={data} upload={upload} onClose={() => setSheet('')}
          onDeleted={(text) => setToast({ text, undo: true, n: Date.now() })}
          onOpenPage={(pid) => { setSheet(''); setPage(pid); }}
          onTemplate={(cid) => {
            // « Créer la page de collection »: its page (/<collection>/:slug), shown with her first item
            const coll = collectionOf(doc, cid, data); if (!coll) return;
            const r = addPage(doc, { title: coll.name, root: cmsPageNodes(doc.nodes, coll), kind: 'cms', coll: cid });
            const first = publishedItems(coll)[0] ?? coll.items[0];
            change(() => linkCards(first ? updatePage(r.doc, r.id, { preview: first.id }) : r.doc, cid));
            setSheet(''); setPage(r.id);
          }} />
      ) : null}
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
  const [state, setState] = useState<'ask' | 'busy' | 'ok' | 'done' | 'error'>('ask');
  const address = siteAddress(meta);
  const site = useMemo(() => renderSite(doc, { title: meta.name, data: data ?? { slug: meta.slug, fiche: null, promos: [], serviceCats: [] }, origin: `https://${address}`, site: id }), [doc, meta.name, meta.slug, data, address, id]);
  const count = Object.keys(site.pages).length;
  const products = Object.keys(site.pages).filter((p) => p.startsWith('/produits/') && p !== '/produits/').length;
  const items = cmsTemplates(doc).reduce((n, t) => n + Object.keys(site.pages).filter((p) => p.startsWith(t.path) && p !== t.path && !doc.pages.some((x) => !x.kind && x.path === p)).length, 0);
  async function go() {
    setState('busy');
    const at = await publishSite(id, doc, site.pages);
    if (!at) { setState('error'); return; }
    // the button shows its check (the bouncy spring), held 900 ms, then the result
    onPublished(at); setState('ok');
    window.setTimeout(() => setState('done'), 900);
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
            <p className={e.muted}>{count} page{count > 1 ? 's' : ''}{products ? `, dont ${products} page${products > 1 ? 's' : ''} produit` : ''}{items ? `, ${items} page${items > 1 ? 's' : ''} de collection` : ''}.{site.mode === 'one' ? ' Plus de 40 : les produits partagent une page.' : ''}</p>
            {site.overflow.length || site.tooBig.length || site.taken.length ? (
              <Notice tone="warn" title="Des pages ne seront pas publiées.">
                <span className={e.pubWarn}>
                  {site.overflow.map((o) => <span key={o.coll}>« {o.name} » : {o.count} élément{o.count > 1 ? 's' : ''} sans page (40 pages au plus).</span>)}
                  {site.tooBig.map((p) => <span key={p}>{p} : plus de 2 Mo.</span>)}
                  {site.taken.map((p) => <span key={p}>{p} : adresse déjà prise.</span>)}
                </span>
              </Notice>
            ) : null}
            <p className={e.muted}>Plan du site : {site.sitemap.length} adresse{site.sitemap.length > 1 ? 's' : ''}.</p>
            {meta.publishedAt ? <p className={e.muted}>Publié {since(meta.publishedAt)}.</p> : null}
            {state === 'error' ? <Notice tone="error">La publication n’a pas pu se faire. Réessayez.</Notice> : null}
            <Button block busy={state === 'busy'} done={state === 'ok'} disabled={site.tooBig.includes('/')} onClick={() => { if (state !== 'ok') void go(); }}>{site.overflow.length || site.tooBig.length || site.taken.length ? 'Publier quand même' : 'Publier maintenant'}</Button>
            {meta.publishedAt ? <Button variant="quiet" onClick={() => void off()}>Retirer la publication</Button> : null}
          </>
        )}
      </div>
    </Sheet>
  );
}

/** « Entrées »: what the site's forms received (the newest first): one opened, deleted, all exported. */
function EntriesSheet({ id, doc, onClose }: { id: string; doc: SiteDoc; onClose: () => void }) {
  const [list, setList] = useState<FormEntry[] | null | 'error'>(null);
  const [form, setForm] = useState('');
  const [open, setOpen] = useState<FormEntry | null>(null);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const load = useCallback(() => { void listEntries(id).then((l) => setList(l ?? 'error')); }, [id]);
  useEffect(load, [load]);
  const all = Array.isArray(list) ? list : [];
  const forms = [...new Map(all.map((x) => [x.form, x.name || 'Formulaire'])).entries()];
  // the forms of the site that have none yet are offered too (by their name)
  for (const n of Object.values(doc.nodes)) if (n.widget?.kind === 'form' && !forms.some(([f]) => f === n.id)) forms.push([n.id, n.widget.name || n.name]);
  const shown = all.filter((x) => !form || x.form === form);
  const when = (v: string) => new Date(v).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const pageTitle = (path: string) => doc.pages.find((x) => x.path === path)?.title ?? path;
  function exportCsv() {
    const blob = new Blob([entriesCsv(shown)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `entrees-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function remove(x: FormEntry) {
    setBusy(true);
    const ok = await deleteEntries([x.id]);
    setBusy(false); setAsk(false);
    if (!ok) { setMsg('L’entrée n’a pas pu être supprimée.'); return; }
    setOpen(null); setMsg('Entrée supprimée.');
    setList((l) => (Array.isArray(l) ? l.filter((y) => y.id !== x.id) : l));
  }
  return (
    <Sheet title="Entrées" sub={open ? entryTitle(open) : undefined} onClose={onClose} expandable>
      <div className={`${kit.root} ${e.entries}`}>
        {list === null ? <CloudLoader /> : list === 'error' ? <Notice tone="error" action={<Button variant="ink" icon="refresh" onClick={() => { setList(null); load(); }}>Réessayer</Button>}>Les entrées n’ont pas pu être chargées.</Notice> : open ? (
          <div key={open.id} className={e.entry}>
            <div className={e.entriesBar}>
              <button type="button" className={`${kit.btn} ${kit.btnGhost}`} onClick={() => { setOpen(null); setAsk(false); }}><Icon name="back" size={14} />Toutes</button>
              {ask ? (
                <button type="button" className={`${kit.btn} ${kit.btnPrimary}`} disabled={busy} aria-busy={busy || undefined} onClick={() => void remove(open)}><span>Confirmer</span></button>
              ) : <button type="button" className={`${kit.btn} ${kit.btnDanger}`} onClick={() => setAsk(true)}><Icon name="trash" size={14} />Supprimer</button>}
            </div>
            <p className={e.muted}>{open.name || 'Formulaire'} · {pageTitle(open.page)} · {when(open.createdAt)}</p>
            <dl>
              {Object.entries(open.data ?? {}).map(([k, v]) => <div key={k}><dt>{k.trim()}</dt><dd>{v}</dd></div>)}
              {(open.files ?? []).map((f) => (
                <div key={f.name}><dt>{f.label || 'Fichier'}</dt><dd>{f.data && /^data:(image\/(jpeg|png|webp)|application\/pdf);base64,/.test(f.data) ? <a href={f.data} download={f.name}>{f.name}</a> : f.name}</dd></div>
              ))}
            </dl>
          </div>
        ) : (
          <>
            <div className={e.entriesBar}>
              {forms.length > 1 ? <Pick label="Formulaire" value={form} onChange={setForm} options={[{ value: '', label: 'Tous les formulaires' }, ...forms.map(([f, n]) => ({ value: f, label: n }))]} /> : <span className={e.muted}>{shown.length} entrée{shown.length > 1 ? 's' : ''}</span>}
              <button type="button" className={kit.btn} disabled={!shown.length} onClick={exportCsv}><Icon name="upload" size={14} />Exporter</button>
            </div>
            {!shown.length ? <p className={e.muted}>Aucune entrée pour l’instant.</p> : (
              <ul className={e.entryList} aria-label="Entrées">
                {shown.map((x) => (
                  <li key={x.id}><button type="button" onClick={() => { setOpen(x); setMsg(''); }}><b>{entryTitle(x)}</b><small>{x.name || 'Formulaire'} · {pageTitle(x.page)}</small><time dateTime={x.createdAt}>{when(x.createdAt)}</time></button></li>
                ))}
              </ul>
            )}
          </>
        )}
        {msg ? <p className={e.muted} role="status">{msg}</p> : null}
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
          <button type="button" className={`${kit.btn} ${kit.btnPrimary} ${kit.btnLg}`} disabled={busy === 'save'} aria-busy={busy === 'save' || undefined} onClick={() => void keep()}><span>Enregistrer</span></button>
        </div>
        {msg ? <p className={e.muted} role="status">{msg}</p> : null}
        {!list ? <CloudLoader /> : !list.length ? <p className={e.muted}>Aucune version pour l’instant.</p> : (
          <ul className={e.versions}>
            {list.map((v) => (
              <li key={v.id}>
                <span><b>{v.label || 'Version'}</b><small>{new Date(v.createdAt).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></span>
                <button type="button" className={kit.btn} disabled={busy === v.id} aria-busy={busy === v.id || undefined} onClick={() => void restore(v)}><span>Restaurer</span></button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

export { BREAKPOINTS };
