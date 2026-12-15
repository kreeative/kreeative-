import type { Metadata, Viewport } from 'next';
import { buildModel, normalize, storeDescription, storeTitle, type Cart } from '@/lib/storefront';
import { fetchStore } from '@/lib/storefrontRow';
import { StoreFront } from './StoreFront';
import { StoreState } from './StoreState';
import pageStyles from './page.module.css';

/* jehre.com/b/<boutique>/panier/ and /paiement/ (server): the store's row, read once per visit (60 s at most behind,
   as the current site's api/store.js; a private preview ?apercu=<token> is never cached), then the page. */

export type Params = Promise<{ slug: string }>;
export type Search = Promise<Record<string, string | string[] | undefined>>;
type Page = 'cart' | 'checkout';
const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? v[0] ?? '' : v ?? '');

export async function storeMetadata(params: Params, searchParams: Search, page: Page): Promise<Metadata> {
  const { slug } = await params;
  const got = await fetchStore(slug, one((await searchParams).apercu));
  if (!got.ok) {
    if (got.code === 'network') return { title: { absolute: 'Connexion impossible · Jehre' } };
    return { title: { absolute: 'Boutique introuvable · Jehre' }, robots: { index: false } };
  }
  const row = got.row;
  const title = storeTitle(row.fiche, page);
  const description = storeDescription(row.fiche);
  const name = normalize(row.fiche).store.name.replace(/\s+/g, ' ').trim().slice(0, 80) || 'Boutique';
  const url = `https://jehre.com/b/${row.slug}/${page === 'cart' ? 'panier' : 'paiement'}/`;
  return {
    title: { absolute: title }, description,
    // the cart and the checkout are never indexed (a private preview neither)
    robots: row.preview ? { index: false, follow: false } : { index: false, follow: true },
    alternates: { canonical: url },
    openGraph: { type: 'website', siteName: name, title, description, url, images: ['https://jehre.com/img/og.jpg'], locale: 'fr_CI' },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export async function storeViewport(params: Params, searchParams: Search): Promise<Viewport> {
  const { slug } = await params;
  const got = await fetchStore(slug, one((await searchParams).apercu));
  // the browser's bar takes the store's page colour
  return { themeColor: got.ok ? buildModel(normalize(got.row.fiche), 'phone').colors.bg : '#FFFFFF' };
}

// ?panier=p1:2,p3:1 (Jehre Connect: her own site sends her buyer to this cart): her own products only, 1 to 20 each
function cartFromUrl(raw: string, fiche: unknown): Cart {
  const ids: Record<string, true> = {};
  const n = normalize(fiche);
  n.products.forEach((p) => { ids[p.id] = true; });
  n.variantLines.forEach((p) => { ids[p.id] = true; });
  const cart: Cart = {};
  raw.split(',').forEach((kv) => {
    const i = kv.lastIndexOf(':');
    const id = (i > 0 ? kv.slice(0, i) : kv).trim();
    const q = i > 0 ? parseInt(kv.slice(i + 1), 10) : 1;
    if (ids[id] === true && q > 0) cart[id] = Math.min(20, (cart[id] || 0) + q);
  });
  return cart;
}

export async function StorePage({ params, searchParams, page }: { params: Params; searchParams: Search; page: Page }) {
  const { slug } = await params;
  const sp = await searchParams;
  const got = await fetchStore(slug, one(sp.apercu));
  if (!got.ok) return <div className={pageStyles.page + ' jb'}><main id="jb-main" className="jb-main" aria-busy="false"><StoreState kind={got.code} slug={slug} /></main></div>;
  const fromSite = sp.panier !== undefined ? cartFromUrl(one(sp.panier), got.row.fiche) : null;
  return <StoreFront row={got.row} page={page} fromSite={fromSite} />;
}
