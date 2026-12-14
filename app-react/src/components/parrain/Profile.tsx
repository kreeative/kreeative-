'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import { currentUser } from '@/lib/auth';
import { UPLOAD_ERROR, uploadPhoto } from '@/lib/media';
import { REFERRAL_LINK, referralLink, saveAmbassador, setMyCode, type AmbassadorProfile } from '@/lib/referral';
import styles from './profile.module.css';

/* The ambassador's profile: his photo, his name, where his money goes (PayPal) and his link.
   « welcome »: the first time his space opens, in three short steps, then never again.
   « edit »: « Mon profil » in the account menu, everything on one sheet. */
const SHARE = '10 % offerts sur ton modèle Jehre avec mon lien :';
const PAYPAL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function ProfileSheet({ mode, profile, onClose, onSaved }: {
  mode: 'welcome' | 'edit'; profile: AmbassadorProfile; onClose: () => void; onSaved: (p: AmbassadorProfile) => void;
}) {
  const [step, setStep] = useState(1);
  const [name, setName] = useState(profile.name);
  const [photo, setPhoto] = useState(profile.photo);
  const [paypal, setPaypal] = useState(profile.paypal);
  const [code, setCode] = useState(profile.code);
  const [editCode, setEditCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  // what is saved so far (the welcome saves step by step)
  const cur = useRef<AmbassadorProfile>(profile);
  const link = referralLink(profile.code);

  async function pick(f: File | undefined) {
    if (!f) return;
    setUploading(true); setError('');
    const user = await currentUser();
    const r = user ? await uploadPhoto(f, user.id) : { ok: false as const, error: 'upload' as const };
    setUploading(false);
    if (r.ok) setPhoto(r.url); else setError(UPLOAD_ERROR[r.error]);
  }
  /** Saves the steps given; false (and the error shown) when the server says no. */
  async function save(p: { name?: string; photo?: string; paypal?: string; welcomed?: boolean }, newCode?: string): Promise<AmbassadorProfile | null> {
    setBusy(true); setError('');
    let next = { ...cur.current };
    if (newCode !== undefined && newCode !== next.code) {
      const c = await setMyCode(newCode);
      if (!c.ok) { setBusy(false); setError(c.message); return null; }
      next = { ...next, code: c.code };
    }
    const r = await saveAmbassador(p);
    setBusy(false);
    if (!r.ok) { setError(r.message); return null; }
    next = { ...next, name: p.name ?? next.name, photo: p.photo ?? next.photo, paypal: p.paypal ?? next.paypal, welcomed: next.welcomed || !!p.welcomed };
    cur.current = next;
    return next;
  }
  const nameOk = () => { if (!name.trim()) { setError('Ton nom.'); return false; } return true; };
  const paypalOk = () => { if (paypal.trim() && !PAYPAL.test(paypal.trim())) { setError('Cette adresse PayPal n’est pas valide.'); return false; } return true; };

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1800); } catch { /* the link stays on screen */ }
  }

  const photoBlock = (
    <div className={styles.photoRow}>
      <button type="button" className={styles.photo} onClick={() => file.current?.click()} aria-label={photo ? 'Changer ma photo' : 'Ajouter ma photo'} disabled={uploading}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {photo ? <img src={photo} alt="" /> : <Icon name="user" size={30} />}
        <span className={styles.photoBadge} aria-hidden="true"><Icon name={uploading ? 'refresh' : 'image'} size={14} /></span>
      </button>
      <span className={styles.photoText}>{uploading ? 'Envoi de la photo…' : photo ? 'Touche la photo pour la changer.' : 'Ajoute ta photo.'}</span>
      <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
  const codeBlock = editCode ? (
    <Field label="Ton lien" value={code} maxLength={34} autoCapitalize="none" spellCheck={false}
      hint={<>jehre.com/compte/?parrain=<b>{code || '…'}</b></>}
      onChange={(e) => { setCode(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '')); setError(''); }} />
  ) : (
    <div className={styles.link}>
      <span className={styles.linkText}>{REFERRAL_LINK.replace('https://', '')}<b>{profile.code}</b></span>
      {profile.codeFree ? <button type="button" className={styles.linkEdit} onClick={() => setEditCode(true)}><Icon name="edit" size={16} />Modifier</button> : null}
    </div>
  );

  /* ---------- « Mon profil » */
  if (mode === 'edit') {
    async function submit() {
      if (!nameOk() || !paypalOk()) return;
      const next = await save({ name: name.trim(), photo, paypal: paypal.trim() }, editCode ? code : undefined);
      if (next) onSaved(next);
    }
    return (
      <Sheet title="Mon profil" sub="Ta photo, ton nom, ton PayPal et ton lien." onClose={onClose}>
        <div className={styles.form}>
          {photoBlock}
          <Field label="Ton nom" value={name} maxLength={40} autoComplete="name" onChange={(e) => { setName(e.target.value); setError(''); }} />
          <Field label="Ton e-mail PayPal" type="email" inputMode="email" autoComplete="email" placeholder="toi@exemple.com" maxLength={120}
            hint="C’est là que ton argent arrive." value={paypal} onChange={(e) => { setPaypal(e.target.value); setError(''); }} />
          {codeBlock}
          {error ? <p className={styles.error} role="alert">{error}</p> : null}
          <Button variant="ink" block busy={busy} disabled={uploading} onClick={() => void submit()}>Enregistrer</Button>
        </div>
      </Sheet>
    );
  }

  /* ---------- the welcome, in three steps */
  async function next1() {
    if (!nameOk()) return;
    if (await save({ name: name.trim(), photo })) setStep(2);
  }
  async function next2(skip?: boolean) {
    if (!skip && !paypalOk()) return;
    if (skip || await save({ paypal: paypal.trim() })) { setError(''); setStep(3); }
  }
  async function finish() {
    const done = await save({ welcomed: true }, editCode ? code : undefined);
    if (done) onSaved(done);
  }
  const shown = editCode ? referralLink(code || profile.code) : link;
  const message = `${SHARE} ${shown}`;
  return (
    <Sheet title={step === 1 ? 'Bienvenue' : step === 2 ? 'Ton argent' : 'Ton lien est prêt'} sub={`Étape ${step} sur 3`} onClose={() => void (step === 3 ? finish() : onClose())}>
      <div className={styles.form} key={step}>
        <div className={styles.dots} aria-hidden="true">{[1, 2, 3].map((n) => <i key={n} data-on={n <= step || undefined} />)}</div>
        {step === 1 ? (
          <>
            <p className={styles.lead}>Gagne <b>10 %</b> sur chaque modèle et <b>15 %</b> sur chaque site sur mesure vendu avec ton lien.</p>
            {photoBlock}
            <Field label="Ton nom" value={name} maxLength={40} autoComplete="name" onChange={(e) => { setName(e.target.value); setError(''); }} />
            {error ? <p className={styles.error} role="alert">{error}</p> : null}
            <Button variant="ink" block busy={busy} disabled={uploading} iconEnd="arrow" onClick={() => void next1()}>Continuer</Button>
          </>
        ) : step === 2 ? (
          <>
            <p className={styles.lead}>Tes gains sont envoyés sur ton <b>PayPal</b>.</p>
            <Field label="Ton e-mail PayPal" type="email" inputMode="email" autoComplete="email" placeholder="toi@exemple.com" maxLength={120}
              value={paypal} onChange={(e) => { setPaypal(e.target.value); setError(''); }} />
            {error ? <p className={styles.error} role="alert">{error}</p> : null}
            <Button variant="ink" block busy={busy} iconEnd="arrow" onClick={() => void next2()}>Continuer</Button>
            <Button variant="quiet" block onClick={() => void next2(true)}>Plus tard</Button>
          </>
        ) : (
          <>
            <p className={styles.lead}>Envoie-le aux commerces autour de toi. Ils ont <b>10 %</b> de réduction.</p>
            {codeBlock}
            <div className={styles.share}>
              <Button variant="secondary" icon={copied ? 'check' : 'copy'} onClick={() => void copy(shown)}>{copied ? 'Copié' : 'Copier'}</Button>
              <a className={styles.shareBtn} href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener"><Icon name="chat" size={18} />WhatsApp</a>
              <a className={styles.shareBtn} href={`mailto:?subject=${encodeURIComponent('10 % sur Jehre')}&body=${encodeURIComponent(message)}`}><Icon name="mail" size={18} />E-mail</a>
            </div>
            <p className={styles.ready}>{message}</p>
            {error ? <p className={styles.error} role="alert">{error}</p> : null}
            <Button variant="ink" block busy={busy} onClick={() => void finish()}>C’est parti</Button>
          </>
        )}
      </div>
    </Sheet>
  );
}

/** His round picture: the photo, or his initial. */
export function Avatar({ name, photo, className }: { name: string; photo: string; className?: string }) {
  return (
    <span className={className} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {photo ? <img src={photo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} /> : (name || 'J').slice(0, 1).toUpperCase()}
    </span>
  );
}
