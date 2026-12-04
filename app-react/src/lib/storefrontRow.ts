import type { StoreRow } from './storefront';
import { SUPABASE_KEY, SUPABASE_URL } from './supabase';

/* A published store's row, read on the server with the publishable key (it only reads published rows), exactly as the
   current site's api/store.js does: the same columns, the same rules on the slug. « Aperçu privé »
   (…/panier/?apercu=<token>): the store published or not, for whoever has its token (rpc store_preview), never cached. */

const COLS = 'id,slug,fiche,show_badge,published,published_at,custom_domain,domain_status,updated_at';
// as api/store.js: another Supabase can be named on the server (the tests' stand-in), never in the browser
const SB_URL = process.env.JEERE_SB_URL || SUPABASE_URL;
const SB_KEY = process.env.JEERE_SB_KEY || SUPABASE_KEY;
export type RowResult = { ok: true; row: StoreRow } | { ok: false; code: 'notfound' | 'network' };

export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
export const TOKEN_RE = /^[A-Za-z0-9_-]{24,64}$/;

export async function fetchPublished(slug: string): Promise<RowResult> {
  if (!SLUG_RE.test(slug)) return { ok: false, code: 'notfound' };
  try {
    const r = await fetch(`${SB_URL}/rest/v1/stores?select=${COLS}&published=is.true&slug=eq.${encodeURIComponent(slug)}&limit=1`, {
      headers: { apikey: SB_KEY, Accept: 'application/json' },
      signal: AbortSignal.timeout(3500),
      next: { revalidate: 60 },
    });
    if (r.status >= 500) return { ok: false, code: 'network' };
    const rows: unknown = r.ok ? await r.json() : null;
    if (!Array.isArray(rows) || !rows.length) return { ok: false, code: r.ok ? 'notfound' : 'network' };
    return { ok: true, row: rows[0] as StoreRow };
  } catch {
    return { ok: false, code: 'network' };
  }
}

export async function fetchPreview(slug: string, token: string): Promise<RowResult> {
  if (!SLUG_RE.test(slug) || !TOKEN_RE.test(token)) return { ok: false, code: 'notfound' };
  try {
    const r = await fetch(`${SB_URL}/rest/v1/rpc/store_preview`, {
      method: 'POST',
      headers: { apikey: SB_KEY, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_slug: slug, p_token: token }),
      signal: AbortSignal.timeout(3500),
      cache: 'no-store',
    });
    if (r.status >= 500) return { ok: false, code: 'network' };
    const row: unknown = r.ok ? await r.json() : null;
    if (!row || typeof row !== 'object' || !(row as StoreRow).fiche) return { ok: false, code: 'notfound' };
    return { ok: true, row: { ...(row as StoreRow), preview: true } };
  } catch {
    return { ok: false, code: 'network' };
  }
}

/** The row the page shows: the preview when the address carries a valid token, else the published store. */
export function fetchStore(slug: string, apercu: string | undefined): Promise<RowResult> {
  const s = String(slug || '').toLowerCase();
  return apercu && TOKEN_RE.test(apercu) ? fetchPreview(s, apercu) : fetchPublished(s);
}
