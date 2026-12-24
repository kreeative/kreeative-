'use client';

import { isApp } from '@/lib/app';
import { useCallback, useEffect, useState } from 'react';
import { useAdmin } from '@/components/admin/AdminContext';
import { ShopGate } from '@/components/admin/ShopGate';
import { Empty, PageHead } from '@/components/admin/AdminShell';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { money } from '@/lib/format';
import { storeName, storeUrl } from '@/lib/stores';
import { supabase } from '@/lib/supabase';
import styles from '../admin.module.css';

interface Cart { id: string; name: string; phone: string; email: string; cart: { name: string; qty: number }[]; total: number; currency: string; updated_at: string; relaunched_at: string | null }

/** The plans that have « Paniers abandonnés »: Croissance and up (the base refuses the carts to the others). */
const CART_PLANS = ['croissance', 'pro', 'business', 'entreprise'];
const at = (h: number) => new Date(Date.now() - h * 3600000).toISOString();
/** Example carts, for a plan without them: the page as it will be, nothing read from the server. */
const SAMPLE: Cart[] = [
  { id: 's1', name: 'Mariam', phone: '07 08 09 10 11', email: '', cart: [{ name: 'Robe en pagne', qty: 1 }, { name: 'Foulard', qty: 2 }], total: 24000, currency: 'XOF', updated_at: at(2), relaunched_at: null },
  { id: 's2', name: 'Awa', phone: '77 123 45 67', email: '', cart: [{ name: 'Beurre de karité', qty: 3 }], total: 9000, currency: 'XOF', updated_at: at(26), relaunched_at: at(20) },
];

/** « Paniers abandonnés »: buyers who typed their phone at the checkout and did not order (kept by the `orders`
 *  function). She calls them back on WhatsApp with one tap; a cart that becomes an order leaves the list by itself. */
export default function CartsPage() { return <ShopGate title="Paniers abandonnés" icon="bag"><CartsPageBody /></ShopGate>; }
function CartsPageBody() {
  const { store } = useAdmin();
  const [list, setList] = useState<Cart[] | null>(null);
  const sid = store?.id ?? '';
  const open = CART_PLANS.includes(store?.plan ?? '');
  const load = useCallback(async () => {
    if (!sid || !open) return;
    const since = new Date(Date.now() - 30 * 86400000).toISOString(), before = new Date(Date.now() - 30 * 60000).toISOString();
    const { data } = await supabase().from('abandoned_carts').select('id,name,phone,email,cart,total,currency,updated_at,relaunched_at')
      .eq('store_id', sid).is('recovered_at', null).gte('updated_at', since).lte('updated_at', before).order('updated_at', { ascending: false }).limit(200);
    setList((data ?? []) as Cart[]);
  }, [sid, open]);
  useEffect(() => { setList(null); void load(); }, [load]);

  if (!store) return <><PageHead title="Paniers abandonnés" /><Empty icon="bag" title="Pas encore de boutique">Créez votre boutique pour voir les paniers laissés en route.</Empty></>;

  const link = (c: Cart) => {
    const d = c.phone.replace(/\D/g, ''), n = d.length === 10 && d.startsWith('0') ? `225${d}` : d;
    const items = c.cart.map((x) => `${x.qty} × ${x.name}`).join(', ');
    const text = `Bonjour ${c.name || ''}, c’est ${storeName(store)}. Vous aviez choisi ${items} sur notre boutique. Voulez-vous qu’on finalise votre commande ensemble ? ${storeUrl(store)}`;
    return `https://wa.me/${n}?text=${encodeURIComponent(text.replace(/\s+/g, ' ').trim())}`;
  };
  async function relaunched(c: Cart) { await supabase().from('abandoned_carts').update({ relaunched_at: new Date().toISOString() }).eq('id', c.id); await load(); }
  async function done(c: Cart) { await supabase().from('abandoned_carts').update({ recovered_at: new Date().toISOString() }).eq('id', c.id); await load(); }

  if (!open) return (
    <>
      <PageHead title="Paniers abandonnés" sub="Les clientes qui ont donné leur numéro sans finir leur commande. Relancez-les en un geste." />
      <div style={{ marginBottom: 'var(--sp-4)' }}><Notice tone="info" title={isApp() ? 'Pas dans votre formule' : 'À partir de la formule Croissance'} action={isApp() ? undefined : <ButtonLink variant="secondary" href="/admin/abonnement/">Voir les formules</ButtonLink>}>Retrouvez les clientes parties sans payer, et relancez-les.</Notice></div>
      <section className={styles.card} style={{ maxWidth: 1440 }} aria-label="Aperçu des paniers">
        <p className={styles.muted} style={{ margin: '0 0 12px', fontSize: 'var(--fs-xs)', letterSpacing: '.08em', textTransform: 'uppercase' }}>Aperçu · paniers d’exemple</p>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8, opacity: 0.6 }} aria-hidden="true">
          {SAMPLE.map((c) => (
            <li key={c.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 14, boxShadow: '0 0 0 1px var(--line)' }}>
              <span style={{ flex: '1 1 260px', minWidth: 0, display: 'grid', gap: 2 }}>
                <b>{c.name} · {c.phone}</b>
                <small className={styles.muted}>{c.cart.map((x) => `${x.qty} × ${x.name}`).join(', ')} · {money(c.total, c.currency)}</small>
                <small className={styles.muted}>{new Date(c.updated_at).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}{c.relaunched_at ? ' · relancée' : ''}</small>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );

  return (
    <>
      <PageHead title="Paniers abandonnés" sub="Les clientes qui ont donné leur numéro sans finir leur commande. Relancez-les en un geste." />
      <section className={styles.card} style={{ maxWidth: 1440 }} aria-label="Paniers">
        {list === null ? <p className={styles.muted}>Chargement…</p> : null}
        {list && !list.length ? <p className={styles.muted}>Aucun panier abandonné ces 30 derniers jours.</p> : null}
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
          {(list ?? []).map((c) => (
            <li key={c.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 14, boxShadow: '0 0 0 1px var(--line)' }}>
              <span style={{ flex: '1 1 260px', minWidth: 0, display: 'grid', gap: 2 }}>
                <b>{c.name || 'Cliente'} · {c.phone}</b>
                <small className={styles.muted}>{c.cart.map((x) => `${x.qty} × ${x.name}`).join(', ')} · {money(c.total, c.currency)}</small>
                <small className={styles.muted}>{new Date(c.updated_at).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}{c.relaunched_at ? ' · relancée' : ''}</small>
              </span>
              <ButtonLink variant={c.relaunched_at ? 'secondary' : 'primary'} href={link(c)} target="_blank" rel="noopener" onClick={() => void relaunched(c)}>Relancer</ButtonLink>
              <Button variant="secondary" onClick={() => void done(c)}>Traité</Button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
