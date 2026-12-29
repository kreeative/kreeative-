'use client';

import { useCallback, useEffect, useState } from 'react';
import { AccountLink } from '@/components/atlas/AccountLink';
import { Button, ButtonLink } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Field, TextArea } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { atlas, can, openMirror, type AtlasRole, type AtlasStoreSheet } from '@/lib/atlas';
import { DOMAIN_STATUS } from '@/lib/billing';
import { money } from '@/lib/format';
import { isBooking, modelBySlug, SHOP_OPTION } from '@/lib/models';
import { PAYMENT_LABEL, statusLabel } from '@/lib/stores';
import styles from './atlas.module.css';

/* La fiche d'une boutique : tout ce qu'il faut pour aider la vendeuse, sur un seul écran (action « store » de la
   fonction atlas). Voir : support et plus. Modifier, remettre une version, offrir l'option : administrateur et plus. */
const day = (v?: string | null) => { const d = v ? new Date(v) : null; return d && !isNaN(+d) ? d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'; };
const when = (v?: string | null) => { const d = v ? new Date(v) : null; return d && !isNaN(+d) ? d.toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'; };
const num = (n: number) => n.toLocaleString('fr-FR');
const modelName = (slug: string) => (slug === SHOP_OPTION ? 'Option vente de produits' : modelBySlug(slug)?.name ?? (slug || '—'));

export function StoreSheet({ storeId, role, plan, onBack, onToast, onChanged }: {
  storeId: string; role: AtlasRole; plan: React.ReactNode; onBack: () => void; onToast: (m: string) => void; onChanged: () => void;
}) {
  const [data, setData] = useState<AtlasStoreSheet | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [form, setForm] = useState({ name: '', city: '', whatsapp: '', returns: '' });
  const [formError, setFormError] = useState('');
  const load = useCallback(() => {
    setError('');
    void atlas<AtlasStoreSheet>('store', { storeId }).then((r) => {
      if (!r.ok) { setError(r.message); return; }
      setData(r);
      setForm({ name: r.store.name, city: r.store.city, whatsapp: r.store.whatsapp, returns: r.store.returns });
    });
  }, [storeId]);
  useEffect(load, [load]);

  if (!data) {
    return (
      <>
        <button type="button" className={styles.back} onClick={onBack}><Icon name="back" size={16} />Toutes les boutiques</button>
        {error ? <div className={styles.card}><Notice tone="error">{error}</Notice><div className={styles.acts}><Button variant="secondary" icon="refresh" onClick={load}>Réessayer</Button></div></div> : <CloudLoader />}
      </>
    );
  }
  const { store: s, owner: o } = data;
  const admin = can(role, 'admin');
  const site = s.domain && s.domainStatus === 'verified' ? s.domain : `${s.slug}.store.jehre.com`;
  const domain = s.domain ? DOMAIN_STATUS[s.domainStatus ?? ''] : null;
  const booking = isBooking(s.slug, s.model);
  const option = data.purchases.find((p) => p.model === SHOP_OPTION);
  const dirty = form.name !== s.name || form.city !== s.city || form.whatsapp !== s.whatsapp || form.returns !== s.returns;

  async function run(key: string, action: string, body: Record<string, unknown>, ok: string) {
    setBusy(key);
    const r = await atlas(action, { storeId, ...body });
    setBusy('');
    if (!r.ok) { onToast(r.message); return false; }
    onToast(ok); load(); onChanged();
    return true;
  }
  async function save() {
    if (!form.name.trim()) { setFormError('La boutique a besoin d’un nom.'); return; }
    setFormError('');
    setBusy('save');
    const r = await atlas('store_set', { storeId, name: form.name, city: form.city, whatsapp: form.whatsapp, returns: form.returns });
    setBusy('');
    if (!r.ok) { setFormError(r.message); return; }
    onToast('Réglages enregistrés : son site est à jour.'); load(); onChanged();
  }
  function online(on: boolean) {
    if (!window.confirm(on ? `Remettre ${s.name} en ligne ?` : `Mettre ${s.name} hors ligne ? Ses clientes ne verront plus son site. Vous pourrez le remettre.`)) return;
    void run('pub', 'store_set', { published: on }, on ? `${s.name} est en ligne.` : `${s.name} est hors ligne.`);
  }
  function restore(v: { id: number; published_at: string }) {
    if (!window.confirm(`Remettre la version du ${when(v.published_at)} ? Son site redevient comme ce jour-là. La version d’aujourd’hui reste dans la liste.`)) return;
    void run(`v${v.id}`, 'store_restore', { versionId: v.id }, `Version du ${day(v.published_at)} remise.`);
  }
  function offer() {
    if (!window.confirm(`Offrir l’option vente de produits à ${s.name} ? Rien n’est prélevé : Collections, Options et Paniers abandonnés s’ouvrent dans son tableau de bord.`)) return;
    void run('opt', 'store_option', {}, `Option vente de produits ouverte pour ${s.name}.`);
  }
  async function mirror() {
    setBusy('mirror');
    const err = await openMirror(o.id, o.firstName);
    setBusy('');
    if (err) onToast(err);
  }

  return (
    <>
      <button type="button" className={styles.back} onClick={onBack}><Icon name="back" size={16} />Toutes les boutiques</button>
      <div className={styles.sheetHead}>
        <div>
          <h1 className={styles.h1}>{s.name}</h1>
          <p className={styles.muted}>{site} · créée le {day(s.createdAt)}{s.model ? ` · ${modelName(s.model)}` : ''}</p>
        </div>
        <span className={styles.pill} data-tone={s.published ? 'ok' : 'err'}>{s.published ? 'En ligne' : 'Hors ligne'}</span>
      </div>
      <div className={styles.acts}>
        <ButtonLink variant="secondary" icon="globe" href={`https://${site}/`} target="_blank" rel="noopener noreferrer">Ouvrir son site</ButtonLink>
        {admin && o.id ? <Button variant="secondary" icon="eye" busy={busy === 'mirror'} onClick={() => void mirror()}>Voir son compte</Button> : null}
        {o.phone || s.whatsapp ? <ButtonLink variant="secondary" icon="chat" href={`https://wa.me/${(s.whatsapp || o.phone).replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer">WhatsApp</ButtonLink> : null}
        {admin ? (s.published
          ? <Button variant="quiet" icon="lock" busy={busy === 'pub'} onClick={() => online(false)}>Mettre hors ligne</Button>
          : <Button variant="secondary" icon="check" busy={busy === 'pub'} onClick={() => online(true)}>Remettre en ligne</Button>) : null}
      </div>

      <div className={styles.kpis}>
        <div className={styles.kpi}><span>Produits</span><b>{num(s.products)}</b><small>{booking && !option ? 'rendez-vous' : ' '}</small></div>
        <div className={styles.kpi}><span>Commandes</span><b>{num(data.orders.total)}</b><small>{data.orders.last[0] ? `dernière le ${new Date(data.orders.last[0].created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}` : 'aucune'}</small></div>
        <div className={styles.kpi}><span>Visites</span><b>{num(data.visits.week)}</b><small>7 jours · {num(data.visits.month)} sur 30</small></div>
        <div className={styles.kpi}><span>Paniers abandonnés</span><b>{num(data.carts)}</b><small>à relancer</small></div>
      </div>

      <div className={styles.grid}>
        <div className={styles.col}>
          <section className={styles.card}>
            <h2>La vendeuse</h2>
            <dl className={styles.facts}>
              <dt>Nom</dt><dd>{o.firstName || '—'}</dd>
              <dt>E-mail</dt><dd>{o.email ? <AccountLink id={o.id} email={o.email} /> : '—'}</dd>
              <dt>Téléphone</dt><dd>{o.phone || '—'}</dd>
              <dt>WhatsApp de la boutique</dt><dd>{s.whatsapp || '—'}</dd>
              <dt>Ville</dt><dd>{s.city || '—'}</dd>
              <dt>Dernière connexion</dt><dd>{when(o.lastSignIn)}</dd>
            </dl>
          </section>

          <section className={styles.card}>
            <h2>Formule et achats</h2>
            <div className={styles.planBox}>{plan}{s.planUntil || s.planPromo ? <small className={styles.muted}>{s.planUntil ? `Jusqu’au ${day(s.planUntil)}` : ''}{s.planPromo ? ` · ${s.planPromo}` : ''}</small> : null}</div>
            {data.purchases.length ? (
              <ul className={styles.rows}>{data.purchases.map((p, i) => (
                <li key={i} className={styles.store}>
                  <span><b>{modelName(p.model)}</b><small>{day(p.at)}{p.interac ? ' · Interac' : ''}{p.install ? (p.installedAt ? ` · installé le ${day(p.installedAt)}` : ' · installation à faire') : ''}</small></span>
                  <b className={styles.amount}>{p.offered ? 'Offert' : money(p.amount, p.currency || 'XOF')}</b>
                </li>
              ))}</ul>
            ) : <p className={styles.muted}>Aucun achat pour cette boutique.</p>}
            {booking ? (
              option ? <p className={styles.muted}>Option vente de produits : ouverte{option.offered ? ' (offerte)' : ''}.</p>
                : <div className={styles.store}><span><b>Option vente de produits</b><small>Pas prise</small></span>{admin ? <Button variant="secondary" icon="star" busy={busy === 'opt'} onClick={offer}>Offrir l’option</Button> : null}</div>
            ) : null}
          </section>

          <section className={styles.card}>
            <h2>Adresse du site</h2>
            <dl className={styles.facts}>
              <dt>Adresse gratuite</dt><dd>{s.slug}.store.jehre.com</dd>
              <dt>Son domaine</dt><dd>{s.domain || 'aucun'}</dd>
              {s.domain ? <><dt>État</dt><dd>{domain ? <span className={styles.pill} data-tone={domain.tone === 'info' ? undefined : domain.tone}>{domain.label.replace('vos réglages', 'ses réglages')}</span> : s.domainStatus || '—'}</dd><dt>Dernier contrôle</dt><dd>{when(s.domainCheckedAt)}</dd></> : null}
            </dl>
          </section>

          {data.install ? (
            <section className={styles.card}>
              <h2>Demande d’installation</h2>
              <dl className={styles.facts}>
                <dt>Envoyée le</dt><dd>{day(data.install.created_at)}{data.install.paid_at ? ` · payée le ${day(data.install.paid_at)}` : ' · pas encore payée'}</dd>
                <dt>Modèle</dt><dd>{modelName(data.install.model)}</dd>
                <dt>Produits annoncés</dt><dd>{data.install.products_count ?? '—'}</dd>
                <dt>Photos prêtes</dt><dd>{data.install.photos_ready ? 'oui' : 'non'} · logo {data.install.has_logo ? 'oui' : 'non'}</dd>
                {data.install.wishes ? <><dt>Ses souhaits</dt><dd className={styles.pre}>{data.install.wishes}</dd></> : null}
                {data.install.links ? <><dt>Ses liens</dt><dd className={styles.pre}>{data.install.links}</dd></> : null}
              </dl>
            </section>
          ) : null}
        </div>

        <div className={styles.col}>
          <section className={styles.card}>
            <h2>Réglages de la boutique</h2>
            <Field label="Nom de la boutique" value={form.name} maxLength={80} disabled={!admin} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <div className={styles.interacRow}>
              <Field label="Ville" optional value={form.city} maxLength={60} disabled={!admin} onChange={(e) => setForm({ ...form, city: e.target.value })} />
              <Field label="WhatsApp" optional inputMode="tel" value={form.whatsapp} maxLength={30} disabled={!admin} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} />
            </div>
            <TextArea label="Politique de retours et remboursement" optional rows={6} maxLength={8000} value={form.returns} disabled={!admin} onChange={(e) => setForm({ ...form, returns: e.target.value })} />
            {formError ? <Notice tone="error">{formError}</Notice> : null}
            {admin ? <div className={styles.acts}>
              <Button icon="check" busy={busy === 'save'} disabled={!dirty} onClick={() => void save()}>Enregistrer</Button>
              {dirty ? <Button variant="quiet" onClick={() => setForm({ name: s.name, city: s.city, whatsapp: s.whatsapp, returns: s.returns })}>Annuler</Button> : null}
            </div> : null}
          </section>

          <section className={styles.card}>
            <h2>Dernières commandes</h2>
            {data.orders.last.length ? (
              <ul className={styles.rows}>{data.orders.last.map((c) => (
                <li key={c.number} className={styles.store}>
                  <span><b>N° {c.number}{c.name ? ` · ${c.name}` : ''}</b><small>{day(c.created_at)} · {statusLabel(c.status)} · {PAYMENT_LABEL[c.payment_status ?? ''] ?? c.payment_status}</small></span>
                  <b className={styles.amount}>{money(c.total, c.currency || 'XOF')}</b>
                </li>
              ))}</ul>
            ) : <p className={styles.muted}>Aucune commande pour l’instant.</p>}
          </section>

          <section className={styles.card}>
            <h2>Versions publiées</h2>
            {data.versions.length ? (
              <ul className={styles.rows}>{data.versions.map((v, i) => (
                <li key={v.id} className={styles.store}>
                  <span><b>{when(v.published_at)}</b><small>{i === 0 ? 'la version en ligne' : ' '}</small></span>
                  {admin && i > 0 ? <Button variant="secondary" icon="refresh" busy={busy === `v${v.id}`} onClick={() => restore(v)}>Remettre</Button> : null}
                </li>
              ))}</ul>
            ) : <p className={styles.muted}>Pas encore publiée.</p>}
          </section>
        </div>
      </div>
    </>
  );
}
