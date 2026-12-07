'use client';

import { PageHead } from '@/components/admin/AdminShell';
import { Button } from '@/components/ui/Button';
import { signOut } from '@/lib/account';
import { useDesignerSpace } from '../DesignerContext';
import { Profile } from '../Profile';
import styles from '../espace.module.css';

/** jehre.com/designers/espace/profil/ — her public name, country, portfolio; and leaving. */
export default function MyProfile() {
  const { userId, email, designer, reload } = useDesignerSpace();
  return (
    <div className={styles.narrow}>
      <PageHead title="Mon profil" sub={email} />
      <Profile userId={userId} designer={designer} onDone={reload} />
      <div className={styles.acts}><Button variant="quiet" icon="logout" onClick={() => void signOut().then(() => window.location.assign('/designers/'))}>Se déconnecter</Button></div>
    </div>
  );
}
