'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { NB as NBSP, PAYMENTS, buildModel, proofNumber, hrefOf, journey, normalize, type Cart, type Form, type StoreRow } from '@/lib/storefront';
import { SUPABASE_KEY, SUPABASE_URL } from '@/lib/supabase';
import { Cloud, Ico, WaIcon } from './parts';
import { CartView, CheckoutView, DoneView, Header, type Go } from './views';
import storeStyles from './store.module.css';
import pageStyles from './page.module.css';

/* jehre.com/b/<boutique>/panier/ and /paiement/: the store's cart and checkout, as the current site's b/b.js runs
   them around render.js. The order really leaves here:
   - every payment but the card: the `orders` function records it (prices from the published fiche), the shop gets
     it in her dashboard and by e-mail; the buyer stays here until the confirmation (never sent to WhatsApp to order:
     WhatsApp is only « Une question ? » and, once the order is recorded, « Envoyer mon reçu sur WhatsApp »);
   - the card (a seller who connected Stripe): `orders` records it, then `payments` opens Stripe's card form in a
     sheet (Payment Element), or Stripe's own page; back here with ?paiement=ok|annule&commande=<n>;
   - the promo code is checked by `orders` (action 'promo'), a buyer who typed her phone and left is kept ('draft').
   A seller's own site (Jehre Connect) sends its cart as …/panier/?panier=p1:2,p3:1 and its address as ?retour=…
   The cart lives in this tab only (as on the current site): it follows from the cart to the checkout. */

const FN = `${SUPABASE_URL}/functions/v1/`;
type Page = 'cart' | 'checkout';
interface Promo { code: string; discount: number }
interface Memory { cart: Cart; form: Form; promo: Promo | null; card: boolean; ordered: boolean }
// the tab's cart, kept while she goes from the cart to the checkout and back (a reload starts again, as before)
const MEMORY: Record<string, Memory> = {};
const freshForm = (): Form => ({ first: '', phone: '', email: '', commune: '', address: '', pay: '' });
let visited = false;
let trackers = false;

// b.js writes its texts with plain spaces (its « no-break space » is a plain one): the order message keeps them exactly
const SP = ' ';
const frB = (s: string): string => String(s).replace(/ ([:;!?»])/g, SP + '$1').replace(/« /g, '«' + SP);
function fn(name: string, body: unknown): Promise<Record<string, unknown>> {
  return fetch(FN + name, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY }, body: JSON.stringify(body) })
    .then((r) => r.json().catch(() => ({})) as Promise<Record<string, unknown>>);
}
type W = Window & { fbq?: ((...a: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue?: unknown[]; push?: unknown; loaded?: boolean; version?: string }; _fbq?: unknown; gtag?: (...a: unknown[]) => void; dataLayer?: unknown[]; Stripe?: StripeCtor };
function track(ev: string, data?: { value?: number; currency?: string }): void {
  const w = window as W;
  try { if (w.fbq) w.fbq('track', ev, data || {}); } catch { /* ignore */ }
  const ga = ({ Purchase: 'purchase', InitiateCheckout: 'begin_checkout', AddToCart: 'add_to_cart' } as Record<string, string>)[ev];
  try { if (w.gtag && ga) w.gtag('event', ga, data ? { value: data.value, currency: data.currency } : {}); } catch { /* ignore */ }
}

/* Stripe.js, only what the card sheet uses */
interface StripeEl { mount: (sel: string) => void }
interface StripeElements { create: (kind: string, o: unknown) => StripeEl }
interface StripeObj { elements: (o: unknown) => StripeElements; confirmPayment: (o: unknown) => Promise<{ error?: { message?: string } }> }
type StripeCtor = (key: string, o: unknown) => StripeObj;
function loadStripeJs(): Promise<StripeCtor> {
  const w = window as W;
  if (w.Stripe) return Promise.resolve(w.Stripe);
  return new Promise((res, rej) => {
    const sc = document.createElement('script');
    sc.src = 'https://js.stripe.com/v3/';
    sc.onload = () => { if (w.Stripe) res(w.Stripe); else rej(new Error('stripe.js')); };
    sc.onerror = () => rej(new Error('stripe.js'));
    document.head.appendChild(sc);
  });
}

type Sheet =
  | { kind: 'msg'; title: string; text: string; actions?: ReactNode }
  | { kind: 'pay'; amount: number; number: string; stripe: StripeObj; elements: StripeElements; err: string; busy: boolean };
/** once the order is recorded: what happens next, in the page itself (never a window over it) */
export interface Done { title: string; text: string; actions?: ReactNode }
/** a transfer to her number (Orange Money, MTN MoMo, Moov Money, Wave without a link): asked right in the page */
export interface ProofBox { label: string; number: string; amount: number; rest: number; file: string; err: string; copied: boolean; pick: (f: File | undefined) => void; copy: () => void }

const MOMO_NAMES: Record<string, string> = { wave: 'Wave', orange: 'Orange Money', mtn: 'MTN MoMo', moov: 'Moov Money' };
/** The capture, made light enough for a weak connection: a JPEG of 1600 px at most on its long side. */
function shrinkImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.type && !/^image\//.test(file.type)) { reject(new Error('type')); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const k = Math.min(1, 1600 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const x = c.getContext('2d');
      if (!x) { reject(new Error('canvas')); return; }
      x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(img, 0, 0, c.width, c.height);
      let q = 0.82, d = c.toDataURL('image/jpeg', q);
      while (d.length > 4000000 && q > 0.4) { q -= 0.15; d = c.toDataURL('image/jpeg', q); }
      resolve(d);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('read')); };
    img.src = url;
  });
}

interface Props { row: StoreRow; page: Page; fromSite: Cart | null }

export function StoreFront({ row, page, fromSite }: Props) {
  const router = useRouter();
  const slug = String(row.slug).toLowerCase();
  const preview = row.preview === true;
  const cfg = useMemo(() => normalize(row.fiche), [row.fiche]);
  const mem = MEMORY[slug];
  const [cart, setCartState] = useState<Cart>(fromSite ?? mem?.cart ?? {});
  const [typed, setForm] = useState<Form>(mem?.form ?? freshForm());
  const [promo, setPromo] = useState<Promo | null>(mem?.promo ?? null);
  const [card, setCard] = useState<boolean>(mem?.card ?? false);
  // Jèko (the store linked its own Jèko account): Wave, Orange Money, MTN, Moov paid on Jèko's page, paid on its own
  const [jeko, setJeko] = useState<string[]>([]);
  const jekoFor = (key: string) => jeko.includes(key);
  const [zoneErr, setZoneErr] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [proof, setProof] = useState<{ file: string; err: string; copied: boolean }>({ file: '', err: '', copied: false });
  const [toast, setToast] = useState<{ top: number; text: string; n: number } | null>(null);
  const ordered = useRef(mem?.ordered ?? false);
  const rootRef = useRef<HTMLDivElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const communeRef = useRef<HTMLSelectElement>(null);
  const [focusZone, setFocusZone] = useState(0);

  const m0 = useMemo(() => buildModel(cfg), [cfg]);
  const m = useMemo(() => (jeko.length ? { ...m0, payments: m0.payments.map((p) => (jeko.includes(p.key) ? { ...p, hint: 'Vous payez sur la page sécurisée Jèko, en un geste.' } : p)) } : m0), [m0, jeko]);
  const j = useMemo(() => journey(m, cart, typed, page), [m, cart, typed, page]);
  // what the page shows as chosen IS chosen: the first payment method (or the only commune) is ticked without a tap,
  // and the order must leave with it (else no « Payer avec Wave », no capture asked, no card form)
  const shownPay = j.pay?.key ?? '', shownZone = j.zone?.name ?? '';
  const form = useMemo<Form>(() => ({ ...typed, pay: shownPay, commune: shownZone }), [typed, shownPay, shownZone]);

  // what the tab keeps: the cart as the page normalised it (the product shown in an empty cart included, as before)
  useEffect(() => {
    // once the order is placed, the cart is empty for the next page (this one stays as it is, under the message)
    MEMORY[slug] = { cart: ordered.current ? {} : j.cart, form, promo, card, ordered: ordered.current };
  }, [slug, j.cart, form, promo, card]);

  const go: Go = useCallback((p, id) => hrefOf(row, p, id), [row]);

  /* ------------------------------------------------------------ the seller's own site (?retour=), her trackers */

  const siteBack = useCallback((): string => {
    let u = '';
    try { u = sessionStorage.getItem('jeere-retour:' + slug) || ''; } catch { u = ''; }
    if (!u) return '';
    return ordered.current ? u + (u.indexOf('?') >= 0 ? '&' : '?') + 'jeere=commande' : u;
  }, [slug]);

  const nav = useCallback((p: 'home' | 'cart' | 'checkout') => {
    if (p === 'home') { window.location.href = siteBack() || go('home'); return; }
    router.push(go(p));
  }, [go, router, siteBack]);

  const waNumber = (): string => { const d = cfg.store.whatsapp.replace(/\D/g, ''); return d.length >= 8 ? d : ''; };
  const waLink = (text: string): string => { const n = waNumber(); return n ? 'https://wa.me/' + n + '?text=' + encodeURIComponent(text) : ''; };

  /* ------------------------------------------------------------ the order, as a message */

  const orderLines = () => {
    const lines: { name: string; qty: number; amount: number }[] = [];
    let total = 0;
    Object.keys(j.cart).forEach((id) => {
      const p = cfg.products.find((x) => x.id === id) ?? (cfg.variantLines ?? []).find((x) => x.id === id);
      const q = Math.max(1, Math.round(Number(j.cart[id]) || 1));
      if (!p) return;
      const pr = Math.max(0, m.money.round(Number(p.price) || 0));
      total = m.money.round(total + pr * q);
      lines.push({ name: p.name || 'Produit', qty: q, amount: m.money.round(pr * q) });
    });
    return { lines, total };
  };
  const zonesB = () => m.zones;
  const orderMessage = () => {
    const o = orderLines();
    const f = form;
    const z = zonesB().find((x) => x && x.name === f.commune);
    const fee = z && isFinite(Number(z.fee)) ? m.money.round(Number(z.fee)) : 0;
    const pay = PAYMENTS.find((x) => x.key === f.pay)?.label ?? '';
    const name = cfg.store.name || 'la boutique';
    let t = 'Bonjour ' + name + ', je voudrais commander :\n';
    o.lines.forEach((l) => { t += '• ' + l.qty + ' × ' + l.name + ' — ' + m.money.plain(l.amount) + '\n'; });
    if (f.commune) t += 'Livraison : ' + f.commune + (fee ? ' (' + m.money.plain(fee) + ')' : '') + '\n';
    const disc = promo && promo.discount ? m.money.round(promo.discount) : 0;
    if (disc) t += 'Code promo ' + promo!.code + ' : -' + m.money.plain(disc) + '\n';
    if (f.commune === 'Retrait en boutique' && cfg.store.pickup?.address) t += 'Retrait : ' + cfg.store.pickup.address + '\n';
    if (o.lines.length) t += 'Total : ' + m.money.plain(m.money.round(o.total + fee - disc)) + '\n';
    if (pay) t += 'Paiement : ' + pay + '\n';
    if (f.first) t += 'Nom : ' + f.first + '\n';
    if (f.phone) t += 'Téléphone : ' + f.phone + '\n';
    if (f.address) t += 'Adresse : ' + f.address + '\n';
    // the address as the current site wrote it (without the final slash)
    if (typeof window !== 'undefined') t += '(Commande depuis ' + location.host + location.pathname.replace(/(.)\/$/, '$1') + ')';
    return { text: frB(t), lines: o.lines, total: m.money.round(o.total + fee - disc), fee, commune: f.commune || '' };
  };

  /* ------------------------------------------------------------ the sheets */

  const msgSheet = (title: string, text: string, actions?: ReactNode) => setSheet({ kind: 'msg', title, text, actions });
  /** the name, the phone and the e-mail are needed to order (the confirmation goes to the e-mail); says what is missing */
  const missing = (f: Form): boolean => {
    const mail = String(f.email || '').trim();
    if (!String(f.first || '').trim() || String(f.phone || '').replace(/\D/g, '').length < 8) msgSheet('Il manque vos coordonnées', 'Écrivez votre nom et votre numéro de téléphone : la boutique vous appelle pour la livraison.');
    else if (!mail) msgSheet('Il manque votre e-mail', 'Écrivez votre adresse e-mail : vous y recevez la confirmation de votre commande.');
    else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) msgSheet('Vérifiez votre e-mail', 'Cette adresse n’est pas valide : vous y recevez la confirmation de votre commande.');
    else return false;
    return true;
  };
  /** the order is recorded: the page becomes its confirmation */
  const donePage = (title: string, text: string, actions?: ReactNode) => { setSheet(null); setDone({ title, text, actions }); };
  useEffect(() => { if (!done) return; window.scrollTo(0, 0); document.getElementById('jst-done-t')?.focus({ preventScroll: true }); }, [done]);

  /* ------------------------------------------------------------ mobile money straight to the seller (store.pay) */

  const payHow = (key: string, total: number, number: string | number, rest: number): { text: string; actions: ReactNode } | null => {
    const pay = cfg.store.pay;
    if (!pay || !key) return null;
    const amount = m.money.plain(total), ref = 'Commande ' + number;
    const tail = rest > 0 ? ' C’est l’acompte : le reste, ' + m.money.plain(rest) + ', se paie à la livraison.' : '';
    const names: Record<string, string> = { wave: 'Wave', orange: 'Orange Money', mtn: 'MTN MoMo', moov: 'Moov Money' };
    if (key === 'wave' && pay.wave) {
      const u = pay.wave + (pay.wave.indexOf('?') >= 0 ? '&' : '?') + 'amount=' + Math.round(total);
      return { text: 'Dernière étape : payez ' + amount + ' avec Wave. La boutique confirme dès que le paiement arrive.' + tail,
        actions: <a className="jst-btn jst-btn--rainbow jst-btn--block" href={u} target="_blank" rel="noopener"><span>Payer {amount} avec Wave</span></a> };
    }
    const n = key === 'wave' ? pay.wavePhone : (pay as Record<string, string | undefined>)[key];
    if (!n || !names[key]) return null;
    return { text: 'Envoyez ' + amount + ' par ' + names[key] + ' au ' + n + ', avec « ' + ref + ' » en motif. La boutique confirme dès que le paiement arrive.' + tail, actions: null };
  };

  /* ------------------------------------------------------------ placing the order */

  /** once the order is recorded: her receipt, to send to the store on WhatsApp if she wants (never needed to order) */
  const receiptLink = (msg: ReturnType<typeof orderMessage>, num: string): string =>
    waLink(msg.text.replace(/^Bonjour (.*), je voudrais commander :/, 'Bonjour $1, voici le reçu de ma commande' + num + ' :').replace(/\n\(Commande depuis/, '\nCommande' + num + '\n(Commande depuis'));
  const receiptBtn = (href: string) => (href ? <a className="jst-btn jst-btn--ghost jst-btn--block" href={href} target="_blank" rel="noopener" data-jb="wa-receipt"><WaIcon /><span>Envoyer mon reçu sur WhatsApp</span></a> : null);

  const placeOrder = (proof = '') => {
    const f = form;
    const c = j.cart;
    const msg = orderMessage();
    if (preview || !slug) { msgSheet('Commande enregistrée' + SP + '!', 'Aperçu' + SP + ': dans votre boutique, la commande est enregistrée ici, puis elle apparaît dans votre tableau de bord.'); return; }
    if (!Object.keys(c).length) { msgSheet('Votre panier est vide', 'Ajoutez un produit avant de commander.'); return; }
    if (missing(f)) return;
    setOrdering(true);
    fn('orders', { action: 'place', slug, cart: c, payment: PAYMENTS.find((x) => x.key === f.pay)?.label ?? '', source: siteBack() ? 'site' : 'boutique', promo: promo ? promo.code : '', ...(proof ? { proof } : {}),
      customer: { name: f.first, phone: f.phone, email: f.email || '', commune: f.commune || '', address: f.address || '' } })
      .then((o) => {
        setOrdering(false);
        if (!o || !o.ok) throw new Error((o && (o.message as string)) || 'La commande n’a pas pu être enregistrée.');
        track('Purchase', { value: o.total as number, currency: (o.currency as string) || 'XOF' });
        const num = ' n°' + SP + o.number;
        const text = 'Commande' + num;
        ordered.current = true;
        MEMORY[slug] = { cart: {}, form, promo, card, ordered: true };
        const receipt = receiptLink(msg, num);
        const mail = f.email ? ' Un récapitulatif part à ' + f.email + '.' : '';
        if (proof) {
          donePage(text + ' enregistrée' + SP + '!', 'La boutique a reçu votre commande et la capture de votre paiement. Elle vérifie le paiement, puis vous contacte au ' + f.phone + '.' + mail, receiptBtn(receipt));
          return;
        }
        const deposit = Number(o.deposit) || 0, total = Number(o.total) || 0;
        const how = payHow(f.pay, deposit > 0 ? deposit : total, o.number as string, deposit > 0 ? total - deposit : 0);
        if (how) { donePage(text + ' enregistrée' + SP + '!', how.text + mail, <>{how.actions}{receiptBtn(receipt)}</>); return; }
        donePage(text + ' enregistrée' + SP + '!', 'La boutique l’a reçue. Elle vous contacte au ' + f.phone + ' pour la livraison.' + mail, receiptBtn(receipt));
      })
      .catch((err: unknown) => {
        setOrdering(false);
        const why = err instanceof Error && err.message ? err.message : 'La commande n’est pas partie.';
        // the order leaves here or not at all (never on WhatsApp instead)
        if (proof) { setProof((x) => ({ ...x, err: why + ' Réessayez dans un instant.' })); return; }
        msgSheet('La commande n’est pas partie', why + ' Vos informations sont gardées : réessayez dans un instant.',
          <button className="jb-btn jb-btn--primary" type="button" onClick={() => { setSheet(null); placeOrder(); }}>Réessayer</button>);
      });
  };

  /* ------------------------------------------------------------ the card (Stripe) */

  const confirmPaid = (number: string | number, every: number, tries: number, n: string, via = 'payments') => {
    const ask = (left: number) => {
      fn(via, { action: 'confirm', slug, number }).then((r) => {
        if (r && r.paid) donePage('Paiement reçu, merci' + SP + '!', 'Votre commande' + n + ' est payée. La boutique vous contacte pour la livraison.');
        else if (left > 0) window.setTimeout(() => ask(left - 1), every);
        else donePage('Paiement en cours de vérification', every === 2000
          ? 'Votre commande' + n + ' est enregistrée. La boutique verra le paiement dans quelques minutes.'
          : 'Votre commande' + n + ' est enregistrée. Si vous avez payé, la boutique le verra dans quelques minutes et vous contactera.');
      }, () => { if (every !== 2000) donePage('Paiement en cours de vérification', 'Votre commande' + n + ' est enregistrée. La boutique vous contacte pour la suite.'); });
    };
    ask(tries);
  };

  const payByCard = () => {
    const f = form;
    const c = j.cart;
    if (!Object.keys(c).length) { msgSheet('Votre panier est vide', 'Ajoutez un produit avant de payer.'); return; }
    if (missing(f)) return;
    setOrdering(true);
    const done = () => setOrdering(false);
    fn('orders', { action: 'place', slug, cart: c, payment: 'Carte bancaire', source: 'boutique', promo: promo ? promo.code : '',
      customer: { name: f.first, phone: f.phone, email: f.email || '', commune: f.commune || '', address: f.address || '' } })
      .then((o) => {
        if (!o || !o.ok) throw new Error((o && (o.message as string)) || 'La commande n’a pas pu être enregistrée.');
        // the card form here (Stripe Payment Element); Stripe's own page if it cannot open here
        return fn('payments', { action: 'intent', orderId: o.orderId }).then((pi) => {
          if (pi && pi.ok && pi.clientSecret && pi.publishableKey) return cardSheet(pi, o, done);
          return fn('payments', { action: 'checkout', orderId: o.orderId, returnUrl: location.origin + location.pathname }).then((p) => {
            if (!p || !p.ok || !p.url) throw new Error((p && (p.message as string)) || 'Le paiement par carte n’a pas pu s’ouvrir.');
            window.location.href = p.url as string;
          });
        });
      })
      .catch((err: unknown) => {
        done();
        msgSheet('Le paiement par carte n’a pas pu s’ouvrir', (err instanceof Error && err.message ? err.message + ' ' : '') + 'Réessayez, ou choisissez un autre moyen de paiement.',
          <button className="jb-btn jb-btn--primary" type="button" onClick={() => { setSheet(null); payByCard(); }}>Réessayer</button>);
      });
  };
  const cardSheet = (pi: Record<string, unknown>, order: Record<string, unknown>, done: () => void) => loadStripeJs().then((StripeJs) => {
    const stripe = StripeJs(pi.publishableKey as string, { stripeAccount: pi.account, locale: 'fr' });
    const elements = stripe.elements({ clientSecret: pi.clientSecret, fonts: [{ cssSrc: 'https://fonts.googleapis.com/css2?family=Poppins:wght@400;500&display=swap' }],
      appearance: { theme: 'stripe', variables: { colorPrimary: '#111111', colorText: '#111111', fontFamily: 'Poppins, system-ui, sans-serif', borderRadius: '14px' } } });
    setSheet({ kind: 'pay', amount: (Number(pi.amount) || 0) / m.money.minor, number: String(order.number), stripe, elements, err: '', busy: false });
    done();
  });
  // the Payment Element goes into the sheet once it is drawn
  const payMounted = useRef<StripeElements | null>(null);
  useEffect(() => {
    if (sheet?.kind !== 'pay' || payMounted.current === sheet.elements) return;
    payMounted.current = sheet.elements;
    sheet.elements.create('payment', { layout: 'tabs' }).mount('#jb-payel');
  }, [sheet]);
  const submitCard = () => {
    if (sheet?.kind !== 'pay') return;
    const s = sheet;
    setSheet({ ...s, busy: true, err: '' });
    const back = location.origin + location.pathname + (location.search ? location.search + '&' : '?') + 'paiement=ok&commande=' + s.number;
    s.stripe.confirmPayment({ elements: s.elements, confirmParams: { return_url: back }, redirect: 'if_required' }).then((r) => {
      if (r.error) { setSheet({ ...s, busy: false, err: r.error.message || 'Le paiement n’a pas abouti.' }); return; }
      ordered.current = true;
      MEMORY[slug] = { cart: {}, form, promo, card, ordered: true };
      donePage('Vérification du paiement…', 'Un instant : nous confirmons votre paiement auprès de Stripe.');
      confirmPaid(s.number, 2000, 4, ' n°' + SP + s.number);
    });
  };

  /* ------------------------------------------------------------ Jèko (mobile money paid on Jèko's page) */

  /** the order is recorded by `orders`, then `jeko` opens Jèko's page for it (the amount is the order's); back here
   *  with ?paiement=ok|annule&via=jeko&commande=<n>. A second try reuses the same order. */
  const jekoPage = (orderId: string, method: string, done: () => void) => fn('jeko', { action: 'checkout', orderId, method, returnUrl: location.origin + location.pathname })
    .then((p) => {
      if (!p || !p.ok || !p.url) throw new Error((p && (p.message as string)) || 'Le paiement n’a pas pu s’ouvrir.');
      window.location.href = p.url as string;
    })
    .catch((err: unknown) => {
      done();
      msgSheet('Le paiement n’a pas pu s’ouvrir', (err instanceof Error && err.message ? err.message + ' ' : '') + 'Votre commande est enregistrée : réessayez, ou écrivez à la boutique.',
        <button className="jb-btn jb-btn--primary" type="button" onClick={() => { setSheet(null); setOrdering(true); void jekoPage(orderId, method, done); }}>Réessayer</button>);
    });
  const payByJeko = () => {
    const f = form;
    const c = j.cart;
    if (!Object.keys(c).length) { msgSheet('Votre panier est vide', 'Ajoutez un produit avant de payer.'); return; }
    if (missing(f)) return;
    setOrdering(true);
    const done = () => setOrdering(false);
    fn('orders', { action: 'place', slug, cart: c, payment: PAYMENTS.find((x) => x.key === f.pay)?.label ?? '', source: siteBack() ? 'site' : 'boutique', promo: promo ? promo.code : '',
      customer: { name: f.first, phone: f.phone, email: f.email || '', commune: f.commune || '', address: f.address || '' } })
      .then((o) => {
        if (!o || !o.ok) throw new Error((o && (o.message as string)) || 'La commande n’a pas pu être enregistrée.');
        track('Purchase', { value: o.total as number, currency: (o.currency as string) || 'XOF' });
        ordered.current = true;
        MEMORY[slug] = { cart: {}, form, promo, card, ordered: true };
        return jekoPage(String(o.orderId), f.pay, done);
      })
      .catch((err: unknown) => {
        done();
        msgSheet('La commande n’est pas partie', (err instanceof Error && err.message ? err.message + ' ' : '') + 'Vos informations sont gardées : réessayez dans un instant.',
          <button className="jb-btn jb-btn--primary" type="button" onClick={() => { setSheet(null); payByJeko(); }}>Réessayer</button>);
      });
  };

  /* ------------------------------------------------------------ the buttons of the checkout */

  const onOrder = () => {
    // the commune first: its fee is part of what she pays
    if (communeRef.current && !communeRef.current.value) { setZoneErr(true); setFocusZone((n) => n + 1); return; }
    if (card && form.pay === 'card') { payByCard(); return; }
    if (jekoFor(form.pay)) { payByJeko(); return; }
    if (startProof()) return;
    placeOrder();
  };
  /* Orange Money, MTN MoMo, Moov Money (or Wave without a link) to her number: the amount and her number, then the
     capture of the transfer, right under the payment methods; the order leaves only with it. False: not this kind. */
  const proofNum = proofNumber(cfg.store.pay, form.pay);
  const proofOn = !!proofNum && !!MOMO_NAMES[form.pay] && !jekoFor(form.pay);
  const startProof = (): boolean => {
    if (!proofOn) return false;
    const f = form;
    if (!Object.keys(j.cart).length) { msgSheet('Votre panier est vide', 'Ajoutez un produit avant de commander.'); return true; }
    if (missing(f)) return true;
    if (!proof.file) { setProof((x) => ({ ...x, err: 'Ajoutez la capture de votre transfert.' })); document.getElementById('jb-proof')?.scrollIntoView({ block: 'center' }); return true; }
    setProof((x) => ({ ...x, err: '' }));
    placeOrder(proof.file);
    return true;
  };
  const proofTotal = j.total, pct = cfg.store.deposit ?? 0;
  const proofAmount = pct ? m.money.round(proofTotal * pct / 100) : proofTotal;
  // a deposit paid by link (no capture box to say it): the part to pay now, under the total
  const dueNow = pct && !proofOn && MOMO_NAMES[form.pay] ? m.money.round((j.total - (promo?.discount ?? 0)) * pct / 100) : 0;
  const proofBox: ProofBox | null = proofOn ? {
    label: MOMO_NAMES[form.pay]!, number: proofNum, amount: proofAmount, rest: m.money.round(proofTotal - proofAmount), ...proof,
    pick: (file) => { if (!file) return; shrinkImage(file).then((d) => setProof((x) => ({ ...x, file: d, err: '' })), () => setProof((x) => ({ ...x, err: 'Cette image ne s’ouvre pas. Choisissez la capture d’écran de votre transfert.' }))); },
    copy: () => { try { void navigator.clipboard.writeText(proofNum).then(() => setProof((x) => ({ ...x, copied: true })), () => { /* she reads it */ }); } catch { /* she reads it */ } },
  } : null;
  useEffect(() => {
    if (!focusZone) return;
    const sel = communeRef.current;
    if (!sel) return;
    const node = (sel.closest('.jst-field') as HTMLElement | null) || sel;
    const r = node.getBoundingClientRect();
    if (r.top < 140 || r.bottom > window.innerHeight - 24) window.scrollBy(0, r.top - Math.max(140, (window.innerHeight - r.height) / 3));
    try { sel.focus({ preventScroll: true }); } catch { /* focus is a nicety */ }
  }, [focusZone]);

  const showToast = (anchor: HTMLElement | null, text: string) => {
    const root = rootRef.current;
    if (!root) return;
    const rr = root.getBoundingClientRect();
    const br = anchor && anchor.isConnected ? anchor.getBoundingClientRect() : null;
    const top = br ? br.bottom - rr.top + 10 : 16;
    setToast({ top: Math.max(8, Math.round(top)), text, n: Date.now() });
  };
  useEffect(() => { if (!toast) return; const t = window.setTimeout(() => setToast(null), 3200); return () => window.clearTimeout(t); }, [toast]);

  // « Une question ? »: a question to the store, in a new tab; the checkout stays open (never the order itself)
  const onWa = (anchor: HTMLElement | null) => {
    const l2 = waLink(frB('Bonjour ' + (cfg.store.name || '') + ', j’ai une question :'));
    if (l2) { try { window.open(l2, '_blank', 'noopener'); } catch { /* ignore */ } return; }
    showToast(anchor, 'Aperçu' + NBSP + ': dans votre boutique, ce lien ouvre WhatsApp pour poser une question.');
  };

  const setField = (k: keyof Form, v: string) => {
    // another payment method or another commune (another amount): the capture added before no longer proves this one
    if ((k === 'pay' || k === 'commune') && v !== form[k]) setProof({ file: '', err: '', copied: false });
    setForm((f) => ({ ...f, [k]: String(v).slice(0, 240) }));
    if (k === 'commune') setZoneErr(false);
  };

  /* ------------------------------------------------------------ once the page is in the browser */

  useEffect(() => {
    const search = location.search;
    let clean = search;
    // ?retour=<page of her own site> (Jehre Connect): only her own sites, kept for this store in this tab
    const rm = /[?&]retour=([^&#]*)/.exec(search);
    if (rm) {
      let u = '';
      try { u = decodeURIComponent(rm[1]!); } catch { u = ''; }
      const host = ((/^https:\/\/([a-z0-9.-]+)\/[^\s"'<>]*$/i.exec(u) || [])[1] || '').toLowerCase();
      const cd = String(row.custom_domain || '').toLowerCase().replace(/^www\./, '');
      const ok = !!host && host !== location.host && (host === 'kreeative.xyz' || host === 'www.kreeative.xyz' || (!!cd && host.replace(/^www\./, '') === cd));
      try { if (ok) sessionStorage.setItem('jeere-retour:' + slug, u.replace(/#.*$/, '')); } catch { /* no storage */ }
      clean = clean.replace(/([?&])retour=[^&#]*&?/, '$1').replace(/[?&]$/, '');
    }
    // ?panier=… already filled the cart (on the server): the parameter leaves the address
    if (/[?&]panier=/.test(clean)) clean = clean.replace(/([?&])panier=[^&#]*&?/, '$1').replace(/[?&]$/, '');
    // back from Stripe's page
    const pm0 = /[?&]paiement=(ok|annule)/.exec(clean);
    const pm = pm0 ? [pm0[0], pm0[1], (/[?&]commande=(\d+)/.exec(clean) ?? [])[1]] as const : null;
    const via = /[?&]via=jeko(?:&|$)/.test(clean) ? 'jeko' : 'payments';
    if (pm) clean = clean.replace(/([?&])paiement=[^&#]*&?/, '$1').replace(/([?&])via=[^&#]*&?/, '$1').replace(/([?&])commande=[^&#]*&?/, '$1').replace(/[?&]$/, '');
    if (clean !== search) { try { window.history.replaceState(window.history.state, '', location.pathname + clean + location.hash); } catch { /* keep it */ } }
    if (pm) {
      const n = pm[2] ? ' n°' + SP + pm[2] : '';
      if (pm[1] === 'ok') {
        MEMORY[slug] = { ...(MEMORY[slug] ?? { form: freshForm(), promo: null, card: false, ordered: false }), cart: {} } as Memory;
        // « payée » only once Stripe says so (the server reads the session): a link alone proves nothing
        donePage('Vérification du paiement…', 'Un instant : nous confirmons votre paiement auprès de ' + (via === 'jeko' ? 'Jèko' : 'Stripe') + '.');
        if (pm[2]) confirmPaid(Number(pm[2]) || 0, 2500, 3, n, via); else donePage('Merci' + SP + '!', 'La boutique vous contacte pour la suite.');
      } else {
        donePage('Paiement annulé', 'Votre commande' + n + ' est enregistrée mais pas encore payée. Vous pouvez réessayer, ou écrire à la boutique.');
      }
    }
    // « En direct » in her dashboard: one signal per page opened (never a private preview, nor inside a frame)
    if (!visited && row.published !== false && !preview) {
      let top = true;
      try { top = window.top === window; } catch { top = false; }
      if (top) {
        visited = true;
        try {
          const url = 'https://jehre.com/api/visit';
          const body = JSON.stringify({ slug, path: location.pathname });
          const ping = () => { if (!(navigator.sendBeacon && navigator.sendBeacon(url, body))) fetch(url, { method: 'POST', body, keepalive: true, mode: 'no-cors' }).catch(() => {}); };
          ping();
          window.setInterval(() => { if (!document.hidden) { try { ping(); } catch { /* next minute */ } } }, 60000);
        } catch { /* a visit not counted never breaks the store */ }
      }
    }
    // her trackers (Meta Pixel, Google Analytics 4): her real store only, never a preview
    const tr = cfg.store.tracking;
    if (tr && !preview && !trackers) {
      trackers = true;
      const w = window as W;
      if (tr.metaPixel && !w.fbq) {
        const n = ((...a: unknown[]) => { if (n.callMethod) n.callMethod(...a); else n.queue!.push(a); }) as NonNullable<W['fbq']>;
        w.fbq = n; if (!w._fbq) w._fbq = n; n.push = n; n.loaded = true; n.version = '2.0'; n.queue = [];
        const sc = document.createElement('script'); sc.async = true; sc.src = 'https://connect.facebook.net/en_US/fbevents.js'; document.head.appendChild(sc);
        w.fbq('init', tr.metaPixel); w.fbq('track', 'PageView');
      }
      if (tr.ga4) {
        const g = document.createElement('script'); g.async = true; g.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(tr.ga4); document.head.appendChild(g);
        w.dataLayer = w.dataLayer || []; w.gtag = function () { w.dataLayer!.push(arguments); }; w.gtag('js', new Date()); w.gtag('config', tr.ga4);
      }
    }
    // the card: only when the seller connected Stripe
    if (slug && !preview && cfg.payments.card === true) fn('payments', { action: 'available', slug }).then((r) => setCard(!!(r && r.card)), () => { /* WhatsApp stays */ });
    // Jèko: only once the store linked its account (else nothing changes: her numbers, the capture)
    if (slug && !preview) fn('jeko', { action: 'available', slug }).then((r) => setJeko(r && r.jeko && Array.isArray(r.methods) ? (r.methods as string[]) : []), () => { /* her numbers stay */ });
  }, []);

  // the checkout begins (her trackers): once per page
  const begun = useRef(false);
  useEffect(() => {
    if (page === 'checkout' && !preview && j.lines.length && m.payments.length && !begun.current) { begun.current = true; track('InitiateCheckout'); }
  }, [page, preview, j.lines.length, m.payments.length]);

  // a buyer who typed her phone and did not order: her cart is kept for the shop
  const draftState = useRef({ form, cart: j.cart });
  draftState.current = { form, cart: j.cart };
  useEffect(() => {
    const ph = phoneRef.current;
    if (!ph || preview) return;
    const onChange = () => {
      const { form: f, cart: c } = draftState.current;
      const phone = String(ph.value || f.phone || '');
      if (phone.replace(/\D/g, '').length < 8 || !Object.keys(c).length || ordered.current) return;
      fn('orders', { action: 'draft', slug, cart: c, customer: { name: f.first || '', phone, email: f.email || '', commune: f.commune || '' } }).then(() => {}, () => {});
    };
    ph.addEventListener('change', onChange);
    return () => ph.removeEventListener('change', onChange);
  }, [preview, slug, page, j.lines.length]);

  // Escape closes a sheet; a sheet takes the focus on its title
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && sheet) setSheet(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet]);
  useEffect(() => { if (sheet) document.getElementById('jb-sheet-t')?.focus(); }, [sheet?.kind, sheet && 'title' in sheet ? sheet.title : '']);

  // the store's own links: the cart and the checkout open here without reloading (the cart follows), « Retour à la
  // boutique » goes back to her own site when she came from it
  const onRootClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    const a = (e.target as HTMLElement).closest('a');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.getAttribute('data-jst-action') === 'go' && a.getAttribute('data-page') === 'home') {
      const back = siteBack();
      if (back) { e.preventDefault(); window.location.href = back; }
      return;
    }
    const href = a.getAttribute('href') || '';
    if (href.startsWith('/b/')) { e.preventDefault(); router.push(href); }
  };

  /* ------------------------------------------------------------ the page */

  const badgeOn = typeof row.badge === 'boolean' ? row.badge : row.show_badge !== false;
  const promoBox = page === 'checkout' && !preview ? <PromoBox key="promo" promo={promo} price={(x) => m.money.plain(m.money.round(x))} apply={(code, msg) => {
    if (!code) { setPromo(null); msg(''); return; }
    msg('Vérification…');
    fn('orders', { action: 'promo', slug, code, cart: j.cart, commune: form.commune || '' }).then((r) => {
      if (r && r.ok) { const p = { code: String(r.code), discount: Number(r.discount) || 0 }; setPromo(p); msg(frB('Code ' + p.code + ' : -' + m.money.plain(m.money.round(p.discount)) + ' sur votre commande.')); }
      else { setPromo(null); msg((r && (r.message as string)) || 'Ce code n’existe pas.'); }
    }, () => msg('Vérifiez votre connexion, puis réessayez.'));
  }} /> : null;

  const sheetView = sheet ? (
    <div className="jb-sheet" id="jb-sheet" role="dialog" aria-modal="true" aria-labelledby="jb-sheet-t" onClick={(e) => { if (e.target === e.currentTarget) setSheet(null); }}>
      {sheet.kind === 'msg' && <div className="jb-sheet__card"><h2 id="jb-sheet-t" tabIndex={-1}>{sheet.title}</h2><p>{frB(sheet.text)}</p>
        <div className="jb-actions">{sheet.actions}<button className="jb-btn jb-btn--ghost" type="button" data-jb="sheet-close" onClick={() => setSheet(null)}>Fermer</button></div></div>}
      {sheet.kind === 'pay' && <div className="jb-sheet__card jb-sheet__card--pay"><h2 id="jb-sheet-t" tabIndex={-1}>Payer {m.money.plain(sheet.amount)}</h2>
        <p>Commande n°{SP}{sheet.number} · paiement sécurisé par Stripe. La boutique ne voit jamais votre numéro de carte.</p>
        <form id="jb-payform" noValidate onSubmit={(e) => { e.preventDefault(); submitCard(); }}><div id="jb-payel" className="jb-payel" /><p className="jb-payerr" id="jb-payerr" role="alert" hidden={!sheet.err}>{sheet.err}</p>
          <div className="jb-actions"><button className="jb-btn jb-btn--primary" type="submit" id="jb-paybtn" disabled={sheet.busy} aria-busy={sheet.busy || undefined}>Payer {m.money.plain(sheet.amount)}</button>
            <button className="jb-btn jb-btn--ghost" type="button" data-jb="sheet-close" onClick={() => setSheet(null)}>Annuler</button></div></form></div>}
    </div>
  ) : null;

  return (
    <div className={pageStyles.page + ' jb' + (badgeOn ? '' : ' jb-nobadge')}>
      <main id="jb-main" className="jb-main" aria-busy="false">
        {preview && <p id="jb-preview" className="jb-preview" role="note">{frB(row.published ? 'Aperçu privé.' : 'Aperçu privé : cette boutique n’est pas encore en ligne.')}</p>}
        <div id="jb-store" ref={rootRef} className={storeStyles.root + ' jst jb-store'} data-page={page} onClick={onRootClick}>
          <Header m={m} go={go} count={done ? 0 : j.count} />
          <main className={'jst-main jst-main--' + page}>
            {done ? <DoneView done={done} back={() => nav('home')} text={frB(done.text)} /> : page === 'cart'
              ? <CartView m={m} j={j} go={go} nav={nav} setQty={(id, d) => setCartState({ ...j.cart, [id]: Math.min(20, Math.max(1, Math.round(Number(j.cart[id]) || 1) + d)) })}
                  remove={(id) => { const next = { ...j.cart }; delete next[id]; setCartState(next); }} />
              : <CheckoutView slug={slug} m={m} j={j} go={go} nav={nav} form={form} setField={setField} zoneErr={zoneErr} onOrder={onOrder} ordering={ordering}
                  onWa={onWa} promo={promoBox} phoneRef={phoneRef} communeRef={communeRef} proof={proofBox} dueNow={dueNow} />}
          </main>
          {toast && <div className="jst-toast-dock"><p key={toast.n} className="jst-toast" role="status" style={{ top: toast.top }}><Ico name="chat" /><span>{toast.text}</span></p></div>}
        </div>
        {badgeOn && <div className="jb-badge-row" id="jb-badge-row"><a className="jb-badge" href="https://jehre.com/?utm_source=badge" target="_blank" rel="noopener"><Cloud cls="jb-badge__m" /><span>Fait avec Jehre</span></a></div>}
      </main>
      {sheetView}
    </div>
  );
}

/** The promo code, above the order button (b.js promoBox). */
function PromoBox({ promo, price, apply }: { promo: Promo | null; price: (n: number) => string; apply: (code: string, msg: (t: string) => void) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState(promo ? frB('Code ' + promo.code + ' : -' + price(promo.discount) + ' sur votre commande.') : '');
  return (
    <div id="jb-promo" className="jb-promo">
      <label htmlFor="jb-promo-in">Code promo</label>
      <div className="jb-promo__row">
        <input ref={input} id="jb-promo-in" className="jb-promo__in" type="text" autoComplete="off" autoCapitalize="characters" maxLength={24} placeholder="Votre code" defaultValue={promo ? promo.code : ''} />
        <button type="button" className="jb-btn jb-btn--ghost" data-jb="promo" onClick={() => apply(String(input.current?.value || '').toUpperCase().replace(/[^A-Z0-9-]/g, ''), setMsg)}>Appliquer</button>
      </div>
      <p className="jb-promo__msg" role="status">{msg}</p>
    </div>
  );
}
