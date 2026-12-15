import { supabase } from './supabase';

/* The stock of a store's products (public.product_stock, migration jeere_stock): a number of pieces per product that
   goes down with each order and back up when it is cancelled. A product without a number is not followed. */

/** Her stock: { productId: pieces }. Empty when nothing is followed or the server cannot answer. */
export async function myStock(storeId: string): Promise<Record<string, number>> {
  try {
    const { data, error } = await supabase().rpc('my_product_stock', { p_store: storeId });
    if (error || !data || typeof data !== 'object') return {};
    return Object.fromEntries(Object.entries(data as Record<string, unknown>).filter(([, v]) => typeof v === 'number')) as Record<string, number>;
  } catch { return {}; }
}

/** A number of pieces for a product, or null: no longer followed. */
export async function setStock(storeId: string, productId: string, qty: number | null): Promise<boolean> {
  try {
    const { data, error } = await supabase().rpc('set_product_stock', { p_store: storeId, p_product: productId, p_qty: qty });
    return !error && !!(data as { ok?: boolean } | null)?.ok;
  } catch { return false; }
}
