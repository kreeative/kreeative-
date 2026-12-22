'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Icon, Logo, type IconName } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import { ToastStack } from '@/components/ui/Toast';
import { DUR, easeInOut, reduced, tween, useLatched, usePill } from '@/lib/motion';
import {
  BREAKPOINTS, cloneTree, COMP_PAGE, duplicateNodes, editingRoot, homePage, insertNodes, isContainer, makeNode, moveNode, pageOf, parentOf, pathTo, readDoc, removeNodes,
  reorder, resolveStyle, setGuides, setStyle, subtree, toEdge, updateNode, wrapInStack, type Breakpoint, type Fill, type Guides, type SiteDoc, type Style, type StudioNode,
} from '@/lib/studio/doc';
import { build, SECTION_ITEMS, type InsertId } from '@/lib/studio/blocks';
import { entriesCsv, entryTitle, type FormEntry } from '@/lib/studio/widgets';
import { blockProducts, productsOf as ficheProducts, type StoreData } from '@/lib/studio/jehre';
import { listStores as listMyStores, type Store } from '@/lib/stores';
import { blockOf } from '@/lib/studio/doc';
import { canRedo, canUndo, createHistory, push, redo, reset, undo, type History } from '@/lib/studio/history';
import { nodeCode, pageProductOf, widgetPlace } from '@/lib/studio/render';
import { createComponent, detachInstance, instanceOf, isCompPage, makeInstance, primaryRoot, syncComponents } from '@/lib/studio/assets';
import { cleanRich, isRich, richText } from '@/lib/studio/rich';
import { toPathPoints } from '@/lib/studio/vector';
import { addMedia, kindOf, replaceMedia, type MediaItem } from '@/lib/studio/library';
import { FILE_ERROR, UPLOAD_ERROR, uploadFile, uploadPhoto, uploadVideo, VIDEO_ERROR } from '@/lib/media';
import {
  deleteEntries, fetchStoreData, getSite, getVersion, listEntries, listVersions, myUserId, saveSite, saveSiteOnLeave, saveVersion, siteAddress, type StudioVersion,
  canEdit, isTeam, listComments, memberSave, memberSite, siteRole, siteTeam, type Role, type StudioComment, type TeamMember,
} from '@/lib/studio/api';
import { Avatars, CommentsPanel, followPage, RemoteLayer, ShareSheet, threadsOf, useLive, type Draft } from './Collab';
import { AgentPanel } from './Agent';
import cl from './collab.module.css';
import { AccessGate, Gate, useScreen, useStudioAccess, useWide } from './Gate';
import { Canvas, X, type FrameApi, type FrameMsg, type Rect } from './Canvas';
import { Layers } from './Layers';
import { Inspector, type AlignHow } from './Inspector';
import { Resources } from './Resources';
import { Insert } from './Insert';
import { ActionMenu, ContextMenu, IconBtn, Pick, Seg, kit, type MenuItem } from './Kit';
import { Pages } from './Pages';
import { SwipeTabs } from './SwipeTabs';
import { canEditProducts, ProductSheet } from './ProductSheet';
import { insertPrefab, prefabDoc, type PrefabId } from '@/lib/studio/prefab';
import { CmsPanel, CollectionSheet } from './Cms';
import { cmsPageNodes, linkCards } from '@/lib/studio/blocks';
import { addPage, isShared, updatePage } from '@/lib/studio/doc';
import { collectionOf, publishedItems } from '@/lib/studio/cms';
import { PageSettings } from './PageSettings';
import { SiteSettings, type SettingsSection } from './Settings';
import { PublishSheet } from './Publish';
import { exposeDoc, PreviewBar, type PreviewSource } from './Preview';
import { Translations } from './Languages';
import { StatsSheet } from './Stats';
import { coverage, defaultLang, isMissing, localize, pageTexts, setNodeText, siteLangs } from '@/lib/studio/i18n';
import { pageOfNode, type Warning } from '@/lib/studio/checks';
import { Tooltips } from './Tooltips';
import { Palette, type PaletteItem } from './Palette';
import type { Shown } from './Widgets';
import e from './editor.module.css';

export type Tool = 'select' | 'hand' | 'frame' | 'stack' | 'grid' | 'text' | 'image' | 'rect' | 'oval' | 'polygon' | 'star' | 'pen' | 'comment';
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
  { id: 'comment', label: 'Commentaire', icon: 'chat', key: 'C' },
];
/** a « Lecteur » (chantier 9): sees, moves around, comments */
const READ_TOOLS: Tool[] = ['select', 'hand', 'comment'];
/** the bottom bar keeps in sight the selection, the hand, the frame, the text, the image, the comments and the zoom;
 *  the other tools (the stacks, the grids, the shapes, the pen) are behind ONE button « Formes » (its icon: the last
 *  one chosen; their keys still work) */
const SHAPES: Tool[] = ['stack', 'grid', 'rect', 'oval', 'polygon', 'star', 'pen'];
/** the bottom bar too wide for the canvas between the panels: the frame, the text, the image join them behind it
 *  (it then reads « Plus d’outils »); the selection, the hand, the comments and the zoom stay */
const TOOL_SPILL: Tool[][] = [SHAPES, [...SHAPES, 'frame', 'text', 'image']];
const INSERT: Tool[] = ['frame', 'stack', 'grid', 'text', 'image', 'rect', 'oval', 'polygon', 'star'];
/** a text whose words come from her store (or a promo's {code}): written in the panel, not in place */
const LIVE_ROLES = ['name', 'price', 'desc', 'count', 'promo'];
export const editableInPlace = (n: StudioNode | undefined): boolean => n?.type === 'text' && !LIVE_ROLES.includes(n.role ?? '') && n.widget?.kind !== 'counter' && !n.bind?.text;
/** what is put straight on the page goes into a section of its own (the page's margins), except these (and the
 *  ready-made sections) */
const NO_SECTION: InsertId[] = ['promo', 'frame', 'stack', 'grid', 'divider', 'spacer', ...SECTION_ITEMS.map((x) => x.id)];
const isSection = (id: InsertId) => SECTION_ITEMS.some((x) => x.id === id);

export const SHORTCUTS: [string, string][] = [
  ['V', 'Sélection'], ['H · Espace', 'Main'], ['F', 'Cadre'], ['S', 'Stack'], ['Maj G', 'Grille'], ['T', 'Texte'], ['Maj I', 'Image'], ['R', 'Rectangle'], ['O', 'Ovale'], ['Maj P', 'Polygone'], ['Maj S', 'Étoile'], ['P', 'Plume'], ['C', 'Commentaire'],
  ['Ctrl Z', 'Annuler'], ['Ctrl Maj Z', 'Rétablir'], ['Ctrl X · C · V', 'Couper, copier, coller'], ['Ctrl D', 'Dupliquer'], ['Suppr', 'Supprimer'],
  ['Ctrl G', 'Mettre dans une stack'], [']  [', 'Avancer, reculer'], ['Ctrl ]  Ctrl [', 'Premier plan, arrière-plan'], ['Flèches', 'Déplacer (Maj : 10 px)'], ['Entrée', 'Modifier le texte'],
  ['Ctrl B · I · U', 'Gras, italique, souligné (en écrivant)'], ['Échap', 'Sélectionner le parent'], ['Ctrl Alt K', 'Créer un composant'], ['Clic droit', 'Menu de l’élément'],
  ['Ctrl K', 'Rechercher une action, une page, un calque'], ['Alt', 'Distances'], ['Alt + poignée', 'Depuis le centre'], ['Maj + poignée', 'Garder les proportions'],
  ['Ctrl +  Ctrl −', 'Zoom'], ['Maj 1', 'Tout voir'], ['Maj 2', 'Zoom sur la sélection'], ['Ctrl 0', 'Zoom 100 %'], ['Maj R', 'Règles'], ['Ctrl \\', 'Masquer les panneaux'], ['?', 'Raccourcis'],
];

type SaveState = 'saved' | 'saving' | 'dirty' | 'conflict' | 'error';
interface Meta { name: string; slug: string; storeId: string; customDomain: string | null; publishedAt: string | null }
interface Clip { roots: string[]; nodes: Record<string, StudioNode> }
const CLIP_KEY = 'jehre-studio-clipboard';
const RULERS_KEY = 'jehre-studio-rulers';
const NO_GUIDES: Guides = { x: [], y: [] };
/** the left panel's tabs, each in its own pill of the short card above the panel */
const LEFT_TABS = [{ key: 'pages', label: 'Pages', icon: 'pages' }, { key: 'layers', label: 'Calques', icon: 'layers' }, { key: 'insert', label: 'Insérer', icon: 'plus' }, { key: 'res', label: 'Ressources', icon: 'template' }, { key: 'cms', label: 'CMS', icon: 'gridCells' }] as const;
/** a link to a file sent here (a PDF): its name, opened in a new tab */
const fileLink = (doc: SiteDoc, url: string, name: string): StudioNode => {
  const n = makeNode('text', doc.nodes, { name: 'Lien du fichier', text: (name.replace(/\.pdf$/i, '') || 'Télécharger').slice(0, 80), href: url, newTab: true });
  n.style = { base: { ...n.style.base, weight: 600 } };
  return n;
};
type Marks = { b: boolean; i: boolean; u: boolean; s: boolean; ul: boolean; ol: boolean; q: boolean };

/** /studio/<id>/: the editor. */
export function Editor({ id }: { id: string }) {
  const [access, retry] = useStudioAccess();
  const wide = useWide();
  /* chantier 9: her role on this site (the team: every site; a person invited: this one, as Éditeur or Lecteur).
     Before the migration nobody has one: the team edits, as before. */
  const [role, setRole] = useState<Role | null | 'loading'>('loading');
  useEffect(() => {
    if (access !== 'in' && access !== 'denied') return;
    let on = true;
    void siteRole(id).then((r) => { if (on) setRole(r ?? (access === 'in' ? 'equipe' : null)); });
    return () => { on = false; };
  }, [access, id]);
  const invited = access === 'denied' && (role === 'editeur' || role === 'lecteur');
  if (access !== 'in' && !invited) return <AccessGate state={access === 'denied' && role === 'loading' ? 'loading' : access} retry={retry} />;
  if (wide === null || role === 'loading' || !role) return null;
  return <Loaded id={id} role={role} />;
}

function Loaded({ id, role }: { id: string; role: Role }) {
  const [state, setState] = useState<'loading' | 'missing' | 'error' | 'ok'>('loading');
  const [hist, setHist] = useState<History<SiteDoc> | null>(null);
  const [meta, setMeta] = useState<Meta>({ name: '', slug: '', storeId: '', customDomain: null, publishedAt: null });
  const base = useRef<string | null>(null);
  const saved = useRef<{ doc: SiteDoc | null; name: string }>({ doc: null, name: '' });
  useEffect(() => {
    void (isTeam(role) ? getSite(id) : memberSite(id)).then((s) => {
      if (s === null) { setState('missing'); return; }
      const doc = readDoc(s.doc);
      base.current = s.updatedAt;
      saved.current = { doc, name: s.name };
      setMeta({ name: s.name, slug: s.slug, storeId: s.storeId, customDomain: s.customDomain, publishedAt: s.publishedAt });
      setHist(createHistory(doc));
      setState('ok');
    }, () => setState('error'));
  }, [id, role]);
  if (state === 'loading') return <CloudLoader full label="Ouverture du site…" />;
  if (state !== 'ok' || !hist) return <Gate text="Ce site est introuvable."><ButtonLink variant="secondary" href="/studio/" icon="back">Les sites</ButtonLink></Gate>;
  return <Workspace id={id} role={role} hist={hist} setHist={setHist} meta={meta} setMeta={setMeta} base={base} saved={saved} />;
}

function Workspace({ id, role, hist, setHist, meta, setMeta, base, saved }: {
  id: string; role: Role; hist: History<SiteDoc>; setHist: React.Dispatch<React.SetStateAction<History<SiteDoc> | null>>;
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
  /* the screen she works on: under 1024 px the panels open over the canvas (« drawer »), on a phone « Style » is a
     drawer from the bottom and the canvas shows the phone size, on a tablet the tablet size */
  const screen = useScreen();
  const narrow = screen !== 'desk';
  const [drawer, setDrawer] = useState<'' | 'left' | 'right'>('');
  /* « Une taille » (on a computer): the size being edited alone, in big; remembered on this computer */
  const [solo, setSolo] = useState<boolean>(() => { try { return typeof window !== 'undefined' && window.localStorage.getItem('jeere-studio-solo') === '1'; } catch { return false; } });
  const toggleSolo = () => setSolo((v) => { try { window.localStorage.setItem('jeere-studio-solo', v ? '0' : '1'); } catch { /* private window */ } return !v; });
  /* under 1024 px: an element chosen (on the canvas or in « Calques ») opens « Style » */
  const selNow = sel.join(',');
  useEffect(() => { if (narrow && selNow) setDrawer('right'); }, [narrow, selNow]);
  const [bp, setBp] = useState<Breakpoint>(() => (typeof window === 'undefined' ? 'base' : window.innerWidth < 768 ? 'phone' : window.innerWidth < 1024 ? 'tablet' : 'base'));
  const [tool, setTool] = useState<Tool>('select');
  const [left, setLeft] = useState<'pages' | 'layers' | 'insert' | 'res' | 'cms'>('layers');
  /* « CMS »: the collection open in its full panel */
  const [cmsOpen, setCmsOpen] = useState<string>('');
  /* « Lire les animations »: the frames play the effects (else: their final state) */
  const [play, setPlay] = useState(false);
  /* a component being edited (the canvas shows its primary): the page to come back to, the variant shown */
  const editingComp = isCompPage(pageId) ? pageId.slice(5) : null;
  const backTo = useRef<string>(homePage(doc).id);
  const [variant, setVariant] = useState<'default' | 'hover' | 'phone'>('default');
  const [codeOf, setCodeOf] = useState<string | null>(null);
  /* her store (the Jehre blocks): read once, never written */
  const [data, setData] = useState<StoreData | null>(null);
  useEffect(() => { let on = true; void fetchStoreData(meta.slug, meta.storeId).then((d) => { if (on) setData(d); }); return () => { on = false; }; }, [meta.slug, meta.storeId]);
  /* « Modifier le produit »: her store as her dashboard reads it (its products, and whether she may change them: the
     same rule as « Produits »); the product of the card clicked last; the product opened in front of the canvas */
  const [storeRow, setStoreRow] = useState<Store | null>(null);
  useEffect(() => {
    let on = true;
    const uid = myUserId();
    if (!meta.storeId || !uid) return;
    void listMyStores(uid).then((l) => { if (on) setStoreRow(l.find((x) => x.id === meta.storeId) ?? null); }).catch(() => { /* not hers: the dashboard's word */ });
    return () => { on = false; };
  }, [meta.storeId]);
  const [prodPick, setProdPick] = useState('');
  const [productOpen, setProductOpen] = useState<string | null>(null);
  const [zoom, setZoom] = useState(0.4);
  const [pan, setPan] = useState({ x: 40, y: 72 });
  const [editReq, setEditReq] = useState<{ id: string; bp: Breakpoint; n: number } | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'' | 'publish' | 'versions' | 'help' | 'page' | 'site' | 'code' | 'entries' | 'cms' | 'stats' | 'tr' | 'share'>('');
  /* « Réglages du site »: the section to open; « Traductions »: the language */
  const [siteSection, setSiteSection] = useState<SettingsSection | undefined>(undefined);
  /* the language shown in the canvas (the default one: her own words) */
  const [langWanted, setLang] = useState<string>('');
  const lang = langWanted && doc.locales?.some((l) => l.code === langWanted) ? langWanted : defaultLang(doc);
  const foreign = lang !== defaultLang(doc);
  const [trCode, setTrCode] = useState('');
  /* « Aperçu »: the bar over the editor (its document: this one, or a published version) */
  const [pv, setPv] = useState<{ open: boolean; src: PreviewSource | null; version?: string; start: string; n: number }>({ open: false, src: null, start: '/', n: 0 });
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
  /* the toasts (« Élément supprimé. Annuler »): several stack, the newest at the bottom */
  const [toasts, setToasts] = useState<{ id: number; text: string; undo: boolean }[]>([]);
  const toastN = useRef(0);
  const toast = useCallback((text: string, undo = false) => setToasts((l) => [...l.slice(-2), { id: ++toastN.current, text, undo }]), []);
  const dropToast = useCallback((tid: number) => setToasts((l) => l.filter((x) => x.id !== tid)), []);
  const [appearing, setAppearing] = useState<{ ids: string[]; how: 'fade' | 'drop'; n: number } | null>(null);
  const [bare, setBare] = useState(false);
  /* Ctrl K: the palette (an action, a page, a layer) */
  const [pal, setPal] = useState(false);
  const palShown = useLatched(pal ? true : null);

  /* ------------------------------------------------------------ chantier 9: together (the others here, the comments) */
  const [draft, setDraft] = useState<Draft | null>(null);
  const [openThread, setOpenThread] = useState<string | null>(null);
  const [comments, setComments] = useState<StudioComment[]>([]);
  const [commentsState, setCommentsState] = useState<'ok' | 'off' | 'loading'>('loading');
  const [cFilter, setCFilter] = useState<{ status: 'open' | 'resolved'; page: string }>({ status: 'open', page: '' });
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [rtab, setRtab] = useState<'style' | 'agent'>('style');
  const [agentSeen, setAgentSeen] = useState(false);
  useEffect(() => { if (rtab === 'agent') setAgentSeen(true); }, [rtab]);
  const loadComments = useCallback(() => { void listComments(id).then((l) => { if (l) { setComments(l); setCommentsState('ok'); } else setCommentsState('off'); }); }, [id]);
  useEffect(loadComments, [loadComments]);
  useEffect(() => { void siteTeam(id).then((l) => { if (l) setTeam(l); }); }, [id]);
  const threads = useMemo(() => threadsOf(comments), [comments]);
  const live = useLive({ id, role, doc, setHist, saved, base, pageId, sel, bp, writing, onComments: loadComments });
  /* who can be mentioned: the people of the site (before the migration: those here) */
  const mentionable = useMemo<TeamMember[]>(() => (team.length ? team : [{ email: live.me.email, name: live.me.name, role, site: false }, ...live.peers.map((p) => ({ email: p.email, name: p.name, role: p.role as Role, site: false }))]), [team, live.me, live.peers, role]);

  /* every change: the instances of a changed component follow its primary (a « Lecteur » changes nothing) */
  const readOnly = !canEdit(role);
  const change = useCallback((fn: (d: SiteDoc) => SiteDoc, key: string | null = null) => {
    if (readOnly) { setNote('Lecture seule : vous pouvez commenter.'); return; }
    setHist((h) => (h ? push(h, syncComponents(fn(h.present), h.present), key) : h));
  }, [setHist, readOnly]);

  /* ------------------------------------------------------------ autosave: 800 ms after the last change, never over someone else's */
  const timer = useRef<number>(0);
  const busy = useRef(false);
  const latest = useRef({ doc, name: meta.name });
  latest.current = { doc, name: meta.name };
  /* the guides were once kept on this computer only: they move into the site's document (once, then forgotten here) */
  useEffect(() => {
    if (readOnly) return;
    const key = `jehre-studio-guides:${id}`;
    try {
      const v = JSON.parse(window.localStorage.getItem(key) ?? 'null');
      window.localStorage.removeItem(key);
      if (v && !latest.current.doc.guides && (v.x?.length || v.y?.length)) change((d) => setGuides(d, v));
    } catch { /* nothing kept */ }
  }, [id]);   // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = doc !== saved.current.doc || meta.name !== saved.current.name;
  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (busy.current) return;
    const { doc: d, name } = latest.current;
    if (d === saved.current.doc && name === saved.current.name) { setSave('saved'); return; }
    busy.current = true; setSave('saving');
    const write = isTeam(role) ? saveSite : memberSave;
    let r = await write(id, d, name, base.current);
    // someone else here saved in between: what she has holds their changes (live), so it is written over theirs
    if (!r.ok && r.reason === 'conflict' && peersHere.current) {
      const s = await (isTeam(role) ? getSite(id) : memberSite(id));
      if (s) { base.current = s.updatedAt; r = await write(id, d, name, base.current); }
    }
    busy.current = false;
    if (r.ok) {
      base.current = r.updatedAt; saved.current = { doc: d, name };
      liveSaved.current(r.updatedAt);
      const now = latest.current;
      if (now.doc !== d || now.name !== name) timer.current = window.setTimeout(() => void flush(), 800); else setSave('saved');
    } else setSave(r.reason === 'conflict' ? 'conflict' : 'error');
  }, [id, base, saved, role]);
  const peersHere = useRef(0);
  peersHere.current = live.peers.length;
  const liveSaved = useRef<(at: string) => void>(() => {});
  liveSaved.current = live.saved;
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
      if ((d !== saved.current.doc || name !== saved.current.name) && !busy.current && isTeam(role)) saveSiteOnLeave(id, d, name, base.current);
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', leave);
    return () => { document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', leave); };
  }, [flush, id, base, saved, role]);

  /* ------------------------------------------------------------ media: sent to her storage folder, kept in « Médias » */
  const upload = useCallback(async (f: File, kind: 'image' | 'video' | 'file'): Promise<string | null> => {
    const uid = myUserId();
    const r = kind === 'video' ? await uploadVideo(f, uid) : kind === 'file' ? await uploadFile(f, uid) : await uploadPhoto(f, uid);
    if (!r.ok) { setNote((kind === 'video' ? VIDEO_ERROR : kind === 'file' ? FILE_ERROR : UPLOAD_ERROR)[r.error]); return null; }
    change((d) => addMedia(d, { url: r.url, kind, name: f.name || 'Fichier', size: f.size || undefined }));
    return r.url;
  }, [change]);
  const replaceAsset = useCallback(async (from: string, f: File) => {
    const kind = f.type === 'application/pdf' ? 'file' : f.type.startsWith('video/') ? 'video' : 'image';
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
    const t = insertTarget();
    // a file (a PDF): a link to it, opened in a new tab
    if (m.kind === 'file') { insertItem('text', t.container, { index: t.index, made: [fileLink(doc, m.url, m.name)] }); return; }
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
  /** « Pages toutes faites »: its pages added (an empty page of hers filled), the first one opened and shown whole */
  const insertPrefabPages = useCallback((id: PrefabId) => {
    if (editingComp) leaveComponent();
    const r = insertPrefab(doc, prefabDoc(id, data));
    if (!r) { setNote('Ce site a déjà le nombre maximal de pages.'); return; }
    change(() => r.doc);
    setPage(r.id);
    window.setTimeout(() => fitRef.current(), 60);
  }, [doc, data, change, setPage, editingComp, leaveComponent]);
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
    let items: { url: string; kind: 'image' | 'video' | 'file'; name?: string }[] = [];
    if (m.url) { const k = kindOf(m.url); items = [{ url: m.url, kind: k, name: doc.media?.find((x) => x.url === m.url)?.name }]; }
    else for (const f of m.files) { const kind = f.type === 'application/pdf' ? 'file' : f.type.startsWith('video/') ? 'video' : 'image'; const url = await upload(f, kind); if (url) items.push({ url, kind, name: f.name }); }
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
        const n = it.kind === 'file' ? fileLink(x, it.url, it.name || 'Fichier') : it.kind === 'video' ? makeNode('video', x.nodes, { src: it.url, video: { autoplay: true, loop: true, muted: true } }) : makeNode('image', x.nodes, { src: it.url, alt: '' });
        if (free) n.style.base = { ...n.style.base, position: 'absolute', left: Math.max(0, (m.offs[ci]?.[0] ?? 20) + k * 24), top: Math.max(0, (m.offs[ci]?.[1] ?? 20) + k * 24) };
        x = insertNodes(x, cont.id, [n]);
        made.push(n.id);
      });
      return x;
    });
    window.setTimeout(() => { if (made.length) { setSel(made.slice(0, 1)); setBp(fbp); setAppearing({ ids: made, how: 'drop', n: Date.now() }); } }, 0);
  }, [upload, change, doc]);

  /* ------------------------------------------------------------ what the canvas says */
  const onFrame = useCallback((fbp: Breakpoint, m: FrameMsg) => {
    if (m.t === 'down') {
      setBp(fbp); setMenu(null);
      if (tool === 'comment') {
        // a comment pinned to the element under the pointer, where it was clicked (as a share of its box: it
        // follows the element in each size)
        if (commentsState === 'off') { setNote('Les commentaires ne sont pas encore activés.'); return; }
        const node = m.path[m.path.length - 1]!, off = m.offs[m.offs.length - 1] ?? [0, 0];
        setOpenThread(null);
        void apiRef.current?.measure(fbp, [node]).then((r) => {
          const b = r[node]; const w = Math.max(1, b?.w ?? 1), h = Math.max(1, b?.h ?? 1);
          setDraft({ page: pageId, node, x: Math.min(1, Math.max(0, off[0] / w)), y: Math.min(1, Math.max(0, off[1] / h)), bp: fbp });
        });
        return;
      }
      if (INSERT.includes(tool)) {
        let i = m.path.length - 1;
        while (i > 0 && !isContainer(doc.nodes[m.path[i]!])) i--;
        insertItem(tool as InsertId, m.path[i]!, { off: m.offs[i] });
        return;
      }
      if (tool === 'hand' || tool === 'pen') return;
      setProdPick(m.prod ?? '');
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
      // a card's photo: its product opens (as in a CMS)
      if (m.prod && dn?.role === 'photo' && blockOf(doc, deep) && tool !== 'comment') { setProdPick(m.prod); if (canEditProducts(storeRow)) setProductOpen(m.prod); return; }
      if (readOnly || tool === 'comment') return;
      // someone else writes in it: she may, but she is told
      const other = live.peers.find((p) => p.writing === deep);
      if (other) setNote(`${other.name} modifie ce bloc.`);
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
      // another language in the canvas: her words go to its translation (the default ones stay)
      if (foreign) { const cur = doc.tr?.[lang]?.nodes?.[m.id] ?? ''; if (text !== cur && text !== n.text) change((d) => setNodeText(d, lang, m.id, text, keep)); return; }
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
  }, [tool, doc, insertItem, change, flowAt, dropMedia, foreign, lang, readOnly, pageId, commentsState, live.peers]);   // eslint-disable-line react-hooks/exhaustive-deps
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
    if (readOnly) { setNote('Lecture seule : vous pouvez commenter.'); return; }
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
  const cut = () => { if (readOnly) { setNote('Lecture seule : vous pouvez commenter.'); return; } copy(); fx({ t: 'ghost', ids: sel }); change((d) => removeNodes(d, sel)); setSel([]); };
  const del = () => {
    if (readOnly) { setNote('Lecture seule : vous pouvez commenter.'); return; }
    const ids = sel.filter((i) => doc.nodes[i]?.type !== 'page');
    if (!ids.length) return;
    fx({ t: 'ghost', ids });
    change((d) => removeNodes(d, ids)); setSel([]);
    toast(ids.length > 1 ? `${ids.length} éléments supprimés.` : 'Élément supprimé.', true);
  };
  const dup = () => { const r = duplicateNodes(doc, sel.filter((i) => doc.nodes[i]?.type !== 'page')); if (r.ids.length) { change(() => r.doc); setSel(r.ids); setAppearing({ ids: r.ids, how: 'fade', n: Date.now() }); } };
  /** undo, redo: what goes fades out, what comes back fades in (120 ms) */
  const step = (back: boolean) => {
    if (readOnly) return;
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
  const animateView = useCallback((z1: number, p1: { x: number; y: number }, ms = 200, curve?: (t: number) => number) => {
    stopView.current();
    const { zoom: z0, pan: p0 } = view.current;
    stopView.current = tween(ms, (t) => {
      // the zoom moves geometrically, the pan so that the aimed point stays put along the way
      const z = z0 * Math.pow(z1 / z0, t);
      const k = z1 === z0 ? t : (z - z0) / (z1 - z0);
      setZoom(z); setPan({ x: p0.x + (p1.x - p0.x) * k, y: p0.y + (p1.y - p0.y) * k });
    }, () => { setZoom(z1); setPan(p1); }, 'view', curve);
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
  const roomOf = () => { const el = shell.current; const cs = el ? getComputedStyle(el) : null; const num = (k: string, d: number) => { const v = parseFloat(cs?.getPropertyValue(k) ?? ''); return Number.isFinite(v) ? v : d; }; return { L: num('--pl', 284), R: num('--pr', 300), T: num('--pt', 62), W: window.innerWidth, H: window.innerHeight }; };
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
  /** a layer chosen in « Calques » that is out of view (or only partly in it): the canvas moves to show it (320 ms,
   *  ease-in-out), at the same zoom when it fits, else zoomed out just enough */
  const revealNode = useCallback(async (nid: string) => {
    const api = apiRef.current; if (!api || !doc.nodes[nid] || doc.nodes[nid]!.type === 'page') return;
    const at = bp;
    const r = (await api.measure(at, [nid]))[nid];
    if (!r || (!r.w && !r.h)) return;
    const { L, R, T, W, H } = roomOf();
    const B = 72;   // the tool bar at the bottom
    const { zoom: z, pan: p } = view.current;
    const sx = p.x + (X[at] + r.x) * z, sy = p.y + r.y * z, sw = r.w * z, sh = r.h * z;
    const aw = W - L - R, ah = H - T - B;
    const fits = sw <= aw - 48 && sh <= ah - 48;
    const inView = fits ? sx >= L + 8 && sx + sw <= W - R - 8 && sy >= T + 8 && sy + sh <= H - B - 8 : sx < W - R - 40 && sx + sw > L + 40 && sy < H - B - 40 && sy + sh > T + 40;
    if (inView) return;
    const z1 = fits ? z : Math.round(Math.max(0.05, Math.min(z, (aw - 96) / Math.max(1, r.w), (ah - 96) / Math.max(1, r.h))) * 1000) / 1000;
    const cx = L + aw / 2, cy = T + ah / 2;
    // a very tall element: its top shows (it is read from there)
    const tall = r.h * z1 > ah - 48;
    animateView(z1, { x: cx - (X[at] + r.x + r.w / 2) * z1, y: tall ? T + 32 - r.y * z1 : cy - (r.y + r.h / 2) * z1 }, DUR.page, easeInOut);
  }, [bp, doc, animateView]);
  const revealRef = useRef(revealNode);
  revealRef.current = revealNode;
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
    if (ctrl && lower === 'k') { setMenu(null); setPal(true); return; }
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
    if (readOnly && shift && ['g', 'i', 'p', 's'].includes(lower)) return;
    if (shift && lower === 'g') { setTool('grid'); return; }
    if (shift && lower === 'i') { setTool('image'); return; }
    if (shift && lower === 'p') { setTool('polygon'); return; }
    if (shift && lower === 's') { setTool('star'); return; }
    const t: Record<string, Tool> = { v: 'select', h: 'hand', f: 'frame', s: 'stack', t: 'text', r: 'rect', o: 'oval', p: 'pen', c: 'comment' };
    if (!shift && t[lower] && (!readOnly || READ_TOOLS.includes(t[lower]!))) setTool(t[lower]!);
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
  /* the tools: ONE pill slides from tool to tool (also by the keyboard); the tabs on the left: one pill too (SwipeTabs) */
  const toolbarRef = useRef<HTMLDivElement>(null);
  /* the window's width: the bottom bar and the bar above the selection stay whole in the canvas between the panels */
  const [winW, setWinW] = useState(0);
  useEffect(() => { const on = () => setWinW(window.innerWidth); on(); window.addEventListener('resize', on); return () => window.removeEventListener('resize', on); }, []);
  const [spill, setSpill] = useState(0);
  useEffect(() => { setSpill(0); }, [winW]);
  useLayoutEffect(() => {
    const el = toolbarRef.current; if (!el || !winW) return;
    const { L, R } = roomOf();
    if (el.offsetWidth > winW - L - R - 32 && spill < TOOL_SPILL.length - 1) setSpill(spill + 1);
  });   // eslint-disable-line react-hooks/exhaustive-deps
  const spilled = TOOL_SPILL[spill]!;
  /* « Formes »: its icon is the last tool chosen in it */
  const [lastShape, setLastShape] = useState<Tool>('rect');
  useEffect(() => { if (SHAPES.includes(tool)) setLastShape(tool); }, [tool]);
  usePill(toolbarRef, '[data-tool-btn][aria-pressed="true"]', `${tool}${spill}`);
  const rtabsRef = useRef<HTMLDivElement>(null);
  usePill(rtabsRef, '[role="tab"][aria-selected="true"]', `${rtab}${tool === 'comment'}`);
  const menuShown = useLatched(menu);
  const selProduct = useMemo((): { id: string; name: string } | null => {
    const nameOf = (pid: string) => ficheProducts(data?.fiche ?? null).find((x) => x.id === pid)?.name ?? (storeRow?.fiche?.products ?? []).find((x) => x.id === pid)?.name ?? 'Produit';
    if (page.kind === 'product') { const pp = pageProductOf(page, data); return pp ? { id: pp.id, name: pp.name } : null; }
    if (sel.length !== 1) return null;
    const blk = blockOf(doc, sel[0]!);
    if (!blk?.block || (blk.block.kind !== 'products' && blk.block.kind !== 'product') || blk.id === sel[0]) return null;
    const shown = blockProducts(blk.block, data?.fiche ?? null).map((x) => x.id);
    const pid = prodPick && shown.includes(prodPick) ? prodPick : shown[0];
    return pid ? { id: pid, name: nameOf(pid) } : null;
  }, [doc, sel, page, data, prodPick, storeRow]);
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
  /* « Aperçu »: the bar over the editor, on the page being edited (an item's page: her first item; her product page:
     the product shown); the tabs it opens read this document (exposeDoc) */
  const latestSrc = useRef<PreviewSource>({ doc, title: meta.name, data, site: id });
  latestSrc.current = { doc, title: meta.name, data, site: id };
  useEffect(() => exposeDoc(id, () => latestSrc.current), [id]);
  const startPath = () => {
    const cmsItem = page.kind === 'cms' ? (() => { const c = collectionOf(doc, page.coll, data); return c?.items.find((x) => x.id === page.preview) ?? (c ? publishedItems(c)[0] ?? c.items[0] : undefined); })() : undefined;
    const pth = page.kind === 'product' ? `/produits/${page.preview ? `?p=${encodeURIComponent(page.preview)}` : ''}` : cmsItem ? `${page.path}${cmsItem.slug}/` : page.kind === 'cms' ? '/' : page.path;
    return foreign && !page.kind?.startsWith('product') ? `/${lang}${pth}` : pth;
  };
  const preview = (src?: PreviewSource, version?: string) => { setMenu(null); setPv((v) => ({ open: true, src: src ?? null, version, start: src ? '/' : startPath(), n: v.n + 1 })); };
  const closePreview = useCallback(() => setPv((v) => ({ ...v, open: false })), []);
  /* « Voir » of a warning: the element selected on its page, the page's settings, the redirections */
  const see = (w: Warning) => {
    setSheet('');
    if (w.where === 'redirects') { setSiteSection('redirects'); window.setTimeout(() => setSheet('site'), 200); return; }
    if (w.node && doc.nodes[w.node]) {
      const pid = pageOfNode(doc, w.node) ?? pageId;
      setPageWanted(pid); setSel([w.node]); setLeft('layers');
      return;
    }
    if (w.page) { setPage(w.page); setSettingsOf(w.page); window.setTimeout(() => setSheet('page'), 200); }
  };
  const status = save === 'saving' || save === 'dirty' ? 'Enregistrement' : save === 'error' ? 'Non enregistré' : save === 'conflict' ? 'Modifié ailleurs' : 'Enregistré';
  const scope = useMemo(() => { const s = new Set<string>([root.id]); sel.forEach((i) => pathTo(doc, i).forEach((x) => s.add(x))); return [...s]; }, [sel, doc, root.id]);
  /* another language in the canvas: the page in it (what is not translated: the default words, marked) */
  const canvasDoc = useMemo(() => (foreign ? localize(doc, lang) : doc), [doc, lang, foreign]);
  const missing = useMemo(() => (foreign ? pageTexts(doc, pageId).filter((n) => isMissing(doc, lang, n.id)).map((n) => n.id) : []), [doc, lang, foreign, pageId]);
  const langCov = useMemo(() => (foreign ? coverage(doc, lang) : null), [doc, lang, foreign]);

  /* ------------------------------------------------------------ the bar above the selection, the right-click menu */
  const one = sel.length === 1 ? doc.nodes[sel[0]!] : undefined;
  const nonPage = sel.filter((i) => doc.nodes[i]?.type !== 'page');
  const cmd = (c: string, arg?: string) => apiRef.current?.send(bp, { t: 'cmd', cmd: c, arg });
  const editPath = () => { if (one?.type !== 'vector') return; const pp = toPathPoints(one.vector); apiRef.current?.send(bp, { t: 'editPath', id: one.id, pts: pp.pts, closed: pp.closed }); };
  const imgFile = useRef<HTMLInputElement>(null);
  const showBar = !!one && one.type !== 'page' && !!selBox && !busyCanvas && !menu && tool === 'select' && (!pathing || pathing !== one.id);
  /* above the selection, clear of its rotation handle (38 px above it), or under it, clear of its size; its middle
     kept so that the whole bar stays 8 px inside the canvas between the panels */
  const ctxRef = useRef<HTMLDivElement>(null);
  const [ctxW, setCtxW] = useState(0);
  const [ctxCompact, setCtxCompact] = useState(false);
  const barPos = selBox ? (() => {
    const x = pan.x + (X[bp] + selBox.x + selBox.w / 2) * zoom, top = pan.y + selBox.y * zoom;
    const { T, L, R, W } = roomOf();
    const room = Math.max(0, (W || winW) - L - R - 16);
    const half = Math.min(ctxW, room) / 2;
    const left = Math.max(L + 8 + half, Math.min(x, (W || winW) - R - 8 - half));
    return { left, maxWidth: room, top: top - 88 < T + 8 ? pan.y + (selBox.y + selBox.h) * zoom + 40 : top - 88 };
  })() : null;
  useEffect(() => { setCtxCompact(false); }, [selKey, winW, writing]);   // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const el = ctxRef.current; if (!el) return;
    if (el.offsetWidth !== ctxW) setCtxW(el.offsetWidth);
    if (!ctxCompact && el.scrollWidth > el.clientWidth + 0.5) setCtxCompact(true);
  });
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

  /* the palette's list: the actions (what the bar, the menus and the keys do), the pages, the layers of every page */
  const palItems = (): PaletteItem[] => {
    const A = (id: string, label: string, icon: IconName, run: () => void, o: Partial<PaletteItem> = {}): PaletteItem => ({ id, group: 'Actions', label, icon, run, ...o });
    const edit = !readOnly;
    const out: PaletteItem[] = [
      A('preview', 'Aperçu', 'eye', () => preview()),
      ...(edit ? [A('publish', 'Publier', 'upload', () => setSheet('publish'))] : []),
      A('fit', 'Tout voir', 'expand', () => fitRef.current(), { kbd: 'Maj 1', words: 'zoom' }),
      A('zoomsel', 'Zoom sur la sélection', 'target', zoomToSel, { kbd: 'Maj 2', disabled: !selBox }),
      A('zoom100', 'Zoom 100 %', 'search', () => zoomTo(1), { kbd: 'Ctrl 0' }),
      A('rulers', rulers ? 'Masquer les règles' : 'Afficher les règles', 'ruler', toggleRulers, { kbd: 'Maj R', words: 'repères guides' }),
      ...(edit ? [
        A('undo', 'Annuler', 'undo', () => step(true), { kbd: 'Ctrl Z', disabled: !canUndo(hist) }),
        A('redo', 'Rétablir', 'redo', () => step(false), { kbd: 'Ctrl Maj Z', disabled: !canRedo(hist) }),
        A('dup', 'Dupliquer', 'layers', dup, { kbd: 'Ctrl D', disabled: !nonPage.length }),
        A('del', 'Supprimer la sélection', 'trash', del, { kbd: 'Suppr', disabled: !nonPage.length }),
        A('group', 'Grouper dans une stack', 'stackRows', group, { kbd: 'Ctrl G', disabled: !nonPage.length }),
        A('comp', 'Créer un composant', 'component', makeComponent, { kbd: 'Ctrl Alt K', disabled: !nonPage.length || !!editingComp }),
        A('newpage', 'Nouvelle page', 'plus', () => { const r = addPage(doc); change(() => r.doc); setPage(r.id); setLeft('pages'); }, { words: 'ajouter page' }),
      ] : []),
      ...BREAKPOINTS.map((b) => A(`bp-${b.id}`, `Taille : ${b.label}`, b.id === 'base' ? 'desktop' : b.id === 'tablet' ? 'tablet' : 'phone', () => setBp(b.id), { words: 'ordinateur tablette téléphone breakpoint' })),
      ...TOOLS.filter((t) => !readOnly || READ_TOOLS.includes(t.id)).map((t) => A(`tool-${t.id}`, `Outil : ${t.label}`, t.icon, () => setTool(t.id), { kbd: t.key })),
      A('play', play ? 'Arrêter les animations' : 'Lire les animations', 'play', () => setPlay((v) => !v), { words: 'effets animations lire' }),
      A('bare', bare ? 'Afficher les panneaux' : 'Masquer les panneaux', 'shrink', toggleBare, { kbd: 'Ctrl \\' }),
      ...([['pages', 'Pages', 'pages'], ['layers', 'Calques', 'layers'], ['insert', 'Insérer', 'plus'], ['res', 'Ressources', 'template'], ['cms', 'CMS', 'pages']] as const).map(([k, l, ic]) => A(`left-${k}`, `Panneau : ${l}`, ic as IconName, () => { setLeft(k); if (bare) toggleBare(); })),
      A('site', 'Réglages du site', 'gear', () => { setSiteSection(undefined); setSheet('site'); }, { words: 'référencement domaine langues redirections' }),
      A('page', 'Réglages de la page', 'gear', () => { setSettingsOf(pageId); setSheet('page'); }),
      A('versions', 'Versions', 'refresh', () => setSheet('versions')),
      A('entries', 'Entrées des formulaires', 'mail', () => setSheet('entries')),
      A('stats', 'Statistiques', 'chart', () => setSheet('stats')),
      A('share', 'Partager', 'users', () => setSheet('share')),
      A('help', 'Raccourcis', 'help', () => setSheet('help'), { kbd: '?' }),
    ];
    for (const pg of doc.pages) out.push({ id: pg.id, group: 'Pages', label: pg.title, icon: 'pages', hint: pg.kind === 'product' ? 'Produits' : pg.kind === 'cms' ? `${pg.path}…` : pg.path, words: pg.path, run: () => setPage(pg.id) });
    // the layers: this page's first, then the other pages'
    const ordered = [page, ...doc.pages.filter((x) => x.id !== pageId)];
    for (const pg of ordered) {
      const walk = (nid: string) => {
        const n = doc.nodes[nid]; if (!n) return;
        if (n.type !== 'page') {
          const label = n.type === 'text' && n.name === 'Texte' && n.text ? n.text.slice(0, 60) : n.name;
          out.push({
            id: `${pg.id}:${nid}`, group: 'Calques', label, icon: n.type === 'text' ? 'type' : n.type === 'image' ? 'image' : n.block ? 'store' : 'layers', hint: pg.id === pageId ? undefined : pg.title, words: n.text?.slice(0, 120),
            run: () => {
              setLeft('layers');
              if (pg.id === pageId) { setSel([nid]); void revealNode(nid); return; }
              setPageWanted(pg.id); setSel([nid]);
              window.setTimeout(() => void revealRef.current(nid), 450);
            },
          });
        }
        (n.children ?? []).forEach((c) => { if (!(pg.id !== pageId && isShared(doc, c))) walk(c); });
      };
      walk(pg.root);
    }
    return out;
  };

  return (
    <div ref={shell} className={`${kit.root} ${e.shell}`} data-m="" data-bare={bare || undefined} data-preview={pv.open || undefined} data-screen={screen} data-drawer={(narrow && drawer) || undefined}>
      <Tooltips root={shell} />
      <header className={e.bar} inert={pv.open || undefined} aria-hidden={pv.open || undefined}>
        <div className={e.barLeft}>
          <a href="/studio/" className={e.home} aria-label="Les sites" title="Les sites"><Logo height={22} rainbow /></a>
          {narrow ? <IconBtn icon="layers" label="Pages et calques" pressed={drawer === 'left'} onClick={() => setDrawer((d) => (d === 'left' ? '' : 'left'))} /> : null}
          <span className={e.sep} />
          <input className={e.name} aria-label="Nom du site" value={meta.name} maxLength={80} spellCheck={false} readOnly={readOnly}
            onChange={(ev) => setMeta((m) => ({ ...m, name: ev.target.value }))} onBlur={() => { if (!meta.name.trim()) setMeta((m) => ({ ...m, name: saved.current.name })); }}
            onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === 'Escape') (ev.target as HTMLInputElement).blur(); }} />
          {/* the autosave: words only; « Enregistrement » with three slow dots, then « Enregistré » fades in (no spinner,
              nothing moves) */}
          <span className={e.status} role="status" data-state={save}><span key={status} className={e.statusWord}>{status}</span>{status === 'Enregistrement' ? <span className={e.dots} aria-hidden="true"><i>.</i><i>.</i><i>.</i></span> : null}</span>
          {/* who else is here (chantier 9): a click goes to their page */}
          <Avatars peers={live.peers} me={live.me} doc={doc} onFollow={(p) => { const pg = followPage(doc, p); if (pg) setPage(pg); if (p.bp) setBp(p.bp); }} />
        </div>
        <div className={e.barMid}>
          <IconBtn icon="undo" label="Annuler" kbd="Ctrl Z" disabled={!canUndo(hist)} onClick={() => step(true)} />
          <IconBtn icon="redo" label="Rétablir" kbd="Ctrl Maj Z" disabled={!canRedo(hist)} onClick={() => step(false)} />
          {doc.locales?.length ? (
            <>
              <span className={e.sep} />
              <div className={e.langPick}><Pick label="Langue du canevas" value={lang} options={siteLangs(doc).map((l) => ({ value: l.code, label: l.isDefault ? l.name : `${l.name}${coverage(doc, l.code).missingNodes.length + coverage(doc, l.code).missingCms.length ? ' ·' : ''}` }))} onChange={(v) => setLang(v)} /></div>
              {foreign && langCov ? <button type="button" className={`${kit.btn} ${kit.btnGhost}`} onClick={() => { setTrCode(lang); setSheet('tr'); }} title="Traductions">{missing.length ? <span className={e.todo}>{missing.length} à traduire</span> : 'Traduire'}</button> : null}
            </>
          ) : null}
        </div>
        <div className={e.barRight}>
          {screen === 'phone' ? (
            <ActionMenu label="Plus" items={[
              { label: 'Entrées', icon: 'mail', onSelect: () => setSheet('entries') },
              { label: 'Versions', icon: 'refresh', onSelect: () => setSheet('versions') },
              { label: 'Statistiques', icon: 'chart', onSelect: () => setSheet('stats') },
              { label: 'Partager', icon: 'users', onSelect: () => setSheet('share') },
            ]} />
          ) : (
            <>
              <button type="button" className={`${kit.btn} ${kit.btnGhost} ${e.barBtn}`} aria-label="Entrées" title="Entrées" onClick={() => setSheet('entries')}><Icon name="mail" size={14} /><span className={e.lbl}>Entrées</span></button>
              <button type="button" className={`${kit.btn} ${kit.btnGhost} ${e.barBtn}`} aria-label="Versions" title="Versions" onClick={() => setSheet('versions')}><Icon name="refresh" size={14} /><span className={e.lbl}>Versions</span></button>
              <button type="button" className={`${kit.btn} ${kit.btnGhost} ${e.barBtn}`} aria-label="Statistiques" title="Statistiques" onClick={() => setSheet('stats')}><Icon name="chart" size={14} /><span className={e.lbl}>Statistiques</span></button>
            </>
          )}
          <button type="button" className={`${kit.btn} ${kit.btnGhost} ${e.barBtn}`} aria-label="Aperçu" title="Aperçu" onClick={() => preview()}><Icon name="eye" size={14} /><span className={e.lbl}>Aperçu</span></button>
          {screen === 'phone' ? null : <IconBtn icon="users" label="Partager" onClick={() => setSheet('share')} />}
          {readOnly ? null : <Button className={e.publish} onClick={() => setSheet('publish')}>Publier</Button>}
          {narrow ? <IconBtn icon="brush" label="Style" pressed={drawer === 'right'} onClick={() => setDrawer((d) => (d === 'right' ? '' : 'right'))} /> : <IconBtn icon="help" label="Raccourcis" kbd="?" onClick={() => setSheet('help')} />}
        </div>
      </header>

      <aside className={e.left} aria-label="Pages et calques" inert={pv.open || undefined} aria-hidden={pv.open || undefined}>
        <SwipeTabs label="Panneau de gauche" value={left} onChange={setLeft} tabs={LEFT_TABS} />
        <div className={e.leftBody}>
        <div key={left} className={e.swap}>
        {left === 'res' ? (
          <Resources doc={doc} change={change} sel={sel} editing={editingComp} onInsert={insertInstance} onEdit={editComponent} onCreate={makeComponent} upload={upload} onReplace={replaceAsset} onPlace={placeMedia} />
        ) : left === 'cms' ? <CmsPanel doc={doc} change={change} data={data} onOpen={(cid) => { setCmsOpen(cid); setSheet('cms'); }} />
        : left === 'insert' ? <Insert data={data} onInsert={(it) => insertFromPanel(it)} onIcon={(name) => insertFromPanel('icon', name)} onPrefab={insertPrefabPages} /> : left === 'pages' ? (
          <Pages doc={doc} pageId={pageId} setPage={setPage} change={change} data={data}
            onSettings={(pid) => { setSettingsOf(pid); setSheet('page'); }} onSite={() => { setSiteSection(undefined); setSheet('site'); }} />
        ) : <Layers doc={doc} pageId={pageId} sel={sel} setSel={setSel} change={change} onHover={setHover} renameReq={renameReq} onPick={(nid) => void revealNode(nid)} />}
        </div>
        </div>
      </aside>

      <Canvas doc={canvasDoc} mark={missing} pageId={pageId} sel={sel} scope={scope} bp={bp} setBp={setBp} tool={space ? 'hand' : tool} zoom={zoom} setZoom={setZoom} pan={pan} setPan={setPan}
        onFrame={onFrame} editReq={editReq} hover={hover} fitRef={fitRef} onBackground={() => { setMenu(null); setDrawer(''); setDraft(null); setOpenThread(null); if (tool === 'comment') return; if (!insertHere()) setSel([]); }} data={data}
        play={play} show={shown} hold={editingComp && variant === 'hover' ? [primaryRoot(doc, editingComp)?.id ?? ''] : []} rulers={rulers} siteId={id} guides={doc.guides ?? NO_GUIDES} onGuides={(g) => change((d) => setGuides(d, g))} alt={alt} apiRef={apiRef} selBox={selBox}
        onPointer={live.pointer} solo={solo || narrow}
        overlay={<RemoteLayer live={live} doc={doc} pageId={pageId} bp={bp} apiRef={apiRef} threads={threads} open={openThread} setOpen={setOpenThread} draft={draft} setDraft={setDraft}
          team={mentionable} role={role} siteId={id} reload={loadComments} showResolved={tool === 'comment' && cFilter.status === 'resolved'} />}>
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
          <div ref={ctxRef} className={e.ctxBar} role="toolbar" aria-label="Actions rapides" style={barPos}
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
                  <button type="button" className={e.ctxBtn} aria-label="Lien sur le texte choisi" title="Lien" onClick={() => { apiRef.current?.send(bp, { t: 'hold' }); setLinkAsk(true); }}><Icon name="link" size={16} /></button>
                  <button type="button" className={e.ctxBtn} aria-label="Liste à puces" title="Liste à puces" aria-pressed={!!marks?.ul} onClick={() => cmd('insertUnorderedList')}><Icon name="listBullet" size={15} /></button>
                  <button type="button" className={e.ctxBtn} aria-label="Liste numérotée" title="Liste numérotée" aria-pressed={!!marks?.ol} onClick={() => cmd('insertOrderedList')}><Icon name="listNumber" size={15} /></button>
                  <button type="button" className={e.ctxBtn} aria-label="Citation" title="Citation" aria-pressed={!!marks?.q} onClick={() => cmd('quote')}><Icon name="quote" size={15} /></button>
                  <span className={e.ctxSep} />
                  <button type="button" className={e.ctxText} onClick={() => apiRef.current?.send(bp, { t: 'endEdit' })}>Terminer</button>
                </>
              )
            ) : (
              <>
                {editableInPlace(one) ? <button type="button" className={e.ctxText} onClick={() => setEditReq({ id: one.id, bp, n: Date.now() })}><Icon name="edit" size={16} /><span>Modifier le texte</span></button> : null}
                {one.type === 'vector' && !one.master ? <button type="button" className={e.ctxText} onClick={editPath}><Icon name="pen" size={16} /><span>Modifier les points</span></button> : null}
                {one.type === 'image' && !one.role ? (
                  <>
                    <button type="button" className={e.ctxText} onClick={() => imgFile.current?.click()}><Icon name="upload" size={16} /><span>Remplacer</span></button>
                    <input ref={imgFile} type="file" hidden accept="image/jpeg,image/png,image/webp" aria-label="Choisir la nouvelle image" onChange={async (ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (!f) return; const u = await upload(f, 'image'); if (u) change((d) => updateNode(d, one.id, { src: u })); }} />
                  </>
                ) : null}
                {!ctxCompact && !one.block && !one.role ? <button type="button" className={e.ctxBtn} aria-label="Ajouter un lien" title="Ajouter un lien" aria-pressed={!!one.href} onClick={linkReveal}><Icon name="link" size={16} /></button> : null}
                {!ctxCompact && !one.master && !editingComp ? <button type="button" className={e.ctxBtn} aria-label="Créer un composant" title="Créer un composant (Ctrl Alt K)" onClick={makeComponent}><Icon name="component" size={16} /></button> : null}
                {!ctxCompact && inst ? <button type="button" className={e.ctxBtn} aria-label="Aller au composant principal" title="Aller au composant principal" onClick={() => editComponent(inst.instance!.of)}><Icon name="template" size={16} /></button> : null}
                <span className={e.ctxSep} />
                <button type="button" className={e.ctxBtn} aria-label="Plus d’actions" title="Plus d’actions" onClick={(ev) => { const r = (ev.currentTarget as HTMLElement).getBoundingClientRect(); setMenu({ x: r.left, y: r.bottom + 6 }); }}><Icon name="more" size={16} /></button>
              </>
            )}
          </div>
        ) : null}
        <div ref={toolbarRef} className={e.toolbar} role="toolbar" aria-label="Outils">
          <span data-pill="" className={e.toolPill} aria-hidden="true" />
          {TOOLS.filter((t) => !spilled.includes(t.id)).map((t) => (
            <span key={t.id} style={{ display: 'contents' }}>
              {t.id === 'frame' || t.id === 'comment' ? <span className={e.tsep} /> : null}
              {t.id === 'comment' ? (
                <>
                  <ActionMenu label={spill ? 'Plus d’outils' : 'Formes'} icon={spill ? 'more' : TOOLS.find((x) => x.id === (spilled.includes(tool) ? tool : lastShape))!.icon} className={e.tool} toolBtn pressed={spilled.includes(tool)}
                    items={TOOLS.filter((x) => spilled.includes(x.id)).map((x) => ({ label: `${x.label} (${x.key})`, icon: x.icon, disabled: readOnly && !READ_TOOLS.includes(x.id), onSelect: () => setTool(x.id) }))} />
                  <span className={e.tsep} />
                </>
              ) : null}
              <button type="button" className={e.tool} data-tool-btn="" aria-pressed={tool === t.id} aria-label={t.label} title={`${t.label} (${t.key})`} disabled={readOnly && !READ_TOOLS.includes(t.id)} onClick={() => setTool(t.id)}><Icon name={t.icon} size={18} /></button>
            </span>
          ))}
          <span className={e.tsep} />
          <button type="button" className={e.tool} aria-pressed={play} aria-label={play ? 'Arrêter les animations' : 'Lire les animations'} title={play ? 'Arrêter les animations' : 'Lire les animations'} onClick={() => setPlay((v) => !v)}><Icon name="play" size={18} /></button>
          <span className={e.tsep} />
          {narrow || winW < 1280 ? null : <><button type="button" className={e.tool} aria-pressed={solo} aria-label={solo ? 'Trois tailles' : 'Une taille'} title={solo ? 'Trois tailles côte à côte' : 'Une taille, en grand'} onClick={toggleSolo}><Icon name={solo ? 'shrink' : 'expand'} size={18} /></button>
          <span className={e.tsep} /></>}
          <button type="button" className={e.tool} aria-label="Zoom arrière" title="Zoom arrière (Ctrl −)" onClick={() => zoomBy(0.8)}><Icon name="minus" size={18} /></button>
          <ActionMenu label="Zoom" className={e.zoom} text={`${Math.round(zoom * 100)} %`} items={[
            { label: 'Zoom 50 %', onSelect: () => zoomTo(0.5) },
            { label: 'Zoom 100 %', onSelect: () => zoomTo(1) },
            { label: 'Zoom 200 %', onSelect: () => zoomTo(2) },
            { label: 'Tout voir · Maj 1', icon: 'expand', onSelect: () => fitRef.current() },
            ...(narrow ? [] : [{ label: solo ? 'Trois tailles côte à côte' : 'Une taille, en grand', icon: (solo ? 'shrink' : 'expand') as IconName, onSelect: toggleSolo }]),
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
      {productOpen && storeRow ? (
        <ProductSheet store={storeRow} productId={productOpen} userId={myUserId()} onClose={() => setProductOpen(null)}
          onSaved={(st) => { setStoreRow(st); setData((d) => ({ ...(d ?? { slug: meta.slug, promos: [], serviceCats: [] }), fiche: st.fiche as Record<string, unknown> })); setNote('Produit enregistré.'); }} />
      ) : null}
      {palShown.value ? <Palette items={palItems()} onClose={() => setPal(false)} closing={palShown.closing} /> : null}
      {menuShown.value ? <ContextMenu x={menuShown.value.x} y={menuShown.value.y} items={menuItems} onClose={() => setMenu(null)} label="Menu de l’élément" closing={menuShown.closing} /> : null}
      <ToastStack className={e.toast} onDone={dropToast} items={toasts.map((t) => ({
        id: t.id, text: t.text, ms: t.undo ? 6000 : 4000,
        action: t.undo ? <button type="button" aria-label="Annuler la suppression" onClick={() => { step(true); dropToast(t.id); }}>Annuler</button> : undefined,
      }))} />

      <aside ref={rightRef} className={e.right} aria-label="Style" inert={pv.open || undefined} aria-hidden={pv.open || undefined} data-agent={(tool !== 'comment' && rtab === 'agent') || undefined}>
        {tool === 'comment' ? (
          <CommentsPanel threads={threads} doc={doc} state={commentsState} open={openThread} filter={cFilter} setFilter={setCFilter}
            onOpen={(t) => { setDraft(null); if (t.root.page !== pageId && (t.root.page.startsWith('comp:') || doc.pages.some((p) => p.id === t.root.page))) setPageWanted(t.root.page); setOpenThread(t.root.id); }} />
        ) : (
          <>
            <div ref={rtabsRef} className={cl.rtabs} role="tablist" aria-label="Panneau de droite">
              <span data-pill="" className={cl.rtabPill} aria-hidden="true" />
              <button type="button" role="tab" aria-selected={rtab === 'style'} onClick={() => setRtab('style')}>Style</button>
              <button type="button" role="tab" aria-selected={rtab === 'agent'} onClick={() => setRtab('agent')}>Agent</button>
            </div>
            {rtab === 'agent' ? null : (
              <fieldset className={e.readOnly} disabled={readOnly || undefined}>
                <Inspector doc={doc} sel={sel} bp={bp} setBp={setBp} change={change} data={data} select={setSel} pageId={pageId} onPageSettings={() => { setSettingsOf(pageId); setSheet('page'); }}
                  onCode={() => { if (sel.length === 1) { setCodeOf(sel[0]!); setSheet('code'); } }} onEditComp={editComponent}
                  upload={upload} selBox={selBox} reveal={reveal} onAlign={(how) => void align(how)} onEditPath={editPath}
                  show={shown} setShow={showAt} onEntries={() => setSheet('entries')}
                  product={selProduct ? (canEditProducts(storeRow) ? (
                    <button type="button" className={`${kit.btn} ${kit.btnBlock} ${e.productBtn}`} onClick={() => setProductOpen(selProduct.id)}><Icon name="edit" size={14} /><span>Modifier le produit</span><small>{selProduct.name}</small></button>
                  ) : <p className={`${kit.hint} ${e.productHint}`}>Les produits se modifient dans le tableau de bord de la boutique.</p>) : null} />
              </fieldset>
            )}
          </>
        )}
        {/* the agent's conversation stays while she goes to « Style » or comments */}
        {agentSeen ? (
          <div hidden={tool === 'comment' || rtab !== 'agent'} style={tool === 'comment' || rtab !== 'agent' ? undefined : { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
            <AgentPanel siteId={id} doc={doc} pageId={pageId} sel={sel} bp={bp} data={data} readOnly={readOnly} change={(fn) => change(fn)} />
          </div>
        ) : null}
      </aside>

      {sheet === 'publish' ? (
        <PublishSheet id={id} doc={doc} meta={meta} data={data} onPublished={(at) => setMeta((m) => ({ ...m, publishedAt: at }))} onClose={() => setSheet('')} onSee={see}
          onPreview={(d, label) => { setSheet(''); preview({ doc: d, title: meta.name, data, site: id }, label); }}
          onRestore={(d) => { setHist((h) => (h ? push(h, d) : h)); setSel([]); setPageWanted(homePage(d).id); }} />
      ) : null}
      {sheet === 'stats' ? <StatsSheet id={id} doc={doc} onClose={() => setSheet('')} /> : null}
      {sheet === 'share' ? <ShareSheet siteId={id} siteName={meta.name} role={role} onClose={() => { setSheet(''); void siteTeam(id).then((l) => { if (l) setTeam(l); }); }} /> : null}
      {sheet === 'tr' && doc.locales?.length ? (
        <Translations doc={doc} change={change} code={trCode || lang} setCode={(c) => { setTrCode(c); setLang(c); }} pageId={pageId} onClose={() => setSheet('')}
          onSee={(nid) => { setSheet(''); setLang(trCode || lang); const pid = pageOfNode(doc, nid); if (pid) setPageWanted(pid); setSel([nid]); }} />
      ) : null}
      <PreviewBar key={pv.n} open={pv.open} src={pv.src ?? { doc, title: meta.name, data, site: id }} start={pv.start} siteId={id} version={pv.version} onClose={closePreview} />
      {sheet === 'page' ? <PageSettings doc={doc} pageId={settingsOf || pageId} change={change} data={data} siteName={meta.name} address={siteAddress(meta)} onClose={() => setSheet('')} /> : null}
      {sheet === 'site' ? <SiteSettings doc={doc} change={change} onClose={() => setSheet('')} name={meta.name} onRename={(v) => setMeta((m) => ({ ...m, name: v }))} slug={meta.slug} section={siteSection}
        onTranslate={(c) => { setTrCode(c); setSheet('tr'); }} /> : null}
      {sheet === 'code' && codeOf && doc.nodes[codeOf] ? <CodeSheet doc={doc} id={codeOf} pageId={pageId} data={data} onClose={() => setSheet('')} /> : null}
      {sheet === 'entries' ? <EntriesSheet id={id} doc={doc} onClose={() => setSheet('')} /> : null}
      {sheet === 'cms' && cmsOpen ? (
        <CollectionSheet key={cmsOpen} doc={doc} id={cmsOpen} change={change} data={data} upload={upload} onClose={() => setSheet('')}
          onProduct={canEditProducts(storeRow) ? (pid) => { setSheet(''); setProductOpen(pid); } : undefined}
          onDeleted={(text) => toast(text, true)}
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
