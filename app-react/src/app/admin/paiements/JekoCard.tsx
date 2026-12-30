'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { JEKO_LABEL, jekoLink, jekoRefresh, jekoStatus, jekoUnlink, type JekoState, type JekoStatus } from '@/lib/jeko';
import styles from '../admin.module.css';
import pay from './paiements.module.css';

/** Jèko: her customers pay Wave, Orange Money, MTN, Moov or Djamo on Jèko's page, the money goes to HER Jèko account,
 *  and the order is paid on its own (no capture to check). Shown only once Jehre's own Jèko keys are set. */
export function JekoCard({ storeId, owner }: { storeId: string; owner: boolean }) {
  const [s, setS] = useState<JekoStatus | null>(null);
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState<'' | 'link' | 'refresh' | 'unlink'>('');
  const [err, setErr] = useState('');
  const [invite, setInvite] = useState('');
  const load = useCallback(() => { void jekoStatus(storeId).then((r) => { setS(r); if (r.phone) setPhone((p) => p || r.phone!); }); }, [storeId]);
  useEffect(load, [load]);
  // waiting for her « oui » in the Jèko app: asked again every few seconds while the page is open
  const state: JekoState = !s ? 'loading' : !s.ok || !s.configured ? 'soon' : s.state ?? 'off';
  useEffect(() => {
    if (state !== 'demande' && state !== 'pending') return;
    const t = window.setInterval(() => { void jekoRefresh(storeId).then((r) => { if (r.ok && r.state && r.state !== state) load(); }); }, 6000);
    return () => window.clearInterval(t);
  }, [state, storeId, load]);
  if (state === 'soon' || state === 'loading') return null;

  async function link() {
    setBusy('link'); setErr('');
    const r = await jekoLink(storeId, phone);
    setBusy('');
    if (!r.ok) { setErr(r.message ?? 'Le lien n’a pas pu partir.'); return; }
    if (r.redirectUrl) { setInvite(r.redirectUrl); window.open(r.redirectUrl, '_blank', 'noopener'); }
    load();
  }
  async function unlink() {
    if (!window.confirm('Retirer votre compte Jèko de cette boutique ? Vos clientes paieront de nouveau à votre numéro.')) return;
    setBusy('unlink'); await jekoUnlink(storeId); setBusy(''); setInvite(''); load();
  }

  return (
    <section className={`${styles.card} ${pay.stripe}`} aria-label="Jèko">
      <div className={styles.cardHead}>
        <h2>Mobile money automatique (Jèko)</h2>
        <span className={pay.state} data-state={state === 'on' ? 'on' : state === 'demande' || state === 'pending' ? 'pending' : 'off'}>{state === 'on' ? <Icon name="check" size={14} /> : null}{JEKO_LABEL[state]}</span>
      </div>
      <p className={pay.note}>Wave, Orange Money, MTN, Moov : la cliente paie en un geste, la commande est payée toute seule. L’argent va sur votre compte Jèko.</p>
      {state === 'on' ? (
        <>
          <p className={pay.note}><b>{s?.name || 'Votre compte Jèko'}</b> · {s?.phone}</p>
          {owner ? <Button variant="quiet" icon="close" busy={busy === 'unlink'} onClick={() => void unlink()}>Retirer Jèko</Button> : null}
        </>
      ) : state === 'demande' || state === 'pending' ? (
        <>
          <p className={pay.note}>Acceptez la demande de Jehre dans votre app Jèko. Cette page se met à jour toute seule.</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {invite ? <ButtonLink variant="secondary" icon="link" href={invite} target="_blank" rel="noopener">Ouvrir Jèko</ButtonLink> : null}
            {owner ? <Button variant="quiet" busy={busy === 'link'} onClick={() => void link()}>Renvoyer la demande</Button> : null}
          </div>
        </>
      ) : owner ? (
        <>
          {state === 'refuse' || state === 'expire' ? <Notice tone="info">{state === 'refuse' ? 'La demande a été refusée dans Jèko.' : 'La demande a expiré.'} Vous pouvez la renvoyer.</Notice> : null}
          <Field label="Numéro de votre compte Jèko" type="tel" inputMode="tel" placeholder="+225 07 07 12 34 56" value={phone} onChange={(e) => { setPhone(e.target.value); setErr(''); }} error={err || undefined} />
          <Button variant="ink" icon="link" busy={busy === 'link'} onClick={() => void link()}>Relier mon compte Jèko</Button>
        </>
      ) : <p className={pay.note}>La propriétaire de la boutique relie son compte Jèko.</p>}
    </section>
  );
}
