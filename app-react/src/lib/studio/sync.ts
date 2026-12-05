/* Jehre Studio — live editing together (chantier 9). Each change made in one window is sent to the others as a few
   small operations, on top of the history (history.ts): the documents are never changed in place (doc.ts), so a change
   is found by comparing the document before and after it, node by node, then field by field.

   An operation sets ONE place of the document to a value (null: removes it):
     'd/<key>'                      a part of the site (pages, shared, cms, seo…), whole
     'n/<id>'                       a node, whole (null: deleted)
     'n/<id>/<field>'               one field of a node (text, children, href…)
     'n/<id>/style/<bp>'            one size of its style, whole
     'n/<id>/style/<bp>/<key>'      one style key for one size
   Each carries a stamp (t: a Lamport clock, c: the window's key). For each place the newest stamp wins, in every
   window alike (last writer wins per property): a newer local change is never overwritten by an older remote one,
   and a remote whole-value write keeps the newer local values inside it. A change to a node that is gone is left out
   (the node is safe: nobody's change brings back a deleted node, nobody's change lands in another node). A node a
   remote list of children forgot (two people added one in the same place at once) is put back where it was. */

import type { SiteDoc, StudioNode } from './doc';

export interface Op { p: string; v: unknown; t: number; c: string }
export type Stamp = [number, string];
const newer = (a: Stamp, b: Stamp | undefined) => !b || a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const SKIP = new Set(['version', 'nodes']);

/** The places that differ between two documents, with their new values (stamps are added by the clock). */
export function diffDocs(a: SiteDoc, b: SiteDoc): { p: string; v: unknown }[] {
  if (a === b) return [];
  const out: { p: string; v: unknown }[] = [];
  const A = a as unknown as Record<string, unknown>, B = b as unknown as Record<string, unknown>;
  for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
    if (SKIP.has(k) || A[k] === B[k] || same(A[k], B[k])) continue;
    out.push({ p: `d/${k}`, v: B[k] ?? null });
  }
  if (a.nodes !== b.nodes) {
    for (const id of new Set([...Object.keys(a.nodes), ...Object.keys(b.nodes)])) {
      const x = a.nodes[id], y = b.nodes[id];
      if (x === y) continue;
      if (!y) { out.push({ p: `n/${id}`, v: null }); continue; }
      if (!x) { out.push({ p: `n/${id}`, v: y }); continue; }
      const X = x as unknown as Record<string, unknown>, Y = y as unknown as Record<string, unknown>;
      for (const f of new Set([...Object.keys(X), ...Object.keys(Y)])) {
        if (f === 'id' || X[f] === Y[f]) continue;
        if (f === 'style') {
          const sx = x.style as unknown as Record<string, Record<string, unknown> | undefined>, sy = y.style as unknown as Record<string, Record<string, unknown> | undefined>;
          for (const bp of new Set([...Object.keys(sx ?? {}), ...Object.keys(sy ?? {})])) {
            const u = sx?.[bp], w = sy?.[bp];
            if (u === w) continue;
            if (!u || !w) { out.push({ p: `n/${id}/style/${bp}`, v: w ?? null }); continue; }
            for (const key of new Set([...Object.keys(u), ...Object.keys(w)])) if (!same(u[key], w[key])) out.push({ p: `n/${id}/style/${bp}/${key}`, v: w[key] ?? null });
          }
          continue;
        }
        if (!same(X[f], Y[f])) out.push({ p: `n/${id}/${f}`, v: Y[f] ?? null });
      }
    }
  }
  return out;
}

const clone = <T,>(v: T): T => (v === null || v === undefined ? v : JSON.parse(JSON.stringify(v)) as T);

/** One place of the document, read (undefined: not there). */
export function readAt(doc: SiteDoc, p: string): unknown {
  const s = p.split('/');
  if (s[0] === 'd') return (doc as unknown as Record<string, unknown>)[s[1]!];
  const n = doc.nodes[s[1]!] as unknown as Record<string, unknown> | undefined;
  if (!n || s.length === 2) return n;
  if (s[2] !== 'style') return n[s[2]!];
  const st = (n.style as Record<string, Record<string, unknown> | undefined> | undefined)?.[s[3]!];
  return s.length === 4 ? st : st?.[s[4]!];
}

/** The operations put into a document (copied where they change it; a change to a node that is gone is skipped). */
export function applyOps(doc: SiteDoc, ops: { p: string; v: unknown }[]): SiteDoc {
  if (!ops.length) return doc;
  let out = doc as unknown as Record<string, unknown>;
  let nodes: Record<string, StudioNode> | null = null;
  const touched = new Set<string>();
  const node = (id: string): Record<string, unknown> | undefined => {
    if (!nodes) { nodes = { ...doc.nodes }; }
    const n = nodes[id]; if (!n) return undefined;
    if (!touched.has(id)) { nodes[id] = { ...n, style: { ...n.style } } as StudioNode; touched.add(id); }
    return nodes[id] as unknown as Record<string, unknown>;
  };
  for (const { p, v } of ops) {
    const s = p.split('/');
    if (s[0] === 'd') {
      if (out === (doc as unknown)) out = { ...out };
      if (v === null || v === undefined) delete out[s[1]!]; else out[s[1]!] = clone(v);
      continue;
    }
    const id = s[1]!;
    if (s.length === 2) {
      if (!nodes) nodes = { ...doc.nodes };
      if (v === null || v === undefined) delete nodes[id]; else { nodes[id] = clone(v) as StudioNode; touched.add(id); }
      continue;
    }
    const n = node(id); if (!n) continue;
    if (s[2] !== 'style') { if (v === null || v === undefined) delete n[s[2]!]; else n[s[2]!] = clone(v); continue; }
    const st = n.style as Record<string, Record<string, unknown> | undefined>;
    if (s.length === 4) { if (v === null || v === undefined) { if (s[3] === 'base') st.base = {}; else delete st[s[3]!]; } else st[s[3]!] = clone(v) as Record<string, unknown>; continue; }
    const cur = { ...(st[s[3]!] ?? {}) };
    if (v === null || v === undefined) delete cur[s[4]!]; else cur[s[4]!] = clone(v);
    st[s[3]!] = cur;
  }
  if (nodes) {
    const ns = nodes as Record<string, StudioNode>;
    // children always name nodes that exist
    for (const id of Object.keys(ns)) {
      const c = ns[id]!.children;
      if (c && c.some((x) => !ns[x])) ns[id] = { ...ns[id]!, children: c.filter((x) => ns[x]) };
    }
    if (out === (doc as unknown)) out = { ...out };
    out.nodes = ns;
  }
  return out as unknown as SiteDoc;
}

/** The nodes no page and no component reaches. */
export function orphans(doc: SiteDoc): string[] {
  const seen = new Set<string>();
  const walk = (id: string) => { if (seen.has(id)) return; const n = doc.nodes[id]; if (!n) return; seen.add(id); (n.children ?? []).forEach(walk); };
  doc.pages.forEach((p) => walk(p.root));
  Object.values(doc.components ?? {}).forEach((c) => walk(c.page));
  return Object.keys(doc.nodes).filter((id) => !seen.has(id));
}
/** A node that a remote list of children left out while it was placed here: back where it was (in `before`). */
export function rescue(doc: SiteDoc, before: SiteDoc): SiteDoc {
  const lost = orphans(doc).filter((id) => !orphans(before).includes(id));
  if (!lost.length) return doc;
  let nodes: Record<string, StudioNode> | null = null;
  for (const id of lost) {
    const parent = Object.values(before.nodes).find((n) => n.children?.includes(id));
    const now = parent && (nodes ?? doc.nodes)[parent.id];
    if (!parent || !now) continue;
    nodes ??= { ...doc.nodes };
    const kids = [...(now.children ?? [])].filter((x) => x !== id);
    kids.splice(Math.min(kids.length, parent.children!.indexOf(id)), 0, id);
    nodes[parent.id] = { ...now, children: kids };
  }
  return nodes ? { ...doc, nodes } : doc;
}

/** The clock of a window: the stamp of each place it wrote or took. */
export class Clock {
  t = 0;
  readonly at = new Map<string, Stamp>();
  readonly me: string;
  constructor(me: string) { this.me = me; }
  /** local changes: stamped, remembered */
  stamp(ch: { p: string; v: unknown }[]): Op[] {
    return ch.map(({ p, v }) => { const t = ++this.t; this.at.set(p, [t, this.me]); return { p, v, t, c: this.me }; });
  }
  /** remote operations: those newer than what this window has (`keep`: places inside them this window wrote later,
   *  whose own values stay — see merge()) */
  take(ops: Op[]): { ops: { p: string; v: unknown }[]; keep: string[] } {
    const out: { p: string; v: unknown }[] = [], keep = new Set<string>();
    for (const op of ops) {
      if (!op || typeof op.p !== 'string' || typeof op.t !== 'number' || typeof op.c !== 'string' || !/^(d|n)\//.test(op.p)) continue;
      this.t = Math.max(this.t, op.t);
      const st: Stamp = [op.t, op.c];
      if (!newer(st, this.at.get(op.p))) continue;
      // a newer write of a place around it (the whole node, the whole size) wins too
      const s = op.p.split('/');
      let beaten = false;
      for (let i = 2; i < s.length; i++) { const a = this.at.get(s.slice(0, i).join('/')); if (a && !newer(st, a)) { beaten = true; break; } }
      if (beaten) continue;
      this.at.set(op.p, st);
      out.push({ p: op.p, v: op.v });
      const pre = op.p + '/';
      for (const [q, qs] of this.at) if (q.startsWith(pre) && newer(qs, st)) keep.add(q);
    }
    return { ops: out, keep: [...keep] };
  }
}

/** Remote operations put into one state of the document, the places in `keep` keeping this state's own values. */
export function merge(doc: SiteDoc, ops: { p: string; v: unknown }[], keep: string[]): SiteDoc {
  if (!ops.length) return doc;
  const kept = keep.map((p) => ({ p, v: readAt(doc, p) ?? null }));
  return applyOps(applyOps(doc, ops), kept);
}
