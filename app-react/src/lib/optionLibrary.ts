import type { Fiche, Product } from './stores';
import { MAX_VALUES, variantsOf, type ProductOption } from './variants';

/* Her saved options (« Taille », « Closure »…, each with its values), kept in fiche.store.opts like her collections
 * in fiche.store.cats. Written once, they are offered again in every product: one tap adds an option with all its
 * values. A product's options join the list when the product is saved. Until the list exists, it is read from the
 * options already on her products. Changing the list never changes a product already made (nor its prices, its
 * stock or its orders). */

const MAX_SAVED = 30;
const clean = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
export const sameName = (a: string, b: string) => a.toLocaleLowerCase('fr') === b.toLocaleLowerCase('fr');
const prods = (fiche: Fiche | null | undefined): Product[] => (Array.isArray(fiche?.products) ? (fiche!.products as Product[]) : []);

/** One option added to a list: a name already there gets the values it lacks (after its own). */
function merge(list: ProductOption[], o: ProductOption): ProductOption[] {
  const name = clean(o.name, 30);
  const values = [...new Set(o.values.map((v) => clean(v, 30)).filter(Boolean))];
  if (!name) return list;
  const i = list.findIndex((x) => sameName(x.name, name));
  if (i < 0) return list.length >= MAX_SAVED ? list : [...list, { name, values: values.slice(0, MAX_VALUES) }];
  const had = list[i]!;
  const more = values.filter((v) => !had.values.some((x) => sameName(x, v)));
  if (!more.length) return list;
  return list.map((x, k) => (k === i ? { ...x, values: [...x.values, ...more].slice(0, MAX_VALUES) } : x));
}

/** Her saved options, in her order. */
export function savedOptions(fiche: Fiche | null | undefined): ProductOption[] {
  const st = (fiche?.store ?? {}) as Record<string, unknown>;
  if (Array.isArray(st.opts)) {
    return (st.opts as unknown[]).reduce<ProductOption[]>((acc, o) => {
      const x = o as Partial<ProductOption> | null;
      return x && typeof x.name === 'string' && Array.isArray(x.values) ? merge(acc, { name: x.name, values: x.values.filter((v): v is string => typeof v === 'string') }) : acc;
    }, []);
  }
  return prods(fiche).reduce<ProductOption[]>((acc, p) => variantsOf(p).options.reduce(merge, acc), []);
}

function write(fiche: Fiche, list: ProductOption[]): Fiche {
  return { ...fiche, store: { ...(fiche.store ?? {}), opts: list } };
}

/** The options of a product she saves, kept for the next ones. */
export function rememberOptions(fiche: Fiche, options: ProductOption[]): Fiche {
  const before = savedOptions(fiche);
  const after = options.reduce(merge, before);
  const st = (fiche.store ?? {}) as Record<string, unknown>;
  return after === before && Array.isArray(st.opts) ? fiche : write(fiche, after);
}

/** A new option (or new values for one she has). */
export const addSavedOption = (fiche: Fiche, o: ProductOption): Fiche => write(fiche, merge(savedOptions(fiche), o));

/** Its new name (a name she already has: the two become one, its values joining the other's). */
export function renameSavedOption(fiche: Fiche, from: string, to: string): Fiche {
  const n = clean(to, 30);
  const list = savedOptions(fiche);
  const it = list.find((x) => sameName(x.name, from));
  if (!n || !it) return fiche;
  const other = list.find((x) => x !== it && sameName(x.name, n));
  if (other) return write(fiche, merge(list.filter((x) => x !== it), { name: other.name, values: it.values }));
  return write(fiche, list.map((x) => (x === it ? { ...x, name: n } : x)));
}

/** One value taken out of an option. */
export const removeSavedValue = (fiche: Fiche, name: string, value: string): Fiche =>
  write(fiche, savedOptions(fiche).map((x) => (sameName(x.name, name) ? { ...x, values: x.values.filter((v) => !sameName(v, value)) } : x)));

/** The option gone from her list (her products keep it). */
export const removeSavedOption = (fiche: Fiche, name: string): Fiche => write(fiche, savedOptions(fiche).filter((x) => !sameName(x.name, name)));

/** The products that use an option. */
export const productsWithOption = (fiche: Fiche, name: string): Product[] =>
  prods(fiche).filter((p) => variantsOf(p).options.some((o) => sameName(o.name, name)));
