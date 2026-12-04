import { StorePage, storeMetadata, storeViewport, type Params, type Search } from '@/components/storefront/StorePage';

/** jehre.com/b/<boutique>/paiement/ — the store's checkout (and the return from Stripe: ?paiement=ok|annule&commande=<n>). */
export const generateMetadata = ({ params, searchParams }: { params: Params; searchParams: Search }) => storeMetadata(params, searchParams, 'checkout');
export const generateViewport = ({ params, searchParams }: { params: Params; searchParams: Search }) => storeViewport(params, searchParams);

export default function CheckoutPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  return <StorePage params={params} searchParams={searchParams} page="checkout" />;
}
