import type { Metadata } from 'next';
import { permanentRedirect, redirect } from 'next/navigation';
import { StoreCode, StoreState } from '@/components/store/StoreState';
import { fetchPreview, fetchRow, ownOrigin, siteOf } from '@/lib/storeServer';

/* jehre.com/b/<boutique>/ (and /produits/<id>, /pages/<page>): her store lives at her own address
   (<boutique>.store.jehre.com, or her domain): the model she bought, or the site made for her. This page sends there,
   at the same place (308, as the current site does). The cart and the payment stay here (/panier/, /paiement/).
   A store with no site to show (the old simple store, whose engine is not migrated): « Boutique en préparation ». */

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string; reste?: string[] }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || '';

export async function generateMetadata(): Promise<Metadata> {
  return { title: { absolute: 'Boutique en ligne · Jehre' }, robots: { index: false } };
}

export default async function StoreAddress({ params, searchParams }: Props) {
  const { slug: raw, reste = [] } = await params;
  const q = await searchParams;
  const slug = String(raw || '').toLowerCase();
  const apercu = one(q.apercu);
  const got = apercu ? await fetchPreview(slug, apercu) : await fetchRow({ slug });

  if (!got.ok && got.code === 'network') {
    return (
      <StoreState sad title="Connexion impossible" role="alert" action={{ href: '/b/' + encodeURIComponent(slug) + '/', label: 'Réessayer' }}>
        Nous n’avons pas pu charger la boutique. Vérifiez votre connexion internet, puis réessayez.
      </StoreState>
    );
  }
  if (!got.ok) {
    return (
      <StoreState sad title="Boutique introuvable" action={{ href: 'https://jehre.com/', label: 'Créer ma boutique avec Jehre' }}>
        Aucune boutique en ligne à l’adresse <StoreCode>{slug + '.store.jehre.com'}</StoreCode>. Vérifiez l’adresse, ou demandez le bon lien à la boutique : elle n’est peut-être pas encore publiée.
      </StoreState>
    );
  }

  const site = await siteOf(got.row.slug);
  if (site) {
    const rest = reste.map((p) => decodeURIComponent(p)).join('/');
    const path = /^[a-z0-9/-]*$/i.test(rest) ? rest : '';
    const target = ownOrigin(got.row) + '/' + (path ? path + '/' : '');
    // the private preview goes on with its token (her address shows it, never indexed); else the same 308 as today
    if (got.row.preview) redirect(target + '?apercu=' + encodeURIComponent(apercu));
    permanentRedirect(target);
  }

  return (
    <StoreState title="Boutique en préparation" action={{ href: 'https://jehre.com/', label: 'Créer ma boutique avec Jehre' }}>
      Cette boutique arrive bientôt. Revenez dans quelques jours.
    </StoreState>
  );
}
