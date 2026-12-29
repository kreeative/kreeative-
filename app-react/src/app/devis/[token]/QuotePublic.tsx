'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Check, Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { Modal } from '@/components/ui/Modal';
import { SignaturePad } from '@/components/ui/SignaturePad';
import { Icon, Logo } from '@/components/ui/Icon';
import { QuoteDoc, type DocProfile, type DocQuote } from '@/components/crea/QuoteDoc';
import { toDataUrl } from '@/components/crea/image';
import { A4, call, cleanLayout, money, type Pay, type Status } from '@/lib/crea';
import styles from './devis.module.css';

/* Her client's page: the quote as she drew it, then « Signer » (his name and his signature drawn with a finger),
   then « Payer l'acompte » (a transfer to one of her numbers, its capture joined; she confirms on receipt), and later
   the balance, from the same link. Nothing to create, nothing to install. */
type PubQuote = DocQuote & { id: string; status: Status; layout: unknown; deposit_paid_at: string | null; balance_asked_at: string | null; balance_paid_at: string | null };
type PubProfile = DocProfile & { pay: Pay };
interface PubPay { kind: 'acompte' | 'solde'; method: string; amount: number; status: 'a_verifier' | 'paye' | 'refuse' }
const WAYS: { id: 'wave' | 'orange' | 'mtn' | 'moov'; label: string; keys: (keyof Pay)[] }[] = [
  { id: 'wave', label: 'Wave', keys: ['wave', 'wavePhone'] },
  { id: 'orange', label: 'Orange Money', keys: ['orange'] },
  { id: 'mtn', label: 'MTN MoMo', keys: ['mtn'] },
  { id: 'moov', label: 'Moov Money', keys: ['moov'] },
];

export function QuotePublic({ token }: { token: string }) {
  const [data, setData] = useState<{ quote: PubQuote; profile: PubProfile; payments: PubPay[] } | null>(null);
  const [missing, setMissing] = useState(false);
  const [open, setOpen] = useState<'' | 'sign' | 'pay' | 'refuse'>('');
  const [done, setDone] = useState('');
  const load = useCallback(async () => {
    const r = await call<{ quote: PubQuote; profile: PubProfile; payments: PubPay[] }>({ action: 'view', token });
    if (r.ok && r.quote) setData({ quote: r.quote, profile: r.profile, payments: r.payments ?? [] }); else setMissing(true);
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.45);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(1, el.clientWidth / A4.w)));
    ro.observe(el); return () => ro.disconnect();
  }, [data]);

  if (missing) return (
    <main className={styles.lost}><Logo height={34} rainbow /><h1>Ce devis est introuvable</h1><p>Le lien est peut-être incomplet. Demandez-le à nouveau à la personne qui vous l’a envoyé.</p></main>
  );
  if (!data) return <main className={styles.lost}><p>Chargement de votre devis…</p></main>;
  const { quote: q, profile: p, payments } = data;
  const pending = (k: 'acompte' | 'solde') => payments.some((x) => x.kind === k && x.status === 'a_verifier');
  const rest = q.total - (q.deposit_paid_at ? q.deposit : 0);
  const canSign = q.status === 'envoye' || q.status === 'vu';
  const payDeposit = !!q.signed_at && q.deposit > 0 && !q.deposit_paid_at && !pending('acompte');
  const payBalance = !!q.balance_asked_at && !q.balance_paid_at && !pending('solde');
  const ways = WAYS.filter((w) => w.keys.some((k) => p.pay?.[k]));
  const payKind: 'acompte' | 'solde' = payDeposit ? 'acompte' : 'solde';

  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <span className={styles.who}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {p.logo ? <img src={p.logo} alt="" /> : <b>{(p.name || 'J').slice(0, 1)}</b>}
          <span><b>{p.name || 'Votre prestataire'}</b><small>Devis n° {q.number}</small></span>
        </span>
        <Button variant="secondary" icon="file" onClick={() => window.print()}>PDF</Button>
      </header>

      <div className={styles.notes}>
        {done ? <Notice tone="ok">{done}</Notice> : null}
        {q.status === 'refuse' ? <Notice tone="info">Vous avez refusé ce devis.</Notice> : null}
        {q.status === 'expire' ? <Notice tone="info">Ce devis a expiré. Demandez-en un nouveau à {p.name || 'votre prestataire'}.</Notice> : null}
        {pending('acompte') || pending('solde') ? <Notice tone="info">Votre paiement est bien arrivé chez {p.name || 'votre prestataire'}, qui le vérifie.</Notice> : null}
        {q.signed_at && !q.deposit_paid_at && q.deposit > 0 && !pending('acompte') && !done ? <Notice tone="ok">Devis signé. Il reste l’acompte de {money(q.deposit, q.currency)} pour lancer le travail.</Notice> : null}
        {q.deposit_paid_at && !q.balance_paid_at && !q.balance_asked_at ? <Notice tone="ok">Acompte reçu, merci. Le solde vous sera demandé à la livraison.</Notice> : null}
        {q.balance_paid_at ? <Notice tone="ok">Tout est payé. Merci !</Notice> : null}
      </div>

      <div className={styles.docBox} ref={box}>
        <QuoteDoc layout={cleanLayout(q.layout)} quote={q} profile={p} scale={scale} />
      </div>

      {canSign || payDeposit || payBalance ? (
        <div className={styles.bar}>
          <div className={styles.barIn}>
            <span className={styles.barSum}><small>{canSign ? 'Total' : payDeposit ? `Acompte ${q.deposit_percent} %` : 'Solde'}</small><b>{money(canSign ? q.total : payDeposit ? q.deposit : rest, q.currency)}</b></span>
            {canSign ? <Button icon="pen" onClick={() => setOpen('sign')}>Signer le devis</Button> : <Button icon="wallet" onClick={() => setOpen('pay')}>{payDeposit ? 'Payer l’acompte' : 'Payer le solde'}</Button>}
          </div>
        </div>
      ) : null}

      {open === 'sign' ? <SignSheet token={token} quote={q} name={p.name} onClose={() => setOpen('')} onDone={(d) => { setData((x) => x && { ...x, ...d }); setOpen(''); setDone('Merci, le devis est signé.'); }} /> : null}
      {open === 'pay' ? <PaySheet token={token} kind={payKind} amount={payKind === 'acompte' ? q.deposit : rest} currency={q.currency} ways={ways} pay={p.pay} to={p.name} onClose={() => setOpen('')} onDone={(d) => { setData((x) => x && { ...x, ...d }); setOpen(''); setDone(`Capture envoyée. ${p.name || 'Votre prestataire'} confirme à la réception.`); }} /> : null}
      {open === 'refuse' ? (
        <Modal title="Refuser ce devis ?" sub={`${p.name || 'Votre prestataire'} le verra sur son tableau de bord.`} onClose={() => setOpen('')}>
          <div className={styles.modalActs}>
            <Button variant="secondary" onClick={() => setOpen('')}>Retour</Button>
            <Button variant="ink" onClick={async () => { const r = await call<{ quote: PubQuote; profile: PubProfile; payments: PubPay[] }>({ action: 'refuse', token }); setOpen(''); if (r.ok && r.quote) setData({ quote: r.quote, profile: r.profile, payments: r.payments ?? [] }); }}>Refuser</Button>
          </div>
        </Modal>
      ) : null}
      {canSign ? <p className={styles.refuse}><button type="button" onClick={() => setOpen('refuse')}>Refuser ce devis</button></p> : null}
      <footer className={styles.foot}>Devis envoyé avec <a href="https://jehre.com/" target="_blank" rel="noopener">Jehre Créa</a></footer>
    </div>
  );
}

function SignSheet({ token, quote, name, onClose, onDone }: { token: string; quote: PubQuote; name: string; onClose: () => void; onDone: (d: { quote: PubQuote; payments: PubPay[] }) => void }) {
  const [who, setWho] = useState(quote.client?.name ?? '');
  const [png, setPng] = useState('');
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  async function sign() {
    const e: Record<string, string> = {};
    if (who.trim().length < 2) e.name = 'Écrivez votre nom.';
    if (!png) e.sig = 'Signez dans le cadre.';
    if (!agree) e.agree = 'Cochez pour accepter le devis.';
    setErr(e); if (Object.values(e).some(Boolean)) return;
    setBusy(true); setMsg('');
    const r = await call<{ quote: PubQuote; payments: PubPay[] }>({ action: 'sign', token, name: who.trim(), signature: png });
    setBusy(false);
    if (r.ok && r.quote) onDone({ quote: r.quote, payments: r.payments ?? [] }); else setMsg(r.message ?? 'La signature n’a pas abouti. Réessayez.');
  }
  return (
    <Modal title="Signer le devis" sub={`Devis n° ${quote.number}${name ? ` de ${name}` : ''} · ${money(quote.total, quote.currency)}`} onClose={onClose}>
      <div className={styles.form}>
        <Field label="Votre nom" value={who} onChange={(e) => { setWho(e.target.value); setErr((x) => ({ ...x, name: '' })); }} maxLength={80} error={err.name || undefined} autoComplete="name" />
        <SignaturePad label="Votre signature" error={err.sig || undefined} onChange={(v) => { setPng(v); if (v) setErr((x) => ({ ...x, sig: '' })); }} />
        <Check checked={agree} onChange={(e) => { setAgree(e.target.checked); setErr((x) => ({ ...x, agree: '' })); }} error={err.agree || undefined}>J’accepte ce devis, ses prix et ses conditions.</Check>
        {msg ? <Notice tone="error">{msg}</Notice> : null}
        <Button block busy={busy} onClick={() => void sign()}>Signer</Button>
      </div>
    </Modal>
  );
}

function PaySheet({ token, kind, amount, currency, ways, pay, to, onClose, onDone }: {
  token: string; kind: 'acompte' | 'solde'; amount: number; currency: string; ways: typeof WAYS; pay: Pay; to: string;
  onClose: () => void; onDone: (d: { quote: PubQuote; payments: PubPay[] }) => void;
}) {
  const [way, setWay] = useState(ways[0]?.id ?? '');
  const [proof, setProof] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [copied, setCopied] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const w = ways.find((x) => x.id === way);
  const number = w ? (w.id === 'wave' ? pay.wavePhone : pay[w.id as keyof Pay]) : '';
  async function send() {
    if (!proof) { setMsg('Ajoutez la capture de votre transfert.'); return; }
    setBusy(true); setMsg('');
    const r = await call<{ quote: PubQuote; payments: PubPay[] }>({ action: 'pay', token, kind, method: way, proof });
    setBusy(false);
    if (r.ok && r.quote) onDone({ quote: r.quote, payments: r.payments ?? [] }); else setMsg(r.message ?? 'Le paiement n’a pas pu être envoyé. Réessayez.');
  }
  if (!ways.length) return (
    <Modal title={kind === 'acompte' ? 'Payer l’acompte' : 'Payer le solde'} onClose={onClose}>
      <Notice tone="info">{to || 'Votre prestataire'} n’a pas encore ajouté de moyen de paiement. Écrivez-lui directement.</Notice>
    </Modal>
  );
  return (
    <Modal title={kind === 'acompte' ? 'Payer l’acompte' : 'Payer le solde'} sub={`${money(amount, currency)} à ${to || 'votre prestataire'}`} onClose={onClose}>
      <div className={styles.form}>
        <div className={styles.ways} role="radiogroup" aria-label="Moyen de paiement">
          {ways.map((x) => <button key={x.id} type="button" role="radio" aria-checked={x.id === way} className={styles.way} onClick={() => setWay(x.id)}>{x.label}</button>)}
        </div>
        <ol className={styles.howto}>
          <li>
            {w?.id === 'wave' && pay.wave ? <>Payez <b>{money(amount, currency)}</b> avec le lien Wave :<div style={{ marginTop: 8 }}><ButtonLink variant="secondary" icon="external" href={pay.wave} target="_blank" rel="noopener">Ouvrir Wave</ButtonLink></div></> : null}
            {number ? <>{w?.id === 'wave' && pay.wave ? 'Ou envoyez' : 'Envoyez'} <b>{money(amount, currency)}</b> au <b className={styles.num}>{number}</b>{' '}
              <button type="button" className={styles.copy} onClick={async () => { try { await navigator.clipboard.writeText(String(number)); setCopied(String(number)); } catch { /* shown anyway */ } }}><Icon name={copied === number ? 'check' : 'copy'} size={14} />{copied === number ? 'Copié' : 'Copier'}</button></> : null}
          </li>
          <li>Faites une capture d’écran du transfert, puis ajoutez-la ici.</li>
        </ol>
        <div className={styles.proof}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {proof ? <img src={proof} alt="Votre capture" /> : null}
          <Button variant="secondary" icon="upload" onClick={() => file.current?.click()}>{proof ? 'Changer la capture' : 'Ajouter la capture'}</Button>
          <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const d = await toDataUrl(f, 1600); if (d) { setProof(d); setMsg(''); } else setMsg('Cette image ne s’ouvre pas. Essayez une autre capture.'); }} />
        </div>
        {msg ? <Notice tone="error">{msg}</Notice> : null}
        <Button block busy={busy} icon="send" onClick={() => void send()}>Envoyer la capture</Button>
      </div>
    </Modal>
  );
}
