/* Jehre Studio — « Ressources »: the components (a primary, its instances kept in step), the text styles, the colour
   tokens, and the site's « Code personnalisé » made safe. The format is described in doc.ts; every function returns a
   new document. */

import {
  BREAKPOINTS, COMP_PAGE, INSTANCE_OWN, isInstancePart, makeNode, newId, OVERRIDABLE, parentOf, subtree, wrapInStack,
  type Breakpoint, type ColorToken, type ComponentDef, type NodeStyle, type SiteCode, type SiteDoc, type Style, type StyleKey, type StudioNode, type TextSizes, type TextStyle,
} from './doc';

/* ------------------------------------------------------------------ components */
const STRIP_ROOT: StyleKey[] = ['position', 'top', 'left', 'right', 'bottom'];
const copyOf = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
export const componentsOf = (doc: SiteDoc): ComponentDef[] => Object.values(doc.components ?? {});
/** the primary's root (the one child of its page node) */
export const primaryRoot = (doc: SiteDoc, compId: string): StudioNode | undefined => {
  const c = doc.components?.[compId];
  const id = c ? doc.nodes[c.page]?.children?.[0] : undefined;
  return id ? doc.nodes[id] : undefined;
};
/** the instance a node belongs to (its root), if any */
export function instanceOf(doc: SiteDoc, id: string): StudioNode | undefined {
  let cur: StudioNode | undefined = doc.nodes[id];
  while (cur) { if (cur.instance) return cur; if (!cur.master) return undefined; cur = parentOf(doc, cur.id); }
  return undefined;
}
/** the instances of a component, on every page */
export const instancesOf = (doc: SiteDoc, compId: string): StudioNode[] => Object.values(doc.nodes).filter((n) => n.instance?.of === compId);
/** is this node a primary's (inside a component's page)? */
export function compOfNode(doc: SiteDoc, id: string): string | null {
  for (const c of componentsOf(doc)) if (subtree(doc, c.page).includes(id)) return c.id;
  return null;
}

/** « Créer un composant » (Ctrl Alt K): the selection (several: wrapped in a stack first) becomes a component; what
 *  was selected becomes its first instance. Refused for the page, a part of an instance, or what holds an instance. */
export function createComponent(doc: SiteDoc, ids: string[], name?: string): { doc: SiteDoc; id: string | null; compId: string | null } {
  let d = doc;
  let id = ids[0];
  if (ids.length > 1) { const w = wrapInStack(d, ids); if (!w.id) return { doc, id: null, compId: null }; d = w.doc; id = w.id; }
  const n = id ? d.nodes[id] : undefined;
  if (!n || n.type === 'page' || n.master || compOfNode(d, n.id)) return { doc, id: null, compId: null };
  const tree = subtree(d, n.id);
  if (tree.some((x) => d.nodes[x]!.master || d.nodes[x]!.instance)) return { doc, id: null, compId: null };
  const nodes = { ...d.nodes };
  const taken: Record<string, unknown> = { ...nodes };
  // the primary: a copy, without the place it had in its page
  const map: Record<string, string> = {};
  for (const x of tree) { const nid = newId(taken); taken[nid] = 1; map[x] = nid; }
  for (const x of tree) {
    const src = d.nodes[x]!;
    const c: StudioNode = copyOf(src);
    c.id = map[x]!;
    delete c.anchor; delete c.hidden; delete c.locked;
    if (c.children) c.children = c.children.map((k) => map[k]!);
    if (x === n.id) c.style = stripPlace(c.style);
    nodes[c.id] = c;
  }
  const page = makeNode('page', taken, { name: name?.trim() || n.name });
  page.style = { base: { layout: 'stack', direction: 'column', align: 'start', widthMode: 'fill', heightMode: 'fit', fill: '#FFFFFF', padT: 40, padR: 40, padB: 40, padL: 40 } };
  page.children = [map[n.id]!];
  nodes[page.id] = page;
  const compId = newId(taken);
  // the selection: the first instance
  for (const x of tree) { const v = nodes[x]!; nodes[x] = { ...v, master: map[x]!, ...(x === n.id ? { instance: { of: compId } } : {}) }; }
  const comp: ComponentDef = { id: compId, name: (name?.trim() || n.name).slice(0, 60), page: page.id };
  return { doc: { ...d, nodes, components: { ...d.components, [compId]: comp } }, id: n.id, compId };
}
function stripPlace(st: NodeStyle): NodeStyle {
  const out: NodeStyle = { base: { ...st.base } };
  for (const b of ['tablet', 'phone'] as const) if (st[b]) out[b] = { ...st[b] };
  for (const b of BREAKPOINTS) { const s = out[b.id]; if (!s) continue; for (const k of STRIP_ROOT) delete (s as Record<string, unknown>)[k]; if (b.id !== 'base' && !Object.keys(s).length) delete out[b.id]; }
  return out;
}

/** A new instance of a component: its nodes, the root first (to give to insertNodes). */
export function makeInstance(doc: SiteDoc, compId: string): StudioNode[] {
  const root = primaryRoot(doc, compId); if (!root) return [];
  const out: StudioNode[] = [];
  const taken: Record<string, unknown> = { ...doc.nodes };
  const copy = (src: string): string => {
    const p = doc.nodes[src]!;
    const nid = newId(taken); taken[nid] = 1;
    const c: StudioNode = copyOf(p);
    c.id = nid; c.master = p.id;
    out.push(c);
    if (p.children) c.children = p.children.map(copy);
    return nid;
  };
  copy(root.id);
  out[0]!.instance = { of: compId };
  return out;
}

/** The style of an instance's root: the primary's, with its own place and size. */
function rootStyle(primary: NodeStyle, own: NodeStyle): NodeStyle {
  const out: NodeStyle = { base: {} };
  for (const b of BREAKPOINTS) {
    const s: Style = {};
    const p = primary[b.id] ?? {}, o = own[b.id] ?? {};
    for (const [k, v] of Object.entries(p)) if (!INSTANCE_OWN.includes(k as StyleKey)) (s as Record<string, unknown>)[k] = v;
    for (const [k, v] of Object.entries(o)) if (INSTANCE_OWN.includes(k as StyleKey)) (s as Record<string, unknown>)[k] = v;
    if (b.id === 'base' || Object.keys(s).length) out[b.id] = s;
  }
  return out;
}

/** Every instance redrawn from its primary (its overrides and its root's place kept). `prev`: the document before
 *  the change; when no primary node changed since, nothing is done (the same document comes back). */
export function syncComponents(doc: SiteDoc, prev?: SiteDoc): SiteDoc {
  const comps = componentsOf(doc);
  if (!comps.length) return doc;
  const changed = comps.filter((c) => !prev || prev.components?.[c.id] !== c || subtree(doc, c.page).some((x) => prev.nodes[x] !== doc.nodes[x]));
  if (!changed.length) return doc;
  let nodes: Record<string, StudioNode> | null = null;
  const put = (n: StudioNode) => { nodes ??= { ...doc.nodes }; nodes[n.id] = n; };
  const get = (id: string) => (nodes ?? doc.nodes)[id];
  for (const c of changed) {
    const proot = primaryRoot(doc, c.id); if (!proot) continue;
    for (const inst of instancesOf(doc, c.id)) {
      // the instance's nodes by the primary node they copy
      const byMaster: Record<string, StudioNode> = {};
      for (const x of subtree(doc, inst.id)) { const v = doc.nodes[x]!; if (v.master && !byMaster[v.master]) byMaster[v.master] = v; }
      const used = new Set<string>();
      const taken: Record<string, unknown> = { ...doc.nodes };
      const build = (pid: string, isRoot: boolean): string => {
        const p = doc.nodes[pid]!;
        const old = isRoot ? inst : byMaster[pid];
        const id = old?.id ?? (() => { const x = newId(taken); taken[x] = 1; return x; })();
        used.add(id);
        const n: StudioNode = copyOf(p);
        n.id = id; n.master = p.id;
        delete n.anchor; delete n.locked; delete n.instance; delete n.over;
        if (old?.anchor) n.anchor = old.anchor;
        if (old?.locked) n.locked = true;
        if (isRoot) { n.instance = inst.instance; n.style = rootStyle(p.style, inst.style); n.name = inst.name; }
        const over = old?.over;
        if (over && Object.keys(over).length) {
          n.over = { ...over };
          for (const k of OVERRIDABLE) if (k in over) { const v = over[k]; if (k === 'hidden') { if (v) n.hidden = true; else delete n.hidden; } else (n as unknown as Record<string, unknown>)[k] = v; }
        }
        if (p.children) n.children = p.children.map((k) => build(k, false));
        const before = get(id);
        if (!before || JSON.stringify(before) !== JSON.stringify(n)) put(n);
        return id;
      };
      build(proot.id, true);
      // what the primary no longer has goes
      for (const x of subtree(doc, inst.id)) if (!used.has(x) && get(x)) { nodes ??= { ...doc.nodes }; delete nodes[x]; }
    }
  }
  return nodes ? { ...doc, nodes } : doc;
}

/** « Détacher »: the instance becomes ordinary nodes, as it looks now. */
export function detachInstance(doc: SiteDoc, id: string): SiteDoc {
  const root = doc.nodes[id]; if (!root?.instance) return doc;
  const nodes = { ...doc.nodes };
  for (const x of subtree(doc, id)) { const n = { ...nodes[x]! }; delete n.master; delete n.over; delete n.instance; nodes[x] = n; }
  return { ...doc, nodes };
}
/** « Rétablir »: this override goes, the primary's value comes back (at the next sync, done here at once). */
export function resetOverride(doc: SiteDoc, id: string, key?: (typeof OVERRIDABLE)[number]): SiteDoc {
  const n = doc.nodes[id]; if (!n?.master) return doc;
  const over = { ...n.over };
  if (key) delete over[key]; else for (const k of OVERRIDABLE) delete over[k];
  const p = doc.nodes[n.master];
  const next: StudioNode = { ...n, over };
  if (!Object.keys(over).length) delete next.over;
  for (const k of key ? [key] : OVERRIDABLE) { const v = p ? (p as unknown as Record<string, unknown>)[k] : undefined; if (v === undefined) delete (next as unknown as Record<string, unknown>)[k]; else (next as unknown as Record<string, unknown>)[k] = v; }
  return { ...doc, nodes: { ...doc.nodes, [id]: next } };
}
/** every instance root also shows its « Survol » look ('hover'), or not */
export function setVariant(doc: SiteDoc, id: string, variant: 'hover' | undefined): SiteDoc {
  const n = doc.nodes[id]; if (!n?.instance) return doc;
  const instance = { of: n.instance.of, ...(variant ? { variant } : {}) };
  return { ...doc, nodes: { ...doc.nodes, [id]: { ...n, instance } } };
}
export function renameComponent(doc: SiteDoc, compId: string, name: string): SiteDoc {
  const c = doc.components?.[compId]; const v = name.trim().slice(0, 60);
  if (!c || !v) return doc;
  return { ...doc, components: { ...doc.components, [compId]: { ...c, name: v } } };
}
/** « Supprimer »: its instances are detached (they stay as they are), its primary goes. */
export function removeComponent(doc: SiteDoc, compId: string): SiteDoc {
  const c = doc.components?.[compId]; if (!c) return doc;
  let d = doc;
  for (const i of instancesOf(d, compId)) d = detachInstance(d, i.id);
  const nodes = { ...d.nodes };
  for (const x of subtree(d, c.page)) delete nodes[x];
  const components = { ...d.components }; delete components[compId];
  const out: SiteDoc = { ...d, nodes, components };
  if (!Object.keys(components).length) delete out.components;
  return out;
}
/** the overrides an instance has (its parts that differ), for « Remplacements » */
export function overridesOf(doc: SiteDoc, instId: string): { id: string; name: string; keys: string[] }[] {
  return subtree(doc, instId).map((x) => doc.nodes[x]!).filter((n) => n.over && Object.keys(n.over).length).map((n) => ({ id: n.id, name: n.name, keys: Object.keys(n.over!) }));
}
export const isCompPage = (pageId: string): boolean => pageId.startsWith(COMP_PAGE);
export { isInstancePart };

/* ------------------------------------------------------------------ colour tokens */
export const TOKEN_RE = /^token:([a-z0-9]{6})$/;
export const tokenRef = (id: string): string => `token:${id}`;
export const tokenOf = (doc: SiteDoc, v: string | undefined): ColorToken | undefined => { const m = TOKEN_RE.exec(v ?? ''); return m ? doc.colors?.find((c) => c.id === m[1]) : undefined; };
/** the colour a field shows (a token: its value) */
export const colorValue = (doc: SiteDoc, v: string | undefined): string | undefined => (TOKEN_RE.test(v ?? '') ? tokenOf(doc, v)?.value : v);
export function addColor(doc: SiteDoc, value = '#111111', name?: string): { doc: SiteDoc; id: string } {
  const list = doc.colors ?? [];
  const taken = Object.fromEntries(list.map((c) => [c.id, 1]));
  const id = newId(taken);
  return { doc: { ...doc, colors: [...list, { id, name: (name ?? `Couleur ${list.length + 1}`).slice(0, 40), value: value.toUpperCase() }] }, id };
}
export function updateColor(doc: SiteDoc, id: string, patch: Partial<Pick<ColorToken, 'name' | 'value'>>): SiteDoc {
  if (patch.value !== undefined && !/^#[0-9a-fA-F]{6}$/.test(patch.value)) return doc;
  return { ...doc, colors: (doc.colors ?? []).map((c) => (c.id === id ? { ...c, ...patch, ...(patch.name !== undefined ? { name: patch.name.trim().slice(0, 40) || c.name } : {}) } : c)) };
}
const COLOR_KEYS: StyleKey[] = ['fill', 'color', 'borderColor', 'shadowColor'];
/** every colour field of the document (and the text styles, the hover / press colours), replaced by `fn` */
function mapColors(doc: SiteDoc, fn: (v: string) => string): SiteDoc {
  const nodes: Record<string, StudioNode> = {};
  for (const n of Object.values(doc.nodes)) {
    let style = n.style, changed = false;
    for (const b of BREAKPOINTS) {
      const s = n.style[b.id]; if (!s) continue;
      const next: Style = { ...s };
      let c = false;
      for (const k of COLOR_KEYS) { const v = s[k] as string | undefined; if (v && fn(v) !== v) { (next as Record<string, unknown>)[k] = fn(v); c = true; } }
      for (const k of ['hover', 'press'] as const) {
        const fx = s[k]; if (!fx) continue;
        const f2 = { ...fx };
        if (fx.fill && fn(fx.fill) !== fx.fill) { f2.fill = fn(fx.fill); c = true; }
        if (fx.color && fn(fx.color) !== fx.color) { f2.color = fn(fx.color); c = true; }
        next[k] = f2;
      }
      // version 5: the fills (and their gradients' stops), the stroke, the shadows
      if (Array.isArray(s.fills)) next.fills = s.fills.map((f) => {
        let g = f;
        if (f.color && fn(f.color) !== f.color) { g = { ...g, color: fn(f.color) }; c = true; }
        if (f.stops?.some((x) => fn(x.c) !== x.c)) { g = { ...g, stops: f.stops.map((x) => ({ ...x, c: fn(x.c) })) }; c = true; }
        return g;
      });
      if (s.stroke?.color && fn(s.stroke.color) !== s.stroke.color) { next.stroke = { ...s.stroke, color: fn(s.stroke.color) }; c = true; }
      if (Array.isArray(s.shadows)) next.shadows = s.shadows.map((x) => { if (x.color && fn(x.color) !== x.color) { c = true; return { ...x, color: fn(x.color) }; } return x; });
      if (c) { style = { ...style, [b.id]: next }; changed = true; }
    }
    nodes[n.id] = changed ? { ...n, style } : n;
  }
  const textStyles = doc.textStyles?.map((t) => (t.color && fn(t.color) !== t.color ? { ...t, color: fn(t.color) } : t));
  return { ...doc, nodes, ...(textStyles ? { textStyles } : {}) };
}
/** a token goes: where it was used, its value is written back */
export function removeColor(doc: SiteDoc, id: string): SiteDoc {
  const tok = doc.colors?.find((c) => c.id === id); if (!tok) return doc;
  const d = mapColors(doc, (v) => (v === tokenRef(id) ? tok.value : v));
  const colors = (doc.colors ?? []).filter((c) => c.id !== id);
  const out: SiteDoc = { ...d, colors };
  if (!colors.length) delete out.colors;
  return out;
}
/** how many fields use a token */
export function colorUses(doc: SiteDoc, id: string): number {
  let k = 0;
  mapColors(doc, (v) => { if (v === tokenRef(id)) k++; return v; });
  return k;
}

/* ------------------------------------------------------------------ text styles */
export const TEXT_STYLE_KEYS: StyleKey[] = ['font', 'weight', 'size', 'line', 'letter', 'color'];
export const textStyleOf = (doc: SiteDoc, id: string | undefined): TextStyle | undefined => (id ? doc.textStyles?.find((t) => t.id === id) : undefined);
/** the values a text style gives at a size (a phone inherits the tablet's) */
export function textStyleAt(t: TextStyle, bp: Breakpoint): Style {
  const base: Style = { font: t.font, weight: t.weight, size: t.size, line: t.line, letter: t.letter, color: t.color };
  const out: Style = bp === 'base' ? base : bp === 'tablet' ? { ...base, ...t.tablet } : { ...base, ...t.tablet, ...t.phone };
  (Object.keys(out) as StyleKey[]).forEach((k) => { if (out[k] === undefined) delete out[k]; });
  return out;
}
/** a new style, made from a text (its own values) or from nothing */
export function addTextStyle(doc: SiteDoc, from?: StudioNode, name?: string): { doc: SiteDoc; id: string } {
  const list = doc.textStyles ?? [];
  const id = newId(Object.fromEntries(list.map((t) => [t.id, 1])));
  const b = from?.style.base ?? {};
  const t: TextStyle = { id, name: (name ?? (from?.tag && /^h[1-6]$/.test(from.tag) ? `Titre ${from.tag.slice(1)}` : `Style ${list.length + 1}`)).slice(0, 40) };
  t.font = b.font ?? 'poppins'; t.weight = b.weight ?? 400; t.size = b.size ?? 16; t.line = b.line ?? 1.4;
  if (b.letter !== undefined) t.letter = b.letter;
  if (b.color) t.color = b.color;
  const sizes = (s: Style | undefined): TextSizes | undefined => { if (!s) return undefined; const o: TextSizes = {}; if (s.size !== undefined) o.size = s.size; if (s.line !== undefined) o.line = s.line; if (s.letter !== undefined) o.letter = s.letter; return Object.keys(o).length ? o : undefined; };
  const tab = sizes(from?.style.tablet), ph = sizes(from?.style.phone);
  if (tab) t.tablet = tab;
  if (ph) t.phone = ph;
  return { doc: { ...doc, textStyles: [...list, t] }, id };
}
export function updateTextStyle(doc: SiteDoc, id: string, patch: Partial<Omit<TextStyle, 'id'>>): SiteDoc {
  return {
    ...doc, textStyles: (doc.textStyles ?? []).map((t) => {
      if (t.id !== id) return t;
      const n: TextStyle = { ...t, ...patch };
      if (patch.name !== undefined) n.name = patch.name.trim().slice(0, 40) || t.name;
      (Object.keys(n) as (keyof TextStyle)[]).forEach((k) => { if (n[k] === undefined) delete n[k]; });
      for (const b of ['tablet', 'phone'] as const) if (n[b] && !Object.values(n[b]!).some((v) => v !== undefined)) delete n[b];
      return n;
    }),
  };
}
/** A text takes a style: its own values of the style's keys go (at every size), so the style shows. */
export function applyTextStyle(doc: SiteDoc, ids: string[], styleId: string): SiteDoc {
  if (!textStyleOf(doc, styleId)) return doc;
  const nodes = { ...doc.nodes };
  for (const id of ids) {
    const n = nodes[id]; if (!n || isInstancePart(n) || n.instance) continue;
    const style: NodeStyle = { base: { ...n.style.base } };
    for (const b of BREAKPOINTS) {
      const s = b.id === 'base' ? style.base : n.style[b.id] ? { ...n.style[b.id] } : undefined;
      if (!s) continue;
      for (const k of TEXT_STYLE_KEYS) delete (s as Record<string, unknown>)[k];
      if (b.id !== 'base') { if (Object.keys(s).length) style[b.id] = s; }
    }
    nodes[id] = { ...n, style, textStyle: styleId };
  }
  return { ...doc, nodes };
}
/** « Détacher le style »: its values are copied into the text, which no longer follows it. */
export function detachTextStyle(doc: SiteDoc, ids: string[]): SiteDoc {
  const nodes = { ...doc.nodes };
  for (const id of ids) {
    const n = nodes[id]; const t = textStyleOf(doc, n?.textStyle);
    if (!n || isInstancePart(n)) continue;
    const next: StudioNode = { ...n };
    delete next.textStyle;
    if (t) {
      const style: NodeStyle = { ...n.style, base: { ...textStyleAt(t, 'base'), ...n.style.base } };
      for (const b of ['tablet', 'phone'] as const) { const sz = t[b]; if (sz) style[b] = { ...(sz as Style), ...n.style[b] }; }
      next.style = style;
    }
    nodes[id] = next;
  }
  return { ...doc, nodes };
}
/** a style goes: the texts that used it keep its look (detached) */
export function removeTextStyle(doc: SiteDoc, id: string): SiteDoc {
  const users = Object.values(doc.nodes).filter((n) => n.textStyle === id).map((n) => n.id);
  // the parts of instances follow their primary: theirs is detached there
  let d = doc;
  const nodes = { ...d.nodes };
  for (const u of users) if (isInstancePart(nodes[u])) { const n = { ...nodes[u]! }; delete n.textStyle; nodes[u] = n; }
  d = detachTextStyle({ ...d, nodes }, users.filter((u) => !isInstancePart(doc.nodes[u])));
  const textStyles = (d.textStyles ?? []).filter((t) => t.id !== id);
  const out: SiteDoc = { ...d, textStyles };
  if (!textStyles.length) delete out.textStyles;
  return out;
}

/* ------------------------------------------------------------------ « Code personnalisé » */
/** Extra CSS made safe for a page served on Jehre's hosts: nothing can close the <style>, load a script, or run one.
 *  Gives the CSS kept and what was taken out. */
export function sanitizeCss(raw: string | undefined): { css: string; removed: string[] } {
  let css = String(raw ?? '').slice(0, 20000);
  const removed: string[] = [];
  const cut = (re: RegExp, why: string, by = '') => { if (re.test(css)) { removed.push(why); css = css.replace(re, by); } re.lastIndex = 0; };
  cut(/<\s*script\b[\s\S]*?(?:<\/\s*script\s*>|$)/gi, '<script>');
  cut(/<\/?\s*style[^>]*>?/gi, '</style>');
  cut(/<!--|-->/g, '<!--');
  cut(/</g, '<');
  cut(/@import\s+(?!(?:url\(\s*)?['"]?\s*https:\/\/)[^;]*;?/gi, '@import');
  cut(/expression\s*\(/gi, 'expression()', '(');
  cut(/javascript\s*:/gi, 'javascript:');
  cut(/vbscript\s*:/gi, 'vbscript:');
  cut(/-moz-binding\s*:[^;}]*;?/gi, '-moz-binding');
  cut(/behavior\s*:[^;}]*;?/gi, 'behavior');
  cut(/url\(\s*['"]?\s*data:(?!image\/(png|jpe?g|gif|webp|svg\+xml)|font\/)[^)]*\)/gi, 'data:', 'none');
  return { css: css.trim(), removed: [...new Set(removed)] };
}
/** the IDs of the known snippets: checked by their pattern (nothing else reaches the page) */
export const TRACKING: { key: Exclude<keyof SiteCode, 'css'>; label: string; re: RegExp; hint: string }[] = [
  { key: 'ga4', label: 'Google Analytics 4', re: /^G-[A-Z0-9]{4,12}$/, hint: 'G-XXXXXXXXXX' },
  { key: 'metaPixel', label: 'Meta Pixel', re: /^\d{8,20}$/, hint: '15 chiffres environ' },
  { key: 'tiktokPixel', label: 'TikTok Pixel', re: /^[A-Z0-9]{12,30}$/, hint: 'C4ABCDEF123456789' },
];
export const validTrackingId = (key: Exclude<keyof SiteCode, 'css'>, v: string | undefined): boolean => !!v && !!TRACKING.find((t) => t.key === key)?.re.test(v);
export function setCode(doc: SiteDoc, patch: Partial<SiteCode>): SiteDoc {
  const code: SiteCode = { ...doc.code, ...patch };
  if (patch.css !== undefined) code.css = sanitizeCss(patch.css).css;
  for (const t of TRACKING) { const v = code[t.key]; if (v !== undefined) { const s = v.trim().toUpperCase(); if (!s || !t.re.test(s)) delete code[t.key]; else code[t.key] = s; } }
  if (!code.css) delete code.css;
  const out: SiteDoc = { ...doc, code };
  if (!Object.keys(code).length) delete out.code;
  return out;
}
