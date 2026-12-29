'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, Select, TextArea } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { Icon } from '@/components/ui/Icon';
import { CreaHead } from '@/components/crea/CreaShell';
import { useCrea } from '@/components/crea/CreaContext';
import { CURRENCIES, saveProfile, uploadMedia, type Currency, type Pay } from '@/lib/crea';
import { toJpeg } from '@/components/crea/image';
import styles from '../crea-pages.module.css';

/* Her details, once: they appear on every quote (name, job, logo, contacts), the currency of her quotes, and how her
   clients pay her deposit (a Wave link, or her mobile money numbers: the client sends the capture of the transfer). */
export default function InfosPage() {
  const { profile, setProfile, user } = useCrea();
  const [f, setF] = useState({
    name: profile?.name ?? '', job: profile?.job ?? '', logo: profile?.logo ?? '', email: profile?.email ?? user.email ?? '',
    phone: profile?.phone ?? '', address: profile?.address ?? '', currency: (profile?.currency ?? 'XOF') as Currency, terms: profile?.terms ?? '',
  });
  const [pay, setPay] = useState<Pay>(profile?.pay ?? {});
  const [busy, setBusy] = useState(false);
  const [upBusy, setUpBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [err, setErr] = useState<Record<string, string>>({});
  const file = useRef<HTMLInputElement>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const setP = (k: keyof Pay) => (e: { target: { value: string } }) => setPay((x) => ({ ...x, [k]: e.target.value }));

  async function pickLogo(fl: File | undefined) {
    if (!fl) return;
    setUpBusy(true); setMsg(null);
    const img = await toJpeg(fl, 800);
    const r = img ? await uploadMedia(img.blob, img.ext) : { ok: false as const, message: 'Cette image ne s’ouvre pas. Essayez une photo JPEG ou PNG.' };
    setUpBusy(false);
    if (r.ok) setF((x) => ({ ...x, logo: r.url })); else setMsg({ tone: 'error', text: r.message });
  }

  async function save() {
    const e: Record<string, string> = {};
    if (!f.name.trim()) e.name = 'Écrivez votre nom ou celui de votre studio.';
    if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) e.email = 'Cette adresse e-mail n’est pas complète.';
    if (pay.wave && !/^https:\/\/pay\.wave\.com\/\S{3,}$/i.test(pay.wave.trim())) e.wave = 'Collez votre lien de paiement Wave (https://pay.wave.com/…).';
    setErr(e);
    if (Object.keys(e).length) return;
    setBusy(true); setMsg(null);
    const clean: Pay = Object.fromEntries(Object.entries(pay).map(([k, v]) => [k, String(v ?? '').trim()]).filter(([, v]) => v));
    const r = await saveProfile({ ...f, name: f.name.trim(), job: f.job.trim(), email: f.email.trim(), phone: f.phone.trim(), address: f.address.trim(), pay: clean });
    setBusy(false);
    if (r.ok && r.profile) { setProfile(r.profile); setMsg({ tone: 'ok', text: 'C’est enregistré.' }); }
    else setMsg({ tone: 'error', text: r.message ?? 'L’enregistrement n’a pas abouti.' });
  }

  return (
    <>
      <CreaHead title="Mes infos" sub="Elles apparaissent sur chacun de vos devis." />
      <section className={styles.card}>
        <h2>Vous</h2>
        <div className={styles.grid}>
          <div className={[styles.full, styles.logoPick].join(' ')}>
            <span className={styles.logoBox}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {f.logo ? <img src={f.logo} alt="Votre logo" /> : <Icon name="image" size={22} />}
            </span>
            <div>
              <Button variant="secondary" icon="upload" busy={upBusy} onClick={() => file.current?.click()}>{f.logo ? 'Changer le logo' : 'Ajouter un logo'}</Button>
              {f.logo ? <Button variant="quiet" onClick={() => setF((x) => ({ ...x, logo: '' }))}>Retirer</Button> : null}
              <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void pickLogo(e.target.files?.[0]); e.target.value = ''; }} />
            </div>
          </div>
          <Field label="Nom ou studio" value={f.name} onChange={set('name')} maxLength={80} error={err.name} placeholder="Studio Awa" />
          <Field label="Métier" optional value={f.job} onChange={set('job')} maxLength={80} placeholder="Web & graphic designer" />
          <Field label="E-mail" type="email" value={f.email} onChange={set('email')} maxLength={120} error={err.email} />
          <Field label="Téléphone" optional type="tel" value={f.phone} onChange={set('phone')} maxLength={30} placeholder="+225 07 07 12 34 56" />
          <Field className={styles.full} label="Adresse" optional value={f.address} onChange={set('address')} maxLength={200} placeholder="Cocody, Abidjan" />
          <Select label="Devise de vos devis" value={CURRENCIES.find((c) => c.id === f.currency)?.label} options={CURRENCIES.map((c) => c.label)} onChange={(e) => setF((x) => ({ ...x, currency: CURRENCIES.find((c) => c.label === e.target.value)?.id ?? 'XOF' }))} />
        </div>
      </section>

      <section className={styles.card}>
        <h2>Paiement de l’acompte</h2>
        <p className={styles.muted} style={{ marginBottom: 16 }}>Votre client paie par l’un de ces moyens, puis envoie la capture de son transfert. Vous confirmez à la réception.</p>
        <div className={styles.grid}>
          <Field className={styles.full} label="Lien de paiement Wave" optional value={pay.wave ?? ''} onChange={setP('wave')} error={err.wave} placeholder="https://pay.wave.com/m/…" />
          <Field label="Numéro Wave" optional type="tel" value={pay.wavePhone ?? ''} onChange={setP('wavePhone')} maxLength={30} />
          <Field label="Numéro Orange Money" optional type="tel" value={pay.orange ?? ''} onChange={setP('orange')} maxLength={30} />
          <Field label="Numéro MTN MoMo" optional type="tel" value={pay.mtn ?? ''} onChange={setP('mtn')} maxLength={30} />
          <Field label="Numéro Moov Money" optional type="tel" value={pay.moov ?? ''} onChange={setP('moov')} maxLength={30} />
        </div>
      </section>

      <section className={styles.card}>
        <h2>Vos conditions</h2>
        <p className={styles.muted} style={{ marginBottom: 16 }}>Ajoutées à chaque nouveau devis. Vous pouvez les changer sur un devis.</p>
        <TextArea label="Conditions" optional rows={5} maxLength={3000} value={f.terms} onChange={set('terms')} placeholder="Acompte de 50 % à la signature. Le solde à la livraison des fichiers." />
      </section>

      {msg ? <div style={{ marginTop: 16 }}><Notice tone={msg.tone}>{msg.text}</Notice></div> : null}
      <div className={styles.actions}><Button busy={busy} onClick={() => void save()}>Enregistrer</Button></div>
    </>
  );
}
