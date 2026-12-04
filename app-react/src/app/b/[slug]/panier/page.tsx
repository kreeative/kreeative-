import { StorePage, storeMetadata, storeViewport, type Params, type Search } from '@/components/storefront/StorePage';

/** jehre.com/b/<boutique>/panier/ — the store's cart (?panier=p1:2,p3:1 from her own site, ?retour=, ?apercu=). */
export const generateMetadata = ({ params, searchParams }: { params: Params; searchParams: Search }) => storeMetadata(params, searchParams, 'cart');
export const generateViewport = ({ params, searchParams }: { params: Params; searchParams: Search }) => storeViewport(params, searchParams);

export default function CartPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  return <StorePage params={params} searchParams={searchParams} page="cart" />;
}
