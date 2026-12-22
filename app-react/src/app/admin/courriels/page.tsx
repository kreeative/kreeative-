'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAdmin } from '@/components/admin/AdminContext';
import { PageHead } from '@/components/admin/AdminShell';
import { MailTab } from '@/components/mail/Mail';
import { TISHE_MAIL } from '@/components/mail/spaces';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Toast } from '@/components/ui/Toast';
import { sitesEditor } from '@/lib/tishe';

/** « Courriels » of The Ivory Sukundu: the mail of @theivorysukundu.com only, read and answered here. For the founder
 *  (the server checks it on every call); anyone else, or another store in view, goes back to « Accueil ». */
export default function StoreMailPage() {
  const { account, tishe } = useAdmin();
  const router = useRouter();
  const [mine, setMine] = useState<boolean | null>(null);
  const [toast, setToast] = useState('');
  useEffect(() => { let on = true; void sitesEditor(account.userId).then((x) => { if (on) setMine(x); }); return () => { on = false; }; }, [account.userId]);
  const out = !tishe.on || mine === false;
  useEffect(() => { if (out) router.replace('/admin/'); }, [out, router]);
  return (
    <>
      <PageHead title="Courriels" sub="Les courriels de theivorysukundu.com, et rien d’autre." />
      {out || mine === null ? <CloudLoader /> : <MailTab space={TISHE_MAIL} onToast={setToast} />}
      {toast ? <Toast onDone={() => setToast('')}>{toast}</Toast> : null}
    </>
  );
}
