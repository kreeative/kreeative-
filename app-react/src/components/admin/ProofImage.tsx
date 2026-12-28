'use client';

import { useEffect, useState } from 'react';
import styles from './ProofImage.module.css';

/** The capture of a mobile money transfer sent by the buyer: a private file, shown through a link the server signs
 *  for a few minutes once it has checked the order (or the appointment) is hers. A tap opens it in full. */
export function ProofImage({ id, load }: { id: string; load: (id: string) => Promise<string> }) {
  const [url, setUrl] = useState('');
  const [cut, setCut] = useState(false);
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  useEffect(() => {
    let live = true;
    setUrl(''); setCut(false); setState('loading');
    void load(id).then((u) => { if (!live) return; setUrl(u); setState(u ? 'ok' : 'error'); });
    return () => { live = false; };
  }, [id, load]);
  if (state === 'loading') return <p className={styles.note}>Chargement de la capture…</p>;
  if (state === 'error') return <p className={styles.note}>La capture ne s’affiche pas. Réessayez dans un instant.</p>;
  return (<>
    <a className={styles.proof} href={url} target="_blank" rel="noopener" aria-label="Ouvrir la capture en grand">
      {/* eslint-disable-next-line @next/next/no-img-element -- a private file behind a short-lived link */}
      <img src={url} alt="Capture du transfert envoyée par la cliente" onLoad={(e) => { const i = e.currentTarget; setCut(i.naturalHeight * i.clientWidth > (i.clientHeight + 2) * i.naturalWidth); }} />
    </a>
    {cut ? <p className={styles.note}>Touchez la capture pour la voir en entier.</p> : null}
  </>);
}
