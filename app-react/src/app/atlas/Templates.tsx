'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { TextArea } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { atlas, can, type AtlasRole, type AtlasTemplate } from '@/lib/atlas';
import { money } from '@/lib/format';
import { designerShare, GALLERY_JEHRE_SHARE, KIND_LABEL, STATUS_LABEL, STATUS_TONE } from '@/lib/gallery';
import styles from './atlas.module.css';
import t from './templates.module.css';

/* Atlas › Templates: the designers' templates sent for review. Each one with its designer, its price, its demo live in
   a frame, the result of its test and its captures; « Valider » or « Refuser » (a sentence, read by the designer).
   Everything goes through the « atlas » function (templates, template_review): the database lets nothing else do it. */
const day = (v?: string | null) => { const d = v ? new Date(v) : null; return d && !isNaN(+d) ? d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'; };
const host = (u: string) => u.replace(/^https:\/\//, '').replace(/\/$/, '');

export function Templates({ role, onToast }: { role: AtlasRole; onToast: (m: string) => void }) {
  const [data, setData] = useState<AtlasTemplate[] | null>(null);
  const [error, setError] = useState('');
  const [pick, setPick] = useState<string | null>(null);
  const load = useCallback(() => {
    setError('');
    void atlas<{ templates: AtlasTemplate[] }>('templates').then((r) => { if (r.ok) setData(r.templates ?? []); else setError(r.message); });
  }, []);
  useEffect(load, [load]);
  if (!data) return error ? <div className={styles.card}><Notice tone="error">{error}</Notice><div className={styles.acts}><Button variant="secondary" icon="refresh" onClick={load}>Réessayer</Button></div></div> : <CloudLoader />;
  const waiting = data.filter((x) => x.status === 'en_attente');
  const done = data.filter((x) => x.status !== 'en_attente');
  const shown = waiting.find((x) => x.id === pick) ?? waiting[0] ?? null;
  return (
    <>
      <h1 className={styles.h1}>Templates à valider <span className={styles.count}>{waiting.length}</span></h1>
      {waiting.length ? (
        <div className={t.grid}>
          <ul className={t.list} aria-label="Templates en attente">
            {waiting.map((x) => (
              <li key={x.id}>
                <button type="button" className={t.item} aria-pressed={x.id === shown?.id} onClick={() => setPick(x.id)}>
                  <b>{x.name}</b><small>{x.designer.name} · {money(x.price)}</small><small>Envoyé le {day(x.submittedAt)}</small>
                </button>
              </li>
            ))}
          </ul>
          {shown ? <Review key={shown.id} tpl={shown} admin={can(role, 'admin')} onToast={onToast} onDone={() => { setPick(null); load(); }} /> : null}
        </div>
      ) : <section className={styles.card}><p className={styles.muted}>Rien à valider pour l’instant.</p></section>}
      {done.length ? (
        <section className={styles.card} aria-label="Déjà traités">
          <h2>Déjà traités</h2>
          <ul className={styles.rows}>
            {done.map((x) => (
              <li key={x.id} className={styles.store}>
                <span><b>{x.name}</b><small>{x.designer.name} · {money(x.price)} · {day(x.reviewedAt)}{x.reviewedBy ? ` · ${x.reviewedBy}` : ''}{x.refusalReason ? ` · « ${x.refusalReason} »` : ''}</small></span>
                <span className={styles.pill} data-tone={STATUS_TONE[x.status]}>{STATUS_LABEL[x.status]}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

/** One template under review: what it is, its test, its demo live; then the decision. */
function Review({ tpl: x, admin, onToast, onDone }: { tpl: AtlasTemplate; admin: boolean; onToast: (m: string) => void; onDone: () => void }) {
  const [refusing, setRefusing] = useState(false);
  const [reason, setReason] = useState('');
  const [bad, setBad] = useState('');
  const [busy, setBusy] = useState('');
  const [phone, setPhone] = useState(false);
  async function decide(ok: boolean) {
    if (!ok && reason.trim().length < 3) { setBad('Écrivez en une phrase pourquoi il est refusé.'); return; }
    if (ok && !window.confirm(`Valider ${x.name} de ${x.designer.name} ? Il entrera dans la galerie.`)) return;
    setBusy(ok ? 'ok' : 'no'); setBad('');
    const r = await atlas('template_review', ok ? { id: x.id, ok: true } : { id: x.id, ok: false, reason: reason.trim() });
    setBusy('');
    if (!r.ok) { setBad(r.message); return; }
    onToast(ok ? `${x.name} est validé.` : `${x.name} est refusé : ${x.designer.name} verra le motif.`);
    onDone();
  }
  const warns = x.test?.checks?.filter((c) => c.level !== 'ok') ?? [];
  return (
    <section className={`${styles.card} ${t.review}`} aria-label={`Template ${x.name}`}>
      <div className={t.info}>
        <h2>{x.name} <span className={styles.pill} data-tone={STATUS_TONE[x.status]}>{STATUS_LABEL[x.status]}</span></h2>
        <p className={styles.muted}>{x.designer.name} · {x.designer.country} · {x.designer.email}</p>
        {x.designer.bio ? <p className={styles.muted}>{x.designer.bio}</p> : null}
        <div className={styles.acts}>
          {x.demoUrl ? <a className={t.ext} href={x.demoUrl} target="_blank" rel="noopener noreferrer"><Icon name="external" size={14} />Ouvrir la démo</a> : null}
          {x.designer.portfolio ? <a className={t.ext} href={x.designer.portfolio} target="_blank" rel="noopener noreferrer"><Icon name="external" size={14} />Portfolio</a> : null}
          {x.files ? <a className={t.ext} href={x.files} target="_blank" rel="noopener noreferrer"><Icon name="downArrow" size={14} />Fichiers .zip</a> : null}
        </div>
        <dl className={t.facts}>
          <div><dt>Métier</dt><dd>{x.trade}</dd></div>
          <div><dt>Type</dt><dd>{KIND_LABEL[x.kind]}</dd></div>
          <div><dt>Prix</dt><dd>{money(x.price)}</dd></div>
          <div><dt>Designer (70 %)</dt><dd>{money(designerShare(x.price))}</dd></div>
          <div><dt>Jehre ({Math.round(GALLERY_JEHRE_SHARE * 100)} %)</dt><dd>{money(x.price - designerShare(x.price))}</dd></div>
          <div><dt>Pages</dt><dd>{x.pages.map((p) => p.name).join(', ') || '—'}</dd></div>
        </dl>
        <div className={t.test} data-ok={x.test && x.test.fail === 0 ? '' : undefined}>
          <Icon name={x.test && x.test.fail === 0 ? 'check' : 'alert'} size={18} />
          <span>{x.test ? <><b>Test : {x.test.fail === 0 ? 'aucune faute' : `${x.test.fail} faute${x.test.fail > 1 ? 's' : ''}`}</b> · {x.test.ok} réussis{x.test.warn ? ` · ${x.test.warn} conseil${x.test.warn > 1 ? 's' : ''}` : ''} · le {day(x.testedAt)}</> : <b>Pas de test</b>}</span>
        </div>
        {warns.length ? <ul className={t.warns}>{warns.map((c) => <li key={c.id}>{c.title}</li>)}</ul> : null}
        {x.shots.length ? <ul className={t.shots} aria-label="Captures">{x.shots.map((s, i) => <li key={s}><a href={s} target="_blank" rel="noopener noreferrer"><img src={s} alt={`Capture ${i + 1}`} /></a></li>)}</ul> : null}
        {admin ? (
          refusing ? (
            <div className={t.refuse}>
              <TextArea label="Motif du refus" rows={2} maxLength={300} placeholder="Une phrase : le designer la lira." value={reason} onChange={(e) => { setReason(e.target.value); setBad(''); }} />
              {bad ? <Notice tone="error">{bad}</Notice> : null}
              <div className={styles.acts}>
                <Button variant="ink" icon="close" busy={busy === 'no'} onClick={() => void decide(false)}>Confirmer le refus</Button>
                <Button variant="quiet" onClick={() => { setRefusing(false); setReason(''); setBad(''); }}>Annuler</Button>
              </div>
            </div>
          ) : (
            <>
              {bad ? <Notice tone="error">{bad}</Notice> : null}
              <div className={styles.acts}>
                <Button icon="check" busy={busy === 'ok'} onClick={() => void decide(true)}>Valider</Button>
                <Button variant="secondary" icon="close" onClick={() => setRefusing(true)}>Refuser</Button>
              </div>
            </>
          )
        ) : <p className={styles.muted}>Votre rôle permet de voir seulement.</p>}
      </div>
      <div className={t.stage}>
        <div className={styles.filters} role="group" aria-label="Taille de l’aperçu">
          <button type="button" aria-pressed={!phone} onClick={() => setPhone(false)}>Ordinateur</button>
          <button type="button" aria-pressed={phone} onClick={() => setPhone(true)}>Téléphone</button>
        </div>
        {x.demoUrl ? <Preview url={x.demoUrl} phone={phone} title={`Aperçu de ${x.name}`} /> : <p className={styles.muted}>Pas de démo en ligne : voir le .zip.</p>}
        {x.demoUrl ? <small className={styles.muted}>{host(x.demoUrl)}</small> : null}
      </div>
    </section>
  );
}

/** The demo, live, in a frame scaled to the room: 1 280 px wide (a computer) or 390 px (a phone). */
function Preview({ url, phone, title }: { url: string; phone: boolean; title: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const width = phone ? 390 : 1280, H = 620;
  const scale = Math.min(1, w / (phone ? width + 40 : width));
  return (
    <div className={t.frame} ref={box} data-phone={phone ? '' : undefined} style={{ height: H }}>
      <iframe title={title} src={url} width={width} height={Math.round(H / scale)} sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
        style={{ transform: phone ? `translateX(-50%) scale(${scale})` : `scale(${scale})`, transformOrigin: phone ? '50% 0' : '0 0' }} />
    </div>
  );
}
