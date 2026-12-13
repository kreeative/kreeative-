'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { CodeInput } from '@/components/ui/CodeInput';
import { PasswordField } from '@/components/ui/PasswordField';
import { Check, Field } from '@/components/ui/Field';
import { Icon, Logo } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { modelBySlug, type Model } from '@/lib/models';
import { clip, completeLogin, readAccount, rememberSource, saveStoreName, signOut, slugify, type Account } from '@/lib/account';
import { mountDoodles } from '@/lib/doodles';
import { dialFlag, launchOffer, type LaunchOffer } from '@/lib/launch';
import { PASSWORD_RULE, currentUser, emailVerified, hasPassword, markPassword, resetPassword, maskEmail, normEmail, normPhone, sendCode, setPassword, signInPassword, validEmail, validPassword, verifyCode, type AuthFailure } from '@/lib/auth';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { claimReferral, cleanCode, forgetAmi, keepAmi, lookupReferral, readAmi } from '@/lib/referral';
import { safeReturn, sessionHasEmailCode, twoFactorOn } from '@/lib/security';
import { supabase } from '@/lib/supabase';
import { LangContext, tr, useReadLang, type Lang } from '@/lib/lang';
import { InstallSteps, startInstall } from '@/components/admin/AppSetup';
import { isInstalled } from '@/lib/device';
import styles from './auth.module.css';

/* The seller's account, one screen at a time:
     signup → code → store (its name, or « Je ne veux pas de boutique ») → done
     login  → code (or password) → straight into the dashboard (or the page she asked for before logging in: ?retour=)
     with the double check on: password → code received by e-mail → dashboard (the password alone opens nothing)
   A seller who is already logged in is sent on at once. Her account's settings are in the dashboard (« Mon compte »). */

type Step = 'loading' | 'signup' | 'login' | 'code' | 'password' | 'store' | 'done' | 'account';
type Mode = 'signup' | 'login';
const RESEND_AFTER = 60;
const LINKS = { home: '/', dashboard: '/admin/', models: '/admin/#boutique', privacy: '/confidentialite/', terms: '/mentions-legales/' };

export function AuthFlow() {
  const lang = useReadLang();
  const t = (fr: string) => tr(fr, lang);
  const te = (fr?: string) => (fr ? t(fr) : fr);
  const [step, setStep] = useState<Step>('loading');
  const [mode, setMode] = useState<Mode>('signup');
  const [firstName, setFirstName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [dial, setDial] = useState<string>('225');
  const [offer, setOffer] = useState<LaunchOffer | null>(null);
  const aside = useRef<HTMLElement>(null);
  const [consent, setConsent] = useState(false);
  const [code, setCode] = useState('');
  const [storeName, setStoreName] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<AuthFailure | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const [codeKey, setCodeKey] = useState(0);
  const [account, setAccount] = useState<Account | null>(null);
  const [byPass, setByPass] = useState(false);
  const [password, setPass] = useState('');
  const [second, setSecond] = useState(false);      // the double check: her password was right, the code comes next
  const [resetSent, setResetSent] = useState(false);
  const recovering = useRef(false);
  const after = useRef<Step>('account');      // where she goes once her password exists
  const title = useRef<HTMLHeadingElement>(null);
  // the referral: her sponsor's link (?parrain=…, or ?ami=… for the links shared before 13 Dec 2026) or code, kept until her account exists (../../lib/referral.ts)
  const [sponsor, setSponsor] = useState('');
  const [amiOpen, setAmiOpen] = useState(false);
  const [amiCode, setAmiCode] = useState('');
  const [amiError, setAmiError] = useState('');
  const [amiBusy, setAmiBusy] = useState(false);
  // « Compte créé »: Jehre on her phone first (the install window of her phone, or the steps of her device)
  const [installed, setInstalled] = useState(true);
  const [installSteps, setInstallSteps] = useState(false);
  useEffect(() => setInstalled(isInstalled()), []);

  const go = useCallback((next: Step) => { setErrors({}); setFailure(null); setStep(next); }, []);

  // Anyone can look at a model; choosing one needs an account. She comes here from « Choisir ce modèle »: the page
  // says why, and the choice opens as soon as she is in.
  const [wanted, setWanted] = useState<Model | null>(null);
  // an ambassador (she comes from /parrain/): no store to name, straight back to her space
  const [ambassador, setAmbassador] = useState(false);
  useEffect(() => { setAmbassador(/^\/parrain(\/|$)/.test(safeReturn(new URLSearchParams(window.location.search).get('retour')) ?? '')); }, []);
  useEffect(() => { const q = new URLSearchParams(window.location.search); if (q.get('suite') === 'modele') setWanted(modelBySlug(q.get('m') ?? '') ?? null); }, []);
  useEffect(() => { if (wanted && (step === 'account' || step === 'done')) window.location.replace(`/admin/modeles/?choisir=${wanted.slug}`); }, [wanted, step]);
  // logged in: straight into the dashboard, or the page she asked for before logging in
  useEffect(() => {
    if (step !== 'account' || wanted) return;
    window.location.replace(safeReturn(new URLSearchParams(window.location.search).get('retour')) ?? LINKS.dashboard);
  }, [wanted, step]);

  // on arrival: remember where she comes from, and open her account if a session is already there
  useEffect(() => {
    rememberSource();
    recovering.current = /type=recovery/.test(window.location.hash);      // back from « Réinitialiser »: straight to a new password
    const wanted: Mode = /connexion|login/.test(window.location.hash) ? 'login' : 'signup';
    setMode(wanted);
    let alive = true;
    void currentUser().then(async (user) => {
      if (!alive) return;
      if (!user) { setStep(wanted); return; }
      // an e-mail never verified: a code sent to it verifies it (the login by code)
      if (!emailVerified(user)) { setEmail(user.email ?? ''); setMode('login'); setStep('login'); setFailure({ ok: false, kind: 'email', text: 'Vérifiez votre e-mail : recevez un code.' }); return; }
      // the double check is on and this session came from the password alone: it opens nothing, she logs in again
      if (hasPassword(user) && !recovering.current && !(await sessionHasEmailCode()) && (await twoFactorOn()) === true) {
        await signOut();
        if (!alive) return;
        setEmail(user.email ?? ''); setMode('login'); setByPass(true); setStep('login');
        return;
      }
      const acc = await completeLogin(user).catch(() => readAccount());
      if (acc) void claimReferral();
      if (!alive) return;
      setAccount(acc);
      // every account has a password: she creates hers before anything else
      setStep(!acc ? wanted : hasPassword(user) && !recovering.current ? 'account' : 'password');
    });
    return () => { alive = false; };
  }, []);

  // a friend's link: the code is kept, and her name shown when it is known (an unknown code says nothing)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const fromLink = cleanCode(q.get('parrain') ?? q.get('ami') ?? '');
    if (fromLink) keepAmi(fromLink, 'lien');
    const kept = readAmi();
    if (!kept) return;
    let on = true;
    void lookupReferral(kept.code).then((name) => { if (!on) return; if (name) setSponsor(name); else if (name === null) forgetAmi(); });
    return () => { on = false; };
  }, []);
  async function typeAmi(e?: FormEvent) {
    e?.preventDefault();
    if (amiBusy) return;
    const c = cleanCode(amiCode);
    if (!c) { setAmiError('Entrez le code.'); return; }
    setAmiBusy(true); setAmiError('');
    const name = await lookupReferral(c);
    setAmiBusy(false);
    if (name === undefined) { setAmiError('Vérifiez votre connexion, puis réessayez.'); return; }
    if (!name) { setAmiError('Code introuvable'); return; }
    keepAmi(c, 'code'); setSponsor(name); setAmiOpen(false);
  }

  // the launch offer with its real number of spots, and the brush drawings of the black panel
  useEffect(() => { void launchOffer().then(setOffer); }, []);
  useEffect(() => (aside.current ? mountDoodles(aside.current) : undefined), []);

  // each screen starts at its title (keyboard and screen readers follow)
  useEffect(() => { if (step !== 'loading') title.current?.focus(); }, [step]);

  // the minute before a new code can be asked
  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(t);
  }, [wait]);

  async function askCode(e?: FormEvent) {
    e?.preventDefault();
    if (busy) return;
    const errs: Record<string, string> = {};
    const name = clip(firstName, 40);
    if (mode === 'signup' && !name) errs.firstName = 'Indiquez votre prénom.';
    if (!validEmail(email)) errs.email = 'Indiquez une adresse e-mail valide, comme vous@exemple.com.';
    if (mode === 'signup' && phone.trim() && !normPhone(phone, `+${dial}`)) errs.phone = 'Ce numéro ne semble pas complet. Vous pouvez aussi laisser ce champ vide.';
    if (mode === 'signup' && !validPassword(password)) errs.password = password ? PASSWORD_RULE : 'Choisissez votre mot de passe.';
    if (mode === 'signup' && !consent) errs.consent = 'Cochez la case pour continuer.';
    setErrors(errs);
    setFailure(null);
    if (Object.keys(errs).length) return;
    setBusy(true);
    const r = await sendCode({ email, create: mode === 'signup', firstName: name, source: rememberSource() });
    setBusy(false);
    if (!r.ok) { setFailure(r); return; }
    setCode('');
    setWait(RESEND_AFTER);
    go('code');
  }

  async function checkCode(value = code) {
    if (busy) return;
    if (value.length < 6) { setErrors({ code: 'Entrez les 6 chiffres du code.' }); return; }
    setErrors({});
    setFailure(null);
    setBusy(true);
    const r = await verifyCode(email, value);
    if (!r.ok) { setBusy(false); setFailure(r); setCode(''); setCodeKey((k) => k + 1); return; }   // a refused code: empty boxes, ready for the right one
    try {
      const acc = await completeLogin(r.user, mode === 'signup' ? { firstName: clip(firstName, 40), phone: normPhone(phone, `+${dial}`) } : {});
      void claimReferral();      // her friend's code, once, never in the way
      setAccount(acc);
      setStoreName(acc.storeName);
      setBusy(false);
      // a new seller names her store; one who has a name already (or who logs in) goes to her account
      after.current = mode === 'signup' && !acc.storeName && !ambassador ? 'store' : 'account';
      setSecond(false);
      // the password she chose when signing up is given to her account now that her e-mail is confirmed
      if (mode === 'signup' && !hasPassword(r.user) && validPassword(password)) {
        const p = await setPassword(password);
        setBusy(false);
        if (p.ok) { setPass(''); go(after.current); return; }
        go('password'); return;
      }
      go(hasPassword(r.user) ? after.current : 'password');
    } catch {
      setBusy(false);
      setFailure({ ok: false, kind: 'network', text: 'Votre code est bon, mais votre compte n’a pas pu s’ouvrir. Vérifiez votre connexion, puis réessayez.' });
    }
  }

  /** Login with her password, when she gave her account one. */
  async function enterPassword(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const bad: Record<string, string> = {};
    if (!validEmail(email)) bad.email = 'Entrez une adresse e-mail valide.';
    if (!password) bad.password = 'Entrez votre mot de passe.';
    setErrors(bad); setFailure(null);
    if (Object.keys(bad).length) return;
    setBusy(true);
    const r = await signInPassword(email, password);
    if (!r.ok) { setBusy(false); setFailure(r); return; }
    // the double check: the session the password opened is closed at once (on the server too); only the code
    // received by e-mail opens her account
    if ((await twoFactorOn()) === true) {
      try { await supabase().auth.signOut({ scope: 'local' }); } catch { /* the local session goes anyway */ }
      const s = await sendCode({ email, create: false });
      setBusy(false); setPass('');
      if (!s.ok) { setFailure(s); return; }
      setSecond(true); setCode(''); setWait(RESEND_AFTER); go('code');
      return;
    }
    try {
      const acc = await completeLogin(r.user, {});
      void claimReferral();
      if (!hasPassword(r.user)) void markPassword();
      setAccount(acc); setStoreName(acc.storeName); setPass(''); setBusy(false);
      go('account');
    } catch {
      setBusy(false);
      setFailure({ ok: false, kind: 'network', text: 'Votre mot de passe est bon, mais votre compte n’a pas pu s’ouvrir. Vérifiez votre connexion, puis réessayez.' });
    }
  }
  /** « Réinitialiser »: a link by e-mail opens her account on the form of a new password. */
  async function forgot() {
    if (busy) return;
    if (!validEmail(email)) { setErrors({ email: 'Entrez une adresse e-mail valide.' }); return; }
    setErrors({}); setFailure(null); setBusy(true);
    const r = await resetPassword(email);
    setBusy(false);
    if (r.ok) setResetSent(true); else setFailure(r);
  }
  /** Her account gets a password (right after the code, before the dashboard), or a new one (« Réinitialiser »). */
  async function savePassword(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setFailure(null);
    if (!validPassword(password)) { setErrors({ password: PASSWORD_RULE }); return; }
    setErrors({});
    setBusy(true);
    const r = await setPassword(password);
    setBusy(false);
    if (!r.ok) { setFailure(r); return; }
    setPass('');
    if (step === 'password') { const next = after.current; after.current = 'account'; go(next); }
  }

  async function resend() {
    if (busy || wait > 0) return;
    setBusy(true);
    const r = await sendCode({ email, create: mode === 'signup', firstName: clip(firstName, 40), source: rememberSource() });
    setBusy(false);
    if (!r.ok) { setFailure(r); return; }
    setFailure(null);
    setCode('');
    setCodeKey((k) => k + 1);
    setWait(RESEND_AFTER);
  }

  async function saveStore(e: FormEvent | 'skip') {
    if (e !== 'skip') e.preventDefault();
    if (busy || !account) return;
    const name = e === 'skip' ? '' : clip(storeName, 40);
    if (e !== 'skip' && !name) { setErrors({ store: 'Donnez un nom à votre boutique. Vous pourrez le changer plus tard.' }); return; }
    setErrors({});
    setBusy(true);
    const r = await saveStoreName(account, name);
    setBusy(false);
    if (!r.ok) { setFailure({ ok: false, kind: 'network', text: 'Le nom n’a pas pu être enregistré. Vérifiez votre connexion, puis réessayez.' }); return; }
    setAccount(r.account);
    if (e === 'skip') { window.location.assign(LINKS.dashboard); return; }
    go('done');
  }

  async function logout() {
    setBusy(true);
    await signOut();
    setBusy(false);
    setAccount(null);
    setEmail(''); setCode(''); setFirstName(''); setPhone(''); setConsent(false);
    setMode('login'); setSecond(false);
    go('login');
  }

  // a message goes away as soon as she corrects its field
  const clearError = (key: string) => setErrors((all) => { if (!(key in all)) return all; const next = { ...all }; delete next[key]; return next; });
  const switchTo = (m: Mode) => { setMode(m); go(m); };
  const slug = slugify(storeName) || 'ma-boutique';

  return (
    <LangContext.Provider value={lang}>
    <div className={styles.page}>
      <header className={styles.top}>
        <a className={styles.logo} href={LINKS.home} aria-label={t('Jehre, retour au site')}><Logo height={34} /></a>
        <a className={styles.back} href={LINKS.home}>{t('Retour à Jehre')}</a>
      </header>

      <main className={styles.main}>
        <section className={styles.card} aria-live="polite" aria-busy={step === 'loading' || undefined}>
          {step === 'loading' && (
            <CloudLoader label={t('Un instant…')} />
          )}

          {step === 'signup' && (
            <form className={styles.form} onSubmit={askCode} noValidate>
              <Progress label={t('Créer un compte')} at={1} of={3} lang={lang} />
              <div className={styles.head}>
                <h1 ref={title} tabIndex={-1}>{ambassador ? t('Rejoignez le parrainage') : t('Créez votre compte')}</h1>
                {wanted ? <p><b>{t('Créez votre compte pour choisir le modèle')} {wanted.name}.</b></p> : null}
                <p>{ambassador ? t('Gagnez de l’argent en invitant vos proches sur Jehre.') : t('Votre boutique en ligne en quelques minutes.')}</p>
              </div>
              {sponsor ? <p className={styles.ami}><Icon name="users" size={18} /><span><b>{sponsor}</b> {t('t’offre 10 % sur ton modèle')}</span></p> : null}
              {offer && !ambassador ? <p className={styles.launch}><span className={styles.launchText}><b>{t(offer.title)}</b> {t(offer.detail)}</span>{offer.left ? <span className={styles.launchLeft}>{t(offer.left)}</span> : null}</p> : null}
              <Field label={t('Votre prénom')} name="firstName" autoComplete="given-name" autoCapitalize="words" maxLength={40} value={firstName} onChange={(e) => { setFirstName(e.target.value); clearError('firstName'); }} error={te(errors.firstName)} />
              <Field label={t('Adresse e-mail')} name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder={t('vous@exemple.com')} value={email} onChange={(e) => { setEmail(e.target.value); clearError('email'); }} error={te(errors.email)}
                hint={t('Vous recevrez un code pour la confirmer.')} />
              <PasswordField value={password} onChange={(v) => { setPass(v); clearError('password'); }} error={te(errors.password)} />
              <Field label={t('Numéro WhatsApp')} optional name="phone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="07 07 12 34 56" value={phone}
                before={<label className={styles.dial}><span aria-hidden="true" className={styles.flag}>{dialFlag(dial) || '🌐'}</span><span aria-hidden="true">+</span><input aria-label={t('Indicatif du pays')} inputMode="numeric" autoComplete="tel-country-code" value={dial} size={Math.max(1, dial.length)} onChange={(e) => { setDial(e.target.value.replace(/\D/g, '').slice(0, 4)); clearError('phone'); }} /></label>} onChange={(e) => { setPhone(e.target.value); clearError('phone'); }} error={te(errors.phone)}
                hint={ambassador ? undefined : t('Celui où vous recevez vos commandes. Vous pourrez l’ajouter plus tard.')} />
              <Check checked={consent} onChange={(e) => { setConsent(e.target.checked); clearError('consent'); }} error={te(errors.consent)}>
                {t('J’ai lu et j’accepte la')} <a href={LINKS.privacy} target="_blank" rel="noopener">{t('politique de confidentialité')}</a> {t('et les')} <a href={LINKS.terms} target="_blank" rel="noopener">{t('conditions d’utilisation')}</a> {t('de Jehre.')}
              </Check>
              {failure && <Notice tone="error">{t(failure.text)}</Notice>}
              <Button type="submit" variant="rainbow" block busy={busy} iconEnd="arrow">{t('Créer mon compte')}</Button>
              <p className={styles.switch}>{t('Déjà un compte ?')} <button type="button" className={styles.link} onClick={() => switchTo('login')}>{t('Se connecter')}</button></p>
              {!sponsor ? (amiOpen ? (
                <div className={styles.amiForm}>
                  <Field label={t('Code de parrainage')} name="ami" autoCapitalize="none" autoComplete="off" spellCheck={false} maxLength={40} value={amiCode} autoFocus
                    onChange={(e) => { setAmiCode(e.target.value); setAmiError(''); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void typeAmi(); } }} error={te(amiError)} />
                  <Button variant="secondary" block busy={amiBusy} onClick={() => void typeAmi()}>{t('Valider')}</Button>
                </div>
              ) : <p className={styles.switch}><button type="button" className={styles.link} onClick={() => setAmiOpen(true)}>{t('Tu as un code de parrainage ?')}</button></p>) : null}
            </form>
          )}

          {step === 'login' && (
            <form className={styles.form} onSubmit={byPass ? enterPassword : askCode} noValidate>
              {byPass ? null : <Progress label={t('Connexion')} at={1} of={2} lang={lang} />}
              <div className={styles.head}>
                <h1 ref={title} tabIndex={-1}>{t('Connectez-vous')}</h1>
                {wanted ? <p><b>{t('Connectez-vous pour choisir le modèle')} {wanted.name}.</b></p> : null}
                {byPass ? null : <p>{t('Recevez un code par e-mail pour entrer.')}</p>}
              </div>
              <Field label={t('Adresse e-mail')} name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder={t('vous@exemple.com')} value={email} onChange={(e) => { setEmail(e.target.value); clearError('email'); }} error={te(errors.email)} />
              {byPass ? <Field label={t('Mot de passe')} name="password" type="password" autoComplete="current-password" value={password} onChange={(e) => { setPass(e.target.value); clearError('password'); }} error={te(errors.password)}
                hint={resetSent ? t('E-mail envoyé.') : <>{t('Mot de passe oublié ?')} <button type="button" className={styles.link} onClick={() => void forgot()}>{t('Réinitialiser')}</button></>} /> : null}
              {failure?.kind === 'no-account'
                ? <Notice tone="warn" title={t('Aucun compte avec cette adresse')} action={<Button variant="secondary" onClick={() => switchTo('signup')}>{t('Créer un compte')}</Button>}>{t('Vérifiez l’adresse, ou créez votre compte : c’est gratuit.')}</Notice>
                : failure && <Notice tone="error">{t(failure.text)}</Notice>}
              <Button type="submit" variant="rainbow" block busy={busy} iconEnd="arrow">{t(byPass ? 'Se connecter' : 'Recevoir mon code')}</Button>
              <Button variant="quiet" block icon="lock" onClick={() => { setByPass((v) => !v); setPass(''); setErrors({}); setFailure(null); }}>{t(byPass ? 'Recevoir un code' : 'Mot de passe')}</Button>
              <p className={styles.switch}>{t('Pas encore de compte ?')} <button type="button" className={styles.link} onClick={() => switchTo('signup')}>{t('Créer un compte')}</button></p>
            </form>
          )}

          {step === 'code' && (
            <form className={styles.form} onSubmit={(e) => { e.preventDefault(); void checkCode(); }} noValidate>
              <Progress label={t(mode === 'signup' ? 'Créer un compte' : 'Connexion')} at={2} of={mode === 'signup' ? 3 : 2} lang={lang} />
              <button type="button" className={styles.backBtn} onClick={() => { setSecond(false); go(mode); }}><Icon name="back" size={16} />{t(second ? 'Retour' : 'Changer d’adresse')}</button>
              <div className={styles.head}>
                <h1 ref={title} tabIndex={-1}>{t(second ? 'Double vérification' : mode === 'signup' ? 'Confirmez votre e-mail' : 'Entrez le code')}</h1>
                <p>{t(second ? 'Mot de passe correct. Entrez le code reçu par e-mail à ' : mode === 'signup' ? 'Dernière étape : le code envoyé à ' : 'Code envoyé à ')}<b>{maskEmail(normEmail(email))}</b>.</p>
              </div>
              <CodeInput label={t('Code reçu par e-mail')} value={code} onChange={setCode} onComplete={(c) => void checkCode(c)} invalid={!!errors.code || failure?.kind === 'code'} disabled={busy} focusKey={codeKey} />
              {errors.code && <Notice tone="error">{t(errors.code)}</Notice>}
              {failure && <Notice tone="error">{t(failure.text)}</Notice>}
              <Button type="submit" variant="rainbow" block busy={busy}>{t('Valider')}</Button>
              <p className={styles.switch}>
                {wait > 0
                  ? <>{t('Renvoyer dans')} <span className={styles.timer}>{Math.floor(wait / 60)}:{String(wait % 60).padStart(2, '0')}</span></>
                  : <button type="button" className={styles.link} onClick={() => void resend()}>{t('Renvoyer le code')}</button>}
              </p>
            </form>
          )}

          {step === 'password' && (
            <form className={styles.form} onSubmit={savePassword} noValidate>
              <div className={styles.head}>
                <h1 ref={title} tabIndex={-1}>{t('Créez votre mot de passe')}</h1>
                <p>{t('Il protège votre compte.')}</p>
              </div>
              <PasswordField value={password} onChange={(v) => { setPass(v); clearError('password'); }} error={te(errors.password)} autoFocus />
              {failure ? <Notice tone="error">{t(failure.text)}</Notice> : null}
              <Button type="submit" variant="rainbow" block busy={busy} iconEnd="arrow">{t('Enregistrer')}</Button>
              <Button variant="quiet" block icon="logout" onClick={() => void logout()}>{t('Se déconnecter')}</Button>
            </form>
          )}

          {step === 'store' && (
            <form className={styles.form} onSubmit={saveStore} noValidate>
              <Progress label={t('Créer un compte')} at={3} of={3} lang={lang} />
              <div className={styles.head}>
                <h1 ref={title} tabIndex={-1}>{t('Le nom de votre boutique')}</h1>
                <p>{t('Modifiable à tout moment.')}</p>
              </div>
              <Field label={t('Nom de la boutique')} name="store" autoComplete="organization" autoCapitalize="words" maxLength={40} value={storeName} onChange={(e) => { setStoreName(e.target.value); clearError('store'); }} error={te(errors.store)} />
              <div className={styles.addr}>
                <span>{t('Votre adresse gratuite')}</span>
                <b>{slug}.store.jehre.com</b>
              </div>
              {failure && <Notice tone="error">{t(failure.text)}</Notice>}
              <Button type="submit" variant="rainbow" block busy={busy}>{t('Créer mon compte')}</Button>
              <Button variant="quiet" block disabled={busy} onClick={() => void saveStore('skip')}>{t('Je ne veux pas de boutique')}</Button>
            </form>
          )}

          {step === 'done' && account && (
            <div className={styles.form}>
              <div className={styles.head}>
                <span className={styles.badge}><Icon name="check" size={22} /></span>
                <h1 ref={title} tabIndex={-1}>{t('Compte créé')}</h1>
                <p>{account.firstName ? `${t('Bienvenue')} ${account.firstName}. ` : ''}{t('Comment voulez-vous commencer ?')}</p>
              </div>
              <ul className={styles.choices}>
                {installed ? null : <li><button type="button" className={`${styles.choice} ${styles.choiceBtn}`} onClick={async () => { if (await startInstall()) setInstallSteps(true); else setInstalled(isInstalled()); }}><Icon name="phone" size={22} /><span><b>{t('Installer Jehre')}</b><small>{t('Une icône sur votre écran d’accueil, avec une notification à chaque commande.')}</small></span><Icon name="arrow" size={18} /></button></li>}
                <li><a className={styles.choice} href={LINKS.models}><Icon name="template" size={22} /><span><b>{t('Choisir un modèle')}</b><small>{t('Des boutiques déjà dessinées. Changez les textes et les photos.')}</small></span><Icon name="arrow" size={18} /></a></li>
                <li><a className={styles.choice} href={LINKS.dashboard}><Icon name="dashboard" size={22} /><span><b>{t('Aller au tableau de bord')}</b><small>{t('Commandes, produits, paiements, livraison et réglages.')}</small></span><Icon name="arrow" size={18} /></a></li>
              </ul>
              {installSteps ? <InstallSteps onClose={() => setInstallSteps(false)} /> : null}
            </div>
          )}

          {step === 'account' && (
            <CloudLoader label={ambassador ? t('Ouverture de votre espace…') : t('Ouverture de votre tableau de bord…')} />
          )}
        </section>

        <aside ref={aside} className={`${styles.side} c-aside`} aria-label={t('Jehre pour les vendeurs')}>
          <div className="c-aside__top">
            <p className={styles.sideKicker}>{t('Jehre pour les vendeurs')}</p>
            <h2>{t('Tout votre commerce, au même endroit.')}</h2>
            <p className={styles.sideText}>{t('Une boutique en ligne, les commandes WhatsApp, le paiement mobile money et la livraison par commune. Depuis votre téléphone.')}</p>
          </div>
          <ul className={`${styles.perks} c-perks`}>
            <li><span><Icon name="check" size={16} /></span>{t('Un modèle de designer, payé une seule fois')}</li>
            <li><span><Icon name="check" size={16} /></span>{t('Jehre ne garde jamais votre argent')}</li>
            <li><span><Icon name="check" size={16} /></span>{t('Une vraie personne vous répond sur WhatsApp, en français')}</li>
          </ul>
        </aside>
      </main>

      <footer className={styles.foot}>{t('© 2026 Jehre™. Tous droits réservés.')}</footer>
    </div>
    </LangContext.Provider>
  );
}

/** Where she is in the flow: « Créer un compte · Étape 1 sur 4 ». */
function Progress({ label, at, of, lang }: { label: string; at: number; of: number; lang: Lang }) {
  return (
    <div className={styles.progress}>
      <div className={styles.progressBar} aria-hidden="true">{Array.from({ length: of }, (_, i) => <span key={i} data-on={i < at || undefined} />)}</div>
      <p>{label} · {tr('Étape', lang)} {at} {tr('sur', lang)} {of}</p>
    </div>
  );
}
