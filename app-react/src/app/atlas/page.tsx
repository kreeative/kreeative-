'use client';

import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccountCard, AccountLink, OpenAccount } from '@/components/atlas/AccountLink';
import { Button, ButtonLink } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { CodeInput } from '@/components/ui/CodeInput';
import { Field, Select } from '@/components/ui/Field';
import { Icon, Logo, type IconName } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { Globe } from '@/components/admin/Globe';
import live from '../admin/en-direct/live.module.css';
import { Toast } from '@/components/ui/Toast';
import { atlas, can, openMirror, ROLE_LABEL, ROLE_TEXT, type AtlasStore, type AtlasAccount, type AtlasAdmin, type AtlasLive, type AtlasLog, type AtlasPurchase, type AtlasEarning, type AtlasReferral, type AtlasRole } from '@/lib/atlas';
import { maskEmail, sendCode, verifyCode } from '@/lib/auth';
import { money } from '@/lib/format';
import { planOf, PLANS } from '@/lib/billing';
import { MODELS, SHOP_OPTION, SHOP_OPTION_CAD } from '@/lib/models';
import styles from './atlas.module.css';
import { MailTab } from '@/components/mail/Mail';
import { Referrals } from './Referrals';
import { StoreSheet } from './Store';
import { creditSum } from '@/lib/referral';
import { onAtlasHost } from '@/lib/security';

type Tab = 'vue' | 'comptes' | 'boutiques' | 'achats' | 'parrainages' | 'courriels' | 'direct' | 'admins' | 'journal';
const TABS: [Tab, string, IconName][] = [['vue', 'Vue d’ensemble', 'dashboard'], ['comptes', 'Comptes', 'users'], ['boutiques', 'Boutiques', 'store'], ['achats', 'Achats', 'receipt'], ['parrainages', 'Parrainages', 'userAdd'], ['courriels', 'Courriels', 'mail'], ['direct', 'En direct', 'globe'], ['admins', 'Administrateurs', 'shield'], ['journal', 'Journal', 'pages']];
/* on a phone: four tabs in the bar at the bottom, the rest under « Plus » */
const BAR: Tab[] = ['vue', 'comptes', 'courriels', 'boutiques'];
const ROLES: AtlasRole[] = ['fondatrice', 'admin', 'support', 'lecture'];
const PLAN_CHOICES = [{ id: 'gratuit', name: 'Aucune formule' }, ...PLANS.map((p) => ({ id: p.id, name: p.name }))];
const day = (v?: string | null) => { const d = v ? new Date(v) : null; return d && !isNaN(+d) ? d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'; };
const ago = (v?: string | null) => {
  const d = v ? new Date(v) : null; if (!d || isNaN(+d)) return 'jamais';
  const m = Math.max(0, Math.round((Date.now() - +d) / 60000));
  if (m < 1) return 'à l’instant'; if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60); if (h < 24) return `il y a ${h} h`;
  const j = Math.round(h / 24); return j < 31 ? `il y a ${j} j` : day(v);
};

/** Atlas: Jehre's admin space. Her Jehre account, then a code by e-mail (12 hours), then the tabs her role allows. */
export default function AtlasPage() {
  const [state, setState] = useState<'loading' | 'login' | 'code' | 'denied' | 'in'>('loading');
  const [role, setRole] = useState<AtlasRole>('lecture');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const check = useCallback(async () => {
    const r = await atlas<{ role: AtlasRole; email: string }>('me');
    if (r.ok) { setRole(r.role); setEmail(r.email); setState('in'); return; }
    setMessage(r.message);
    if (r.code === 'code') { setEmail(r.email ?? ''); setState('code'); }
    else if (r.code === 'login') setState('login');
    else setState('denied');
  }, []);
  useEffect(() => { void check(); }, [check]);

  if (state === 'loading') return <CloudLoader full label="Ouverture d’Atlas…" />;
  // admin.jehre.com answers Atlas at its root: the login comes back there (its session is kept on this address)
  if (state === 'login') return <Gate title="Atlas" text="Connectez-vous avec votre compte Jehre."><ButtonLink href={`/compte/?retour=${encodeURIComponent(onAtlasHost() ? '/' : '/atlas/')}#connexion`} icon="user">Se connecter</ButtonLink></Gate>;
  // checked by the server at every opening (the « atlas » function: her e-mail in jehre_admins)
  if (state === 'denied') return <Gate title="Accès réservé" text={message || 'Cet espace est réservé à l’équipe Jehre.'}><ButtonLink variant="secondary" href="https://jehre.com/" icon="back">Aller sur jehre.com</ButtonLink></Gate>;
  if (state === 'code') return <CodeStep email={email} onDone={() => { setState('loading'); void check(); }} />;
  return <Space role={role} email={email} />;
}

function Gate({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <main className={styles.gate}>
      <section className={styles.gateCard}>
        <Logo height={40} rainbow />
        <h1>{title}</h1>
        <p>{text}</p>
        {children}
      </section>
    </main>
  );
}

/** A code by e-mail each time Atlas opens (valid 12 hours on the server). */
function CodeStep({ email, onDone }: { email: string; onDone: () => void }) {
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send() {
    setBusy(true); setError('');
    const r = await sendCode({ email, create: false });
    setBusy(false);
    if (!r.ok) { setError(r.text); return; }
    setSent(true);
  }
  async function verify(v = code) {
    if (v.length < 6) return;
    setBusy(true); setError('');
    const r = await verifyCode(email, v);
    setBusy(false);
    if (!r.ok) { setError(r.text); setCode(''); return; }
    onDone();
  }
  return (
    <Gate title="Atlas" text={sent ? `Entrez le code envoyé à ${maskEmail(email)}.` : 'Pour ouvrir l’espace administrateur, confirmez avec un code reçu par e-mail.'}>
      {sent ? <CodeInput label="Code reçu par e-mail" value={code} onChange={setCode} onComplete={(v) => void verify(v)} disabled={busy} invalid={!!error} /> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {sent ? <Button busy={busy} onClick={() => void verify()}>Ouvrir Atlas</Button> : <Button busy={busy} icon="mail" onClick={() => void send()}>Recevoir le code</Button>}
      {sent ? <button type="button" className={styles.link} onClick={() => void send()}>Renvoyer le code</button> : null}
    </Gate>
  );
}

function Space({ role, email }: { role: AtlasRole; email: string }) {
  const [tab, setTab] = useState<Tab>('vue');
  const [toast, setToast] = useState('');
  const [plus, setPlus] = useState(false);
  const [unread, setUnread] = useState(0);
  const [store, setStore] = useState<string | null>(null);
  const mail = can(role, 'support');
  // the badge of « Courriels »: what nobody has opened yet in Principale, checked every minute
  useEffect(() => {
    if (!mail) return;
    const check = async () => { if (document.visibilityState !== 'visible') return; const r = await atlas<{ unread: number }>('mail_unread'); if (r.ok) setUnread(Number(r.unread) || 0); };
    void check();
    const t = setInterval(() => void check(), 60000);
    return () => clearInterval(t);
  }, [mail]);
  const shown = TABS.filter(([t]) => (t !== 'admins' && t !== 'courriels' && t !== 'parrainages') || can(role, 'support'));
  const bar = shown.filter(([t]) => BAR.includes(t)).slice(0, 4), rest = shown.filter((x) => !bar.includes(x));
  // the accounts opened one from another (an ambassador, then her friend): the phone's back button goes through them, and
  // the list underneath stays as it was (its search, its place on the screen)
  const [people, setPeople] = useState<string[]>([]);
  const [fresh, setFresh] = useState(0);
  const place = useRef(0), changed = useRef(false);
  const person = people.at(-1) ?? null;
  const openAccount = useCallback((key: string) => {
    setPlus(false);
    setPeople((l) => { if (!l.length) place.current = window.scrollY; return [...l, key]; });
    window.history.pushState(null, '', window.location.href);
  }, []);
  useEffect(() => {
    const back = () => setPeople((l) => l.slice(0, -1));
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
  const was = useRef<string | null>(null);
  useEffect(() => {
    if (person) window.scrollTo({ top: 0 });
    else if (was.current) {
      if (changed.current) { changed.current = false; setFresh((n) => n + 1); }
      window.scrollTo({ top: place.current });
    }
    was.current = person;
  }, [person]);
  const go = (t: Tab) => { place.current = 0; setPeople([]); setTab(t); setPlus(false); if (t !== 'boutiques') setStore(null); window.scrollTo({ top: 0 }); };
  const openStore = (id: string) => { place.current = 0; setPeople([]); setStore(id); setTab('boutiques'); setFresh((n) => n + 1); window.scrollTo({ top: 0 }); };
  const item = ([t, l, ic]: [Tab, string, IconName], cls = styles.item) => (
    <button key={t} type="button" className={cls} aria-current={tab === t ? 'page' : undefined} onClick={() => go(t)} aria-label={t === 'courriels' && unread ? `${l}, ${unread} non lus` : undefined}>
      <Icon name={ic} size={20} /><span>{l}</span>{t === 'courriels' && unread ? <b className={styles.badge}>{unread > 99 ? '99+' : unread}</b> : null}
    </button>
  );
  return (
    <div className={styles.app}>
      <aside className={styles.side}>
        <a href={onAtlasHost() ? 'https://jehre.com/admin/' : '/admin/'} className={styles.brand} aria-label="Mon tableau de bord"><Logo height={30} rainbow /><b>Atlas</b></a>
        <nav className={styles.nav} aria-label="Atlas">
          {shown.map((x) => item(x, styles.item + (bar.includes(x) ? '' : ' ' + styles.extra)))}
          {rest.length ? (
            <button type="button" className={styles.item + ' ' + styles.plusBtn} aria-expanded={plus} aria-current={rest.some(([t]) => t === tab) ? 'page' : undefined} onClick={() => setPlus((v) => !v)}><Icon name="more" size={20} /><span>Plus</span></button>
          ) : null}
        </nav>
        <div className={styles.who}><span className={styles.pill}>{ROLE_LABEL[role]}</span><span className={styles.muted}>{email}</span></div>
      </aside>
      {plus ? (
        <>
          <div className={styles.scrim} onClick={() => setPlus(false)} aria-hidden="true" />
          <div className={styles.sheet} role="menu" aria-label="Plus">
            <span className={styles.handle} aria-hidden="true" />
            {rest.map((x) => item(x, styles.sheetItem))}
            <p className={styles.sheetMe}><span className={styles.pill}>{ROLE_LABEL[role]}</span><span className={styles.muted}>{email}</span></p>
          </div>
        </>
      ) : null}
      <OpenAccount.Provider value={openAccount}>
      <main className={styles.main} data-wide={(tab === 'courriels' && !person) || undefined}>
        {person ? <AccountSheet key={person} who={person} role={role} me={email} onBack={() => window.history.back()} onStore={openStore} onToast={setToast} onChanged={() => { changed.current = true; }} /> : null}
        <div key={fresh} className={styles.pane} hidden={!!person}>
        {tab === 'vue' ? <Overview role={role} me={email} onToast={setToast} /> : null}
        {tab === 'comptes' ? <Accounts me={email} /> : null}
        {tab === 'boutiques' ? <Stores key={store ?? ''} role={role} onToast={setToast} first={store} /> : null}
        {tab === 'achats' ? <Purchases role={role} me={email} onToast={setToast} /> : null}
        {tab === 'parrainages' ? <Referrals role={role} onToast={setToast} /> : null}
        {tab === 'direct' ? <Live /> : null}
        {tab === 'admins' ? <Admins role={role} me={email} onToast={setToast} /> : null}
        {tab === 'courriels' ? <MailTab onToast={setToast} onUnread={setUnread} onStore={openStore} /> : null}
        {tab === 'journal' ? <Journal /> : null}
        </div>
      </main>
      </OpenAccount.Provider>
      {toast ? <Toast onDone={() => setToast('')}>{toast}</Toast> : null}
    </div>
  );
}

/** One thing of Atlas, loaded when its tab opens. */
function useAtlas<T>(action: string, pick: (j: Record<string, unknown>) => T): { data: T | null; error: string; reload: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setError('');
    void atlas<Record<string, unknown>>(action).then((r) => { if (r.ok) setData(pick(r)); else setError(r.message); });
  }, [action]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  return { data, error, reload: load };
}
function Loading({ error, retry }: { error: string; retry: () => void }) {
  return error ? <div className={styles.card}><Notice tone="error">{error}</Notice><div className={styles.acts}><Button variant="secondary" icon="refresh" onClick={retry}>Réessayer</Button></div></div> : <CloudLoader />;
}

const NB = ' ';
const COUNTRY = (code: string): string => { try { return new Intl.DisplayNames(['fr'], { type: 'region' }).of(code.toUpperCase()) ?? code; } catch { return code; } };
const num = (n: number) => n.toLocaleString('fr-FR').replace(/\s/g, NB);
/** Her own accounts and the team's (their tests) never count in the figures. */
const others = (list: AtlasAccount[], me: string) => list.filter((a) => !a.team && a.email.toLowerCase() !== me);
const isTeam = (a: AtlasAccount, me: string) => !!a.team || a.email.toLowerCase() === me;
/** A model by its real name: « SÈVE », « Option vente de produits ». */
const MODEL_NAME: Record<string, string> = Object.fromEntries([...MODELS.map((m) => [m.slug, m.name]), [SHOP_OPTION, 'Option vente de produits']]);
const modelName = (v: string) => MODEL_NAME[v.toLowerCase()] ?? v;
const days = (v?: string | null) => (v ? Math.ceil((Date.parse(v) - Date.now()) / 864e5) : NaN);
const planName = (id: string) => PLAN_CHOICES.find((p) => p.id === id)?.name ?? planOf(id).name;
const planLabel = (s: AtlasStore) => `Formule de ${s.name} (${s.slug})`;
/** A plan changed by hand: said first, and nothing is charged by Stripe. In its free month, she chooses whether it ends. */
async function changePlan(s: AtlasStore, id: string, onToast: (m: string) => void, reload: () => void, setBusy: (v: string) => void) {
  if (id === s.plan) return;
  if (!window.confirm(`${s.name} (${s.slug}) : ${planName(s.plan)} → ${planName(id)} ?\n\nRien n’est prélevé par Stripe : c’est un changement à la main.`)) return;
  const endOffer = s.promo && id !== 'gratuit' && window.confirm(`Mettre aussi fin à son mois offert ?\n\nOK : la formule compte comme payée.\nAnnuler : le mois offert continue jusqu’au ${day(s.until)}.`);
  setBusy(s.id);
  const r = await atlas('plan', { storeId: s.id, plan: id, ...(endOffer ? { endOffer: true } : {}) });
  setBusy('');
  onToast(r.ok ? `Formule de ${s.name} : ${planName(id)}.` : r.message);
  if (r.ok) reload();
}
/** « Installation faite », written for the seller's dashboard too (model_purchases.installed_at). */
function InstallButton({ p, done = true, onToast, onDone }: { p: AtlasPurchase; done?: boolean; onToast: (m: string) => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  if (!p.id) return null;
  async function go() {
    setBusy(true);
    const r = await atlas('installed', { purchaseId: p.id, done });
    setBusy(false);
    onToast(r.ok ? (done ? `Installation ${modelName(p.model)} notée comme faite.` : `Installation ${modelName(p.model)} remise à faire.`) : r.message);
    if (r.ok) onDone();
  }
  return done ? <Button variant="secondary" icon="check" busy={busy} onClick={() => void go()}>Installation faite</Button>
    : <Button variant="quiet" busy={busy} onClick={() => void go()}>Remettre à faire</Button>;
}
const paid = (s: AtlasStore) => s.plan !== 'gratuit' && !s.promo;
const offered = (s: AtlasStore) => s.plan !== 'gratuit' && s.promo;

/** Sums by money: « 50 000 FCFA · 59,99 $ CA ». */
const sums = (list: { amount: number; currency?: string }[]) => {
  const by: Record<string, number> = {};
  list.forEach((p) => { const c = (p.currency || 'xof').toUpperCase(); by[c] = (by[c] ?? 0) + (Number(p.amount) || 0); });
  return Object.entries(by).map(([c, n]) => money(n, c)).join(' · ') || money(0, 'XOF');
};

function Overview({ role, me, onToast }: { role: AtlasRole; me: string; onToast: (m: string) => void }) {
  const { data: everyone, error, reload } = useAtlas<AtlasAccount[]>('accounts', (j) => (j.accounts as AtlasAccount[]) ?? []);
  // the free guide (« Pourquoi vos ventes… ») asked for on jehre.com
  const { data: fiches } = useAtlas<{ total: number; week: number }>('fiches', (j) => ({ total: Number(j.total) || 0, week: Number(j.week) || 0 }));
  if (!everyone) return <Loading error={error} retry={reload} />;
  // every figure leaves the team's own accounts out (their tests)
  const all = others(everyone, me);
  const stores = all.flatMap((a) => a.stores.map((s) => ({ ...s, a })));
  const theirs = stores;
  const pay = theirs.filter(paid), off = theirs.filter(offered);
  const ending = theirs.filter((s) => s.promo && days(s.until) <= 7).sort((x, y) => days(x.until) - days(y.until));
  const mrr = pay.reduce((n, s) => n + planOf(s.plan).month, 0);
  const buys = all.flatMap((a) => a.purchases.map((p) => ({ ...p, a })));
  const todo = buys.filter((b) => b.install && !b.installedAt);
  const since = (h: number) => all.filter((a) => Date.now() - Date.parse(a.createdAt) < h * 36e5).length;
  const last14 = Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 13 + i); return { d, n: 0 }; });
  all.forEach((a) => { const t = new Date(a.createdAt); t.setHours(0, 0, 0, 0); const x = last14.find((y) => +y.d === +t); if (x) x.n++; });
  const max = Math.max(1, ...last14.map((x) => x.n));
  const src: Record<string, number> = {};
  all.forEach((a) => { const k = a.source || 'direct'; src[k] = (src[k] ?? 0) + 1; });
  const srcs = Object.entries(src).sort((x, y) => y[1] - x[1]);
  const k: [string, string, string][] = [
    ['Inscrits', num(all.length), `+${since(24)} en 24${NB}h · +${since(168)} en 7${NB}j`],
    ['E-mail confirmé', num(all.filter((a) => a.verified).length), ''],
    ['Boutiques', num(stores.length), `${stores.filter((s) => s.published).length} en ligne`],
    ['Formules payées', num(pay.length), `≈${NB}${money(mrr, 'XOF')} / mois`],
    ['En mois offert', num(off.length), ending.length === 1 ? `1 finit sous 7${NB}j` : ending.length ? `${ending.length} finissent sous 7${NB}j` : 'gratuit pour l’instant'],
    ['Modèles vendus', num(buys.length), sums(buys)],
    ['Installations à faire', num(todo.length), ''],
    ['Comptes suspendus', num(all.filter((a) => a.suspended).length), ''],
    ['Fiches gratuites', fiches ? num(fiches.total) : '—', fiches ? `+${fiches.week} en 7${NB}j` : ''],
  ];
  return (
    <>
      <h1 className={styles.h1}>Vue d’ensemble</h1>
      <div className={styles.kpis}>{k.map(([l, v, s]) => <div key={l} className={styles.kpi}><span>{l}</span><b>{v}</b><small>{s || NB}</small></div>)}</div>
      <div className={styles.grid}>
        <div className={styles.col}>
          <section className={styles.card} aria-label="Inscriptions">
            <h2>Inscriptions <small className={styles.muted}>14 derniers jours</small></h2>
            <div className={styles.bars}>{last14.map((x) => <div key={+x.d}><b>{x.n || ''}</b><i style={{ height: `${Math.round(100 * x.n / max)}%` }} /><span>{x.d.getDate()}</span></div>)}</div>
          </section>
          <section className={styles.card} aria-label="Derniers inscrits">
            <h2>Derniers inscrits</h2>
            <ul className={styles.rows}>{all.slice().sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1)).slice(0, 8).map((a) => (
              <li key={a.id} className={styles.store}><span><b>{a.firstName || a.email}</b><small><AccountLink id={a.id} email={a.email} />{a.source ? ` · via ${a.source}` : ''}</small></span><small className={styles.right}>{ago(a.createdAt)}<br />{a.stores[0]?.name ?? 'pas de boutique'}</small></li>
            ))}</ul>
          </section>
        </div>
        <div className={styles.col}>
          <section className={styles.card} aria-label="D’où ils viennent">
            <h2>D’où ils viennent</h2>
            <ul className={styles.rows}>{srcs.map(([s, n]) => <li key={s} className={styles.store}><span><b>{s === 'direct' ? 'Direct' : s.charAt(0).toUpperCase() + s.slice(1)}</b></span><b className={styles.amount}>{n}</b></li>)}</ul>
          </section>
          <section className={styles.card} aria-label="Installations à faire">
            <h2>Installations à faire</h2>
            {todo.length ? <ul className={styles.rows}>{todo.map((b, i) => <li key={b.id ?? i} className={styles.store}><span><b>{modelName(b.model)}</b><small>{b.a.firstName ? `${b.a.firstName} · ` : ''}<AccountLink id={b.a.id} email={b.a.email} />{b.shop ? ` · ${b.shop}` : ''} · payé le {day(b.at)}</small></span>{can(role, 'admin') ? <InstallButton p={b} onToast={onToast} onDone={reload} /> : null}</li>)}</ul> : <p className={styles.muted}>Rien en attente.</p>}
          </section>
          <section className={styles.card} aria-label="Mois offerts qui finissent">
            <h2>Mois offerts qui finissent <small className={styles.muted}>sous 7 jours</small></h2>
            {ending.length ? <ul className={styles.rows}>{ending.map((s) => { const n = days(s.until); return <li key={s.id} className={styles.store}><span><b>{s.name}</b><small>{s.a.firstName ? `${s.a.firstName} · ` : ''}<AccountLink id={s.a.id} email={s.a.email} /></small></span><small className={styles.right}>finit le {day(s.until)}<br />{n <= 1 ? 'demain ou aujourd’hui' : `dans ${n}${NB}j`}</small></li>; })}</ul> : <p className={styles.muted}>Aucun cette semaine.</p>}
          </section>
        </div>
      </div>
    </>
  );
}

function Accounts({ me }: { me: string }) {
  const { data, error, reload } = useAtlas<AtlasAccount[]>('accounts', (j) => (j.accounts as AtlasAccount[]) ?? []);
  const openAccount = useContext(OpenAccount);
  const [q, setQ] = useState('');
  const [f, setF] = useState<'tous' | 'boutique' | 'payant' | 'suspendus'>('tous');
  const list = useMemo(() => (data ?? []).filter((a) => {
    const t = `${a.email} ${a.firstName} ${a.stores.map((s) => `${s.slug} ${s.name}`).join(' ')}`.toLowerCase();
    if (q.trim() && !t.includes(q.trim().toLowerCase())) return false;
    if (f === 'boutique') return a.stores.length > 0;
    if (f === 'payant') return a.stores.some((s) => s.plan !== 'gratuit' && !s.promo);
    if (f === 'suspendus') return a.suspended;
    return true;
  }), [data, q, f]);
  if (!data) return <Loading error={error} retry={reload} />;
  return (
    <>
      <h1 className={styles.h1}>Comptes <span className={styles.count}>{data.length}</span></h1>
      <div className={styles.tools}>
        <input className={styles.search} type="search" placeholder="Un e-mail, un prénom, une boutique" aria-label="Rechercher un compte" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className={styles.filters} role="group" aria-label="Filtrer les comptes">
          {([['tous', 'Tous'], ['boutique', 'Avec boutique'], ['payant', 'Formule payante'], ['suspendus', 'Suspendus']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={f === k} onClick={() => setF(k)}>{l}</button>)}
        </div>
      </div>
      <section className={styles.card}>
        <ul className={styles.rows}>
          {list.map((a) => (
            <li key={a.id}>
              <button type="button" className={styles.row} onClick={() => openAccount?.(a.id)}>
                <span className={styles.rowMain}><b>{a.firstName ? `${a.firstName} · ` : ''}{a.email}</b><small>Inscrit le {day(a.createdAt)} · vu {ago(a.lastSignIn)}{a.verified ? '' : ' · e-mail non vérifié'}</small></span>
                <span className={styles.tags}>{isTeam(a, me) ? <span className={styles.pill}>Équipe</span> : null}{a.suspended ? <span className={styles.pill} data-tone="err">Suspendu</span> : null}{a.stores.map((s) => <span key={s.id} className={styles.pill} data-tone={s.plan !== 'gratuit' && !s.promo ? 'ok' : undefined}>{planOf(s.plan).name}</span>)}</span>
                <Icon name="chevron" size={14} />
              </button>
            </li>
          ))}
        </ul>
        {!list.length ? <p className={styles.muted}>Aucun compte ici.</p> : null}
      </section>
    </>
  );
}

/** La page d'un compte : la personne, ses boutiques, ses achats, son parrainage, et tout ce qu'on peut faire pour elle.
 *  who : son identifiant, ou son adresse (le journal ne connaît que l'adresse). */
function AccountSheet({ who, role, me, onBack, onStore, onToast, onChanged }: {
  who: string; role: AtlasRole; me: string; onBack: () => void; onStore: (id: string) => void; onToast: (m: string) => void; onChanged: () => void;
}) {
  const { data, error, reload } = useAtlas<AtlasAccount[]>('accounts', (j) => (j.accounts as AtlasAccount[]) ?? []);
  const [refs, setRefs] = useState<{ list: AtlasReferral[]; gains: AtlasEarning[] } | null>(null);
  const [refError, setRefError] = useState('');
  const [busy, setBusy] = useState('');
  const [interac, setInterac] = useState(false);
  const support = can(role, 'support'), admin = can(role, 'admin');
  const loadRefs = useCallback(() => {
    if (!support) return;
    setRefError('');
    void atlas<{ referrals: AtlasReferral[]; earnings?: AtlasEarning[] }>('referrals').then((r) => { if (r.ok) setRefs({ list: r.referrals ?? [], gains: r.earnings ?? [] }); else setRefError(r.message); });
  }, [support]);
  useEffect(loadRefs, [loadRefs]);
  const back = <button type="button" className={styles.back} onClick={onBack}><Icon name="back" size={16} />Retour</button>;
  if (!data) return <>{back}<Loading error={error} retry={reload} /></>;
  const a = data.find((x) => x.id === who || x.email.toLowerCase() === who.toLowerCase());
  if (!a) return <>{back}<section className={styles.card}><p className={styles.muted}>Pas de compte Jehre avec {who.includes('@') ? who : 'cette adresse'}.</p></section></>;
  const mine = a.email.toLowerCase() === me;
  const done = () => { onChanged(); reload(); };
  async function act(key: string, action: string, body: Record<string, unknown>, ok: string) {
    setBusy(key);
    const r = await atlas(action, body);
    setBusy('');
    onToast(r.ok ? ok : r.message);
    if (r.ok) done();
  }
  // Her dashboard as she sees it, in a new tab of its own (src/lib/mirror.ts): read only; an admin may switch editing on there
  async function mirror(x: AtlasAccount) {
    setBusy('mirror');
    const err = await openMirror(x.id, x.firstName);
    setBusy('');
    if (err) onToast(err);
  }
  const by = refs?.list.find((r) => r.friend.id === a.id && r.status !== 'annulee');
  const friends = refs?.list.filter((r) => r.referrer.id === a.id) ?? [];
  const gains = refs?.gains.filter((g) => g.referrer.id === a.id && g.status !== 'annule') ?? [];
  return (
    <>
      {back}
      <div className={styles.sheetHead}>
        <div><h1 className={styles.h1}>{a.firstName || a.email}</h1>{a.firstName ? <p className={styles.mailLine}>{a.email}</p> : null}<p className={styles.muted}>Inscrit le {day(a.createdAt)} · vu {ago(a.lastSignIn)}{a.verified ? '' : ' · e-mail non vérifié'}</p></div>
        <span className={styles.tags}>{isTeam(a, me) ? <span className={styles.pill}>Équipe</span> : null}<span className={styles.pill} data-tone={a.suspended ? 'err' : 'ok'}>{a.suspended ? 'Suspendu' : 'Actif'}</span></span>
      </div>
      <div className={styles.acts}>
        {admin && !mine && !a.suspended ? <Button variant="secondary" icon="eye" busy={busy === 'mirror'} onClick={() => void mirror(a)}>Voir son compte</Button> : null}
        {a.phone ? <ButtonLink variant="secondary" icon="chat" href={`https://wa.me/${a.phone.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer">WhatsApp</ButtonLink> : null}
        {admin && !interac ? <Button variant="secondary" icon="wallet" onClick={() => setInterac(true)}>Enregistrer un paiement Interac</Button> : null}
        {support ? <Button variant="secondary" icon="lock" busy={busy === 'reset'} onClick={() => void act('reset', 'reset', { email: a.email }, `Lien de mot de passe envoyé à ${a.email}.`)}>Envoyer un lien de mot de passe</Button> : null}
      </div>
      {interac ? <InteracForm account={a} onToast={onToast} onDone={() => { setInterac(false); done(); }} /> : null}
      <div className={styles.grid}>
        <div className={styles.col}>
          <section className={styles.card} aria-label="Ses boutiques">
            <h2>Ses boutiques</h2>
            {a.stores.length ? <ul className={styles.rows}>{a.stores.map((s) => (
              <li key={s.id} className={styles.store}>
                <button type="button" className={styles.rowBtn} onClick={() => onStore(s.id)} aria-label={`Ouvrir la fiche de ${s.name}`}><b>{s.name}</b><small>{s.domain || `${s.slug}.store.jehre.com`} · {s.published ? 'en ligne' : 'hors ligne'}{s.promo ? ` · mois offert jusqu’au ${day(s.until)}` : ''}</small></button>
                {admin ? <Select label={planLabel(s)} options={PLAN_CHOICES.map((p) => p.name)} value={planName(s.plan)} disabled={busy === s.id}
                  onChange={(e) => { const p = PLAN_CHOICES.find((x) => x.name === e.target.value)?.id; if (p) void changePlan(s, p, onToast, done, setBusy); }} /> : <span className={styles.pill}>{planOf(s.plan).name}</span>}
              </li>
            ))}</ul> : <p className={styles.muted}>Pas de boutique.</p>}
          </section>
          <section className={styles.card} aria-label="Ses achats">
            <h2>Ses achats</h2>
            {a.purchases.length ? <ul className={styles.rows}>{a.purchases.map((p, i) => (
              <li key={p.id ?? i} className={styles.store}><span><b>{modelName(p.model)}</b><small>{day(p.at)}{p.method === 'interac' ? ' · Interac' : ''}{p.shop ? ` · ${p.shop}` : ''}</small></span><b className={styles.amount}>{money(p.amount, p.currency || 'XOF')}</b></li>
            ))}</ul> : <p className={styles.muted}>Aucun achat.</p>}
          </section>
        </div>
        <div className={styles.col}>
          <section className={styles.card} aria-label="Ses informations">
            <h2>Ses informations</h2>
            <dl className={styles.facts}>
              <dt>Téléphone</dt><dd>{a.phone || '—'}</dd>
              <dt>Venu par</dt><dd>{a.source || 'direct'}</dd>
              <dt>Dernière connexion</dt><dd>{day(a.lastSignIn)}</dd>
            </dl>
          </section>
          {support ? (
            <section className={styles.card} aria-label="Parrainage">
              <h2>Parrainage</h2>
              {refError ? <><Notice tone="error">{refError}</Notice><div className={styles.acts}><Button variant="secondary" icon="refresh" onClick={loadRefs}>Réessayer</Button></div></> : !refs ? <p className={styles.muted}>Chargement…</p> : (
                <>
                  {by ? <AccountCard label="A été invité par" id={by.referrer.id} email={by.referrer.email} name={by.referrer.name} /> : null}
                  {friends.map((r) => <AccountCard key={r.id} label={`Filleul · ${REF_STATE[r.status]}`} id={r.friend.id} email={r.friend.email} name={r.friend.firstName} />)}
                  {gains.length ? <p className={styles.muted}>Ses gains : {creditSum(gains.map((g) => ({ amount: g.amount, currency: g.currency })))}</p> : null}
                  {!by && !friends.length ? <p className={styles.muted}>Aucun parrainage.</p> : null}
                </>
              )}
            </section>
          ) : null}
        </div>
      </div>
      {admin && !mine ? (
        <div className={styles.acts}>
          {a.suspended
            ? <Button variant="secondary" icon="check" busy={busy === 'suspend'} onClick={() => void act('suspend', 'suspend', { userId: a.id, on: false }, 'Compte réactivé : ses boutiques sont de nouveau en ligne.')}>Réactiver le compte</Button>
            : <Button variant="quiet" icon="lock" busy={busy === 'suspend'} onClick={() => { if (window.confirm(`Suspendre ${a.email} ? Le compte ne peut plus se connecter et ses boutiques passent hors ligne. Vous pourrez le réactiver.`)) void act('suspend', 'suspend', { userId: a.id, on: true }, 'Compte suspendu.'); }}>Suspendre le compte</Button>}
        </div>
      ) : null}
    </>
  );
}
const REF_STATE: Record<AtlasReferral['status'], string> = { inscrite: 'inscrit', achete: 'modèle acheté', credite: 'gain disponible', annulee: 'annulé', expiree: 'expiré' };

/** A model paid by Interac (Canadian dollars): written like a card purchase, so the model opens for her. */
const PAYABLE = [...MODELS.map((m) => ({ slug: m.slug, name: m.name, cad: m.cad })), { slug: SHOP_OPTION, name: 'Option vente de produits', cad: SHOP_OPTION_CAD }];
const dollars = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');
function InteracForm({ account: a, onToast, onDone }: { account: AtlasAccount; onToast: (m: string) => void; onDone: () => void }) {
  // the option is bought for a store: not offered to an account without one
  const choices = a.stores.length ? PAYABLE : PAYABLE.filter((x) => x.slug !== SHOP_OPTION);
  const [slug, setSlug] = useState(PAYABLE[0]!.slug);
  const [amount, setAmount] = useState(dollars(PAYABLE[0]!.cad));
  const [storeId, setStoreId] = useState(a.stores[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const item = PAYABLE.find((x) => x.slug === slug) ?? PAYABLE[0]!;
  async function save() {
    const n = Number(amount.replace(/\s/g, '').replace(',', '.'));
    if (!(n >= 1 && n <= 5000)) { setError('Le montant reçu, en dollars canadiens (par exemple 59,99).'); return; }
    if (!window.confirm(`Enregistrer ${dollars(Math.round(n * 100))} $ CA reçus par Interac pour ${item.name}, au compte ${a.email} ? Le modèle s’ouvre tout de suite.`)) return;
    setBusy(true); setError('');
    const r = await atlas('interac', { userId: a.id, model: slug, amount: n, storeId });
    setBusy(false);
    if (!r.ok) { setError(r.message); return; }
    onToast(`Paiement Interac enregistré : ${item.name} est ouvert pour ${a.email}.`);
    onDone();
  }
  return (
    <div className={styles.interac} role="group" aria-label="Paiement Interac">
      <div className={styles.interacRow}>
        <Select label="Ce qu’elle a payé" options={choices.map((x) => x.name)} value={item.name} onChange={(e) => { const x = choices.find((y) => y.name === e.target.value); if (x) { setSlug(x.slug); setAmount(dollars(x.cad)); } }} />
        <Field label="Montant reçu ($ CA)" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        {a.stores.length > 1 ? <Select label="Pour la boutique" options={a.stores.map((s) => s.name)} value={a.stores.find((s) => s.id === storeId)?.name ?? a.stores[0]!.name} onChange={(e) => setStoreId(a.stores.find((s) => s.name === e.target.value)?.id ?? '')} /> : null}
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className={styles.acts}>
        <Button icon="check" busy={busy} onClick={() => void save()}>Enregistrer le paiement</Button>
        <Button variant="quiet" onClick={onDone}>Annuler</Button>
      </div>
    </div>
  );
}

function Stores({ role, onToast, first = null }: { role: AtlasRole; onToast: (m: string) => void; first?: string | null }) {
  const { data, error, reload } = useAtlas<AtlasAccount[]>('accounts', (j) => (j.accounts as AtlasAccount[]) ?? []);
  const [busy, setBusy] = useState('');
  const [q, setQ] = useState('');
  const [f, setF] = useState<'toutes' | 'enligne' | 'horsligne' | 'payante' | 'domaine'>('toutes');
  const [open, setOpen] = useState<string | null>(first);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [open]);
  if (!data) return <Loading error={error} retry={reload} />;
  const all = data.flatMap((a) => a.stores.map((s) => ({ ...s, owner: a.email, ownerId: a.id, firstName: a.firstName })));
  const planPick = (s: AtlasStore, label = planLabel(s)) => (can(role, 'admin') ? <Select label={label} options={PLAN_CHOICES.map((p) => p.name)} value={planName(s.plan)} disabled={busy === s.id}
    onChange={(e) => { const p = PLAN_CHOICES.find((x) => x.name === e.target.value)?.id; if (p) void changePlan(s, p, onToast, reload, setBusy); }} />
    : <span className={styles.pill}>{planOf(s.plan).name}</span>);
  const sel = open ? all.find((s) => s.id === open) : null;
  if (sel) return <StoreSheet storeId={sel.id} role={role} plan={planPick(sel, 'Formule')} onBack={() => setOpen(null)} onToast={onToast} onChanged={reload} />;
  const t = q.trim().toLowerCase();
  const list = all.filter((s) => {
    if (t && !`${s.name} ${s.slug} ${s.owner} ${s.firstName} ${s.domain ?? ''}`.toLowerCase().includes(t)) return false;
    if (f === 'enligne') return s.published;
    if (f === 'horsligne') return !s.published;
    if (f === 'payante') return paid(s);
    if (f === 'domaine') return !!s.domain;
    return true;
  });
  return (
    <>
      <h1 className={styles.h1}>Boutiques <span className={styles.count}>{all.length}</span></h1>
      <div className={styles.tools}>
        <input className={styles.search} type="search" placeholder="Un nom, une adresse, un e-mail" aria-label="Rechercher une boutique" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className={styles.filters} role="group" aria-label="Filtrer les boutiques">
          {([['toutes', 'Toutes'], ['enligne', 'En ligne'], ['horsligne', 'Hors ligne'], ['payante', 'Formule payante'], ['domaine', 'Avec domaine']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={f === k} onClick={() => setF(k)}>{l}</button>)}
        </div>
      </div>
      <section className={styles.card}>
        <ul className={styles.rows}>
          {list.map((s) => (
            <li key={s.id} className={styles.store}>
              <span>
              <button type="button" className={styles.rowBtn} onClick={() => setOpen(s.id)} aria-label={`Ouvrir la fiche de ${s.name}`}>
                <b>{s.name}</b><small>{s.domain || `${s.slug}.store.jehre.com`} · {s.published ? 'en ligne' : 'hors ligne'}{s.promo ? ` · mois offert jusqu’au ${day(s.until)}` : ''}</small>
              </button>
              <small><AccountLink id={s.ownerId} email={s.owner} /></small>
              </span>
              {planPick(s)}
            </li>
          ))}
        </ul>
        {!list.length ? <p className={styles.muted}>Aucune boutique ici.</p> : null}
      </section>
    </>
  );
}

function Purchases({ role, me, onToast }: { role: AtlasRole; me: string; onToast: (m: string) => void }) {
  const { data, error, reload } = useAtlas<AtlasAccount[]>('accounts', (j) => (j.accounts as AtlasAccount[]) ?? []);
  if (!data) return <Loading error={error} retry={reload} />;
  const all = data.flatMap((a) => a.purchases.map((p) => ({ ...p, a, team: isTeam(a, me) }))).sort((x, y) => (x.at < y.at ? 1 : -1));
  const real = all.filter((p) => !p.team);
  return (
    <>
      <h1 className={styles.h1}>Achats <span className={styles.count}>{all.length}</span></h1>
      <div className={styles.kpis}>
        <div className={styles.kpi}><span>Modèles vendus</span><b>{num(real.length)}</b><small>{all.length - real.length === 1 ? 'sans votre test' : all.length > real.length ? `sans vos ${all.length - real.length} tests` : NB}</small></div>
        <div className={styles.kpi}><span>Encaissé</span><b>{sums(real)}</b><small>{NB}</small></div>
        <div className={styles.kpi}><span>Avec installation</span><b>{num(real.filter((p) => p.install).length)}</b><small>{real.filter((p) => p.install && !p.installedAt).length} à faire</small></div>
      </div>
      <section className={styles.card}>
        <ul className={styles.rows}>{all.map((p, i) => (
          <li key={p.id ?? i} className={styles.store}>
            <span><b>{modelName(p.model)}{p.team ? <span className={styles.pill}>Équipe</span> : null}</b><small>{p.a.firstName ? `${p.a.firstName} · ` : ''}<AccountLink id={p.a.id} email={p.a.email} />{p.shop ? ` · ${p.shop}` : ''}{p.a.phone ? ` · ${p.a.phone}` : ''} · {day(p.at)}{p.method === 'interac' ? ' · Interac' : ''}</small></span>
            <span className={styles.pill} data-tone={!p.install ? undefined : p.installedAt ? 'ok' : 'warn'}>{!p.install ? 'elle remplit elle-même' : p.installedAt ? `installée le ${day(p.installedAt)}` : 'installation à faire'}</span>
            {p.install && can(role, 'admin') ? <InstallButton p={p} done={!p.installedAt} onToast={onToast} onDone={reload} /> : null}
            <b className={styles.amount}>{money(p.amount, p.currency || 'XOF')}</b>
          </li>
        ))}</ul>
        {!all.length ? <p className={styles.muted}>Aucun achat pour l’instant.</p> : null}
      </section>
    </>
  );
}

function Live() {
  const { data, error, reload } = useAtlas<AtlasLive>('live', (j) => j as unknown as AtlasLive);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) reload(); }, 30000); return () => clearInterval(t); }, [reload]);
  if (!data) return <Loading error={error} retry={reload} />;
  const points = data.points.filter((p) => typeof p.lat === 'number' && typeof p.lon === 'number').map((p) => ({ lat: p.lat as number, lon: p.lon as number, live: p.live === true }));
  const last = data.points.filter((p) => p.city || p.country).slice(0, 12);
  return (
    <>
      <h1 className={styles.h1}>En direct sur jehre.com</h1>
      <div className={live.grid}>
        <section className={live.stage} aria-label="Globe">
          <Globe points={points} label="Globe des visiteurs de jehre.com" />
          <p className={live.legend}><span><i className={live.dot} data-on="" />En ce moment</span><span><i className={live.dot} />Ces 7 derniers jours</span></p>
        </section>
        <div className={live.side}>
          <div className={styles.kpis}>
            <div className={styles.kpi}><span>En ce moment</span><b>{data.now}</b><small>les 5 dernières minutes</small></div>
            <div className={styles.kpi}><span>Aujourd’hui</span><b>{data.today}</b><small>sur 24 heures</small></div>
            <div className={styles.kpi}><span>Cette semaine</span><b>{data.week}</b><small>sur 7 jours</small></div>
          </div>
          {data.countries?.length ? (
            <section className={styles.card} aria-label="Par pays">
              <h2>Par pays <small className={styles.muted}>aujourd’hui</small></h2>
              <ul className={styles.rows}>{data.countries.map((c) => <li key={c.country} className={styles.store}><span><b>{COUNTRY(c.country)}</b></span><b className={styles.amount}>{c.n}</b></li>)}</ul>
            </section>
          ) : null}
          <section className={styles.card} aria-label="Dernières visites">
            <h2>Dernières visites</h2>
            {last.length ? <ul className={styles.rows}>{last.map((p, i) => <li key={i} className={styles.store}><span><b>{[p.city, p.country ? COUNTRY(p.country) : ''].filter(Boolean).join(', ')}{p.live ? <span className={styles.pill} data-tone="ok">en ce moment</span> : null}</b><small>{pageName(p.path)}</small></span><small className={styles.right}>{ago(p.at)}</small></li>)}</ul> : <p className={styles.muted}>Pas encore de visite.</p>}
          </section>
        </div>
      </div>
    </>
  );
}
const PAGES: Record<string, string> = { '/': 'Accueil', '/creer/': 'Créer une boutique', '/compte/': 'Compte', '/admin/': 'Tableau de bord', '/modeles/': 'Modèles', '/a-propos/': 'À propos', '/pitch/': 'Pitch' };
function pageName(p?: string | null): string {
  let k = (String(p || '/').split(/[?#]/)[0] ?? '/').replace(/index\.html$/, '');
  if (!k.endsWith('/')) k += '/';
  return PAGES[k] ?? (k.length > 40 ? `${k.slice(0, 40)}…` : k);
}

function Admins({ role, me, onToast }: { role: AtlasRole; me: string; onToast: (m: string) => void }) {
  const { data, error, reload } = useAtlas<AtlasAdmin[]>('admins', (j) => (j.admins as AtlasAdmin[]) ?? []);
  const [email, setEmail] = useState('');
  const [newRole, setNewRole] = useState<AtlasRole>('support');
  const [busy, setBusy] = useState('');
  const boss = can(role, 'fondatrice');
  if (!data) return <Loading error={error} retry={reload} />;
  async function set(who: string, r: AtlasRole | null, ok: string) {
    setBusy(who);
    const a = await atlas('admin_set', { email: who, role: r });
    setBusy('');
    onToast(a.ok ? ok : a.message);
    if (a.ok) { reload(); setEmail(''); }
  }
  return (
    <>
      <h1 className={styles.h1}>Administrateurs</h1>
      <ul className={styles.roles}>{ROLES.map((r) => <li key={r}><b>{ROLE_LABEL[r]}</b><span>{ROLE_TEXT[r]}</span></li>)}</ul>
      {boss ? (
        <section className={styles.card} aria-label="Ajouter un administrateur">
          <h2>Ajouter un administrateur</h2>
          <p className={styles.muted}>La personne se connecte avec son compte Jehre à cette adresse, puis avec un code reçu par e-mail.</p>
          <div className={styles.addRow}>
            <Field label="Adresse e-mail" type="email" placeholder="prenom@exemple.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Select label="Rôle" options={ROLES.filter((r) => r !== 'fondatrice').map((r) => ROLE_LABEL[r])} value={ROLE_LABEL[newRole]} onChange={(e) => setNewRole(ROLES.find((r) => ROLE_LABEL[r] === e.target.value) ?? 'support')} />
            <Button icon="plus" busy={busy === email.trim().toLowerCase() && !!email} onClick={() => void set(email.trim().toLowerCase(), newRole, `${email.trim()} est ${ROLE_LABEL[newRole].toLowerCase()}.`)}>Ajouter</Button>
          </div>
        </section>
      ) : null}
      <section className={styles.card}>
        <ul className={styles.rows}>
          {data.map((a) => (
            <li key={a.email} className={styles.store}>
              <span><b>{a.email}{a.email === me ? ' (vous)' : ''}</b><small>Depuis le {day(a.added_at)}{a.added_by && a.added_by !== 'migration' ? ` · ajouté par ${a.added_by}` : ''}</small></span>
              {boss && a.email !== me && a.role !== 'fondatrice' ? (
                <span className={styles.adminActs}>
                  <Select label={`Rôle de ${a.email}`} options={ROLES.filter((r) => r !== 'fondatrice').map((r) => ROLE_LABEL[r])} value={ROLE_LABEL[a.role]} disabled={busy === a.email} onChange={(e) => { const r = ROLES.find((x) => ROLE_LABEL[x] === e.target.value); if (r) void set(a.email, r, `${a.email} : ${ROLE_LABEL[r]}.`); }} />
                  <Button variant="quiet" icon="trash" busy={busy === a.email} onClick={() => { if (window.confirm(`Retirer ${a.email} des administrateurs ?`)) void set(a.email, null, `${a.email} n’est plus administrateur.`); }}>Retirer</Button>
                </span>
              ) : <span className={styles.pill}>{ROLE_LABEL[a.role]}</span>}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Journal() {
  const { data, error, reload } = useAtlas<AtlasLog[]>('log', (j) => (j.log as AtlasLog[]) ?? []);
  if (!data) return <Loading error={error} retry={reload} />;
  return (
    <>
      <h1 className={styles.h1}>Journal</h1>
      <section className={styles.card}>
        <ul className={styles.rows}>{data.map((l, i) => <li key={i} className={styles.store}><span><b>{l.action}{l.target ? <> · {l.target.includes('@') ? <AccountLink email={l.target} /> : l.target}</> : null}</b><small>{l.actor}{l.detail && Object.keys(l.detail).length ? ` · ${Object.entries(l.detail).map(([k, v]) => `${k} ${String(v)}`).join(', ')}` : ''}</small></span><small className={styles.muted}>{ago(l.at)}</small></li>)}</ul>
        {!data.length ? <p className={styles.muted}>Rien pour l’instant.</p> : null}
      </section>
    </>
  );
}

