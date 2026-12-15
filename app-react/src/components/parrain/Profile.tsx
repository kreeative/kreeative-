'use client';

import { useEffect, useRef, useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Frame } from './Frame';
import { currentUser } from '@/lib/auth';
import { UPLOAD_ERROR, uploadPhoto } from '@/lib/media';
import { Quiz } from './Quiz';
import { PayoutPicker, payToEmpty, payToError, type PayTo } from './PayoutPicker';
import { REFERRAL_LINK, referralLink, saveAmbassador, setMyCode, type AmbassadorProfile } from '@/lib/referral';
import styles from './profile.module.css';

/* The ambassador's profile: his photo, his name, where his money goes (PayPal or his mobile money) and his link.
   WelcomeSheet: the first time his space opens, in four short steps (photo, name and link · the quiz · his money · share).
   AccountView: « Mon compte », the page behind the round icon at the top right.
   His link works like a username: chosen at the welcome, then changed at most once every 30 days; a former link
   keeps working (the server keeps it). */
const SHARE = '10 % offerts sur ton modèle Jehre avec mon lien :';
/** Where his money goes, as the picker shows it (PayPal first when he never chose). */
const payToOf = (p: AmbassadorProfile): PayTo => ({ payWith: p.payWith || 'paypal', paypal: p.paypal, momoMethod: p.momoMethod, momoNumber: p.momoNumber });
const sameTo = (a: PayTo, p: AmbassadorProfile) => a.payWith === (p.payWith || 'paypal') && a.paypal.trim() === p.paypal && a.momoMethod === p.momoMethod && a.momoNumber.trim() === p.momoNumber;
/** What is saved: the choice, and its PayPal or its mobile money. */
const saveOf = (v: PayTo) => ({ payWith: v.payWith, paypal: v.paypal.trim(), momoMethod: v.momoMethod, momoNumber: v.momoNumber.trim() });
const HOST = REFERRAL_LINK.replace('https://', '');
/** « Awa Koné » → « awa-kone »: a link suggested from his name. */
export const slugOf = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 34);
const cleanLink = (v: string) => v.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 34);
const longDate = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

/** The photo, its upload and its error: shared by the welcome and the account page. */
function usePhoto(initial: string) {
  const [photo, setPhoto] = useState(initial);
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const file = useRef<HTMLInputElement>(null);
  async function pick(f: File | undefined) {
    if (!f) return;
    setUploading(true); setPhotoError('');
    const user = await currentUser();
    const r = user ? await uploadPhoto(f, user.id) : { ok: false as const, error: 'upload' as const };
    setUploading(false);
    if (r.ok) setPhoto(r.url); else setPhotoError(UPLOAD_ERROR[r.error]);
  }
  const block = (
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
  return { photo, uploading, photoError, block };
}

/* ------------------------------------------------------------------ the welcome, in four steps */
export function WelcomeSheet({ profile, quizDone, page, onClose, onSaved }: { profile: AmbassadorProfile; /** already answered: step 2 is passed */ quizDone?: boolean; /** a page of its own, not a sheet */ page?: boolean; onClose: () => void; onSaved: (p: AmbassadorProfile) => void }) {
  const [step, setStep] = useState(1);
  const [name, setName] = useState(profile.name);
  // his link follows his name until he writes it himself
  const [code, setCode] = useState(slugOf(profile.name) || profile.code);
  const [codeTouched, setCodeTouched] = useState(false);
  const [to, setTo] = useState<PayTo>(() => payToOf(profile));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const cur = useRef<AmbassadorProfile>(profile);
  const ph = usePhoto(profile.photo);
  // as a page, each new step starts at its top
  useEffect(() => { if (page && step > 1) window.scrollTo({ top: 0 }); }, [page, step]);

  async function next1() {
    if (!name.trim()) { setError('Ton nom.'); return; }
    if (code.length < 3) { setError('Ton lien : 3 lettres ou chiffres au moins.'); return; }
    setBusy(true); setError('');
    let next = { ...cur.current };
    if (code !== next.code) {
      const c = await setMyCode(code);
      if (!c.ok) { setBusy(false); setError(c.message); return; }
      next = { ...next, code: c.code };
    }
    const r = await saveAmbassador({ name: name.trim(), photo: ph.photo });
    setBusy(false);
    if (!r.ok) { setError(r.message); return; }
    cur.current = { ...next, name: name.trim(), photo: ph.photo };
    setStep(quizDone ? 3 : 2);
  }
  async function next2(skip?: boolean) {
    if (!skip && !payToEmpty(to)) {
      const bad = payToError(to);
      if (bad) { setError(bad); return; }
      const v = saveOf(to);
      setBusy(true); const r = await saveAmbassador(v); setBusy(false);
      if (!r.ok) { setError(r.message); return; }
      cur.current = { ...cur.current, ...v };
    }
    setError(''); setStep(4);
  }
  async function finish() {
    setBusy(true); const r = await saveAmbassador({ welcomed: true }); setBusy(false);
    if (!r.ok) { setError(r.message); return; }
    onSaved({ ...cur.current, welcomed: true });
  }
  const link = referralLink(cur.current.code);
  const message = `${SHARE} ${link}`;
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); window.setTimeout(() => setCopied(false), 1800); } catch { /* the link stays on screen */ }
  }
  return (
    <Frame page={page} title={step === 1 ? 'Bienvenue' : step === 2 ? 'Fais-toi connaître' : step === 3 ? 'Ton argent' : 'Ton lien est prêt'} sub={`Étape ${step} sur 4`} onClose={() => void (step === 4 ? finish() : onClose())}>
      <div className={styles.form} key={step}>
        <div className={styles.dots} aria-hidden="true">{[1, 2, 3, 4].map((n) => <i key={n} data-on={n <= step || undefined} />)}</div>
        {step === 1 ? (
          <>
            <p className={styles.lead}>Gagne <b>10 à 20 %</b> sur chaque modèle et <b>15 à 25 %</b> sur chaque site sur mesure vendu avec ton lien.</p>
            {ph.block}
            <Field label="Ton nom" value={name} maxLength={40} autoComplete="name"
              onChange={(e) => { setName(e.target.value); if (!codeTouched) setCode(slugOf(e.target.value)); setError(''); }} />
            <Field label="Ton lien de parrainage" value={code} maxLength={34} autoCapitalize="none" spellCheck={false}
              hint={<>{HOST}<b>{code || '…'}</b> · modifiable une fois tous les 30 jours.</>}
              onChange={(e) => { setCode(cleanLink(e.target.value)); setCodeTouched(true); setError(''); }} />
            {error || ph.photoError ? <p className={styles.error} role="alert">{error || ph.photoError}</p> : null}
            <Button variant="ink" block busy={busy} disabled={ph.uploading} iconEnd="arrow" onClick={() => void next1()}>Continuer</Button>
          </>
        ) : step === 2 ? (
          <Quiz onDone={() => { setError(''); setStep(3); }} />
        ) : step === 3 ? (
          <>
            <p className={styles.lead}>Où veux-tu recevoir tes gains ? Sur ton <b>PayPal</b> ou ton <b>mobile money</b>.</p>
            <PayoutPicker value={to} onChange={(v) => { setTo(v); setError(''); }} />
            {error ? <p className={styles.error} role="alert">{error}</p> : null}
            <Button variant="ink" block busy={busy} iconEnd="arrow" onClick={() => void next2()}>Continuer</Button>
            <Button variant="quiet" block onClick={() => void next2(true)}>Plus tard</Button>
          </>
        ) : (
          <>
            <p className={styles.lead}>Envoie-le aux commerces autour de toi. Ils ont <b>10 %</b> de réduction.</p>
            <div className={styles.link}><span className={styles.linkText}>{HOST}<b>{cur.current.code}</b></span></div>
            <div className={styles.share}>
              <Button variant="secondary" icon={copied ? 'check' : 'copy'} onClick={() => void copy()}>{copied ? 'Copié' : 'Copier'}</Button>
              <a className={styles.shareBtn} href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener"><Icon name="chat" size={18} />WhatsApp</a>
              <a className={styles.shareBtn} href={`mailto:?subject=${encodeURIComponent('10 % sur Jehre')}&body=${encodeURIComponent(message)}`}><Icon name="mail" size={18} />E-mail</a>
            </div>
            <p className={styles.ready}>{message}</p>
            {error ? <p className={styles.error} role="alert">{error}</p> : null}
            <Button variant="ink" block busy={busy} onClick={() => void finish()}>C’est parti</Button>
          </>
        )}
      </div>
    </Frame>
  );
}

/* ------------------------------------------------------------------ « Mon compte » */
export function AccountView({ profile, storeName, onSaved, onLogout }: {
  profile: AmbassadorProfile; storeName?: string; onSaved: (p: AmbassadorProfile) => void; onLogout: () => void;
}) {
  const [name, setName] = useState(profile.name);
  const [to, setTo] = useState<PayTo>(() => payToOf(profile));
  const [code, setCode] = useState(profile.code);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const ph = usePhoto(profile.photo);
  // « Enregistrer » only when something changed
  const dirty = name.trim() !== profile.name || !sameTo(to, profile) || ph.photo !== profile.photo || code !== profile.code;

  async function submit() {
    if (!name.trim()) { setError('Ton nom.'); return; }
    const bad = payToEmpty(to) ? '' : payToError(to);
    if (bad) { setError(bad); return; }
    setBusy(true); setError('');
    let next = { ...profile };
    if (code !== profile.code) {
      const c = await setMyCode(code);
      if (!c.ok) { setBusy(false); setError(c.message); return; }
      next = { ...next, code: c.code, codeFree: false, nextChange: new Date(Date.now() + 30 * 864e5).toISOString() };
    }
    const r = await saveAmbassador({ name: name.trim(), photo: ph.photo, ...saveOf(to) });
    setBusy(false);
    if (!r.ok) { setError(r.message); return; }
    setDone(true); window.setTimeout(() => setDone(false), 1800);
    onSaved({ ...next, name: name.trim(), photo: ph.photo, ...saveOf(to) });
  }
  return (
    <div className={styles.account}>
      <section className={styles.card} aria-label="Mon profil">
        {ph.block}
        <Field label="Ton nom" value={name} maxLength={40} autoComplete="name" onChange={(e) => { setName(e.target.value); setError(''); }} />
        <div className={styles.payTo}>
          <span className={styles.payToLabel}>Où recevoir ton argent</span>
          <PayoutPicker value={to} onChange={(v) => { setTo(v); setError(''); }} />
        </div>
        <Field label="Ton lien de parrainage" value={code} maxLength={34} autoCapitalize="none" spellCheck={false} disabled={!profile.codeFree}
          hint={profile.codeFree ? <>{HOST}<b>{code || '…'}</b> · modifiable une fois tous les 30 jours.</> : <>Tu pourras le changer le {profile.nextChange ? longDate(profile.nextChange) : 'mois prochain'}.</>}
          onChange={(e) => { setCode(cleanLink(e.target.value)); setError(''); }} />
        {error || ph.photoError ? <p className={styles.error} role="alert">{error || ph.photoError}</p> : null}
        <Button variant="ink" block busy={busy} done={done} disabled={!dirty || ph.uploading} onClick={() => void submit()}>Enregistrer</Button>
      </section>
      <section className={styles.card} aria-label="Mon compte">
        {storeName ? <ButtonLink variant="secondary" block icon="dashboard" href="/admin/">Ma boutique</ButtonLink> : null}
        <Button variant="secondary" block icon="logout" onClick={onLogout}>Se déconnecter</Button>
      </section>
    </div>
  );
}

/** His round picture at the top right: his photo, or the account icon. */
export function Avatar({ photo, className }: { photo: string; className?: string }) {
  return (
    <span className={className} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {photo ? <img src={photo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} /> : <Icon name="user" size={22} />}
    </span>
  );
}
