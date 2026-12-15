'use client';

import { PageHead } from '@/components/admin/AdminShell';
import { Ambassador } from '@/components/parrain/Ambassador';

/* Le parrainage dans le tableau de bord d'une vendeuse : le même espace que /parrain/ (../../../components/parrain/),
   tout sur une page. Un ambassadeur sans boutique a son propre espace, à /parrain/. */
const SUB = 'Jusqu’à 25 % pour toi en argent, 10 % de réduction pour ton filleul.';

export default function ReferralPage() {
  return (
    <>
      <PageHead title="Parrainage" sub={SUB} />
      <Ambassador view="all" />
    </>
  );
}
