/* Jehre Studio — the « Agent » tab (chantier 9). The agent never changes the site by itself: it answers in French
   and, when asked for a change, PROPOSES a few operations of a closed list (below). The Studio checks each one
   against the document (here, and the server checks their form too: functions/studio-agent), shows what it would
   change (before → after), and applies them only on « Appliquer », as ONE step of the history.

   The function is concepts/jeere/supabase/functions/studio-agent (not deployed). Until it is, or while its key is
   missing, every call answers 'disabled' and the tab says so. */

import { SUPABASE_KEY, SUPABASE_URL } from '../supabase';
import { BREAKPOINTS, insertNodes, pageOf, pageRoot, parentOf, setPageMeta, setStyle, updateNode, type Breakpoint, type SiteDoc, type Style, type StudioNode } from './doc';
import { build, SECTION_ITEMS, type SectionId } from './blocks';
import { addItem } from './cms';
import { a11yWarnings } from './a11y';
import type { StoreData } from './jehre';

/* ------------------------------------------------------------ the operations the agent may propose (the same list,
   as a strict JSON schema, is in functions/studio-agent/index.ts) */
export type AgentOp =
  | { op: 'set_text'; node: string; text: string }
  | { op: 'set_style'; node: string; bp: Breakpoint; key: StyleKeyAllowed; value: string }
  | { op: 'set_alt'; node: string; alt: string }
  | { op: 'set_label'; node: string; label: string }
  | { op: 'insert_section'; section: SectionId; after: string; texts: string[] }
  | { op: 'set_seo'; page: string; title: string; description: string }
  | { op: 'add_cms_item'; collection: string; values: { field: string; value: string }[] };
export const STYLE_KEYS = ['color', 'fill', 'size', 'weight', 'textAlign', 'line', 'letter', 'padT', 'padR', 'padB', 'padL', 'gap', 'radius', 'opacity'] as const;
export type StyleKeyAllowed = typeof STYLE_KEYS[number];
const COLOR = /^#[0-9a-fA-F]{6}$/;
const NUMBER_KEYS: Record<string, [number, number]> = { size: [8, 160], weight: [100, 900], line: [0.8, 3], letter: [-5, 20], padT: [0, 400], padR: [0, 400], padB: [0, 400], padL: [0, 400], gap: [0, 400], radius: [0, 400], opacity: [0, 100] };
const LIVE_ROLES = ['name', 'price', 'desc', 'count', 'promo'];
export const MAX_OPS = 30;

export type Task = 'ask' | 'section' | 'rewrite' | 'seo' | 'cms' | 'a11y';
export interface Proposal { ops: AgentOp[]; rows: DiffRow[] }
export interface DiffRow { label: string; before?: string; after: string }
export interface AgentAnswer { ok: true; reply: string; proposal: Proposal | null; dropped: number }
export type AgentFail = { ok: false; code: 'disabled' | 'rate' | 'denied' | 'error' };

const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() && v.length <= max ? v : null);

/** One operation checked against the document: the operation (cleaned) or null. */
export function checkOp(doc: SiteDoc, raw: unknown, data: StoreData | null = null): AgentOp | null {
  const o = raw as Record<string, unknown> | null;
  if (!o || typeof o !== 'object') return null;
  const n = typeof o.node === 'string' ? doc.nodes[o.node] : undefined;
  switch (o.op) {
    case 'set_text': {
      const text = str(o.text, 2000);
      if (!n || n.type !== 'text' || !text || LIVE_ROLES.includes(n.role ?? '') || n.bind?.text || n.widget?.kind === 'counter' || n.master && !n.instance) return null;
      return { op: 'set_text', node: n.id, text: text.trim() };
    }
    case 'set_style': {
      if (!n || n.type === 'page' && o.key !== 'fill') return null;
      const bp = BREAKPOINTS.find((b) => b.id === o.bp)?.id; if (!bp) return null;
      const key = STYLE_KEYS.find((k) => k === o.key); if (!key) return null;
      const v = String(o.value ?? '');
      if (key === 'color' || key === 'fill') { if (!COLOR.test(v)) return null; }
      else if (key === 'textAlign') { if (!['left', 'center', 'right', 'justify'].includes(v)) return null; }
      else { const r = NUMBER_KEYS[key]!, x = Number(v); if (!isFinite(x) || x < r[0] || x > r[1]) return null; }
      return { op: 'set_style', node: n.id, bp, key, value: v };
    }
    case 'set_alt': { const alt = str(o.alt, 300); return n && n.type === 'image' && alt ? { op: 'set_alt', node: n.id, alt: alt.trim() } : null; }
    case 'set_label': { const label = str(o.label, 200); return n && n.type !== 'page' && label ? { op: 'set_label', node: n.id, label: label.trim() } : null; }
    case 'insert_section': {
      const sec = SECTION_ITEMS.find((s) => s.id === o.section)?.id as SectionId | undefined; if (!sec) return null;
      const after = typeof o.after === 'string' ? o.after : '';
      if (after && !doc.nodes[after]) return null;
      const texts = Array.isArray(o.texts) ? o.texts.filter((t): t is string => typeof t === 'string' && t.trim().length > 0 && t.length <= 600).slice(0, 20) : [];
      return { op: 'insert_section', section: sec, after, texts };
    }
    case 'set_seo': {
      const p = doc.pages.find((x) => x.id === o.page); const title = str(o.title, 70), description = str(o.description, 170);
      return p && title && description ? { op: 'set_seo', page: p.id, title: title.trim(), description: description.trim() } : null;
    }
    case 'add_cms_item': {
      const c = doc.cms?.find((x) => x.id === o.collection); if (!c || !Array.isArray(o.values)) return null;
      const values = (o.values as { field?: unknown; value?: unknown }[]).filter((x) => x && typeof x.field === 'string' && typeof x.value === 'string' && x.value.length <= 2000)
        .filter((x) => { const f = c.fields.find((y) => y.id === x.field); return !!f && ['text', 'link', 'number', 'date', 'bool', 'color', 'choice'].includes(f.kind); })
        .map((x) => ({ field: x.field as string, value: x.value as string }));
      void data;
      return values.some((v) => v.field === 'title' && v.value.trim()) ? { op: 'add_cms_item', collection: c.id, values } : null;
    }
  }
  return null;
}
/** Every operation checked (at most MAX_OPS): those kept, and how many were left out. */
export function checkOps(doc: SiteDoc, raw: unknown, data: StoreData | null = null): { ops: AgentOp[]; dropped: number } {
  const list = Array.isArray(raw) ? raw.slice(0, MAX_OPS) : [];
  const ops = list.map((x) => checkOp(doc, x, data)).filter((x): x is AgentOp => !!x);
  return { ops, dropped: (Array.isArray(raw) ? raw.length : 0) - ops.length };
}

/** A section's texts, in reading order (the agent fills them) */
function textsOf(made: StudioNode[]): StudioNode[] {
  const by = Object.fromEntries(made.map((m) => [m.id, m]));
  const out: StudioNode[] = [];
  const walk = (id: string) => { const n = by[id]; if (!n) return; if (n.type === 'text' && !LIVE_ROLES.includes(n.role ?? '') && !n.bind) out.push(n); (n.children ?? []).forEach(walk); };
  if (made[0]) walk(made[0].id);
  return out;
}
/** The operations put into the document (each one checked again on the way). */
export function applyAgentOps(doc: SiteDoc, ops: AgentOp[], pageId: string, data: StoreData | null = null): SiteDoc {
  let d = doc;
  for (const raw of ops) {
    const op = checkOp(d, raw, data); if (!op) continue;
    if (op.op === 'set_text') d = updateNode(d, op.node, { text: op.text, rich: undefined });
    else if (op.op === 'set_alt') d = updateNode(d, op.node, { alt: op.alt });
    else if (op.op === 'set_label') d = updateNode(d, op.node, { aria: op.label });
    else if (op.op === 'set_style') {
      const v = op.key === 'color' || op.key === 'fill' || op.key === 'textAlign' ? op.value : Number(op.value);
      d = setStyle(d, [op.node], op.bp, { [op.key]: v } as Style);
    } else if (op.op === 'set_seo') d = setPageMeta(d, op.page, { ...(pageOf(d, op.page).meta ?? {}), title: op.title, description: op.description });
    else if (op.op === 'add_cms_item') d = addItem(d, op.collection, Object.fromEntries(op.values.map((v) => [v.field, v.value]))).doc;
    else if (op.op === 'insert_section') {
      const made = build(op.section, d.nodes, data, d);
      if (!made.length) continue;
      textsOf(made).forEach((t, i) => { const w = op.texts[i]; if (w) { t.text = w; delete t.rich; } });
      const root = pageRoot(d, pageId);
      // after a node: in the page, after the section that holds it; else at the end of her own content
      let index: number | undefined;
      if (op.after) {
        let top = d.nodes[op.after]; while (top && parentOf(d, top.id) && parentOf(d, top.id)!.id !== root.id) top = parentOf(d, top.id);
        const at = top ? (root.children ?? []).indexOf(top.id) : -1;
        if (at >= 0) index = at + 1;
      }
      if (index === undefined) { const bottom = d.shared?.bottom ?? []; const kids = root.children ?? []; const firstBottom = kids.findIndex((k) => bottom.includes(k)); index = firstBottom >= 0 ? firstBottom : kids.length; }
      d = insertNodes(d, root.id, made, index);
    }
  }
  return d;
}

const short = (s: string | undefined, n = 80) => { const t = (s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const STYLE_LABEL: Record<StyleKeyAllowed, string> = { color: 'Couleur du texte', fill: 'Remplissage', size: 'Taille', weight: 'Graisse', textAlign: 'Alignement', line: 'Interligne', letter: 'Espacement', padT: 'Marge haut', padR: 'Marge droite', padB: 'Marge bas', padL: 'Marge gauche', gap: 'Espace', radius: 'Arrondi', opacity: 'Opacité' };
const BP_LABEL: Record<Breakpoint, string> = { base: 'Ordinateur', tablet: 'Tablette', phone: 'Téléphone' };
/** What each operation changes, before → after, in words. */
export function describe(doc: SiteDoc, ops: AgentOp[]): DiffRow[] {
  return ops.map((op): DiffRow => {
    const n = 'node' in op ? doc.nodes[op.node] : undefined;
    switch (op.op) {
      case 'set_text': return { label: `Texte · ${n?.name ?? ''}`, before: short(n?.text), after: short(op.text) };
      case 'set_alt': return { label: `Texte alternatif · ${n?.name ?? ''}`, before: short(n?.alt) || undefined, after: short(op.alt) };
      case 'set_label': return { label: `Nom pour les lecteurs d’écran · ${n?.name ?? ''}`, before: short(n?.aria) || undefined, after: short(op.label) };
      case 'set_style': { const cur = n ? (n.style[op.bp] as Record<string, unknown> | undefined)?.[op.key] : undefined; return { label: `${STYLE_LABEL[op.key]} · ${n?.name ?? ''} · ${BP_LABEL[op.bp]}`, before: cur === undefined ? undefined : String(cur), after: op.value }; }
      case 'insert_section': return { label: `Nouvelle section · ${SECTION_ITEMS.find((s) => s.id === op.section)?.label ?? ''}`, after: short(op.texts.slice(0, 2).join(' · ')) || 'Textes du modèle' };
      case 'set_seo': { const p = doc.pages.find((x) => x.id === op.page); return { label: `Référencement · ${p?.title ?? ''}`, before: short(p?.meta?.title) || undefined, after: `${short(op.title, 70)} — ${short(op.description, 120)}` }; }
      case 'add_cms_item': { const c = doc.cms?.find((x) => x.id === op.collection); return { label: `Nouvel élément · ${c?.name ?? ''}`, after: short(op.values.find((v) => v.field === 'title')?.value) }; }
    }
  });
}

/* ------------------------------------------------------------ what the agent is told about the site */
export interface AgentContext {
  page: { id: string; title: string; path: string; meta?: { title?: string; description?: string } };
  pages: { id: string; title: string; path: string }[];
  nodes: { id: string; type: string; tag?: string; name: string; text?: string; alt?: string; parent?: string }[];
  selection: string[];
  sections: { id: string; label: string }[];
  collections: { id: string; name: string; fields: { id: string; name: string; kind: string; options?: string[] }[]; items: number }[];
  warnings: { node: string; kind: string; text: string }[];
}
export function contextOf(doc: SiteDoc, pageId: string, sel: string[], bp: Breakpoint): AgentContext {
  const p = pageOf(doc, pageId);
  const nodes: AgentContext['nodes'] = [], warnings: AgentContext['warnings'] = [];
  const walk = (id: string, parent?: string) => {
    const n = doc.nodes[id]; if (!n || nodes.length >= 400) return;
    nodes.push({ id, type: n.type, ...(n.tag ? { tag: n.tag } : {}), name: n.name, ...(n.text ? { text: short(n.text, 240) } : {}), ...(n.type === 'image' ? { alt: n.alt ?? '' } : {}), ...(parent ? { parent } : {}) });
    a11yWarnings(doc, id, bp).forEach((w) => warnings.push({ node: id, kind: w.kind, text: w.text }));
    (n.children ?? []).forEach((c) => walk(c, id));
  };
  walk(p.root);
  return {
    page: { id: p.id, title: p.title, path: p.path, ...(p.meta ? { meta: { title: p.meta.title, description: p.meta.description } } : {}) },
    pages: doc.pages.map((x) => ({ id: x.id, title: x.title, path: x.path })),
    nodes, selection: sel.filter((i) => doc.nodes[i]),
    sections: SECTION_ITEMS.map((s) => ({ id: s.id, label: s.label })),
    collections: (doc.cms ?? []).map((c) => ({ id: c.id, name: c.name, fields: c.fields.map((f) => ({ id: f.id, name: f.name, kind: f.kind, ...(f.options ? { options: f.options } : {}) })), items: c.items.length })),
    warnings: warnings.slice(0, 60),
  };
}

/* ------------------------------------------------------------ the function */
const FN = `${SUPABASE_URL}/functions/v1/studio-agent`;
function token(): string {
  try { return (JSON.parse(window.localStorage.getItem(`sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`) ?? 'null') as { access_token?: string } | null)?.access_token ?? ''; } catch { return ''; }
}
async function call(body: object): Promise<Record<string, unknown> | null> {
  try {
    const r = await fetch(FN, { method: 'POST', headers: { 'content-type': 'application/json', apikey: SUPABASE_KEY, authorization: `Bearer ${token() || SUPABASE_KEY}` }, body: JSON.stringify(body) });
    if (r.status === 404) return { ok: false, code: 'disabled' };
    const j = await r.json().catch(() => null) as Record<string, unknown> | null;
    if (!j) return null;
    if (r.status === 429) return { ok: false, code: 'rate' };
    return j;
  } catch { return null; }
}
/** Is the agent there (deployed, its key set)? */
export async function agentReady(site: string): Promise<boolean> {
  const j = await call({ action: 'ping', site });
  return !!j && j.ok === true;
}
export interface Turn { role: 'user' | 'assistant'; text: string }
/** A question or a request; the answer and, when there is one, the proposal checked against this document. */
export async function askAgent(site: string, doc: SiteDoc, o: { task: Task; prompt: string; pageId: string; sel: string[]; bp: Breakpoint; history: Turn[]; data: StoreData | null }): Promise<AgentAnswer | AgentFail> {
  const j = await call({ action: 'ask', site, task: o.task, prompt: o.prompt.slice(0, 4000), history: o.history.slice(-8).map((t) => ({ role: t.role, text: t.text.slice(0, 2000) })), context: contextOf(doc, o.pageId, o.sel, o.bp) });
  if (!j) return { ok: false, code: 'disabled' };
  if (j.ok !== true) return { ok: false, code: (['disabled', 'rate', 'denied'].includes(String(j.code)) ? j.code : 'error') as AgentFail['code'] };
  const { ops, dropped } = checkOps(doc, j.ops, o.data);
  return { ok: true, reply: typeof j.reply === 'string' ? j.reply.slice(0, 4000) : '', proposal: ops.length ? { ops, rows: describe(doc, ops) } : null, dropped };
}
export const AGENT_OFF = 'L’agent n’est pas encore activé.';
/** The agent is not offered yet: the tab says « À venir » and never calls the server. Ready for later: the
 *  browser tests turn it on with `window.__jehreAgent = true` to keep checking the finished panel. */
export const AGENT_SOON = 'À venir.';
export const agentLaunched = (): boolean => typeof window !== 'undefined' && (window as { __jehreAgent?: boolean }).__jehreAgent === true;
export const AGENT_ERR: Record<AgentFail['code'], string> = { disabled: AGENT_OFF, rate: 'Trop de demandes. Réessayez dans une minute.', denied: 'Réservé à l’équipe.', error: 'L’agent n’a pas pu répondre. Réessayez.' };
