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

/** Keeps her draft online (the site her clients see does not change). */
export async function saveDraft(storeId: string, fiche: Fiche, base: Fiche): Promise<Draft | null> {
  try {
    const { data, error } = await supabase().from('store_drafts').upsert({ store_id: storeId, fiche, base, updated_at: new Date().toISOString() }, { onConflict: 'store_id' }).select('fiche, base, updated_at');
    if (error || !Array.isArray(data) || !data[0]) return null;
    const r = data[0] as Draft;
    return { fiche: r.fiche, base: r.base, updated_at: String(r.updated_at ?? '') };
  } catch { return null; }
}

/** Removes the draft (published, or cancelled). */
export async function dropDraft(storeId: string): Promise<boolean> {
  try {
    const { error } = await supabase().from('store_drafts').delete().eq('store_id', storeId);
    return !error;
  } catch { return false; }
}
