import { fetchRow, SLUG_RE, countryOfRow } from '@/lib/storeServer';
import { placesOf } from '@/lib/address';

/* https://jehre.com/b/<slug>/adresses.json?q=…: the addresses proposed at the checkout (OpenStreetMap, by Photon),
   near her store's city first. Any trouble answers an empty list: the client writes her address by hand. */
export const dynamic = 'force-dynamic';

const PHOTON = process.env.JEERE_ADDRESS_URL || 'https://photon.komoot.io/api/';
const DAY = 86400;
type Feature = { geometry?: { coordinates?: unknown }; properties?: Record<string, unknown> };
async function ask(params: Record<string, string>, keep: number): Promise<Feature[]> {
  const r = await fetch(PHOTON + '?' + new URLSearchParams({ lang: 'fr', ...params }), { signal: AbortSignal.timeout(4000), next: { revalidate: keep } });
  const j = r.ok ? await r.json() as { features?: Feature[] } : {};
  return Array.isArray(j.features) ? j.features : [];
}
// her store's city and country: read once every ten minutes per store, not at each letter
const stores = new Map<string, { at: number; city: string; country: string } | { at: number; none: true }>();
async function placeOfStore(slug: string) {
  const had = stores.get(slug);
  if (had && Date.now() - had.at < 600_000) return had;
  const got = await fetchRow({ slug });
  if (!got.ok && got.code === 'network') return { at: 0, city: '', country: '' };
  const v = got.ok ? { at: Date.now(), ...countryOfRow(got.row) } : { at: Date.now(), none: true as const };
  if (stores.size > 500) stores.clear();
  stores.set(slug, v);
  return v;
}

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const slug = String((await params).slug || '').toLowerCase(), q = (new URL(req.url).searchParams.get('q') ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const send = (places: unknown[], status = 200) => Response.json({ places }, { status, headers: { 'Cache-Control': places.length ? 'public, max-age=3600' : 'no-store', 'X-Robots-Tag': 'noindex' } });
  if (!SLUG_RE.test(slug)) return send([], 404);
  if (q.length < 3) return send([]);
  try {
    const store = await placeOfStore(slug);
    if ('none' in store) return send([], 404);
    const near: Record<string, string> = {};
    let country = store.country;
    if (store.city) {
      const home = (await ask({ q: [store.city, store.country].filter(Boolean).join(', '), limit: '1' }, 30 * DAY).catch(() => []))[0], c = home?.geometry?.coordinates;
      // her WhatsApp number has no country code: her city says it
      if (!country && typeof home?.properties?.country === 'string') country = home.properties.country;
      if (Array.isArray(c) && c.length === 2) { near.lon = String(c[0]); near.lat = String(c[1]); near.zoom = '10'; }
    }
    return send(placesOf(await ask({ q, limit: '10', ...near }, DAY), country));
  } catch { return send([]); }
}
