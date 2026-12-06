'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAdmin } from '@/components/admin/AdminContext';
import { PageHead } from '@/components/admin/AdminShell';
import { Button, ButtonLink } from '@/components/ui/Button';
import { CodeInput } from '@/components/ui/CodeInput';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { PasswordField } from '@/components/ui/PasswordField';
import { useCropper } from '@/components/ui/useCropper';
import { clip, signOut, writeAccount } from '@/lib/account';
import { PASSWORD_RULE, maskEmail, normPhone, sendCode, setPassword, validPassword, verifyCode } from '@/lib/auth';
import { setTwoFactor, signOutEverywhere, twoFactorOn } from '@/lib/security';
import { storeName } from '@/lib/stores';
import { supabase } from '@/lib/supabase';
import admin from '../admin.module.css';
import styles from './compte.module.css';

const TEAM = 'bonjour@jehre.com';
const day = (v?: string) => { const d = v ? new Date(v) : null; return d && !isNaN(+d) ? d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—'; };

/** « Mon compte »: her own settings, as on Shopify (her photo, her name, her password, the double check, her
 *  devices, what Jehre keeps). Her stores' settings are in « Paramètres ». */
export default function MyAccountPage() {
  const { account, stores, avatar, setAvatar, reload } = useAdmin();
  const email = account.email ?? '';

  /* ——— photo ——— */
  const file = useRef<HTMLInputElement>(null);
  const [picBusy, setPicBusy] = useState(false);
  const [picError, setPicError] = useState('');
  async function savePic(url: string) {
    setPicBusy(true); setPicError('');
    const { error } = await supabase().auth.updateUser({ data: { avatar_url: url || null } });
    setPicBusy(false);
    if (error) { setPicError('La photo n’a pas pu être enregistrée. Réessayez.'); return; }
    setAvatar(url);
  }
  const crop = useCropper(account.userId, 'photo', (url) => void savePic(url));

  /* ——— name, phone ——— */
  const [first, setFirst] = useState(account.firstName);
  const [phone, setPhone] = useState(account.phone);
  const [infoBusy, setInfoBusy] = useState(false);
  const [infoMsg, setInfoMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [infoErr, setInfoErr] = useState<Record<string, string>>({});
  async function saveInfo(e: FormEvent) {
    e.preventDefault();
    const name = clip(first, 40);
    const tel = phone.trim() ? normPhone(phone) : '';
    const errs: Record<string, string> = {};
    if (!name) errs.first = 'Indiquez votre prénom.';
    if (phone.trim() && !tel) errs.phone = 'Ce numéro ne semble pas complet (avec l’indicatif, par exemple +225 07 07 12 34 56).';
    setInfoErr(errs); setInfoMsg(null);
    if (Object.keys(errs).length) return;
    setInfoBusy(true);
    const { error } = await supabase().from('profiles').update({ first_name: name, phone: tel || null }).eq('id', account.userId);
    setInfoBusy(false);
    if (error) { setInfoMsg({ tone: 'error', text: 'Vos informations n’ont pas pu être enregistrées. Réessayez.' }); return; }
    writeAccount({ ...account, firstName: name, phone: tel });
    setInfoMsg({ tone: 'ok', text: 'Enregistré.' });
    void reload();
  }

  /* ——— password ——— */
  const [pass, setPass] = useState('');
  const [passBusy, setPassBusy] = useState(false);
  const [passErr, setPassErr] = useState('');
  const [passMsg, setPassMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  async function savePass(e: FormEvent) {
    e.preventDefault();
    setPassMsg(null);
    if (!validPassword(pass)) { setPassErr(pass ? PASSWORD_RULE : 'Choisissez un mot de passe.'); return; }
    setPassErr(''); setPassBusy(true);
    const r = await setPassword(pass);
    setPassBusy(false);
    if (!r.ok) { setPassMsg({ tone: 'error', text: r.text }); return; }
    setPass(''); setPassMsg({ tone: 'ok', text: 'Mot de passe enregistré.' });
  }

  /* ——— double check: switched on or off with a code received by e-mail ——— */
  const [two, setTwo] = useState<boolean | null | undefined>(undefined);      // undefined: loading · null: not available
  const [asking, setAsking] = useState<null | boolean>(null);                  // the change being confirmed (on / off)
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [codeKey, setCodeKey] = useState(0);
  const [twoBusy, setTwoBusy] = useState(false);
  const [twoErr, setTwoErr] = useState('');
  const [twoMsg, setTwoMsg] = useState('');
  useEffect(() => { let on = true; void twoFactorOn().then((v) => { if (on) setTwo(v); }); return () => { on = false; }; }, []);
  function startTwo() {
    if (two === null || two === undefined) return;
    setAsking(!two); setSent(false); setCode(''); setTwoErr(''); setTwoMsg('');
  }
  async function sendTwo() {
    setTwoBusy(true); setTwoErr('');
    const r = await sendCode({ email, create: false });
    setTwoBusy(false);
    if (!r.ok) { setTwoErr(r.text); return; }
    setSent(true); setCode(''); setCodeKey((k) => k + 1);
  }
  async function confirmTwo(v = code) {
    if (asking === null || twoBusy) return;
    if (v.length < 6) { setTwoErr('Entrez les 6 chiffres du code.'); return; }
    setTwoBusy(true); setTwoErr('');
    const r = await verifyCode(email, v);
    if (!r.ok) { setTwoBusy(false); setTwoErr(r.text); setCode(''); setCodeKey((k) => k + 1); return; }
    const s = await setTwoFactor(asking);
    setTwoBusy(false);
    if (!s.ok) { setTwoErr(s.text); return; }
    setTwo(asking); setTwoMsg(asking ? 'Double vérification activée.' : 'Double vérification désactivée.');
    setAsking(null); setSent(false); setCode('');
  }

  /* ——— devices ——— */
  const [outBusy, setOutBusy] = useState<'' | 'here' | 'all'>('');
  const [allAsk, setAllAsk] = useState(false);
  async function logout() { setOutBusy('here'); await signOut(); window.location.assign('/compte/#connexion'); }
  async function logoutAll() { setOutBusy('all'); await signOutEverywhere(); window.location.assign('/compte/#connexion'); }

  const initial = (account.firstName || email || 'J').slice(0, 1).toUpperCase();
  const owned = stores;

  return (
    <>
      <PageHead title="Mon compte" sub={email} />
      <div className={styles.grid}>
        <section className={admin.card} aria-labelledby="mc-profil">
          <div className={admin.cardHead}><h2 id="mc-profil">Profil</h2></div>
          <div className={styles.photoRow}>
            <span className={styles.avatar} aria-hidden="true">{avatar ? <img src={avatar} alt="" /> : initial}</span>
            <div className={styles.photoActs}>
              <Button variant="secondary" icon="image" busy={picBusy} onClick={() => file.current?.click()}>{avatar ? 'Changer la photo' : 'Ajouter une photo'}</Button>
              {avatar ? <Button variant="quiet" icon="trash" disabled={picBusy} onClick={() => void savePic('')}>Retirer</Button> : null}
              <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="Photo de profil"
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) crop.openFile(f); }} />
            </div>
          </div>
          {picError || crop.error ? <Notice tone="error">{picError || crop.error}</Notice> : null}
          <form className={styles.form} onSubmit={saveInfo} noValidate>
            <div className={admin.fields}>
              <Field label="Prénom" autoComplete="given-name" maxLength={40} value={first} onChange={(e) => { setFirst(e.target.value); setInfoMsg(null); }} error={infoErr.first} />
              <Field label="Téléphone" optional type="tel" inputMode="tel" autoComplete="tel" placeholder="+225 07 07 12 34 56" value={phone} onChange={(e) => { setPhone(e.target.value); setInfoMsg(null); }} error={infoErr.phone} />
            </div>
            <Field label="Adresse e-mail" type="email" value={email} readOnly disabled hint={<>Pour la changer, <a href={`mailto:${TEAM}?subject=${encodeURIComponent('Changer mon adresse e-mail')}`}>écrivez à l’équipe</a>.</>} />
            {infoMsg ? <Notice tone={infoMsg.tone}>{infoMsg.text}</Notice> : null}
            <div><Button type="submit" busy={infoBusy}>Enregistrer</Button></div>
          </form>
        </section>

        <section className={admin.card} aria-labelledby="mc-pass">
          <div className={admin.cardHead}><h2 id="mc-pass">Mot de passe</h2></div>
          <form className={styles.form} onSubmit={savePass} noValidate>
            <PasswordField label="Nouveau mot de passe" value={pass} onChange={(v) => { setPass(v); setPassErr(''); setPassMsg(null); }} error={passErr} />
            {passMsg ? <Notice tone={passMsg.tone}>{passMsg.text}</Notice> : null}
            <div><Button type="submit" variant="secondary" icon="lock" busy={passBusy}>Changer le mot de passe</Button></div>
          </form>
        </section>

        <section className={admin.card} aria-labelledby="mc-two">
          <div className={admin.cardHead}>
            <h2 id="mc-two">Double vérification</h2>
            <button type="button" role="switch" aria-checked={two === true} aria-labelledby="mc-two" className={admin.switch}
              disabled={two === null || two === undefined || asking !== null} onClick={startTwo} />
          </div>
          <p className={styles.text}>Après votre mot de passe, un code reçu par e-mail est aussi demandé.</p>
          {two === null ? <p className={styles.text}><b>Bientôt disponible.</b></p> : null}
          {twoMsg ? <Notice tone="ok">{twoMsg}</Notice> : null}
          {asking !== null ? (
            <div className={styles.confirm} aria-label="Code reçu par e-mail">
              <p className={styles.text}><b>{asking ? 'Activer' : 'Désactiver'} : confirmez avec le code reçu par e-mail.</b>{sent ? <> Envoyé à {maskEmail(email)}.</> : null}</p>
              {sent ? <CodeInput label="Code reçu par e-mail" value={code} onChange={(v) => { setCode(v); setTwoErr(''); }} onComplete={(v) => void confirmTwo(v)} invalid={!!twoErr} disabled={twoBusy} focusKey={codeKey} /> : null}
              {twoErr ? <Notice tone="error">{twoErr}</Notice> : null}
              <div className={styles.acts}>
                {sent ? <Button busy={twoBusy} onClick={() => void confirmTwo()}>Valider</Button> : <Button icon="mail" busy={twoBusy} onClick={() => void sendTwo()}>Recevoir le code</Button>}
                {sent ? <Button variant="quiet" disabled={twoBusy} onClick={() => void sendTwo()}>Renvoyer le code</Button> : null}
                <Button variant="quiet" disabled={twoBusy} onClick={() => { setAsking(null); setTwoErr(''); }}>Annuler</Button>
              </div>
            </div>
          ) : null}
        </section>

        <section className={admin.card} aria-labelledby="mc-devices">
          <div className={admin.cardHead}><h2 id="mc-devices">Appareils</h2></div>
          <p className={styles.text}>Vous êtes connectée sur cet appareil.</p>
          {allAsk ? (
            <Notice tone="warn" title="Se déconnecter partout ?" action={<div className={styles.acts}><Button variant="secondary" busy={outBusy === 'all'} onClick={() => void logoutAll()}>Oui, partout</Button><Button variant="quiet" onClick={() => setAllAsk(false)}>Annuler</Button></div>}>
              Téléphone, ordinateur : il faudra vous reconnecter sur chacun.
            </Notice>
          ) : null}
          <div className={styles.acts}>
            <Button variant="secondary" icon="logout" busy={outBusy === 'here'} disabled={!!outBusy} onClick={() => void logout()}>Se déconnecter</Button>
            {allAsk ? null : <Button variant="quiet" icon="logout" disabled={!!outBusy} onClick={() => setAllAsk(true)}>Se déconnecter de tous les appareils</Button>}
          </div>
        </section>

        <section className={admin.card} aria-labelledby="mc-data">
          <div className={admin.cardHead}><h2 id="mc-data">Mes données</h2></div>
          <p className={styles.text}>Ce que Jehre garde sur vous :</p>
          <dl className={styles.data}>
            <div><dt>Prénom</dt><dd>{account.firstName || '—'}</dd></div>
            <div><dt>E-mail</dt><dd>{email || '—'}</dd></div>
            <div><dt>Téléphone</dt><dd>{account.phone || '—'}</dd></div>
            <div><dt>Boutiques</dt><dd>{owned.length ? owned.map((s) => storeName(s)).join(', ') : '—'}</dd></div>
            <div><dt>Inscription</dt><dd>{day(account.createdAt)}</dd></div>
          </dl>
          <p className={styles.text}>Vos commandes, clients et produits se téléchargent dans <a href="/admin/parametres/">Paramètres</a>. Pour supprimer votre compte :</p>
          <div><ButtonLink variant="secondary" icon="mail" href={`mailto:${TEAM}?subject=${encodeURIComponent('Supprimer mon compte')}`}>Écrire à l’équipe</ButtonLink></div>
        </section>
      </div>
      {crop.node}
    </>
  );
}
