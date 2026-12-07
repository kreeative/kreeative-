'use client';

import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, Select, TextArea } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { DESIGNER_COUNTRIES, httpsOk, saveDesigner, type Designer } from '@/lib/gallery';
import styles from './espace.module.css';

/** The designer profile: her public name, her country, her portfolio (and a short line about her). */
export function Profile({ userId, designer, onDone }: { userId: string; designer?: Designer; onDone: () => void }) {
  const [name, setName] = useState(designer?.public_name ?? '');
  const [country, setCountry] = useState(designer?.country ?? DESIGNER_COUNTRIES[0]!);
  const [portfolio, setPortfolio] = useState(designer?.portfolio ?? '');
  const [bio, setBio] = useState(designer?.bio ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  async function save(e: FormEvent) {
    e.preventDefault();
    const bad: Record<string, string> = {};
    if (name.trim().length < 2) bad.name = 'Votre nom de designer.';
    if (!httpsOk(portfolio)) bad.portfolio = 'Un lien https:// (Behance, Dribbble, votre site…).';
    setErrors(bad); setFailed(''); setSaved(false);
    if (Object.keys(bad).length) return;
    setBusy(true);
    const ok = await saveDesigner({ id: userId, public_name: name, country, portfolio, bio }, !designer);
    setBusy(false);
    if (!ok) { setFailed('L’enregistrement n’a pas marché. Réessayez.'); return; }
    setSaved(!!designer);
    onDone();
  }
  return (
    <section className={styles.card} aria-labelledby="profil">
      <h2 id="profil">{designer ? 'Mon profil' : 'Votre profil designer'}</h2>
      {designer ? null : <p className={styles.muted}>Les boutiques verront ce nom sur vos templates.</p>}
      <form className={styles.form} onSubmit={save} noValidate>
        <Field label="Nom public" placeholder="Studio Awa" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={60} autoComplete="organization" />
        <Select label="Pays" options={DESIGNER_COUNTRIES} value={country} onChange={(e) => setCountry(e.target.value)} />
        <Field label="Portfolio" type="url" inputMode="url" placeholder="https://behance.net/…" value={portfolio} onChange={(e) => setPortfolio(e.target.value)} error={errors.portfolio} />
        <TextArea label="En une phrase" optional rows={2} maxLength={280} value={bio} onChange={(e) => setBio(e.target.value)} />
        {failed ? <Notice tone="error">{failed}</Notice> : null}
        {saved ? <Notice tone="ok">Profil enregistré.</Notice> : null}
        <div className={styles.acts}><Button type="submit" busy={busy}>{designer ? 'Enregistrer' : 'Créer mon espace'}</Button></div>
      </form>
    </section>
  );
}
