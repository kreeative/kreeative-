/* The addresses proposed while a client types hers at the checkout: neighbourhoods, streets and places of
   OpenStreetMap, searched on the server (the search service never sees the client, her name or her phone). */

export interface Place { line: string; city: string; country: string; /** every name around it, to find her delivery zone */ areas: string[] }
export interface AddressParts { line: string; city: string; country: string; hint: string }
export const EMPTY_ADDRESS: AddressParts = { line: '', city: '', country: '', hint: '' };

/** One line for the order (the server keeps 200 characters): « Rue MZ-134, Mermoz, Dakar, Sénégal · portail bleu » */
export function addressText(a: AddressParts): string {
  const t = (s: string) => s.trim().replace(/\s+/g, ' ');
  const where = [a.line, a.city, a.country].map(t).filter(Boolean).join(', ');
  return [where, t(a.hint)].filter(Boolean).join(' · ').slice(0, 200);
}
export const plain = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

type Props = Record<string, unknown>;
const s = (p: Props, k: string): string => (typeof p[k] === 'string' ? (p[k] as string).trim().slice(0, 80) : '');

/** One result of the search → what the form shows, or null (a country, a region: not an address). */
export function placeOf(p: Props): Place | null {
  if (/^(country|state|county)$/.test(s(p, 'type'))) return null;
  const isCity = s(p, 'type') === 'city', name = s(p, 'name'), city = s(p, 'city') || (isCity ? name : '') || s(p, 'county') || s(p, 'state'), country = s(p, 'country');
  const street = [s(p, 'housenumber'), s(p, 'street')].filter(Boolean).join(' ');
  const seen = new Set<string>([plain(city)]), out: string[] = [];
  for (const x of [name, street, s(p, 'locality'), s(p, 'district')]) {
    const k = plain(x);
    if (k && !seen.has(k)) { seen.add(k); out.push(x); }
  }
  if (!country || (!out.length && !city)) return null;
  return { line: out.slice(0, 3).join(', ').slice(0, 80), city: city.slice(0, 40), country: country.slice(0, 30), areas: [name, s(p, 'locality'), s(p, 'district'), city].filter(Boolean) };
}
/** Results without repeats; her store's own country first. */
export function placesOf(features: unknown, country: string, max = 5): Place[] {
  const seen = new Set<string>(), out: Place[] = [];
  for (const f of Array.isArray(features) ? features : []) {
    const p = f && typeof f === 'object' ? (f as { properties?: Props }).properties : undefined, x = p && placeOf(p);
    if (!x) continue;
    const k = plain([x.line, x.city, x.country].join(' '));
    if (!seen.has(k)) { seen.add(k); out.push(x); }
  }
  const home = plain(country);
  return (home ? [...out.filter((x) => plain(x.country) === home), ...out.filter((x) => plain(x.country) !== home)] : out).slice(0, max);
}
