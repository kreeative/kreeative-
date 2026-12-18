'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Empty } from '@/components/admin/Empty';
import { Button, ButtonLink } from '@/components/ui/Button';
import sac from './sac.png';
import { Icon } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import { Toast } from '@/components/ui/Toast';
import { modelBySlug } from '@/lib/models';
import { TIERS, XOF_PER_CAD, creditMoney, daysLeft, fromCad, myTier, pct, tierOf, type MyTier, methodName, myEarnings, myAmbassador, myReferralCode, myReferrals, saveAmbassador, payoutMin, referralLink, requestPayout, shortDate, type Balance, type Earnings, type Referral, type ReferralStatus } from '@/lib/referral';
import { PayoutPicker, payToError, type PayTo } from './PayoutPicker';
import styles from './ambassador.module.css';

/* The ambassador's space, like a money app: her balance (big, hidden with the eye), her cards (her link, her tier:
   Étoile, Comète or Soleil, 10 to 25 %), four actions (Retirer, Partager, Copier, QR code), her gains, her friends.
   The same in the dashboard (/admin/parrainage/, view « all ») and in her own space (/parrain/, one tab at a time).
   Everything comes from the server (my_referral_code, my_referrals, my_earnings); only the withdrawal is written
   from here (request_referral_payout, which checks the amount). */

export type AmbassadorView = 'all' | 'home' | 'gains' | 'amies';
const BADGE: Record<ReferralStatus, string> = { inscrite: 'Invité', achete: 'En cours', credite: 'Gagné', expiree: 'Expiré', annulee: 'Annulé' };
const SHARE_TEXT = '10 % offerts sur ton modèle Jehre avec mon lien :';
const NB = ' ';
const HIDE_KEY = 'jeere-hide-money';
const days = (n: number) => `${n}${NB}jour${n > 1 ? 's' : ''}`;
const modelName = (slug?: string | null) => (slug ? modelBySlug(slug)?.name ?? slug.toUpperCase() : '');
const waShare = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

function steps(r: Referral): { label: string; at: string | null }[] {
  return [
    { label: 'Inscription', at: r.createdAt },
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
  const since = `Inscription le ${shortDate(r.createdAt)}`;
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

interface Line { at: string; key: string; title: string; word: string; tone: 'ok' | 'wait' | 'bad'; date: string; amount: string; k: 'in' | 'out'; kind: 'modele' | 'site' | 'retrait' }
function lines(money: Earnings | null): Line[] {
  if (!money) return [];
  return [
    ...money.earnings.map((e): Line => ({
      at: e.createdAt, key: `e${e.id}`, title: `${e.label} · ${e.client}`, k: 'in', kind: e.kind === 'site' ? 'site' : 'modele', amount: `+${creditMoney(e.amount, e.currency)}`,
      ...(e.status === 'en_attente' ? { word: 'En attente', tone: 'wait' as const, date: `disponible le ${shortDate(e.availableAt)}` }
        : e.status === 'annule' ? { word: 'Annulé', tone: 'bad' as const, date: e.cancelReason || shortDate(e.createdAt) }
        : { word: 'Disponible', tone: 'ok' as const, date: `depuis le ${shortDate(e.availableAt)}` }),
    })),
    ...money.payouts.map((p): Line => ({
      at: p.requestedAt, key: `p${p.id}`, title: `Retrait · ${methodName(p.method)}`, k: 'out', kind: 'retrait', amount: `−${creditMoney(p.amount, p.currency)}`,
      ...(p.status === 'paye' ? { word: 'Reçu', tone: 'ok' as const, date: shortDate(p.paidAt) }
        : p.status === 'annule' ? { word: 'Refusé', tone: 'bad' as const, date: p.cancelReason || shortDate(p.requestedAt) }
        : { word: 'Demandé', tone: 'wait' as const, date: shortDate(p.requestedAt) }),
    })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** The balance counts up to its amount (like a money app), once, unless she prefers less motion. */
function useCountUp(target: number): number {
  const [v, setV] = useState(target);
  const from = useRef(0);
  useEffect(() => {
    if (typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || target <= 0) { setV(target); from.current = target; return; }
    const a = from.current, t0 = performance.now(), d = 900;
    let raf = 0;
    const step = (t: number) => { const k = Math.min(1, (t - t0) / d); const e = 1 - Math.pow(1 - k, 3); setV(Math.round(a + (target - a) * e)); if (k < 1) raf = requestAnimationFrame(step); else from.current = target; };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}
const isNew = (at: string) => Date.now() - Date.parse(at) < 3 * 864e5;

/** The money bag (Kelly's drawing) that swings while her space opens, in place of the cloud. */
export function SacLoader({ label = 'Un instant…', full }: { label?: string; full?: boolean }) {
  return (
    <div className={styles.loader} data-full={full || undefined} role="status" aria-live="polite">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={sac.src} alt="" width={72} height={96} />
      <span>{label}</span>
    </div>
  );
}

/** His tier: Étoile, Comète, Soleil; the bar to the next one, and what keeps his own next quarter (home and profile). */
export function TierCard({ tier, currency: cur }: { tier: MyTier | null; currency: string }) {
  const t = tierOf(tier?.tier), up = TIERS[TIERS.indexOf(t) + 1];
  if (t.id === 'speciale') return (
    <section className={styles.tierCard} aria-label="Mon palier" data-t="soleil">
      <div className={styles.tierHead}>
        <span className={styles.tierIcon} aria-hidden="true"><Icon name={t.icon} size={20} /></span>
        <span className={styles.tierName}><small>Mon palier</small><b>{t.name}</b></span>
        <em className={styles.tierMax}>{pct(1)}</em>
      </div>
      <p className={styles.tierNote}><b>{tier?.sales ?? 0}</b> sites vendus · 100 % pour moi</p>
    </section>
  );
  return (
    <section className={styles.tierCard} aria-label="Mon palier" data-t={t.id}>
      <div className={styles.tierHead}>
        <span className={styles.tierIcon} aria-hidden="true"><Icon name={t.icon} size={20} /></span>
        <span className={styles.tierName}><small>Mon palier</small><b>{t.name}</b></span>
        <em className={styles.tierMax}>Jusqu’à {pct(TIERS[TIERS.length - 1]!.site)}</em>
      </div>
      <ol className={styles.tierSteps}>
        {TIERS.map((x) => (
          <li key={x.id} data-t={x.id} data-on={x.id === t.id ? '' : undefined} data-done={TIERS.indexOf(x) < TIERS.indexOf(t) ? '' : undefined}>
            <Icon name={x.icon} size={16} /><b>{x.name}</b><small>{pct(x.model)} · {pct(x.site)}</small>
          </li>
        ))}
      </ol>
      {up ? (
        <div className={styles.goal}>
          <span className={styles.goalBar} data-light><i style={{ width: `${Math.min(100, Math.round(((tier?.value ?? 0) / up.from) * 100))}%` }} /></span>
          <small>Encore {creditMoney(fromCad(Math.max(0, up.from - (tier?.value ?? 0)), cur), cur)} de ventes pour {up.name}</small>
        </div>
      ) : <p className={styles.tierNote}>Tu es au sommet.</p>}
      {t.keep ? <p className={styles.tierNote}>Pour garder {t.name} : <b>{Math.min(tier?.sales ?? 0, t.keep)}/{t.keep}</b> ventes ce trimestre</p> : null}
    </section>
  );
}

export function Ambassador({ view = 'all' }: { view?: AmbassadorView }) {
  const [code, setCode] = useState<string | null | undefined>(undefined);
  const [list, setList] = useState<Referral[] | null | undefined>(undefined);
  const [money, setMoney] = useState<Earnings | null>(null);
  const [tier, setTier] = useState<MyTier | null>(null);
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
    void myTier().then(setTier);
  }, []);
  useEffect(load, [load]);
  const link = code ? referralLink(code) : '';
  useEffect(() => {
    if (!link) return;
    let on = true;
    void QRCode.toString(link, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#111111', light: '#FFFFFF00' } })
      .then((svg) => { if (on) setQr(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`); }).catch(() => setQr(''));
    return () => { on = false; };
  }, [link]);
  const balances = money?.balances.length ? money.balances : [{ currency: 'xof', pending: 0, available: 0, requested: 0, paid: 0 }];
  const main = balances.find((b) => b.available > 0) ?? balances[0]!;
  const counted = useCountUp(main.available);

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

  if (code === undefined || list === undefined) return <SacLoader />;
  if (!code || list === null) return <Notice tone="error" action={<Button variant="secondary" icon="refresh" onClick={load}>Réessayer</Button>}>Ton espace n’a pas pu s’ouvrir.</Notice>;

  const going = list.filter((r) => r.status === 'inscrite' || r.status === 'achete');
  const sum = (k: keyof Omit<Balance, 'currency'>) => balances.filter((b) => b[k] > 0).map((b) => creditMoney(b[k], b.currency)).join(' · ') || creditMoney(0, balances[0]!.currency);
  const asked = balances.find((b) => b.requested > 0);
  const special = tier?.tier === 'speciale';
  const ready = special ? undefined : balances.find((b) => b.requested === 0 && b.available >= payoutMin(b.currency));
  const low = payoutMin(main.currency);
  const short = !special && !asked && main.available > 0 && main.available < low;
  const all = lines(money);
  const t = tierOf(tier?.tier);
  const allF = balances.reduce((n, b) => n + (b.currency === 'cad' ? fromCad(b.available, 'xof') : b.available), 0);
  const allCad = balances.reduce((n, b) => n + (b.currency === 'cad' ? b.available : Math.round((b.available * 100) / XOF_PER_CAD)), 0);
  const big = special ? creditMoney(allCad, 'cad') : balances.filter((b) => b.available > 0).length > 1 ? sum('available') : creditMoney(counted, main.currency);

  // her friends now, the latest move first (the feed on the right)
  const lastAt = (r: Referral) => Math.max(...steps(r).map((x) => (x.at ? Date.parse(x.at) : 0)));
  const feed = [...list].sort((x, y) => lastAt(y) - lastAt(x));
  const tone = (r: Referral) => (r.status === 'credite' ? 'mint' : r.status === 'achete' ? 'sun' : r.status === 'inscrite' ? (r.storeCreatedAt ? 'lilac' : 'blue') : 'off');
  const friendCard = (r: Referral, i: number) => {
    const st = steps(r), done = st.filter((x) => x.at).length;
    return (
      <li key={r.id} style={{ animationDelay: `${Math.min(i, 8) * 70}ms` }}>
        <button type="button" className={styles.feedCard} data-tone={tone(r)} onClick={() => setOpen(r)} aria-label={`${r.firstName}, ${BADGE[r.status]}`}>
          <span className={styles.feedHead}><span className={styles.initial} aria-hidden="true">{r.firstName.slice(0, 1).toUpperCase()}</span><b>{r.firstName}</b><span className={styles.badge} data-s={r.status}>{BADGE[r.status]}</span></span>
          <span className={styles.feedIn}><span>{next(r)}</span><small>{meta(r)}</small></span>
          <span className={styles.feedFoot}><span className={styles.bar} data-s={r.status} role="img" aria-label={`${done} étapes sur 5`}>{st.map((x) => <i key={x.label} data-on={x.at ? '' : undefined} />)}</span><small>{done}/5</small></span>
        </button>
      </li>
    );
  };
  const moneyCard = (
    <section className={styles.money} aria-label="Mon argent">
      <div className={styles.moneyHead}>
        <small>{special ? 'Mes ventes' : 'À retirer'}</small>
        <button type="button" className={styles.eye} aria-label={hidden ? 'Afficher les montants' : 'Masquer les montants'} aria-pressed={hidden} onClick={toggleHidden}><Icon name={hidden ? 'eye' : 'eyeOff'} size={16} /></button>
      </div>
      <p className={styles.big} data-testid="balance" data-special={special ? "" : undefined}>{hidden ? '•••••' : big}</p>
      <p className={styles.moneySub} data-special={special ? "" : undefined}>
        {asked ? <span className={styles.live}><i aria-hidden="true" />Retrait de {creditMoney(asked.requested, asked.currency)} en cours</span>
          : special ? `Toutes mes ventes de sites${hidden ? '' : ` · ${creditMoney(allF, 'xof')}`}` : balances.some((b) => b.pending > 0) ? `${hidden ? '•••' : sum('pending')} en attente` : 'Disponible 14 jours après l’achat'}
      </p>
      {short ? (
        <div className={styles.goal}>
          <span className={styles.goalBar}><i style={{ width: `${Math.round((main.available / low) * 100)}%` }} /></span>
          <small>Encore {creditMoney(low - main.available, main.currency)} pour retirer</small>
        </div>
      ) : null}
      {special ? null : <div className={styles.moneyFoot}>
        {asked
          ? <span className={styles.retirer} aria-label="Retrait en cours" data-off><Icon name="wallet" size={16} />En cours</span>
          : <button type="button" className={styles.retirer} disabled={!ready} aria-label={ready ? `Retirer ${creditMoney(ready.available, ready.currency)}` : 'Retirer'} onClick={() => ready && setWithdraw(ready)}><Icon name="wallet" size={16} />{ready && !hidden ? `Retirer ${creditMoney(ready.available, ready.currency)}` : 'Retirer'}</button>}
        <small>Par PayPal ou mobile money</small>
      </div>}
    </section>
  );
  const gainsList = all.length ? (
    <ul className={styles.gains}>
      {all.map((x, i) => (
        <li key={x.key} className={styles.gain} data-kind={x.tone === 'bad' ? 'off' : x.kind} style={{ animationDelay: `${Math.min(i, 8) * 70}ms` }}>
          <header><span><Icon name={x.k === 'in' ? 'tag' : 'wallet'} size={16} />{x.title}</span>{isNew(x.at) && x.k === 'in' ? <em className={styles.fresh}>Nouveau</em> : <time>{shortDate(x.at)}</time>}</header>
          <p className={styles.gainIn}><em data-tone={x.tone}>{x.word}</em> · {x.date}</p>
          <p className={styles.gainAmt} data-k={x.k}>{x.k === 'in' ? <Icon name="plus" size={14} /> : null}<b>{hidden ? '•••' : x.amount.replace(/^\+/, '')}</b></p>
        </li>
      ))}
    </ul>
  ) : <Empty icon="wallet" title="Aucun gain pour l’instant">{pct(t.model)} de chaque modèle acheté avec ton lien.</Empty>;

  const tierCard = <TierCard tier={tier} currency={main.currency} />;

  return (
    <div className={styles.board} data-view={view}>
      {view === 'home' || view === 'all' ? (
        <>
          <div className={styles.main}>
            <div className={styles.top}>
              {moneyCard}
              <section className={styles.friendsStat} aria-label="Mes filleuls">
                <span className={styles.stack} aria-hidden="true">{list.slice(0, 4).map((r, i) => <span key={r.id} data-i={i}>{r.firstName.slice(0, 1).toUpperCase()}</span>)}{list.length > 4 ? <span data-i="more">+{list.length - 4}</span> : null}</span>
                <dl className={styles.stats}>
                  <div><dt>Filleuls</dt><dd>{list.length}</dd></div>
                  <div><dt>En cours</dt><dd>{going.length}</dd></div>
                </dl>
              </section>
            </div>
            <section className={styles.linkCard} aria-label="Mon lien">
              <div className={styles.linkMain}>
                <h2>Mon lien</h2>
                <p className={styles.linkText}>{link.replace(/^https:\/\//, '')}</p>
                <p className={styles.rates}><span>Modèle : <b>{pct(t.model)}</b></span> · <span>Site sur mesure : <b>{pct(t.site)}</b></span></p>
                <div className={styles.linkActs}>
                  <button type="button" className={styles.pillBtn} data-dark onClick={() => void share()}><Icon name="send" size={15} />Partager mon lien</button>
                  <button type="button" className={styles.pillBtn} aria-label="Copier" onClick={() => void copy()}><Icon name="copy" size={15} />Copier</button>
                </div>
              </div>
              <button type="button" className={styles.qrBig} aria-label="QR code" onClick={() => setQrOpen(true)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {qr ? <img src={qr} alt="QR code de mon lien" width={150} height={150} /> : null}
                <small>Agrandir</small>
              </button>
            </section>
            {tierCard}
            {view === 'all' ? (
              <section className={styles.block} aria-labelledby="gains-h"><h2 id="gains-h" className={styles.h2}>Mes gains</h2>{gainsList}</section>
            ) : null}
          </div>
          <section className={styles.side} aria-labelledby="feed-h">
            <h2 id="feed-h" className={styles.sideH}>Mes filleuls</h2>
            {feed.length ? <ul className={styles.feed}>{feed.map(friendCard)}</ul> : <Empty icon="users" title="Aucun filleul pour l’instant">Partage ton lien.</Empty>}
          </section>
        </>
      ) : null}

      {view === 'amies' ? (
        <div className={styles.main}>
          {feed.length ? <ul className={styles.feed} data-wide>{feed.map(friendCard)}</ul> : <Empty icon="users" title="Aucun filleul pour l’instant">Partage ton lien.</Empty>}
        </div>
      ) : null}

      {view === 'gains' ? (
        <div className={styles.main}>
          <div className={styles.top}>
            {moneyCard}
            <dl className={styles.wStats}>
              <div data-c="green"><dt>Déjà reçu</dt><dd>{hidden ? '•••' : sum('paid')}</dd></div>
              <div data-c="dash"><dt>En attente</dt><dd>{hidden ? '•••' : sum('pending')}</dd></div>
            </dl>
          </div>
          <section className={styles.block} aria-labelledby="gains-h"><h2 id="gains-h" className={styles.h2}>Mes gains</h2>{gainsList}</section>
        </div>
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
      {withdraw ? <WithdrawSheet b={withdraw} onClose={() => setWithdraw(null)} onDone={() => { setWithdraw(null); void myEarnings().then(setMoney); }} /> : null}
      {toast ? <Toast onDone={() => setToast('')}>{toast}</Toast> : null}
    </div>
  );
}

/** A friend: her five dated steps, and « Relancer » on WhatsApp while her offer runs. */
function FriendSheet({ r, link, onClose }: { r: Referral; link: string; onClose: () => void }) {
  const credit = r.creditAmount ? ` · ${creditMoney(r.creditAmount, r.creditCurrency)}` : '';
  const ls: { label: string; on: boolean }[] = [
    { label: `Inscription le ${shortDate(r.createdAt)}`, on: true },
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

/** A little « ka-ching » made on the spot (two bright notes), never in the way. */
function chime() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    [[1318.5, 0], [1975.5, 0.09]].forEach(([f, t]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = f!;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t!);
      g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + t! + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t! + 0.45);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + t!); o.stop(ctx.currentTime + t! + 0.5);
    });
    window.setTimeout(() => void ctx.close(), 900);
  } catch { /* no sound: fine */ }
}
const RAINBOW = ['#E8467C', '#F08A3C', '#F0C414', '#22C97E', '#1E9BE0', '#6A4CFF', '#C13CE0'];
/** Confetti of the full rainbow, falling once over the screen (none when she prefers less motion). */
function Confetti() {
  const [bits] = useState(() => Array.from({ length: 70 }, (_, i) => ({ x: Math.random() * 100, d: Math.random() * 0.5, r: Math.random() * 720 - 360, w: 6 + Math.random() * 6, c: RAINBOW[i % RAINBOW.length]!, s: 1.4 + Math.random() * 1.2, dx: Math.random() * 30 - 15 })));
  return (
    <div className={styles.confetti} aria-hidden="true">
      {bits.map((b, i) => <i key={i} style={{ left: `${b.x}%`, width: b.w, height: b.w * 0.45, background: b.c, animationDelay: `${b.d}s`, animationDuration: `${b.s}s`, ['--r' as string]: `${b.r}deg`, ['--dx' as string]: `${b.dx}vw` }} />)}
    </div>
  );
}

/** « Retirer »: like a money app, in two pages. 1. Where it goes: his PayPal, or his mobile money (the service and the
 *  number together), filled from « Mon compte ». 2. How much: the big amount (typed on the keypad or the keyboard; all
 *  that is available at first), to whom (« Modifier » goes back to page 1), from where (his gains), then « Retirer ». */
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'del'] as const;
function WithdrawSheet({ b, onClose, onDone }: { b: Balance; onClose: () => void; onDone: () => void }) {
  const [sent, setSent] = useState<{ amount: number; currency: string } | null>(null);
  const [step, setStep] = useState<'to' | 'amount'>('to');
  const unit = b.currency === 'cad' ? 100 : 1;      // she types whole francs or whole dollars (cents for the server)
  const [digits, setDigits] = useState(String(Math.floor(b.available / unit)));
  const [pressed, setPressed] = useState('');
  // where it goes: from « Mon compte » (PayPal or his mobile money), kept after his first withdrawal
  const [to, setTo] = useState<PayTo>({ payWith: 'paypal', paypal: '', momoMethod: '', momoNumber: '' });
  const [saved, setSaved] = useState<boolean | null>(null);
  useEffect(() => { void myAmbassador().then((p) => {
    setSaved(Boolean(p && (p.paypal || p.momoNumber)));
    if (p) setTo((t) => (t.paypal || t.momoNumber ? t : { payWith: p.payWith || 'paypal', paypal: p.paypal, momoMethod: p.momoMethod, momoNumber: p.momoNumber }));
  }); }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const method = to.payWith === 'paypal' ? 'paypal' as const : to.momoMethod;
  const account = to.payWith === 'paypal' ? to.paypal.trim() : to.momoNumber.trim();
  const toName = to.payWith === 'paypal' ? 'PayPal' : to.momoMethod ? methodName(to.momoMethod) : 'mobile money';
  const amount = (Number(digits) || 0) * unit;
  const low = payoutMin(b.currency);
  const tooMuch = amount > b.available, tooLow = amount < low;
  const press = useCallback((k: string) => {
    setError(''); setPressed(k); try { navigator.vibrate?.(8); } catch { /* ignore */ } window.setTimeout(() => setPressed((p) => (p === k ? '' : p)), 160);
    setDigits((d) => {
      if (k === 'del') return d.length > 1 ? d.slice(0, -1) : '0';
      const n = (d === '0' ? '' : d) + k;
      return n.replace(/^0+(?=\d)/, '').slice(0, 9) || '0';
    });
  }, []);
  useEffect(() => {
    if (step !== 'amount') return;
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest('input, textarea')) return;
      if (/^\d$/.test(e.key)) { e.preventDefault(); press(e.key); } else if (e.key === 'Backspace') { e.preventDefault(); press('del'); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [press, step]);
  function next() {
    const bad = payToError(to);
    if (bad) { setError(bad); return; }
    setError(''); setStep('amount');
  }
  async function send() {
    const bad = payToError(to);
    if (bad || !method) { setStep('to'); setError(bad || 'Choisis comment recevoir l’argent.'); return; }
    if (tooMuch) { setError('C’est plus que ton disponible.'); return; }
    if (tooLow) { setError(`Le retrait minimum est de ${creditMoney(low, b.currency)}.`); return; }
    setBusy(true); setError('');
    const r = await requestPayout(b.currency, method, account, amount);
    setBusy(false);
    if (!r.ok) { setError(r.message); return; }
    if (saved === false) void saveAmbassador({ payWith: to.payWith, ...(to.payWith === 'paypal' ? { paypal: account } : { momoMethod: to.momoMethod, momoNumber: account }) });
    setSent({ amount: r.amount, currency: r.currency }); chime(); try { navigator.vibrate?.([12, 40, 18]); } catch { /* ignore */ }
  }
  if (sent) return (
    <Sheet title="C’est parti" onClose={onDone}>
      <Confetti />
      <div className={styles.sent}>
        <span className={styles.sentRing} aria-hidden="true"><Icon name="check" size={34} /></span>
        <p className={styles.sentAmt}>{creditMoney(sent.amount, sent.currency)}</p>
        <p>Retrait de {creditMoney(sent.amount, sent.currency)} demandé.</p>
        <small>En route vers ton {toName}. L’équipe te l’envoie très vite.</small>
        <Button variant="ink" block onClick={onDone}>Super</Button>
      </div>
    </Sheet>
  );
  if (step === 'to') return (
    <Sheet title="Où recevoir ton argent ?" sub="Étape 1 sur 2" onClose={onClose}>
      <div className={styles.withdraw}>
        <PayoutPicker value={to} onChange={(v) => { setTo(v); setError(''); }} />
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
        <Button variant="ink" block iconEnd="arrow" disabled={saved === null} onClick={next}>Continuer</Button>
      </div>
    </Sheet>
  );
  return (
    <Sheet title="Retirer" sub="Étape 2 sur 2" onClose={onClose}>
      <div className={styles.withdraw}>
        <section className={styles.panel} aria-label="Envoyer à">
          <div className={styles.from}>
            <span className={styles.avatar} aria-hidden="true">{toName.charAt(0)}</span>
            <span className={styles.toText}><b>{toName}</b><small>{account}</small></span>
            <button type="button" className={styles.change} onClick={() => { setError(''); setStep('to'); }}>Modifier</button>
          </div>
        </section>
        <div className={styles.amountBox}>
          <output key={digits} className={styles.typed} aria-live="polite" aria-label="Montant à retirer" data-bad={tooMuch || undefined}>{creditMoney(amount, b.currency)}<i aria-hidden="true" /></output>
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
        <Button variant="ink" block busy={busy} disabled={tooMuch || tooLow} onClick={() => void send()}>Retirer {creditMoney(amount, b.currency)}</Button>
      </div>
    </Sheet>
  );
}
