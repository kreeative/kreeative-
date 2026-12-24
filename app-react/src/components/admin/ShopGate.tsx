'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useAdmin } from '@/components/admin/AdminContext';
import { PageHead } from '@/components/admin/AdminShell';
import { Empty } from '@/components/admin/Empty';
import { ButtonLink } from '@/components/ui/Button';
import type { IconName } from '@/components/ui/Icon';
import { hasShopOption, isBooking } from '@/lib/models';
import { isApp } from '@/lib/app';

/** Can her store sell products? Always for a shop; for a booking site (REGARD, VERNIE, MINUIT) only once the option
 *  « vente de produits » is bought for it. null while it is read. */
export function useShopOn(): boolean | null {
  const { store, model, tishe } = useAdmin();
  const booking = !tishe.on && isBooking(store?.slug, model);
  const [ok, setOk] = useState<boolean | null>(booking ? null : true);
  useEffect(() => {
    if (!booking || !store?.id) { setOk(true); return; }
    let on = true;
    setOk(null);
    void hasShopOption(store.id).then((x) => { if (on) setOk(x); });
    return () => { on = false; };
  }, [booking, store?.id]);
  return ok;
}

/** A page for selling products (Collections, Options, Paniers abandonnés): on a booking site without the option, only
 *  a word and the way to the option (on « Produits »), never a page she cannot use. */
export function ShopGate({ title, icon, children }: { title: string; icon: IconName; children: ReactNode }) {
  const ok = useShopOn();
  if (ok === null) return <PageHead title={title} />;
  if (!ok && isApp()) return <><PageHead title={title} /><Empty icon={icon} title="Vente de produits non activée">Cette boutique prend des rendez-vous.</Empty></>;
  if (!ok) return (
    <>
      <PageHead title={title} />
      <Empty icon={icon} title="Avec l’option vente de produits" action={<ButtonLink href="/admin/produits/">Voir l’option</ButtonLink>}>
        Ajoutez l’option pour vendre des produits sur votre site.
      </Empty>
    </>
  );
  return <>{children}</>;
}
