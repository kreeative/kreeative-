'use client';

import { CloudLoader } from '@/components/ui/CloudLoader';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAdmin } from '@/components/admin/AdminContext';
import { Empty, PageHead } from '@/components/admin/AdminShell';
import { Button, ButtonLink } from '@/components/ui/Button';
import { moneyUnit } from '@/lib/format';
import { CategoryPicker } from '@/components/ui/CategoryPicker';
import { Field, TextArea } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import { bookingHome, durationLabel, saveBookingSettings, type Addon, type BookingHome, type BookingSettings, type Service } from '@/lib/bookings';
import { plural, price } from '@/lib/format';
import shared from '../admin.module.css';
import styles from '../rendez-vous/rdv.module.css';

interface Draft { id: string | null; name: string; category: string; duration: string; price: string; deposit: string; desc: string; active: boolean; from: boolean;
  /** the options of this service (ids of her options), and the ones she creates here; newCat: she types a new category */
  opts: string[]; fresh: { name: string; duration: number; price: number }[] }
interface NewOpt { name: string; duration: string; price: string }
interface Extra { index: number | null; name: string; duration: string; price: string; active: boolean; services: string[] }
const draftOf = (s?: Service, addons: Addon[] = []): Draft => ({ opts: addons.filter((a) => a.active && (!a.services?.length || (!!s && a.services.includes(s.id)))).map((a) => a.id), fresh: [], id: s?.id ?? null, name: s?.name ?? '', category: s?.category ?? '', duration: String(s?.duration ?? 60), price: s ? String(s.price) : '', deposit: s?.deposit === null || s?.deposit === undefined ? '' : String(s.deposit), desc: s?.desc ?? '', active: s?.active !== false, from: s?.from === true });
const num = (v: string) => Number(v.replace(/\D/g, ''));

/** Her services (a booking store's products): name, category, duration, price, deposit. Saved on the server with
 *  the rest of her booking settings, which travel untouched. */
export default function ServicesPage() {
  const { store } = useAdmin();
  const [home, setHome] = useState<BookingHome | null>(null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [extra, setExtra] = useState<Extra | null>(null);
  const [newOpt, setNewOpt] = useState<NewOpt | null>(null);
  const storeId = store?.id ?? '';

  const load = useCallback(async () => {
    if (!storeId) return;
    const h = await bookingHome(storeId);
    if (h.ok) { setError(''); setHome(h); } else setError(h.message);
  }, [storeId]);
  useEffect(() => { setHome(null); void load(); }, [load]);

  const services = home?.settings.services ?? [];
  const close = () => { setDraft(null); setErrors({}); setFailed(''); setConfirmDelete(false); setNewOpt(null); };

  const addons = home?.settings.addons ?? [];
  // the money of her prices, written inside the price fields
  const cur = moneyUnit(home?.currency);
  // « Pour : Ponytail, Lace » — the services an option goes with (none: every service)
  const forWhich = (a: Addon) => { const names = (a.services ?? []).map((id) => services.find((s) => s.id === id)?.name).filter(Boolean); return names.length ? `Pour : ${names.join(', ')}` : 'Toutes les prestations'; };
  async function write(next: Service[], patch: Partial<BookingSettings> = {}) {
    if (!home) return false;
    setBusy(true); setFailed('');
    const r = await saveBookingSettings(storeId, { ...home.settings, services: next, ...patch });
    setBusy(false);
    if (!r.ok) { setFailed(r.message); return false; }
    setHome({ ...home, settings: r.settings, configured: true });
    return true;
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft || busy) return;
    const err: Record<string, string> = {};
    if (!draft.name.trim()) err.name = 'Donnez un nom à la prestation.';
    if (draft.price.trim() === '') err.price = 'Indiquez un prix (0 si c’est gratuit).';
    const d = num(draft.duration);
    if (d < 5 || d > 720) err.duration = 'Entre 5 et 720 minutes.';
    setErrors(err);
    if (Object.keys(err).length) return;
    const old = services.find((s) => s.id === draft.id);
    const id = old?.id ?? `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    const one: Service = {
      id, name: draft.name.trim(), category: draft.category.trim(), duration: d, price: num(draft.price), from: draft.from,
      deposit: draft.deposit.trim() === '' ? null : num(draft.deposit), desc: draft.desc.trim(), photo: old?.photo ?? '', active: draft.active, staff: old?.staff ?? [],
    };
    const nextServices = old ? services.map((s) => (s.id === old.id ? one : s)) : [...services, one];
    // her options for this service: ticked → linked to it; unticked → not offered with it (an option « for every
    // service » then lists the others); the ones she created here go with this service
    const nextAddons = addons.map((a) => {
      const was = a.active && (!a.services?.length || a.services.includes(id)), now = draft.opts.includes(a.id);
      if (was === now) return a;
      if (now) return { ...a, active: true, services: a.services?.length ? [...a.services, id] : a.active ? [] : [id] };
      const rest = (a.services?.length ? a.services : nextServices.map((x) => x.id)).filter((x) => x !== id);
      return rest.length ? { ...a, services: rest } : { ...a, active: false };
    }).concat(draft.fresh.map((f) => ({ id: '', name: f.name, duration: f.duration, price: f.price, active: true, services: [id] })));
    if (await write(nextServices, { addons: nextAddons })) close();
  }
  async function saveExtra(e: FormEvent) {
    e.preventDefault();
    if (!extra || busy) return;
    if (!extra.name.trim()) { setFailed('Donnez un nom à l’option.'); return; }
    const old = extra.index === null ? undefined : addons[extra.index];
    const one: Addon = { id: old?.id ?? '', name: extra.name.trim(), duration: Math.min(240, num(extra.duration)), price: num(extra.price), active: extra.active, services: extra.services.filter((id) => services.some((s) => s.id === id)) };
    if (await write(services, { addons: old ? addons.map((a, i) => (i === extra.index ? one : a)) : [...addons, one] })) { setExtra(null); setFailed(''); }
  }
  async function removeExtra() {
    if (!extra || extra.index === null || busy) return;
    if (await write(services, { addons: addons.filter((_, i) => i !== extra.index) })) { setExtra(null); setFailed(''); }
  }
  async function remove() {
    if (!draft?.id || busy) return;
    if (await write(services.filter((s) => s.id !== draft.id))) close();
  }

  if (!store) return <><PageHead title="Prestations" /><Empty icon="store" title="Pas encore de boutique" action={<ButtonLink href="/admin/modeles/">Voir les modèles</ButtonLink>}>Choisissez un modèle de prise de rendez-vous pour commencer.</Empty></>;

  return (
    <>
      <PageHead title="Prestations" sub={home ? plural(services.length, 'prestation', 'prestations') : undefined}
        action={home ? <Button icon="plus" onClick={() => setDraft(draftOf(undefined, addons))}>Ajouter une prestation</Button> : null} />
      {error ? <Notice tone="error" action={<Button variant="secondary" onClick={() => void load()}>Réessayer</Button>}>{error}</Notice> : null}
      {!home && !error ? <CloudLoader /> : null}

      {home ? (services.length === 0
        ? <Empty icon="tag" title="Aucune prestation pour l’instant" action={<Button icon="plus" onClick={() => setDraft(draftOf(undefined, addons))}>Ajouter une prestation</Button>}>Ajoutez ce que vos clientes peuvent réserver : son nom, sa durée et son prix.</Empty>
        : <section className={shared.card} style={{ maxWidth: 1440 }}>
            <ul className={shared.rows}>
              {services.map((s) => (
                <li key={s.id} className={s.active ? undefined : styles.off}>
                  <button type="button" className={shared.row} onClick={() => setDraft(draftOf(s, addons))} aria-label={`Modifier ${s.name}`}>
                    <span className={shared.rowMain}><b>{s.name}</b><small>{[s.category, durationLabel(s.duration), s.active ? '' : 'Masquée'].filter(Boolean).join(' · ')}</small></span>
                    <span className={styles.price}>{s.from ? 'Dès ' : ''}{price(s.price, home.currency)}</span>
                    <Icon name="chevron" size={16} />
                  </button>
                </li>
              ))}
            </ul>
          </section>) : null}

      {home ? (
        <section aria-label="Options" style={{ maxWidth: 1440 }}>
          <h2 className={styles.sectionTitle}>Options</h2>
          <p className={shared.muted} style={{ marginBottom: 'var(--sp-3)' }}>Ce que la cliente peut ajouter à une prestation : une dépose, un soin, un nail art.</p>
          {addons.length ? (
            <div className={shared.card} style={{ marginBottom: 'var(--sp-3)' }}>
              <ul className={shared.rows}>
                {addons.map((a, i) => (
                  <li key={a.id || i} className={a.active ? undefined : styles.off}>
                    <button type="button" className={shared.row} onClick={() => { setFailed(''); setExtra({ index: i, name: a.name, duration: String(a.duration), price: String(a.price), active: a.active, services: a.services ?? [] }); }} aria-label={`Modifier l’option ${a.name}`}>
                      <span className={shared.rowMain}><b>{a.name}</b><small>{[forWhich(a), a.duration ? `+ ${durationLabel(a.duration)}` : '', a.active ? '' : 'Masquée'].filter(Boolean).join(' · ')}</small></span>
                      <span className={styles.price}>+ {price(a.price, home.currency)}</span>
                      <Icon name="chevron" size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <Button variant="secondary" icon="plus" onClick={() => { setFailed(''); setExtra({ index: null, name: '', duration: '0', price: '', active: true, services: [] }); }}>Ajouter une option</Button>
        </section>
      ) : null}

      {extra && home ? (
        <Sheet title={extra.index === null ? 'Nouvelle option' : 'Modifier l’option'} onClose={() => { setExtra(null); setFailed(''); }}>
          <form className={shared.block} style={{ gap: 'var(--sp-4)' }} onSubmit={saveExtra} noValidate>
            <Field label="Nom de l’option" maxLength={80} autoFocus placeholder="Dépose" value={extra.name} onChange={(e) => setExtra({ ...extra, name: e.target.value })} />
            <div className={styles.two}>
              <Field label="Durée en plus" unit="min" inputMode="numeric" value={extra.duration} onChange={(e) => setExtra({ ...extra, duration: e.target.value })} />
              <Field label="Prix" unit={cur} inputMode="numeric" placeholder="2 000" value={extra.price} onChange={(e) => setExtra({ ...extra, price: e.target.value })} />
            </div>
            {services.length ? (
              <div className={styles.forWhich}>
                <span className={styles.forTitle} id="opt-for">Pour quelles prestations ?</span>
                <div className={styles.chips} role="group" aria-labelledby="opt-for">
                  <button type="button" aria-pressed={extra.services.length === 0} onClick={() => setExtra({ ...extra, services: [] })}>Toutes</button>
                  {services.map((s) => {
                    const on = extra.services.includes(s.id);
                    return <button key={s.id} type="button" aria-pressed={on} onClick={() => setExtra({ ...extra, services: on ? extra.services.filter((x) => x !== s.id) : [...extra.services, s.id] })}>{s.name}</button>;
                  })}
                </div>
                <small className={shared.muted}>{extra.services.length ? 'La cliente la verra seulement pour ces prestations.' : 'La cliente la verra pour toutes les prestations.'}</small>
              </div>
            ) : null}
            <div className={styles.switchLine}>
              <span><b>Proposée à la réservation</b></span>
              <button type="button" role="switch" aria-checked={extra.active} aria-label="Option proposée à la réservation" className={shared.switch} onClick={() => setExtra({ ...extra, active: !extra.active })} />
            </div>
            {failed ? <Notice tone="error">{failed}</Notice> : null}
            <Button type="submit" block busy={busy}>{extra.index === null ? 'Ajouter l’option' : 'Enregistrer'}</Button>
            {extra.index !== null ? <Button variant="quiet" block icon="trash" disabled={busy} onClick={() => void removeExtra()}>Supprimer cette option</Button> : null}
          </form>
        </Sheet>
      ) : null}

      {draft && home ? (
        <Sheet title={draft.id ? 'Modifier la prestation' : 'Nouvelle prestation'} sub="Visible sur votre page de réservation dès l’enregistrement." onClose={close} expandable>
          <form className={shared.block} style={{ gap: 'var(--sp-4)' }} onSubmit={save} noValidate>
            <Field label="Nom de la prestation" maxLength={80} autoFocus placeholder="Pose de cils classique" value={draft.name} onChange={(e) => { setDraft({ ...draft, name: e.target.value }); setErrors(({ name: _gone, ...rest }) => rest); }} error={errors.name} />
            <CategoryPicker value={draft.category} categories={services.map((x) => x.category)} onChange={(v) => setDraft({ ...draft, category: v })} />
            <div className={styles.two}>
              <Field label="Durée" unit="min" inputMode="numeric" placeholder="60" value={draft.duration} onChange={(e) => { setDraft({ ...draft, duration: e.target.value }); setErrors(({ duration: _gone, ...rest }) => rest); }} error={errors.duration} />
              <Field label="Prix" unit={cur} inputMode="numeric" placeholder="15 000" value={draft.price} onChange={(e) => { setDraft({ ...draft, price: e.target.value }); setErrors(({ price: _gone, ...rest }) => rest); }} error={errors.price} />
            </div>
            <Field label="Acompte" optional unit={cur} inputMode="numeric" placeholder="5 000" value={draft.deposit} onChange={(e) => setDraft({ ...draft, deposit: e.target.value })} hint="Laissez vide pour suivre votre règle générale." />
            <TextArea label="Description" optional rows={3} maxLength={400} value={draft.desc} onChange={(e) => setDraft({ ...draft, desc: e.target.value })} />
            <div className={styles.forWhich}>
              <span className={styles.forTitle} id="svc-opts">Options de cette prestation</span>
              <div className={styles.chips} role="group" aria-labelledby="svc-opts">
                {addons.map((a) => {
                  const on = draft.opts.includes(a.id);
                  return <button key={a.id} type="button" aria-pressed={on} onClick={() => setDraft({ ...draft, opts: on ? draft.opts.filter((x) => x !== a.id) : [...draft.opts, a.id] })}>{a.name}</button>;
                })}
                {draft.fresh.map((f, i) => <button key={`f${i}`} type="button" aria-pressed onClick={() => setDraft({ ...draft, fresh: draft.fresh.filter((_, j) => j !== i) })} title="Retirer">{f.name}</button>)}
                {newOpt ? null : <button type="button" aria-pressed={false} onClick={() => setNewOpt({ name: '', duration: '0', price: '' })}>+ Nouvelle option</button>}
              </div>
              {newOpt ? (
                <div className={styles.newOpt} role="group" aria-label="Nouvelle option">
                  <Field label="Nom de l’option" maxLength={80} autoFocus placeholder="Dépose" value={newOpt.name} onChange={(e) => setNewOpt({ ...newOpt, name: e.target.value })} />
                  <div className={styles.two}>
                    <Field label="Durée en plus" unit="min" inputMode="numeric" value={newOpt.duration} onChange={(e) => setNewOpt({ ...newOpt, duration: e.target.value })} />
                    <Field label="Prix" unit={cur} inputMode="numeric" placeholder="2 000" value={newOpt.price} onChange={(e) => setNewOpt({ ...newOpt, price: e.target.value })} />
                  </div>
                  <div className={shared.sheetActions}>
                    <Button variant="secondary" disabled={!newOpt.name.trim()} onClick={() => { setDraft({ ...draft, fresh: [...draft.fresh, { name: newOpt.name.trim(), duration: Math.min(240, num(newOpt.duration)), price: num(newOpt.price) }] }); setNewOpt(null); }}>Ajouter l’option</Button>
                    <Button variant="quiet" onClick={() => setNewOpt(null)}>Annuler</Button>
                  </div>
                </div>
              ) : null}
              <small className={shared.muted}>{addons.length || draft.fresh.length ? 'La cliente verra seulement les options cochées.' : 'Ce que la cliente peut ajouter : une dépose, un soin…'}</small>
            </div>
            <div className={styles.switchLine}>
              <span><b>Prix « à partir de »</b><small>Le prix final dépend de la cliente (longueur, volume…).</small></span>
              <button type="button" role="switch" aria-checked={draft.from} aria-label="Prix à partir de" className={shared.switch} onClick={() => setDraft({ ...draft, from: !draft.from })} />
            </div>
            <div className={styles.switchLine}>
              <span><b>Proposée à la réservation</b></span>
              <button type="button" role="switch" aria-checked={draft.active} aria-label="Proposée à la réservation" className={shared.switch} onClick={() => setDraft({ ...draft, active: !draft.active })} />
            </div>
            {failed ? <Notice tone="error">{failed}</Notice> : null}
            <Button type="submit" block busy={busy}>{draft.id ? 'Enregistrer' : 'Ajouter la prestation'}</Button>
            {draft.id ? (confirmDelete
              ? <div className={shared.sheetActions}><Button variant="secondary" icon="trash" disabled={busy} onClick={() => void remove()}>Oui, supprimer</Button><Button variant="quiet" onClick={() => setConfirmDelete(false)}>Annuler</Button></div>
              : <Button variant="quiet" block icon="trash" disabled={busy} onClick={() => setConfirmDelete(true)}>Supprimer cette prestation</Button>) : null}
          </form>
        </Sheet>
      ) : null}
    </>
  );
}
