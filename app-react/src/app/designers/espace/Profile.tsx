'use client';

import { useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, Select, TextArea } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { useCropper } from '@/components/ui/useCropper';
import { DESIGNER_COUNTRIES, handleOk, httpsOk, saveDesigner, toHandle, type Designer } from '@/lib/gallery';
import styles from './espace.module.css';

/** The designer profile: her public name, her handle (her public page), her photo, her country, her portfolio and a
 *  short line about her. The photo is cropped, then kept in her folder of the public bucket (as the sellers' photos). */
export function Profile({ userId, designer, onDone }: { userId: string; designer?: Designer; onDone: () => void }) {
  const [name, setName] = useState(designer?.public_name ?? '');
  const [handle, setHandle] = useState(designer?.handle ?? '');
  const [handleTouched, setHandleTouched] = useState(!!designer?.handle);
  const [photo, setPhoto] = useState(designer?.photo ?? '');
  const [country, setCountry] = useState(designer?.country ?? DESIGNER_COUNTRIES[0]!);
  const [portfolio, setPortfolio] = useState(designer?.portfolio ?? '');
  const [bio, setBio] = useState(designer?.bio ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const crop = useCropper(userId, 'photo', (url) => { setPhoto(url); setSaved(false); });
  // the handle follows the name until she writes her own
  const shownHandle = handleTouched ? handle : toHandle(name);
  async function save(e: FormEvent) {
    e.preventDefault();
    const bad: Record<string, string> = {};
    if (name.trim().length < 2) bad.name = 'Votre nom de designer.';
    if (!handleOk(shownHandle)) bad.handle = '3 à 30 caractères : lettres minuscules, chiffres et tirets.';
    if (!httpsOk(portfolio)) bad.portfolio = 'Un lien https:// (Behance, Dribbble, votre site…).';
    setErrors(bad); setFailed(''); setSaved(false);
    if (Object.keys(bad).length) return;
    setBusy(true);
    const r = await saveDesigner({ id: userId, public_name: name, handle: shownHandle, photo: photo || null, country, portfolio, bio }, !designer);
    setBusy(false);
    if (r === 'taken') { setErrors({ handle: 'Ce pseudo est déjà pris.' }); return; }
    if (r === 'error') { setFailed('L’enregistrement n’a pas marché. Réessayez.'); return; }
    setSaved(!!designer);
    onDone();
  }
  const initial = (name || 'J').slice(0, 1).toUpperCase();
  return (
    <section className={styles.card} aria-labelledby="profil">
      <h2 id="profil">{designer ? 'Mon profil' : 'Votre profil designer'}</h2>
      {designer ? null : <p className={styles.muted}>Les boutiques verront ce nom sur vos templates.</p>}
      <form className={styles.form} onSubmit={save} noValidate>
        <div className={styles.photoRow}>
          <span className={styles.photo} aria-hidden="true">{photo ? <img src={photo} alt="" /> : initial}</span>
          <div className={styles.acts}>
            <Button variant="secondary" icon="image" onClick={() => file.current?.click()}>{photo ? 'Changer la photo' : 'Ajouter une photo'}</Button>
            {photo ? <Button variant="quiet" onClick={() => setPhoto('')}>Retirer</Button> : null}
          </div>
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="Photo de profil" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) crop.openFile(f); }} />
        </div>
        {crop.error ? <Notice tone="error">{crop.error}</Notice> : null}
        <Field label="Nom public" placeholder="Studio Awa" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={60} autoComplete="organization" />
        <Field label="Pseudo" placeholder="studio-awa" value={shownHandle} maxLength={30} error={errors.handle} autoCapitalize="none" spellCheck={false}
          onChange={(e) => { setHandleTouched(true); setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '')); }}
          hint={`Votre page : jehre.com/designers/${shownHandle || 'votre-pseudo'}/`} />
        <Select label="Pays" options={DESIGNER_COUNTRIES} value={country} onChange={(e) => setCountry(e.target.value)} />
        <Field label="Portfolio" type="url" inputMode="url" placeholder="https://behance.net/…" value={portfolio} onChange={(e) => setPortfolio(e.target.value)} error={errors.portfolio} />
        <TextArea label="En une phrase" optional rows={2} maxLength={280} value={bio} onChange={(e) => setBio(e.target.value)} />
        {failed ? <Notice tone="error">{failed}</Notice> : null}
        {saved ? <Notice tone="ok">Profil enregistré.</Notice> : null}
        <div className={styles.acts}><Button type="submit" busy={busy}>{designer ? 'Enregistrer' : 'Créer mon espace'}</Button></div>
      </form>
      {crop.node}
    </section>
  );
}
