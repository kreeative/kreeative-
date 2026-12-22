import type { Fiche } from './stores';
import { supabase } from './supabase';

/* The draft of a site already online (public.store_drafts, one row per store, read and written by her team only).
   Her clients keep seeing the published fiche; the editor opens the draft on any device; « Publier » puts it online
   and the row is removed.
     fiche  her site as she left it in the editor
     base   the published fiche the draft was made from: what she changed is what differs from it, so a change made
            meanwhile in the dashboard (a product, a delivery zone) is never undone by the draft */

export interface Draft { fiche: Fiche; base: Fiche; updated_at: string }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What she changed (mine against base) laid on what is online now (theirs), key by key: a part she did not touch
 *  follows the site; a part she changed keeps her change; a list is one part. */
export function merge3(base: unknown, mine: unknown, theirs: unknown): unknown {
  if (same(mine, base)) return theirs;
  if (same(theirs, base)) return mine;
  if (isObj(base) && isObj(mine) && isObj(theirs)) {
    const out: Record<string, unknown> = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const v = merge3(base[k], mine[k], theirs[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  return mine;
}

/** Her draft brought up to date with the site online: null when there is none (or nothing left in it). */
export function draftOn(d: Draft | null, live: Fiche): Fiche | null {
  if (!d) return null;
  const f = merge3(d.base, d.fiche, live) as Fiche;
  return same(f, live) ? null : f;
}

/** The draft of a store; null when there is none or it could not be read (the published site then opens). */
export async function loadDraft(storeId: string): Promise<Draft | null> {
  try {
    const { data, error } = await supabase().from('store_drafts').select('fiche, base, updated_at').eq('store_id', storeId).limit(1);
    if (error || !Array.isArray(data) || !data[0]) return null;
    const r = data[0] as Partial<Draft>;
    return isObj(r.fiche) && isObj(r.base) ? { fiche: r.fiche as Fiche, base: r.base as Fiche, updated_at: String(r.updated_at ?? '') } : null;
  } catch { return null; }
}

export type DraftResult = { ok: true; draft: Draft } | { ok: false; conflict: boolean; theirs: Draft | null };

/** Keeps her draft online (the site her clients see does not change). `known`: the draft this editor opened or saved
 *  last (null: there was none). Written only on top of that one: a draft saved meanwhile elsewhere (another device, a
 *  partner) is never overwritten in silence; it comes back in `theirs`. */
export async function saveDraft(storeId: string, fiche: Fiche, base: Fiche, known: Draft | null): Promise<DraftResult> {
  const cols = 'fiche, base, updated_at';
  try {
    const values = { fiche, base, updated_at: new Date().toISOString() };
    const { data, error } = known
      ? await supabase().from('store_drafts').update(values).eq('store_id', storeId).eq('updated_at', known.updated_at).select(cols)
      : await supabase().from('store_drafts').insert({ store_id: storeId, ...values }).select(cols);
    if (error && error.code !== '23505') return { ok: false, conflict: false, theirs: null };   // 23505: there is one already
    const r = Array.isArray(data) ? data[0] as Draft | undefined : undefined;
    if (r) return { ok: true, draft: { fiche: r.fiche, base: r.base, updated_at: String(r.updated_at ?? '') } };
    return { ok: false, conflict: true, theirs: await loadDraft(storeId) };
  } catch { return { ok: false, conflict: false, theirs: null }; }
}

/** Two drafts of the same site in one: hers, with what the other one changed elsewhere on the site. */
export const joinDrafts = (known: Draft | null, origin: Fiche, mine: Fiche, theirs: Draft): Fiche => merge3(known?.fiche ?? origin, mine, theirs.fiche) as Fiche;

/** Removes the draft (cancelled; or published: `known` only, so a draft saved meanwhile elsewhere stays). */
export async function dropDraft(storeId: string, known?: Draft | null): Promise<boolean> {
  try {
    const q = supabase().from('store_drafts').delete().eq('store_id', storeId);
    const { error } = await (known ? q.eq('updated_at', known.updated_at) : q);
    return !error;
  } catch { return false; }
}
