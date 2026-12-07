'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Field, Select, TextArea } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { signOut } from '@/lib/account';
import { money } from '@/lib/format';
import { DESIGNER_COUNTRIES, httpsOk, KIND_LABEL, listTemplates, saveDesigner, SPACE_LOGIN, SPACE_SIGNUP, STATUS_LABEL, STATUS_TONE, type Designer, type Template } from '@/lib/gallery';
import { useDesigner } from './useDesigner';
import styles from './espace.module.css';

/** jehre.com/designers/espace/ — the designer's space: her templates and their status, then her sales (later). */
export function Space() {
  const [who, reload] = useDesigner();
  const [editing, setEditing] = useState(false);
  if (who.state === 'loading') return <CloudLoader full label="Ouverture de votre espace…" />;
  if (who.state === 'error') return <Gate title="Mon espace" text="Le serveur n’a pas répondu."><Button variant="secondary" icon="refresh" onClick={reload}>Réessayer</Button></Gate>;
  if (who.state === 'out') return (
    <Gate title="Votre espace designer" text="Avec votre compte Jehre.">
      <ButtonLink href={SPACE_SIGNUP} block>Créer mon espace</ButtonLink>
      <ButtonLink href={SPACE_LOGIN} variant="secondary" icon="user" block>Se connecter</ButtonLink>
    </Gate>
  );
  if (who.state === 'new') return <div className={styles.wrap}><Profile userId={who.userId} onDone={reload} /></div>;
  if (editing) return <div className={styles.wrap}><Profile userId={who.userId} designer={who.designer} onDone={() => { setEditing(false); reload(); }} onCancel={() => setEditing(false)} /></div>;
  return <Dashboard designer={who.designer} email={who.email} onEdit={() => setEditing(true)} />;
}

function Gate({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return <section className={styles.gate}><Icon name="cloud" size={40} /><h1>{title}</h1><p>{text}</p>{children}</section>;
}

/** The designer profile: her public name, her country, her portfolio (and a short line about her). */
function Profile({ userId, designer, onDone, onCancel }: { userId: string; designer?: Designer; onDone: () => void; onCancel?: () => void }) {
  const [name, setName] = useState(designer?.public_name ?? '');
  const [country, setCountry] = useState(designer?.country ?? DESIGNER_COUNTRIES[0]!);
  const [portfolio, setPortfolio] = useState(designer?.portfolio ?? '');
  const [bio, setBio] = useState(designer?.bio ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent) {
    e.preventDefault();
    const bad: Record<string, string> = {};
    if (name.trim().length < 2) bad.name = 'Votre nom de designer.';
    if (!httpsOk(portfolio)) bad.portfolio = 'Un lien https:// (Behance, Dribbble, votre site…).';
    setErrors(bad); setFailed('');
    if (Object.keys(bad).length) return;
    setBusy(true);
    const ok = await saveDesigner({ id: userId, public_name: name, country, portfolio, bio }, !designer);
    setBusy(false);
    if (!ok) { setFailed('L’enregistrement n’a pas marché. Réessayez.'); return; }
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
        <div className={styles.acts}>
          <Button type="submit" busy={busy}>{designer ? 'Enregistrer' : 'Créer mon espace'}</Button>
          {onCancel ? <Button variant="quiet" onClick={onCancel}>Annuler</Button> : null}
        </div>
      </form>
    </section>
  );
}

function Dashboard({ designer, email, onEdit }: { designer: Designer; email: string; onEdit: () => void }) {
  const [list, setList] = useState<Template[] | null>(null);
  const [error, setError] = useState(false);
  const load = () => { setError(false); void listTemplates(designer.id).then((l) => { if (l) setList(l); else setError(true); }); };
  useEffect(load, [designer.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  async function logout() { await signOut(); window.location.assign('/designers/'); }
  return (
    <div className={styles.wrap}>
      <header className={styles.head}>
        <div>
          <h1>{designer.public_name}</h1>
          <p>{designer.country} · {email}</p>
        </div>
        <div className={styles.acts}>
          <button type="button" className={styles.link} onClick={onEdit}>Modifier mon profil</button>
          <button type="button" className={styles.link} onClick={() => void logout()}>Se déconnecter</button>
        </div>
      </header>
      {designer.status === 'suspendu' ? <Notice tone="error">Votre espace est suspendu. Écrivez à contact@jehre.com.</Notice> : null}
      <section className={styles.card} aria-labelledby="mes-templates">
        <h2 id="mes-templates">Mes templates {designer.status === 'actif' ? <ButtonLink href="/designers/espace/template/" icon="plus">Nouveau template</ButtonLink> : null}</h2>
        {error ? <Notice tone="error" action={<Button variant="secondary" icon="refresh" onClick={load}>Réessayer</Button>}>Vos templates n’ont pas pu s’afficher.</Notice>
          : !list ? <CloudLoader />
          : list.length ? (
            <ul className={styles.rows}>
              {list.map((t) => (
                <li key={t.id}>
                  <a className={styles.row} href={`/designers/espace/template/?id=${t.id}`}>
                    <span className={styles.rowMain}><b>{t.name}</b><small>{KIND_LABEL[t.kind]} · {t.trade} · {money(t.price, 'XOF')}</small></span>
                    <span className={styles.pill} data-tone={STATUS_TONE[t.status]}>{STATUS_LABEL[t.status]}</span>
                    <Icon name="chevron" size={16} />
                  </a>
                </li>
              ))}
            </ul>
          ) : <p className={styles.muted}>Aucun template pour l’instant. Commencez par <a href="/designers/kit/"><b>le kit</b></a>.</p>}
      </section>
      <section className={styles.card} aria-labelledby="ventes">
        <h2 id="ventes">Ventes</h2>
        <p className={styles.muted}>Vos ventes apparaîtront ici. 70 % de chaque vente vous revient.</p>
      </section>
    </div>
  );
}
