'use client';

import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Empty } from '@/components/admin/Empty';
import { Button, ButtonLink } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import { Toast } from '@/components/ui/Toast';
import { modelBySlug } from '@/lib/models';
import { METHODS, PAYOUT_METHODS, creditMoney, daysLeft, methodName, myEarnings, myReferralCode, myReferrals, payoutMin, referralLink, requestPayout, shortDate, type Balance, type Earnings, type PayoutMethod, type Referral, type ReferralStatus } from '@/lib/referral';
import styles from './ambassador.module.css';

/* The ambassador's space, like a money app: her balance (big, hidden with the eye), her cards (her link, 10 % of a
   model, 15 % of a custom site), four actions (Retirer, Partager, Copier, QR code), her gains, her friends.
   The same in the dashboard (/admin/parrainage/, view « all ») and in her own space (/parrain/, one tab at a time).
   Everything comes from the server (my_referral_code, my_referrals, my_earnings); only the withdrawal is written
   from here (request_referral_payout, which checks the amount). */

export type AmbassadorView = 'all' | 'home' | 'gains' | 'amies';
const BADGE: Record<ReferralStatus, string> = { inscrite: 'Invitée', achete: 'En cours', credite: 'Gagné', expiree: 'Expiré', annulee: 'Annulé' };
const SHARE_TEXT = '10 % offerts sur ton modèle Jehre avec mon lien :';
const NB = ' ';
const HIDE_KEY = 'jeere-hide-money';
const days = (n: number) => `${n}${NB}jour${n > 1 ? 's' : ''}`;
const modelName = (slug?: string | null) => (slug ? modelBySlug(slug)?.name ?? slug.toUpperCase() : '');
const waShare = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

function steps(r: Referral): { label: string; at: string | null }[] {
  return [
    { label: 'Inscrite', at: r.createdAt },
    { label: 'E-mail confirmé', at: r.emailConfirmedAt },
    { label: 'Boutique créée', at: r.storeCreatedAt },
    { label: 'Modèle acheté', at: r.boughtAt },
    { label: 'Gain disponible', at: r.creditedAt },
  ];
}
function next(r: Referral): string {
  if (r.status === 'credite') return `Gagné : ${creditMoney(r.creditAmount, r.creditCurrency)}`;
  if (r.status === 'achete') return `Prochaine étape : ton gain, le ${shortDate(r.creditDueAt)}`;
  if (r.status === 'expiree') return 'Offre expirée';
  if (r.status === 'annulee') return 'Parrainage annulé';
  if (!r.emailConfirmedAt) return 'Prochaine étape : confirmer son e-mail';
  if (!r.storeCreatedAt) return 'Prochaine étape : créer sa boutique';
  return 'Prochaine étape : acheter son modèle';
}
function meta(r: Referral): string {
  const since = `Inscrite le ${shortDate(r.createdAt)}`;
  if (r.status === 'inscrite') { const n = daysLeft(r.expiresAt); return `${since} · ${n ? `${days(n)} restant${n > 1 ? 's' : ''}` : 'dernier jour'}`; }
  if (r.status === 'achete') return `${since} · gain prévu le ${shortDate(r.creditDueAt)}`;
  if (r.status === 'credite') return `${since} · gain disponible le ${shortDate(r.creditedAt)}`;
  return since;
}
function nudge(r: Referral, link: string): string {
  const n = daysLeft(r.expiresAt);
  if (!r.emailConfirmedAt) return `Coucou ${r.firstName} ! Confirme ton e-mail sur Jehre, tes 10 % t’attendent : ${link}`;
  if (!r.storeCreatedAt) return `Coucou ${r.firstName} ! Crée ta boutique sur Jehre, tes 10 % t’attendent : ${link}`;
  return `Coucou ${r.firstName} ! Plus que ${days(n)} pour tes 10 % sur ton modèle Jehre : ${link}`;
}
/** « 55 000 F » → the figure in black, the currency in grey (like the cents of a bank app). */
function Big({ text }: { text: string }) {
  const m = /^(.*?\d)(\s?(?:F|\$\sCA))$/.exec(text);
  return m ? <>{m[1]}<span className={styles.unit}>{m[2]}</span></> : <>{text}</>;
}

interface Line { at: string; key: string; title: string; word: string; tone: 'ok' | 'wait' | 'bad'; date: string; amount: string; k: 'in' | 'out' }
function lines(money: Earnings | null): Line[] {
  if (!money) return [];
  return [
    ...money.earnings.map((e): Line => ({
      at: e.createdAt, key: `e${e.id}`, title: `${e.label} · ${e.client}`, k: 'in', amount: `+${creditMoney(e.amount, e.currency)}`,
      ...(e.status === 'en_attente' ? { word: 'En attente', tone: 'wait' as const, date: `disponible le ${shortDate(e.availableAt)}` }
        : e.status === 'annule' ? { word: 'Annulé', tone: 'bad' as const, date: e.cancelReason || shortDate(e.createdAt) }
        : { word: 'Disponible', tone: 'ok' as const, date: `depuis le ${shortDate(e.availableAt)}` }),
    })),
    ...money.payouts.map((p): Line => ({
      at: p.requestedAt, key: `p${p.id}`, title: `Retrait · ${methodName(p.method)}`, k: 'out', amount: `−${creditMoney(p.amount, p.currency)}`,
      ...(p.status === 'paye' ? { word: 'Reçu', tone: 'ok' as const, date: shortDate(p.paidAt) }
        : p.status === 'annule' ? { word: 'Refusé', tone: 'bad' as const, date: p.cancelReason || shortDate(p.requestedAt) }
        : { word: 'Demandé', tone: 'wait' as const, date: shortDate(p.requestedAt) }),
    })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export function Ambassador({ view = 'all', onView }: { view?: AmbassadorView; onView?: (v: AmbassadorView) => void }) {
  const [code, setCode] = useState<string | null | undefined>(undefined);
  const [list, setList] = useState<Referral[] | null | undefined>(undefined);
  const [money, setMoney] = useState<Earnings | null>(null);
  const [withdraw, setWithdraw] = useState<Balance | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [qr, setQr] = useState('');
  const [open, setOpen] = useState<Referral | null>(null);
  const [toast, setToast] = useState('');
  const [hidden, setHidden] = useState(false);
  useEffect(() => { try { setHidden(localStorage.getItem(HIDE_KEY) === '1'); } catch { /* private window */ } }, []);
  const toggleHidden = () => setHidden((h) => { try { localStorage.setItem(HIDE_KEY, h ? '0' : '1'); } catch { /* ignore */ } return !h; });
  const load = useCallback(() => {
    setCode(undefined); setList(undefined);
    void myReferralCode().then(setCode);
    void myReferrals().then(setList);
    void myEarnings().then(setMoney);
  }, []);
  useEffect(load, [load]);
  const link = code ? referralLink(code) : '';
  useEffect(() => {
    if (!link) return;
    let on = true;
    void QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#111111', light: '#FFFFFF' } })
      .then((svg) => { if (on) setQr(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`); }).catch(() => setQr(''));
    return () => { on = false; };
  }, [link]);

  async function copy() {
    try { await navigator.clipboard.writeText(link); setToast('Lien copié.'); }
    catch { setToast(link); }
  }
  async function share() {
    if (typeof navigator.share === 'function') {
      try { await navigator.share({ title: 'Jehre', text: SHARE_TEXT, url: link }); return; }
      catch (e) { if ((e as Error)?.name === 'AbortError') return; }
    }
    await copy();
  }

  if (code === undefined || list === undefined) return <CloudLoader />;
  if (!code || list === null) return <Notice tone="error" action={<Button variant="secondary" icon="refresh" onClick={load}>Réessayer</Button>}>Ton espace n’a pas pu s’ouvrir.</Notice>;

  const going = list.filter((r) => r.status === 'inscrite' || r.status === 'achete');
  const balances = money?.balances.length ? money.balances : [{ currency: 'xof', pending: 0, available: 0, requested: 0, paid: 0 }];
  const sum = (k: keyof Omit<Balance, 'currency'>) => balances.filter((b) => b[k] > 0).map((b) => creditMoney(b[k], b.currency)).join(' · ') || creditMoney(0, balances[0]!.currency);
  const asked = balances.find((b) => b.requested > 0);
  const ready = balances.find((b) => b.requested === 0 && b.available >= payoutMin(b.currency));
  const short = balances.some((b) => b.available > 0 && b.available < payoutMin(b.currency));
  const all = lines(money);
  const shown = view === 'home' ? all.slice(0, 3) : all;
  const friends = view === 'home' ? list.slice(0, 4) : list;
  const showWallet = view === 'all' || view === 'home';
  const showGains = view !== 'amies' && (view === 'gains' || all.length > 0);
  const showFriends = view !== 'gains';

  return (
    <div className={styles.space} data-view={view}>
      {showWallet ? (
        <div className={styles.walletCol}>
          <section className={styles.hero} aria-label="Mon argent">
            <p className={styles.balLabel}>À retirer</p>
            <div className={styles.balRow}>
              <p className={styles.bal} data-testid="balance">{hidden ? '•••••' : <Big text={sum('available')} />}</p>
              <button type="button" className={styles.eye} aria-label={hidden ? 'Afficher les montants' : 'Masquer les montants'} aria-pressed={hidden} onClick={toggleHidden}><Icon name={hidden ? 'eye' : 'eyeOff'} size={18} /></button>
            </div>
            <p className={styles.balSub}>
              {asked ? <b>Retrait de {creditMoney(asked.requested, asked.currency)} en cours</b>
                : balances.some((b) => b.pending > 0) ? `${hidden ? '•••' : sum('pending')} en attente`
                : short ? `Retrait dès ${creditMoney(10000, 'xof')} (ou ${creditMoney(2000, 'cad')})` : 'Disponible 14 jours après l’achat'}
            </p>
            <div className={styles.linkBox} aria-label="Mon lien">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {qr ? <img className={styles.qrSmall} src={qr} alt="QR code de mon lien" width={96} height={96} /> : <span className={styles.qrSmall} aria-hidden="true" />}
              <span className={styles.linkText}>
                <small>Mon lien</small>
                <b>{link.replace(/^https:\/\//, '')}</b>
                <span className={styles.rates}><span>Modèle <b>10 %</b></span> · <span>Site sur mesure <b>15 %</b></span></span>
              </span>
            </div>
          </section>

          <div className={styles.tiles}>
            {asked
              ? <button type="button" className={styles.tile} disabled aria-label="Retrait en cours"><Icon name="wallet" size={22} /><span>En cours</span></button>
              : <button type="button" className={styles.tile} data-main disabled={!ready} aria-label={ready ? `Retirer ${creditMoney(ready.available, ready.currency)}` : 'Retirer'} onClick={() => ready && setWithdraw(ready)}><Icon name="wallet" size={22} /><span>Retirer</span></button>}
            <button type="button" className={styles.tile} aria-label="Partager mon lien" onClick={() => void share()}><Icon name="send" size={22} /><span>Partager</span></button>
            <button type="button" className={styles.tile} aria-label="Copier" onClick={() => void copy()}><Icon name="copy" size={22} /><span>Copier</span></button>
            <button type="button" className={styles.tile} aria-label="QR code" onClick={() => setQrOpen(true)}><Icon name="gridCells" size={22} /><span>QR code</span></button>
          </div>

          <dl className={styles.stats}>
            <div><dt>Amies invitées</dt><dd>{list.length}</dd><small>{going.length} en cours</small></div>
            <div><dt>Déjà reçu</dt><dd>{hidden ? '•••' : sum('paid')}</dd><small>par PayPal</small></div>
          </dl>
        </div>
      ) : null}

      {showGains ? (
        <section className={styles.block} aria-labelledby="gains-h">
          <div className={styles.blockHead}>
            <h2 id="gains-h">Mes gains</h2>
            {view === 'home' && all.length > shown.length && onView ? <button type="button" className={styles.more} onClick={() => onView('gains')}>Voir tout<Icon name="chevron" size={16} /></button> : null}
          </div>
          {shown.length ? (
            <ul className={styles.history}>
              {shown.map((x) => (
                <li key={x.key} data-tone={x.tone}>
                  <span className={styles.hIco} data-k={x.k} aria-hidden="true"><Icon name={x.k === 'in' ? 'plus' : 'wallet'} size={18} /></span>
                  <span className={styles.hText}><b>{x.title}</b><small><em data-tone={x.tone}>{x.word}</em> · {x.date}</small></span>
                  <b className={styles.amount}>{hidden ? '•••' : x.amount}</b>
                </li>
              ))}
            </ul>
          ) : <Empty icon="wallet" title="Aucun gain pour l’instant">10 % de chaque modèle acheté avec ton lien.</Empty>}
        </section>
      ) : null}

      {showFriends ? (
        <section className={styles.block} data-wide aria-labelledby="amies-h">
          <div className={styles.blockHead}>
            <h2 id="amies-h">Mes amies</h2>
            {view === 'home' && list.length > friends.length && onView ? <button type="button" className={styles.more} onClick={() => onView('amies')}>Voir tout<Icon name="chevron" size={16} /></button> : null}
          </div>
          {list.length === 0 ? <Empty icon="users" title="Aucune amie pour l’instant">Partage ton lien.</Empty> : (
            <ul className={styles.cards}>
              {friends.map((r) => {
                const st = steps(r), done = st.filter((s) => s.at).length;
                return (
                  <li key={r.id}>
                    <button type="button" className={styles.friend} onClick={() => setOpen(r)} aria-label={`${r.firstName}, ${BADGE[r.status]}`}>
                      <span className={styles.friendHead}><b>{r.firstName}</b><span className={styles.badge} data-s={r.status}>{BADGE[r.status]}</span></span>
                      <span className={styles.bar} data-s={r.status} role="img" aria-label={`${done} étapes sur 5`}>{st.map((s) => <i key={s.label} data-on={s.at ? '' : undefined} />)}</span>
                      <span className={styles.next}>{next(r)}</span>
                      <small className={styles.meta}>{meta(r)}</small>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : null}

      {open ? <FriendSheet r={open} link={link} onClose={() => setOpen(null)} /> : null}
      {qrOpen ? (
        <Sheet title="QR code" sub="À scanner pour s’inscrire avec ton lien." onClose={() => setQrOpen(false)}>
          <div className={styles.qrBox}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {qr ? <img className={styles.qr} src={qr} alt="QR code de mon lien" width={240} height={240} /> : <span className={styles.qr} aria-hidden="true" />}
            <p className={styles.qrLink}>{link.replace(/^https:\/\//, '')}</p>
          </div>
        </Sheet>
      ) : null}
      {withdraw ? <WithdrawSheet b={withdraw} onClose={() => setWithdraw(null)} onDone={(m) => { setWithdraw(null); setToast(m); void myEarnings().then(setMoney); }} /> : null}
      {toast ? <Toast onDone={() => setToast('')}>{toast}</Toast> : null}
    </div>
  );
}

/** A friend: her five dated steps, and « Relancer » on WhatsApp while her offer runs. */
function FriendSheet({ r, link, onClose }: { r: Referral; link: string; onClose: () => void }) {
  const credit = r.creditAmount ? ` · ${creditMoney(r.creditAmount, r.creditCurrency)}` : '';
  const ls: { label: string; on: boolean }[] = [
    { label: `Inscrite le ${shortDate(r.createdAt)}`, on: true },
    { label: r.emailConfirmedAt ? `E-mail confirmé le ${shortDate(r.emailConfirmedAt)}` : 'E-mail à confirmer', on: !!r.emailConfirmedAt },
    { label: r.storeCreatedAt ? `Boutique créée le ${shortDate(r.storeCreatedAt)}` : 'Boutique à créer', on: !!r.storeCreatedAt },
    { label: r.boughtAt ? `${r.model ? `Modèle ${modelName(r.model)}` : 'Modèle'} acheté le ${shortDate(r.boughtAt)}` : r.status === 'expiree' ? `Offre expirée le ${shortDate(r.expiresAt)}` : `Modèle à acheter avant le ${shortDate(r.expiresAt)}`, on: !!r.boughtAt },
    { label: r.creditedAt ? `Gain disponible le ${shortDate(r.creditedAt)}${credit}` : r.creditDueAt ? `Gain prévu le ${shortDate(r.creditDueAt)}${credit}` : 'Ton gain : 14 jours après son achat', on: !!r.creditedAt },
  ];
  return (
    <Sheet title={r.firstName} sub={BADGE[r.status]} onClose={onClose}>
      <ol className={styles.steps} aria-label="Ses étapes">
        {ls.map((l) => <li key={l.label} data-on={l.on ? '' : undefined}><span aria-hidden="true">{l.on ? <Icon name="check" size={14} /> : null}</span>{l.label}</li>)}
      </ol>
      {r.status === 'annulee' ? <p className={styles.meta}>Parrainage annulé.</p> : null}
      {r.status === 'inscrite' ? <ButtonLink block icon="call" href={waShare(nudge(r, link))} target="_blank" rel="noopener">Relancer</ButtonLink> : null}
    </Sheet>
  );
}

/** « Retirer »: like a money app. To whom (her PayPal), how much (the big amount, typed on the keypad or the
 *  keyboard; all that is available at first), from where (her gains), then « Retirer ». */
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'del'] as const;
function WithdrawSheet({ b, onClose, onDone }: { b: Balance; onClose: () => void; onDone: (m: string) => void }) {
  const unit = b.currency === 'cad' ? 100 : 1;      // she types whole francs or whole dollars (cents for the server)
  const [digits, setDigits] = useState(String(Math.floor(b.available / unit)));
  const [pressed, setPressed] = useState('');
  const [method] = useState<PayoutMethod>(PAYOUT_METHODS[0]!);
  const [account, setAccount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const m = METHODS.find((x) => x.id === method)!;
  const amount = (Number(digits) || 0) * unit;
  const low = payoutMin(b.currency);
  const tooMuch = amount > b.available, tooLow = amount < low;
  const press = useCallback((k: string) => {
    setError(''); setPressed(k); window.setTimeout(() => setPressed((p) => (p === k ? '' : p)), 160);
    setDigits((d) => {
      if (k === 'del') return d.length > 1 ? d.slice(0, -1) : '0';
      const n = (d === '0' ? '' : d) + k;
      return n.replace(/^0+(?=\d)/, '').slice(0, 9) || '0';
    });
  }, []);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest('input, textarea')) return;
      if (/^\d$/.test(e.key)) { e.preventDefault(); press(e.key); } else if (e.key === 'Backspace') { e.preventDefault(); press('del'); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [press]);
  async function send() {
    if (!account.trim()) { setError('Ton adresse e-mail PayPal.'); return; }
    if (tooMuch) { setError('C’est plus que ton disponible.'); return; }
    if (tooLow) { setError(`Le retrait minimum est de ${creditMoney(low, b.currency)}.`); return; }
    setBusy(true); setError('');
    const r = await requestPayout(b.currency, method, account, amount);
    setBusy(false);
    if (!r.ok) { setError(r.message); return; }
    onDone(`Retrait de ${creditMoney(r.amount, r.currency)} demandé. L’équipe te l’envoie très vite.`);
  }
  return (
    <Sheet title="Retirer" sub={`Par ${m.name}.`} onClose={onClose}>
      <div className={styles.withdraw}>
        <section className={styles.panel} aria-label="Envoyer à">
          <p className={styles.panelHead}>Envoyer à</p>
          <div className={styles.to}>
            <span className={styles.avatar} aria-hidden="true">P</span>
            <Field label={`Ton e-mail ${m.name}`} type="email" inputMode="email" autoComplete="email" placeholder="toi@exemple.com" maxLength={120}
              value={account} onChange={(e) => { setAccount(e.target.value); setError(''); }} />
          </div>
        </section>
        <div className={styles.amountBox}>
          <output className={styles.typed} aria-live="polite" aria-label="Montant à retirer" data-bad={tooMuch || undefined}>{creditMoney(amount, b.currency)}<i aria-hidden="true" /></output>
          <button type="button" className={styles.all} onClick={() => setDigits(String(Math.floor(b.available / unit)))}>Tout retirer</button>
        </div>
        <section className={styles.panel} aria-label="Depuis">
          <div className={styles.from}>
            <span className={styles.mini} aria-hidden="true"><Icon name="wallet" size={18} /></span>
            <span><b>Mes gains Jehre</b><small>Disponible {creditMoney(b.available, b.currency)}</small></span>
          </div>
        </section>
        <div className={styles.keypad} role="group" aria-label="Pavé de chiffres">
          {KEYS.map((k) => (
            <button key={k} type="button" className={styles.key} data-on={pressed === k || undefined} aria-label={k === 'del' ? 'Effacer' : k} onClick={() => press(k)}>
              {k === 'del' ? <Icon name="back" size={20} /> : k}
            </button>
          ))}
        </div>
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
        <Button variant="rainbow" block busy={busy} disabled={tooMuch || tooLow} onClick={() => void send()}>Retirer {creditMoney(amount, b.currency)}</Button>
      </div>
    </Sheet>
  );
}
