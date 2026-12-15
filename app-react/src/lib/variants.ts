/* Variants of a product, like Shopify: up to 3 options (Longueur, Poids, Couleur, Taille… any name she writes), each
   with its values; every combination is a variant with its own price, pieces in stock, « rupture » and photo.
   In the fiche (stores.fiche.products[i]):
     options:  [{ name: 'Longueur', values: ['16 pouces', '20 pouces'] }, …]
     variants: [{ id: 'v1', values: ['16 pouces'], price: 15000, available?: false, hidden?: true, image?: 'https://…' }, …]
     price:    the lowest price of her variants (what every older reader of the fiche shows: « à partir de »)
   A variant is sold, stocked and ordered under the key `<productId>--<variantId>` (cart, orders, product_stock).
   A product without options stays exactly as before. */

export interface ProductOption { name: string; values: string[] }
export interface Variant { id: string; values: string[]; price: number; available?: boolean; hidden?: boolean; image?: string | null }

export const MAX_OPTIONS = 3;
export const MAX_VALUES = 20;
export const MAX_VARIANTS = 100;
/** the names offered in one tap (she can write any other) */
export const OPTION_NAMES = ['Taille', 'Couleur', 'Longueur', 'Poids', 'Contenance', 'Parfum', 'Pointure', 'Modèle'];
export const SEP = '--';
export const variantKey = (productId: string, variantId: string) => `${productId}${SEP}${variantId}`;
export const labelOf = (v: Pick<Variant, 'values'>) => v.values.join(' · ');
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const clean = (s: string, n: number) => s.replace(/\s+/g, ' ').trim().slice(0, n);

/** Her options, cleaned: named, at least one value, no value twice, 3 options at most. */
export function cleanOptions(list: ProductOption[]): ProductOption[] {
  return list.slice(0, MAX_OPTIONS).map((o) => ({
    name: clean(o.name, 30),
    values: [...new Set(o.values.map((v) => clean(v, 30)).filter(Boolean))].slice(0, MAX_VALUES),
  })).filter((o) => o.name && o.values.length);
}

/** Every combination of her values, in order (16 pouces · Noir, 16 pouces · Miel, 20 pouces · Noir…). */
export function combos(options: ProductOption[]): string[][] {
  return options.reduce<string[][]>((acc, o) => acc.flatMap((a) => o.values.map((v) => [...a, v])), [[]]).filter((c) => c.length === options.length && c.length > 0);
}

/** The variants for her options: one already there keeps its id, price, stock and photo; a new one starts at `base`. */
export function syncVariants(options: ProductOption[], old: Variant[], base: number): Variant[] {
  const used = new Set(old.map((v) => v.id));
  let n = 1;
  const nextId = () => { while (used.has(`v${n}`)) n++; used.add(`v${n}`); return `v${n}`; };
  return combos(options).slice(0, MAX_VARIANTS).map((values) => {
    const had = old.find((v) => same(v.values, values));
    return had ? { ...had, values } : { id: nextId(), values, price: base };
  });
}

/** The variants of a product as the fiche holds them (anything else ignored). */
export function variantsOf(p: Record<string, unknown> | undefined | null): { options: ProductOption[]; variants: Variant[] } {
  const raw = p && Array.isArray(p.options) ? p.options as unknown[] : [];
  const options = cleanOptions(raw.filter((o): o is ProductOption => !!o && typeof o === 'object' && typeof (o as ProductOption).name === 'string' && Array.isArray((o as ProductOption).values))
    .map((o) => ({ name: o.name, values: o.values.filter((v): v is string => typeof v === 'string') })));
  const vs = p && Array.isArray(p.variants) ? p.variants as unknown[] : [];
  const variants = options.length ? vs.filter((v): v is Variant => !!v && typeof v === 'object' && typeof (v as Variant).id === 'string' && Array.isArray((v as Variant).values))
    .map((v) => ({ id: v.id, values: v.values.map(String), price: Number(v.price) || 0, ...(v.available === false ? { available: false } : {}), ...(v.hidden ? { hidden: true } : {}), ...(typeof v.image === 'string' ? { image: v.image } : {}) })) : [];
  return { options, variants };
}

/** « à partir de »: the lowest price among the variants on sale (all of them when none is). */
export function lowestPrice(variants: Variant[], fallback: number): number {
  const shown = variants.filter((v) => !v.hidden);
  const pool = shown.filter((v) => v.available !== false).length ? shown.filter((v) => v.available !== false) : shown;
  return pool.length ? Math.min(...pool.map((v) => v.price)) : fallback;
}
