'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Field, Select, TextArea } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { Icon } from '@/components/ui/Icon';
import { CreaHead, Pill, useLeaveGuard } from '@/components/crea/CreaShell';
import { useCrea } from '@/components/crea/CreaContext';
import { ClientForm } from '@/components/crea/ClientForm';
import { QuoteDoc, totalsOf, type DocQuote } from '@/components/crea/QuoteDoc';
import {
  A4, askBalance, cleanLayout, CURRENCIES, defaultTemplateLayout, deleteQuote, fromMinor, frDate, getQuote, inDays, listClients,
  listPayments, METHODS, money, proofUrl, quoteLink, recordPayment, saveQuote, sendQuote, STATUS, toMinor, verifyPayment, waLink,
  type Client, type Currency, type Layout, type Payment, type Quote,
} from '@/lib/crea';
import styles from '../crea-pages.module.css';

/* One quote. A draft (or a quote sent and not signed yet) is a form, with its A4 page beside it, drawn as her client
   will see it. « Envoyer » gives it its link (WhatsApp, e-mail, copied). Once signed it no longer changes: the page
   shows where it is (seen, signed, deposit, balance), the transfers to check, and asks for the balance. */
interface LineIn { label: string; detail: string; qty: string; price: string }
const emptyLine = (): LineIn => ({ label: '', detail: '', qty: '1', price: '' });
const sigOf = (f: Record<string, unknown>) => JSON.stringify(f, Object.keys(f).sort());

export default function QuotePage() {
  const { profile } = useCrea();
  const [id, setId] = useState<string | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [clients, setClients] = useState<Client[]>([]);
  const [pays, setPays] = useState<Payment[]>([]);
  const [layout, setLayout] = useState<Layout | null>(null);
  // the form
  const [clientId, setClientId] = useState<string>('');
  const [title, setTitle] = useState('');
  const [lines, setLines] = useState<LineIn[]>([emptyLine()]);
  const [currency, setCurrency] = useState<Currency>(profile?.currency ?? 'XOF');
  const [discount, setDiscount] = useState('');
  const [deposit, setDeposit] = useState('50');
  const [delay, setDelay] = useState('');
  const [revisions, setRevisions] = useState('2');
  const [validUntil, setValidUntil] = useState(inDays(30));
  const [terms, setTerms] = useState(profile?.terms ?? '');
  const [busy, setBusy] = useState<'' | 'save' | 'send' | 'balance' | 'delete'>('');
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [newClient, setNewClient] = useState(false);
  const [view, setView] = useState<'form' | 'page'>('form');
  const [copied, setCopied] = useState(false);

  // what was last written (or opened): leaving with something else asks first
  const savedSig = useRef('');
  const fill = useCallback((q: Quote) => {
    savedSig.current = sigOf({ clientId: q.client_id ?? '', title: q.title, currency: q.currency, lines: q.lines.length ? q.lines.map((l) => ({ label: l.label, detail: l.detail ?? '', qty: String(l.qty), price: fromMinor(l.price, q.currency) })) : [emptyLine()], discount: fromMinor(q.discount, q.currency), deposit: String(q.deposit_percent), delay: q.delay, revisions: q.revisions === null ? '' : String(q.revisions), validUntil: q.valid_until ?? '', terms: q.terms });
    setQuote(q); setId(q.id);
    setClientId(q.client_id ?? ''); setTitle(q.title); setCurrency(q.currency);
    setLines(q.lines.length ? q.lines.map((l) => ({ label: l.label, detail: l.detail ?? '', qty: String(l.qty), price: fromMinor(l.price, q.currency) })) : [emptyLine()]);
    setDiscount(fromMinor(q.discount, q.currency)); setDeposit(String(q.deposit_percent)); setDelay(q.delay);
    setRevisions(q.revisions === null ? '' : String(q.revisions)); setValidUntil(q.valid_until ?? ''); setTerms(q.terms);
    setLayout(cleanLayout(q.layout));
  }, []);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const qid = p.get('id'), copy = p.get('copie');
    void (async () => {
      setClients(await listClients());
      if (qid) {
        const q = await getQuote(qid);
        if (q) { fill(q); setPays(await listPayments(q.id)); }
        else setMsg({ tone: 'error', text: 'Ce devis est introuvable.' });
      } else {
        setLayout(await defaultTemplateLayout());
        if (copy) { const q = await getQuote(copy); if (q) { fill(q); setQuote(null); setId(null); setLayout(cleanLayout(q.layout)); setValidUntil(inDays(30)); } }
        const c = p.get('client'); if (c) setClientId(c);
        // a new quote: only what she types makes it « changed »
        if (!copy) savedSig.current = 'new';
      }
      setLoaded(true);
    })();
  }, [fill]);

  const locked = !!quote && ['signe', 'acompte', 'solde', 'refuse', 'expire'].includes(quote.status);
  const client = clients.find((c) => c.id === clientId) ?? null;
  const minorLines = useMemo(() => lines.filter((l) => l.label.trim() || l.price).map((l) => ({ label: l.label, detail: l.detail, qty: Math.max(0, Number(l.qty.replace(',', '.')) || 0), price: toMinor(l.price, currency) })), [lines, currency]);
  const discountMinor = toMinor(discount, currency);
  const depositPct = Math.max(0, Math.min(100, Math.round(Number(deposit) || 0)));
  const t = totalsOf(minorLines, discountMinor, depositPct);
  const doc: DocQuote = locked && quote ? quote : {
    number: quote?.number ?? 0, title, lines: minorLines, discount: discountMinor, currency, deposit_percent: depositPct, delay,
    revisions: revisions === '' ? null : Math.max(0, Math.min(50, Math.round(Number(revisions) || 0))), terms, valid_until: validUntil || null,
    ...t, client: client ? { name: client.name, company: client.company, email: client.email, whatsapp: client.whatsapp } : {}, created_at: quote?.created_at,
  };
  const docProfile = { name: profile?.name ?? '', job: profile?.job ?? '', logo: profile?.logo ?? '', email: profile?.email ?? '', phone: profile?.phone ?? '', address: profile?.address ?? '', terms: profile?.terms ?? '' };

  const sig = sigOf({ clientId, title, currency, lines, discount, deposit, delay, revisions, validUntil, terms });
  const untouched = savedSig.current === 'new' && !clientId && !title && lines.every((l) => !l.label && !l.price && !l.detail);
  const dirty = loaded && !locked && !untouched && sig !== savedSig.current;
  const release = useLeaveGuard(dirty);
  // a word that went well goes by itself; the page shows it where she is looking
  const msgRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!msg) return;
    msgRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    if (msg.tone === 'error') return;
    const t = window.setTimeout(() => setMsg(null), 5000); return () => window.clearTimeout(t);
  }, [msg]);

  // the page fits its column
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.6);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(1, el.clientWidth / A4.w)));
    ro.observe(el); return () => ro.disconnect();
  }, [loaded, view]);

  const setLine = (i: number, k: keyof LineIn, v: string) => { setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l))); if (errors.lines || errors[`price${i}`]) setErrors((x) => ({ ...x, lines: '', [`price${i}`]: '' })); };

  function check(): boolean {
    const e: Record<string, string> = {};
    if (!clientId) e.client = 'Choisissez le client, ou ajoutez-en un.';
    if (!minorLines.some((l) => l.label.trim())) e.lines = 'Ajoutez au moins une prestation.';
    minorLines.forEach((l, i) => { if (l.label.trim() && !l.price) e[`price${i}`] = 'Le prix ?'; });
    setErrors(e);
    return !Object.values(e).some(Boolean);
  }
  async function save(): Promise<Quote | null> {
    if (!check() || !layout) { setMsg({ tone: 'error', text: 'Il manque quelque chose : regardez les champs en rouge.' }); return null; }
    const r = await saveQuote({
      client_id: clientId || null, client: client ? { name: client.name, company: client.company, email: client.email, whatsapp: client.whatsapp } : {},
      title, lines: minorLines.filter((l) => l.label.trim()), discount: discountMinor, currency, deposit_percent: depositPct, delay,
      revisions: doc.revisions, terms, valid_until: validUntil || null, layout,
    }, id ?? undefined);
    if (!r.ok || !r.quote) { setMsg({ tone: 'error', text: r.message ?? 'Le devis n’a pas pu être enregistré.' }); return null; }
    fill(r.quote);
    if (!id) window.history.replaceState(null, '', `/crea/devis/?id=${r.quote.id}`);
    return r.quote;
  }
  async function onSave() { setBusy('save'); setMsg(null); const q = await save(); setBusy(''); if (q) setMsg({ tone: 'ok', text: 'Le devis est enregistré.' }); }
  async function onSend() {
    setBusy('send'); setMsg(null);
    const q = await save();
    if (!q) { setBusy(''); return; }
    const r = await sendQuote(q.id);
    setBusy('');
    if (r.ok && r.quote) { fill(r.quote); setMsg({ tone: 'ok', text: 'Votre devis est prêt à partir : envoyez son lien à votre client.' }); }
    else setMsg({ tone: 'error', text: r.message ?? 'Le devis n’a pas pu être envoyé.' });
  }
  async function onBalance() {
    if (!quote) return;
    setBusy('balance');
    const r = await askBalance(quote.id);
    setBusy('');
    if (r.ok && r.quote) { fill(r.quote); setMsg({ tone: 'ok', text: 'Le solde est demandé : votre client le paie depuis le même lien.' }); }
    else setMsg({ tone: 'error', text: r.message ?? 'La demande n’a pas abouti.' });
  }
  async function onVerify(p: Payment, ok: boolean) {
    if (!(await verifyPayment(p.id, ok))) { setMsg({ tone: 'error', text: 'La confirmation n’a pas abouti. Réessayez.' }); return; }
    const q = quote && (await getQuote(quote.id)); if (q) fill(q);
    setPays(quote ? await listPayments(quote.id) : []);
    setMsg({ tone: ok ? 'ok' : 'info', text: ok ? 'Paiement confirmé.' : 'Paiement refusé : votre client peut envoyer une autre capture.' });
  }
  async function onCash(kind: 'acompte' | 'solde') {
    if (!quote) return;
    const r = await recordPayment(quote.id, kind, 'especes');
    if (r.ok && r.quote) { fill(r.quote); setPays(await listPayments(quote.id)); setMsg({ tone: 'ok', text: 'Le paiement est enregistré.' }); }
    else setMsg({ tone: 'error', text: r.message ?? 'Le paiement n’a pas pu être enregistré.' });
  }
  /** « Mise en page »: what she typed is kept first (a new quote becomes a draft), then the editor opens */
  async function toLayout() {
    if (quote && !dirty) { window.location.assign(`/crea/mise-en-page/?devis=${quote.id}`); return; }
    setBusy('save'); setMsg(null);
    const q = await save();
    setBusy('');
    if (q) { release(); window.location.assign(`/crea/mise-en-page/?devis=${q.id}`); }
  }
  async function onDelete() {
    if (!quote || !window.confirm(`Supprimer le devis n° ${quote.number} ?`)) return;
    setBusy('delete');
    const ok = await deleteQuote(quote.id);
    setBusy('');
    if (ok) { release(); window.location.assign('/crea/'); } else setMsg({ tone: 'error', text: 'Un devis signé ou payé ne se supprime pas.' });
  }

  if (!loaded) return <p className={styles.none}>Chargement…</p>;
  const link = quote && quote.status !== 'brouillon' ? quoteLink(quote.token) : '';
  const shareText = quote ? `Bonjour${quote.client?.name ? ' ' + quote.client.name.split(' ')[0] : ''}, voici votre devis n° ${quote.number}${profile?.name ? ' de ' + profile.name : ''} : ${link}` : '';
  const balanceText = quote ? `Bonjour${quote.client?.name ? ' ' + quote.client.name.split(' ')[0] : ''}, le travail est terminé. Vous pouvez payer le solde du devis n° ${quote.number} ici : ${link}` : '';
  const toCheck = pays.filter((p) => p.status === 'a_verifier');
  const paidDeposit = !!quote?.deposit_paid_at, signed = !!quote?.signed_at;
  const restAmount = quote ? quote.total - (quote.deposit_paid_at ? quote.deposit : 0) : 0;
  const clientLabels = clients.map((c, i) => `${c.name}${c.company ? ' · ' + c.company : ''}${clients.findIndex((x) => x.name === c.name && x.company === c.company) !== i ? ` (${i + 1})` : ''}`);

  return (
    <>
      <CreaHead
        title={quote ? `Devis n° ${quote.number}` : 'Nouveau devis'}
        sub={quote ? <><Pill tone={STATUS[quote.status].tone}>{STATUS[quote.status].label}</Pill>{' '}{quote.client?.name ? `· ${quote.client.name}` : ''}</> : 'Vos prestations, vos prix, vos conditions.'}
        action={<>
          {!locked ? <Button variant="secondary" icon="brush" onClick={() => void toLayout()}>Mise en page</Button> : null}
          {quote ? <ButtonLink variant="secondary" icon="copy" href={`/crea/devis/?copie=${quote.id}`}>Dupliquer</ButtonLink> : null}
        </>}
      />
      {msg ? <div ref={msgRef} style={{ marginBottom: 16, scrollMarginTop: 96 }}><Notice tone={msg.tone}>{msg.text}</Notice></div> : null}

      <div className={[styles.tabs, styles.switch].join(' ')} role="tablist" aria-label="Formulaire ou page du devis">
        <button type="button" role="tab" className={styles.tab} aria-selected={view === 'form'} onClick={() => setView('form')}>{locked ? 'Suivi' : 'Le devis'}</button>
        <button type="button" role="tab" className={styles.tab} aria-selected={view === 'page'} onClick={() => setView('page')}>Aperçu</button>
      </div>

      <div className={styles.split} data-view={view}>
        <div className={styles.form}>
          {quote && quote.status !== 'brouillon' ? (
            <section className={styles.card}>
              <h2>Où il en est</h2>
              <ul className={styles.steps}>
                <li data-on={quote.sent_at ? '' : undefined}><span className={styles.dot} />Envoyé{quote.sent_at ? ` · ${frDate(quote.sent_at)}` : ''}</li>
                <li data-on={quote.viewed_at ? '' : undefined}><span className={styles.dot} />Vu par le client{quote.viewed_at ? ` · ${frDate(quote.viewed_at)}` : ''}</li>
                <li data-on={signed ? '' : undefined}><span className={styles.dot} />Signé{quote.signed_at ? ` · ${frDate(quote.signed_at)}` : ''}</li>
                {quote.deposit > 0 ? <li data-on={paidDeposit ? '' : undefined}><span className={styles.dot} />Acompte payé · {money(quote.deposit, quote.currency)}</li> : null}
                <li data-on={quote.balance_paid_at ? '' : undefined}><span className={styles.dot} />Soldé · {money(quote.total, quote.currency)}</li>
              </ul>
              {quote.status === 'refuse' ? <Notice tone="error">Votre client a refusé ce devis. Dupliquez-le pour lui en proposer un autre.</Notice> : null}
              <div className={styles.link}><Icon name="link" size={16} /><span>{link}</span></div>
              <div className={styles.actions}>
                <Button variant="secondary" icon="copy" done={copied} onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { window.prompt('Copiez le lien :', link); } }}>Copier le lien</Button>
                {quote.client?.whatsapp ? <ButtonLink variant="secondary" icon="chat" href={waLink(quote.client.whatsapp, shareText)} target="_blank" rel="noopener">WhatsApp</ButtonLink> : null}
                {quote.client?.email ? <ButtonLink variant="secondary" icon="mail" href={`mailto:${quote.client.email}?subject=${encodeURIComponent(`Devis n° ${quote.number}`)}&body=${encodeURIComponent(shareText)}`}>E-mail</ButtonLink> : null}
                <ButtonLink variant="quiet" icon="eye" href={link} target="_blank" rel="noopener">Voir comme le client</ButtonLink>
              </div>
            </section>
          ) : null}

          {quote && signed ? (
            <section className={styles.card}>
              <h2>Paiements</h2>
              {toCheck.length ? <p className={styles.muted} style={{ marginBottom: 8 }}>Vérifiez sur votre téléphone que l’argent est bien arrivé, puis confirmez.</p> : null}
              {pays.length ? pays.map((p) => (
                <div key={p.id} className={styles.pay}>
                  <div><b>{p.kind === 'acompte' ? 'Acompte' : 'Solde'} · {money(p.amount, p.currency)}</b><p className={styles.muted}>{METHODS[p.method] ?? p.method} · {frDate(p.created_at)}</p></div>
                  {p.status === 'a_verifier' ? <>
                    {p.proof ? <Button variant="quiet" icon="image" onClick={async () => { const r = await proofUrl(p.id); if (r.ok && r.url) window.open(r.url, '_blank', 'noopener'); else setMsg({ tone: 'error', text: 'La capture ne s’ouvre pas.' }); }}>Capture</Button> : null}
                    <Button variant="ink" onClick={() => void onVerify(p, true)}>Paiement reçu</Button>
                    <Button variant="secondary" onClick={() => void onVerify(p, false)}>Pas reçu</Button>
                  </> : <Pill tone={p.status === 'paye' ? 'green' : 'red'}>{p.status === 'paye' ? 'Reçu' : 'Refusé'}</Pill>}
                </div>
              )) : <p className={styles.muted}>Aucun paiement pour l’instant.</p>}
              <div className={styles.actions}>
                {quote.deposit > 0 && !paidDeposit && !pays.some((p) => p.kind === 'acompte' && p.status === 'a_verifier') ? <Button variant="secondary" onClick={() => void onCash('acompte')}>Acompte reçu en espèces</Button> : null}
                {(paidDeposit || quote.deposit === 0) && !quote.balance_paid_at && !quote.balance_asked_at ? <Button busy={busy === 'balance'} onClick={() => void onBalance()}>Demander le solde · {money(restAmount, quote.currency)}</Button> : null}
                {quote.balance_asked_at && !quote.balance_paid_at && quote.client?.whatsapp ? <ButtonLink variant="secondary" icon="chat" href={waLink(quote.client.whatsapp, balanceText)} target="_blank" rel="noopener">Rappeler le solde sur WhatsApp</ButtonLink> : null}
                {quote.balance_asked_at && !quote.balance_paid_at && !pays.some((p) => p.kind === 'solde' && p.status === 'a_verifier') ? <Button variant="secondary" onClick={() => void onCash('solde')}>Solde reçu en espèces</Button> : null}
              </div>
            </section>
          ) : null}

          {!locked ? (
            <>
              {quote && quote.status !== 'brouillon' ? <div style={{ marginBottom: 16 }}><Notice tone="info">Votre client verra vos changements dès que vous enregistrez.</Notice></div> : null}
              <section className={styles.card}>
                <h2>Client</h2>
                <div className={styles.grid} style={{ marginTop: 12 }}>
                  <div className={styles.full}>
                    {clients.length ? (
                      <Select label="Client" value={clientLabels[clients.findIndex((c) => c.id === clientId)] ?? ''} options={['Choisir un client', ...clientLabels]} onChange={(e) => { const i = clientLabels.indexOf(e.target.value); setClientId(i >= 0 ? clients[i]!.id : ''); setErrors((x) => ({ ...x, client: '' })); }} />
                    ) : <p className={styles.muted}>Pas encore de client enregistré.</p>}
                    {errors.client ? <p style={{ color: 'var(--err-ink)', fontSize: 13, marginTop: 6 }}>{errors.client}</p> : null}
                  </div>
                  <div className={styles.full}><Button variant="secondary" icon="userAdd" onClick={() => setNewClient(true)}>Nouveau client</Button></div>
                </div>
              </section>

              <section className={styles.card}>
                <h2>Prestations</h2>
                <div style={{ marginTop: 12 }}>
                  <Field label="Titre du projet" optional value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Identité visuelle" />
                </div>
                <div style={{ marginTop: 16 }}>
                  {lines.map((l, i) => (
                    <div key={i} className={styles.lineItem}>
                      <Field label={`Prestation ${i + 1}`} value={l.label} onChange={(e) => setLine(i, 'label', e.target.value)} maxLength={200} placeholder="Création du logo" />
                      <Field label="Qté" inputMode="decimal" value={l.qty} onChange={(e) => setLine(i, 'qty', e.target.value.replace(/[^\d.,]/g, ''))} />
                      <Field className={styles.price} label={`Prix (${CURRENCIES.find((c) => c.id === currency)?.short})`} inputMode="decimal" value={l.price} onChange={(e) => setLine(i, 'price', e.target.value.replace(/[^\d.,\s]/g, ''))} error={errors[`price${i}`] || undefined} />
                      <button type="button" className={styles.iconBtn} aria-label={`Retirer la prestation ${i + 1}`} onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : [emptyLine()]))}><Icon name="trash" size={16} /></button>
                      <div className={styles.detail}><Field label="Détail" optional value={l.detail} onChange={(e) => setLine(i, 'detail', e.target.value)} maxLength={500} placeholder="3 propositions, fichiers sources" /></div>
                    </div>
                  ))}
                  {errors.lines ? <p style={{ color: 'var(--err-ink)', fontSize: 13, marginBottom: 8 }}>{errors.lines}</p> : null}
                  <Button variant="secondary" icon="plus" onClick={() => setLines((ls) => (ls.length < 40 ? [...ls, emptyLine()] : ls))}>Ajouter une prestation</Button>
                </div>
              </section>

              <section className={styles.card}>
                <h2>Prix et conditions</h2>
                <div className={styles.grid} style={{ marginTop: 12 }}>
                  <Select label="Devise" value={CURRENCIES.find((c) => c.id === currency)?.label} options={CURRENCIES.map((c) => c.label)} onChange={(e) => setCurrency(CURRENCIES.find((c) => c.label === e.target.value)?.id ?? 'XOF')} />
                  <Field label="Remise" optional inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value.replace(/[^\d.,\s]/g, ''))} unit={CURRENCIES.find((c) => c.id === currency)?.short} />
                  <Field label="Acompte à la signature" inputMode="numeric" value={deposit} onChange={(e) => setDeposit(e.target.value.replace(/\D/g, '').slice(0, 3))} unit="%" />
                  <Field label="Retouches comprises" optional inputMode="numeric" value={revisions} onChange={(e) => setRevisions(e.target.value.replace(/\D/g, '').slice(0, 2))} />
                  <Field label="Délai" optional value={delay} onChange={(e) => setDelay(e.target.value)} maxLength={120} placeholder="2 semaines" />
                  <Field label="Valable jusqu’au" type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
                  <TextArea className={styles.full} label="Conditions" optional rows={4} maxLength={3000} value={terms} onChange={(e) => setTerms(e.target.value)} />
                </div>
                <div className={styles.sum} style={{ marginTop: 16 }}>
                  <p><span>Sous-total</span><span>{money(t.subtotal, currency)}</span></p>
                  {discountMinor ? <p><span>Remise</span><span>−{money(Math.min(discountMinor, t.subtotal), currency)}</span></p> : null}
                  <p className={styles.big}><span>Total</span><span>{money(t.total, currency)}</span></p>
                  {depositPct ? <p><span>Acompte {depositPct} %</span><span>{money(t.deposit, currency)}</span></p> : null}
                </div>
              </section>

              <div className={styles.actions}>
                <Button busy={busy === 'send'} icon="send" onClick={() => void onSend()}>{quote && quote.status !== 'brouillon' ? 'Enregistrer et renvoyer' : 'Envoyer au client'}</Button>
                <Button variant="secondary" busy={busy === 'save'} onClick={() => void onSave()}>Enregistrer</Button>
                {quote ? <Button variant="quiet" icon="trash" busy={busy === 'delete'} onClick={() => void onDelete()}>Supprimer</Button> : null}
              </div>
            </>
          ) : null}
        </div>

        <div className={styles.preview}>
          <div className={styles.previewBox} ref={box}>
            {layout ? <QuoteDoc layout={layout} quote={doc} profile={docProfile} scale={scale} /> : null}
          </div>
          {!profile ? <p className={styles.muted}>Ajoutez vos infos (nom, logo) dans <a href="/crea/infos/"><b>Mes infos</b></a>.</p> : null}
        </div>
      </div>

      {newClient ? <ClientForm start={{}} onClose={() => setNewClient(false)} onSaved={(c) => { setClients((l) => [c, ...l]); setClientId(c.id); setNewClient(false); setErrors((x) => ({ ...x, client: '' })); }} /> : null}
    </>
  );
}
