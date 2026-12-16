import type { Fiche, Product } from './stores';

/* Her collections (« Perruques », « Tissages »…): the names, in the order of her shop's filters, kept in
 * fiche.store.cats — an empty one too, made before its products. A product is in one collection: its `category`,
 * as the models have always read it. A name found only on a product (written before this page) is a collection too. */

const clean = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 40) : '');
const same = (a: string, b: string) => a.toLocaleLowerCase('fr') === b.toLocaleLowerCase('fr');

export function collectionsOf(fiche: Fiche | null | undefined): string[] {
  const st = (fiche?.store ?? {}) as Record<string, unknown>;
  const out: string[] = [];
  const add = (v: unknown) => { const n = clean(v); if (n && !out.some((x) => same(x, n))) out.push(n); };
  (Array.isArray(st.cats) ? st.cats : []).forEach(add);
  (Array.isArray(fiche?.products) ? fiche!.products : []).forEach((p) => add((p as Product).category));
  return out;
}

/** The products of a collection. */
export const inCollection = (fiche: Fiche, name: string): Product[] =>
  (Array.isArray(fiche.products) ? (fiche.products as Product[]) : []).filter((p) => same(clean(p.category), name));

function write(fiche: Fiche, names: string[], products: Product[]): Fiche {
  const st = { ...(fiche.store ?? {}) } as Record<string, unknown>;
  if (names.length) st.cats = names; else delete st.cats;
  return { ...fiche, store: st, products };
}
const prods = (fiche: Fiche) => (Array.isArray(fiche.products) ? (fiche.products as Product[]) : []);

/** A new collection, at the end; « » or a name she already has: nothing changes. */
export function addCollection(fiche: Fiche, name: string): Fiche {
  const n = clean(name), names = collectionsOf(fiche);
  if (!n || names.some((x) => same(x, n))) return fiche;
  return write(fiche, [...names, n], prods(fiche));
}

/** Its new name, on its products too. A name of another of her collections: the two become one. */
export function renameCollection(fiche: Fiche, from: string, to: string): Fiche {
  const n = clean(to);
  if (!n) return fiche;
  const names = collectionsOf(fiche), other = names.find((x) => same(x, n) && !same(x, from));
  const next = other ? names.filter((x) => !same(x, from)) : names.map((x) => (same(x, from) ? n : x));
  return write(fiche, next, prods(fiche).map((p) => (same(clean(p.category), from) ? { ...p, category: other ?? n } : p)));
}

/** Gone: its products stay in Produits, without a collection. */
export function removeCollection(fiche: Fiche, name: string): Fiche {
  return write(fiche, collectionsOf(fiche).filter((x) => !same(x, name)), prods(fiche).map((p) => (same(clean(p.category), name) ? { ...p, category: '' } : p)));
}

/** One place up (-1) or down (+1): the order of her shop's filters. */
export function moveCollection(fiche: Fiche, name: string, by: -1 | 1): Fiche {
  const names = collectionsOf(fiche), i = names.findIndex((x) => same(x, name)), j = i + by;
  if (i < 0 || j < 0 || j >= names.length) return fiche;
  const next = [...names];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return write(fiche, next, prods(fiche));
}

/** A product put in this collection (it leaves the one it was in), or taken out of it. */
export function setInCollection(fiche: Fiche, name: string, id: string, on: boolean): Fiche {
  const names = collectionsOf(fiche);
  return write(fiche, names, prods(fiche).map((p) => {
    if (p.id !== id) return p;
    if (on) return { ...p, category: names.find((x) => same(x, name)) ?? name };
    return same(clean(p.category), name) ? { ...p, category: '' } : p;
  }));
}
