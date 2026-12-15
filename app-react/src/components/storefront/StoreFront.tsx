'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { NB as NBSP, PAYMENTS, buildModel, proofNumber, hrefOf, journey, normalize, storeVars, type Cart, type Form, type StoreRow } from '@/lib/storefront';
import { SUPABASE_KEY, SUPABASE_URL } from '@/lib/supabase';
import { Announcements, CheckoutHeader, Footer, Header, type Go } from './chrome';
import { Cloud, Ico, WaIcon } from './parts';
import { CartView, CheckoutView } from './views';
import storeStyles from './store.module.css';
import pageStyles from './page.module.css';

/* jehre.com/b/<boutique>/panier/ and /paiement/: the store's cart and checkout, as the current site's b/b.js runs
   them around render.js. The order really leaves here:
   - every payment but the card: the `orders` function records it (prices from the published fiche), the shop gets
     it in her dashboard and by e-mail, then WhatsApp opens with the order written out (when she gave a number);
   - the card (a seller who connected Stripe): `orders` records it, then `payments` opens Stripe's card form in a
     sheet (Payment Element), or Stripe's own page; back here with ?paiement=ok|annule&commande=<n>;
   - the promo code is checked by `orders` (action 'promo'), a buyer who typed her phone and left is kept ('draft').
   A seller's own site (Jehre Connect) sends its cart as …/panier/?panier=p1:2,p3:1 and its address as ?retour=…
   The cart lives in this tab only (as on the current site): it follows from the cart to the checkout. */

const FN = `${SUPABASE_URL}/functions/v1/`;
type Page = 'cart' | 'checkout';
interface Promo { code: string; discount: number }
interface Memory { cart: Cart; cleared: boolean; form: Form; promo: Promo | null; card: boolean; ordered: boolean; device?: 'phone' | 'desktop' }
// the tab's cart, kept while she goes from the cart to the checkout and back (a reload starts again, as before)
const MEMORY: Record<string, Memory> = {};
const freshForm = (): Form => ({ first: '', phone: '', commune: '', address: '', pay: '' });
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
  | { kind: 'sent'; text: string; lines: { name: string; qty: number; amount: number }[]; total: number; fee: number; commune: string }
  | { kind: 'pay'; amount: number; number: string; stripe: StripeObj; elements: StripeElements; err: string; busy: boolean }
  /* a transfer to her number (Orange Money, MTN MoMo, Moov Money, Wave without a link): the capture first */
  | { kind: 'proof'; label: string; number: string; amount: number; rest: number; file: string; busy: boolean; err: string; copied: boolean };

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
  const [device, setDevice] = useState<'phone' | 'desktop'>(mem?.device ?? 'phone');
  const [mounted, setMounted] = useState(false);
  const [cart, setCartState] = useState<Cart>(fromSite ?? mem?.cart ?? {});
  const [cleared, setCleared] = useState<boolean>(fromSite ? !Object.keys(fromSite).length : mem?.cleared ?? false);
  const [form, setForm] = useState<Form>(mem?.form ?? freshForm());
  const [promo, setPromo] = useState<Promo | null>(mem?.promo ?? null);
  const [card, setCard] = useState<boolean>(mem?.card ?? false);
  const [menu, setMenu] = useState(false);
  const [peek, setPeek] = useState(false);
  const [zoneErr, setZoneErr] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [toast, setToast] = useState<{ top: number; text: string; n: number } | null>(null);
  const ordered = useRef(mem?.ordered ?? false);
  const rootRef = useRef<HTMLDivElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const communeRef = useRef<HTMLSelectElement>(null);
  const orderRef = useRef<HTMLButtonElement>(null);
  const [focusZone, setFocusZone] = useState(0);

  const m = useMemo(() => buildModel(cfg, device), [cfg, device]);
  const j = useMemo(() => journey(m, cart, cleared, form, page), [m, cart, cleared, form, page]);
  const { vars, data } = useMemo(() => storeVars(m), [m]);

  // what the tab keeps: the cart as the page normalised it (the product shown in an empty cart included, as before)
  useEffect(() => {
    // once the order is placed, the cart is empty for the next page (this one stays as it is, under the message)
    MEMORY[slug] = { cart: ordered.current ? {} : j.cart, cleared: page === 'cart' ? cleared : false, form, promo, card, ordered: ordered.current, device };
  }, [slug, j.cart, cleared, form, promo, card, device, page]);

  const go: Go = useCallback((p, id) => hrefOf(row, m, p, id), [row, m]);

  /* ------------------------------------------------------------ the seller's own site (?retour=), her trackers */

  const siteBack = useCallback((): string => {
    let u = '';
    try { u = sessionStorage.getItem('jeere-retour:' + slug) || ''; } catch { u = ''; }
    if (!u) return '';
    return ordered.current ? u + (u.indexOf('?') >= 0 ? '&' : '?') + 'jeere=commande' : u;
  }, [slug]);

  const nav = useCallback((p: 'home' | 'cart' | 'checkout') => {
    setMenu(false);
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
  const zonesB = () => {
    let out: { name: string; fee: number }[] = [];
    cfg.sections.forEach((s) => { if (!out.length && s.type === 'delivery' && Array.isArray(s.settings.zones)) out = s.settings.zones as { name: string; fee: number }[]; });
    if (cfg.store.pickup?.on === true) out = out.concat([{ name: 'Retrait en boutique', fee: 0 }]);
    return out;
  };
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
  const sentSheet = (msg: ReturnType<typeof orderMessage>) => setSheet({ kind: 'sent', text: msg.text, lines: msg.lines, total: msg.total, fee: msg.fee, commune: msg.commune });
  const closeSheet = (fromBack: boolean) => {
    if (fromBack && ordered.current && siteBack()) { window.location.href = siteBack(); return; }
    setSheet(null);
  };

  /* ------------------------------------------------------------ mobile money straight to the seller (store.pay) */

  const payHow = (key: string, total: number, number: string | number, rest: number): { text: string; actions: ReactNode } | null => {
    const pay = cfg.store.pay;
    if (!pay || !key) return null;
    const amount = m.money.plain(total), ref = 'Commande ' + number;
    const tail = rest > 0 ? ' C’est l’acompte : le reste, ' + m.money.plain(rest) + ', se paie à la livraison.' : '';
    const names: Record<string, string> = { wave: 'Wave', orange: 'Orange Money', mtn: 'MTN MoMo', moov: 'Moov Money' };
    if (key === 'wave' && pay.wave) {
      const u = pay.wave + (pay.wave.indexOf('?') >= 0 ? '&' : '?') + 'amount=' + Math.round(total);
      return { text: 'Payez maintenant ' + amount + ' avec Wave : le lien ouvre Wave avec le montant. La boutique confirme dès que le paiement arrive.' + tail,
        actions: <a className="jb-btn jb-btn--primary" href={u} target="_blank" rel="noopener">Payer {amount} avec Wave</a> };
    }
    const n = key === 'wave' ? pay.wavePhone : (pay as Record<string, string | undefined>)[key];
    if (!n || !names[key]) return null;
    return { text: 'Envoyez ' + amount + ' par ' + names[key] + ' au ' + n + ', avec « ' + ref + ' » en motif. La boutique confirme dès que le paiement arrive.' + tail, actions: null };
  };

  /* ------------------------------------------------------------ placing the order */

  const placeOrder = (proof = '') => {
    const f = form;
    const c = j.cart;
    const msg = orderMessage();
    const link = waLink(msg.text);
    if (preview || !slug) { sentSheet(msg); if (link) { try { window.open(link, '_blank', 'noopener'); } catch { /* the sheet's button */ } } return; }
    if (!Object.keys(c).length) { msgSheet('Votre panier est vide', 'Ajoutez un produit avant de commander.'); return; }
    if (!String(f.first || '').trim() || String(f.phone || '').replace(/\D/g, '').length < 8) {
      msgSheet('Il manque vos coordonnées', 'Écrivez votre nom et votre numéro de téléphone : la boutique vous appelle pour la livraison.');
      return;
    }
    // opened now, while the click still counts (a window opened after the answer would be blocked)
    let wa: Window | null = null;
    if (link && !proof) { try { wa = window.open('', '_blank'); } catch { wa = null; } }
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
        MEMORY[slug] = { cart: {}, cleared: false, form, promo, card, ordered: true, device };
        const full0 = waLink(msg.text.replace(/\n\(Commande depuis/, '\nCommande' + num + '\n(Commande depuis'));
        if (proof) {
          msgSheet(text + ' envoyée' + SP + '!', 'La boutique a reçu votre commande et la capture de votre paiement. Elle vérifie le paiement, puis vous contacte au ' + f.phone + '.',
            full0 ? <a className="jb-btn jb-btn--ghost" href={full0} target="_blank" rel="noopener"><WaIcon />Écrire à la boutique</a> : null);
          return;
        }
        const deposit = Number(o.deposit) || 0, total = Number(o.total) || 0;
        const how = payHow(f.pay, deposit > 0 ? deposit : total, o.number as string, deposit > 0 ? total - deposit : 0);
        const full = waLink(msg.text.replace(/\n\(Commande depuis/, '\nCommande' + num + '\n(Commande depuis'));
        if (how) {
          if (wa) { try { wa.close(); } catch { /* ignore */ } }
          msgSheet(text + ' enregistrée' + SP + '!', how.text, <>{how.actions}{link && <a className="jb-btn jb-btn--ghost" href={full} target="_blank" rel="noopener"><WaIcon />Écrire à la boutique</a>}</>);
          return;
        }
        if (link) {
          if (wa) { try { wa.opener = null; wa.location.href = full; } catch { wa = null; } }
          msgSheet(text + ' envoyée' + SP + '!', 'La boutique l’a reçue. ' + (wa ? 'WhatsApp s’est ouvert avec votre commande : appuyez sur « Envoyer » pour discuter avec elle.' : 'Envoyez-la aussi sur WhatsApp pour discuter avec elle.') + ' Elle vous contacte au ' + f.phone + ' pour la livraison et le paiement.',
            <a className="jb-btn jb-btn--wa" href={full} target="_blank" rel="noopener" data-jb="wa-send"><WaIcon />Ouvrir WhatsApp</a>);
        } else {
          msgSheet(text + ' envoyée' + SP + '!', 'La boutique l’a reçue. Elle vous contacte au ' + f.phone + ' pour confirmer la livraison et le paiement.' + (f.email ? ' Un récapitulatif part à ' + f.email + '.' : ''));
        }
      })
      .catch((err: unknown) => {
        setOrdering(false);
        if (wa) { try { wa.close(); } catch { /* ignore */ } }
        // with a capture, the order leaves here or not at all (never on WhatsApp without it)
        if (proof) { setSheet((s) => (s && s.kind === 'proof' ? { ...s, busy: false, err: (err instanceof Error && err.message ? err.message : 'La commande n’est pas partie.') + ' Réessayez dans un instant.' } : s)); return; }
        if (link) { sentSheet(msg); return; }
        msgSheet('La commande n’est pas partie', (err instanceof Error && err.message ? err.message + ' ' : '') + 'Réessayez dans un instant.');
      });
  };

  /* ------------------------------------------------------------ the card (Stripe) */

  const confirmPaid = (number: string | number, every: number, tries: number, n: string) => {
    const ask = (left: number) => {
      fn('payments', { action: 'confirm', slug, number }).then((r) => {
        if (r && r.paid) msgSheet('Paiement reçu, merci' + SP + '!', 'Votre commande' + n + ' est payée. La boutique vous contacte pour la livraison.');
        else if (left > 0) window.setTimeout(() => ask(left - 1), every);
        else msgSheet('Paiement en cours de vérification', every === 2000
          ? 'Votre commande' + n + ' est enregistrée. La boutique verra le paiement dans quelques minutes.'
          : 'Votre commande' + n + ' est enregistrée. Si vous avez payé, la boutique le verra dans quelques minutes et vous contactera.');
      }, () => { if (every !== 2000) msgSheet('Paiement en cours de vérification', 'Votre commande' + n + ' est enregistrée. La boutique vous contacte pour la suite.'); });
    };
    ask(tries);
  };

  const payByCard = () => {
    const f = form;
    const c = j.cart;
    if (!Object.keys(c).length) { msgSheet('Votre panier est vide', 'Ajoutez un produit avant de payer.'); return; }
    if (!String(f.first || '').trim() || String(f.phone || '').replace(/\D/g, '').length < 8) {
      msgSheet('Il manque vos coordonnées', 'Écrivez votre nom et votre numéro de téléphone : la boutique en a besoin pour la livraison.');
      return;
    }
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
        const link = waLink(orderMessage().text);
        msgSheet('Le paiement par carte n’a pas pu s’ouvrir', (err instanceof Error && err.message ? err.message + ' ' : '') + (link ? 'Vous pouvez envoyer votre commande sur WhatsApp à la place.' : 'Réessayez dans un instant.'),
          link ? <a className="jb-btn jb-btn--wa" href={link} target="_blank" rel="noopener"><WaIcon />Commander sur WhatsApp</a> : null);
      });
  };
  const cardSheet = (pi: Record<string, unknown>, order: Record<string, unknown>, done: () => void) => loadStripeJs().then((StripeJs) => {
    const stripe = StripeJs(pi.publishableKey as string, { stripeAccount: pi.account, locale: 'fr' });
    const css = getComputedStyle(rootRef.current || document.body);
    const accent = (css.getPropertyValue('--jst-accent') || css.getPropertyValue('--accent') || '').trim() || '#141414';
    const font = (css.fontFamily || 'system-ui').split(',')[0]!.replace(/["']/g, '').trim();
    const elements = stripe.elements({ clientSecret: pi.clientSecret, appearance: { theme: 'stripe', variables: { colorPrimary: accent, colorText: '#141414', fontFamily: font + ', system-ui, sans-serif', borderRadius: '12px' } } });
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
      MEMORY[slug] = { cart: {}, cleared: false, form, promo, card, ordered: true, device };
      msgSheet('Vérification du paiement…', 'Un instant : nous confirmons votre paiement auprès de Stripe.');
      confirmPaid(s.number, 2000, 4, ' n°' + SP + s.number);
    });
  };

  /* ------------------------------------------------------------ the buttons of the checkout */

  const onOrder = () => {
    // the commune first: its fee is part of what she pays
    if (communeRef.current && !communeRef.current.value) { setZoneErr(true); setFocusZone((n) => n + 1); return; }
    if (card && form.pay === 'card') { payByCard(); return; }
    if (startProof()) return;
    placeOrder();
  };
  /* Orange Money, MTN MoMo, Moov Money (or Wave without a link) to her number: the amount and her number, then the
     capture of the transfer; « Envoyer ma commande » only once it is added. False: not this kind of payment. */
  const startProof = (): boolean => {
    const f = form;
    const number = proofNumber(cfg.store.pay, f.pay);
    if (!number || !MOMO_NAMES[f.pay]) return false;
    if (!Object.keys(j.cart).length) { msgSheet('Votre panier est vide', 'Ajoutez un produit avant de commander.'); return true; }
    if (!String(f.first || '').trim() || String(f.phone || '').replace(/\D/g, '').length < 8) {
      msgSheet('Il manque vos coordonnées', 'Écrivez votre nom et votre numéro de téléphone : la boutique vous appelle pour la livraison.');
      return true;
    }
    const total = orderMessage().total, pct = cfg.store.deposit ?? 0;
    const amount = pct ? m.money.round(total * pct / 100) : total;
    setSheet({ kind: 'proof', label: MOMO_NAMES[f.pay]!, number, amount, rest: m.money.round(total - amount), file: '', busy: false, err: '', copied: false });
    return true;
  };
  const pickProof = (file: File | undefined) => {
    if (!file) return;
    shrinkImage(file).then((d) => setSheet((s) => (s && s.kind === 'proof' ? { ...s, file: d, err: '' } : s)),
      () => setSheet((s) => (s && s.kind === 'proof' ? { ...s, err: 'Cette image ne s’ouvre pas. Choisissez la capture d’écran de votre transfert.' } : s)));
  };
  const copyNumber = (n: string) => {
    const ok = () => setSheet((s) => (s && s.kind === 'proof' ? { ...s, copied: true } : s));
    try { void navigator.clipboard.writeText(n).then(ok, () => { /* she reads it */ }); } catch { /* she reads it */ }
  };
  const sendProof = () => {
    if (sheet?.kind !== 'proof' || !sheet.file || sheet.busy) return;
    setSheet({ ...sheet, busy: true, err: '' });
    placeOrder(sheet.file);
  };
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

  const onWa = (anchor: HTMLElement | null) => {
    const l2 = waLink(orderLines().lines.length ? orderMessage().text : frB('Bonjour ' + (cfg.store.name || '') + ', j’ai une question :'));
    if (l2) { try { window.open(l2, '_blank', 'noopener'); } catch { /* ignore */ } return; }
    // no number: the store engine's own note (as on the current site)
    showToast(anchor, 'Aperçu' + NBSP + ': dans votre boutique, ce bouton ouvre WhatsApp avec la commande prête à envoyer.');
  };

  const setField = (k: keyof Form, v: string) => {
    setForm((f) => ({ ...f, [k]: String(v).slice(0, 240) }));
    if (k === 'commune') setZoneErr(false);
  };

  /* ------------------------------------------------------------ once the page is in the browser */

  useEffect(() => {
    setMounted(true);
    const deviceFor = (): 'phone' | 'desktop' => (window.innerWidth >= 768 ? 'desktop' : 'phone');
    setDevice(deviceFor());
    let t = 0;
    const onResize = () => { window.clearTimeout(t); t = window.setTimeout(() => setDevice(deviceFor()), 150); };
    window.addEventListener('resize', onResize);
    return () => { window.removeEventListener('resize', onResize); window.clearTimeout(t); };
  }, []);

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
    const pm = /[?&]paiement=(ok|annule)(?:&commande=(\d+))?/.exec(clean);
    if (pm) clean = clean.replace(/([?&])paiement=[^&#]*&?/, '$1').replace(/([?&])commande=[^&#]*&?/, '$1').replace(/[?&]$/, '');
    if (clean !== search) { try { window.history.replaceState(window.history.state, '', location.pathname + clean + location.hash); } catch { /* keep it */ } }
    if (pm) {
      const n = pm[2] ? ' n°' + SP + pm[2] : '';
      if (pm[1] === 'ok') {
        MEMORY[slug] = { ...(MEMORY[slug] ?? { cleared: false, form: freshForm(), promo: null, card: false, ordered: false }), cart: {} } as Memory;
        // « payée » only once Stripe says so (the server reads the session): a link alone proves nothing
        msgSheet('Vérification du paiement…', 'Un instant : nous confirmons votre paiement auprès de Stripe.');
        if (pm[2]) confirmPaid(Number(pm[2]) || 0, 2500, 3, n); else msgSheet('Merci' + SP + '!', 'La boutique vous contacte pour la suite.');
      } else {
        msgSheet('Paiement annulé', 'Votre commande' + n + ' est enregistrée mais pas encore payée. Vous pouvez réessayer, ou écrire à la boutique.');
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
  }, [preview, slug, page, j.lines.length, m.payments.length]);

  // Escape closes the phone menu, then a sheet; a sheet takes the focus on its title
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key !== 'Escape') return; if (sheet) setSheet(null); else if (menu) setMenu(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menu, sheet]);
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
    if (href.startsWith('/b/')) { e.preventDefault(); setMenu(false); router.push(href); }
  };

  /* ------------------------------------------------------------ the page */

  const badgeOn = typeof row.badge === 'boolean' ? row.badge : row.show_badge !== false;
  const n = waNumber();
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
        <div className="jb-actions">{sheet.actions}<button className="jb-btn jb-btn--ghost" type="button" data-jb="sheet-close" onClick={() => closeSheet(true)}>Revenir à la boutique</button></div></div>}
      {sheet.kind === 'sent' && (() => {
        const link = waLink(sheet.text);
        return (
          <div className="jb-sheet__card"><h2 id="jb-sheet-t" tabIndex={-1}>{link ? 'Envoyez votre commande sur WhatsApp' : 'Contactez la boutique'}</h2>
            <p>{frB(link ? 'WhatsApp s’ouvre avec votre commande déjà écrite : appuyez sur « Envoyer ». La boutique vous répond pour confirmer la livraison et le paiement. Rien n’a été payé ici.' : 'Cette boutique n’a pas encore de numéro WhatsApp : votre commande n’a pas été envoyée.')}</p>
            {sheet.lines.length > 0 && <ul>{sheet.lines.map((l, i) => <li key={i}><span>{l.qty + ' × ' + l.name}</span><b>{m.money.plain(l.amount)}</b></li>)}
              {sheet.fee ? <li><span>{'Livraison' + (sheet.commune ? ' · ' + sheet.commune : '')}</span><b>{m.money.plain(sheet.fee)}</b></li> : null}
              <li><span><b>Total</b></span><b>{m.money.plain(sheet.total)}</b></li></ul>}
            <div className="jb-actions">{link && <a className="jb-btn jb-btn--wa" href={link} target="_blank" rel="noopener" data-jb="wa-send"><WaIcon />Ouvrir WhatsApp</a>}
              <button className="jb-btn jb-btn--ghost" type="button" data-jb="sheet-close" onClick={() => setSheet(null)}>Revenir à la boutique</button></div>
          </div>
        );
      })()}
      {sheet.kind === 'proof' && <div className="jb-sheet__card jb-proof"><h2 id="jb-sheet-t" tabIndex={-1} aria-label={'Payez ' + m.money.plain(sheet.amount) + ' par ' + sheet.label}>
          <span className="jb-proof__how">{sheet.rest > 0 ? 'Acompte' : 'À payer'} · {sheet.label}</span><span className="jb-proof__amt">{m.money.plain(sheet.amount)}</span></h2>
        {sheet.rest > 0 && <p className="jb-proof__note">{frB('Le reste, ' + m.money.plain(sheet.rest) + ', se paie à la livraison.')}</p>}
        <ol className="jb-proof__steps">
          <li><p>Envoyez le montant à ce numéro</p>
            <div className="jb-proof__num"><b>{sheet.number}</b><button className="jb-btn jb-btn--ghost" type="button" onClick={() => copyNumber(sheet.number)}>{sheet.copied ? 'Copié' : 'Copier'}</button></div></li>
          <li><p>Ajoutez la capture du transfert</p>
            <label className={'jb-proof__drop' + (sheet.file ? ' has-file' : '')}>
              <input type="file" accept="image/*" data-jb="proof-file" onChange={(e) => { pickProof(e.target.files?.[0]); e.target.value = ''; }} />
              {sheet.file ? <><img src={sheet.file} alt="Votre capture" /><span>Changer la capture</span></> : <span><Ico name="plus" />Ajouter la capture</span>}
            </label></li>
        </ol>
        {sheet.err && <p className="jb-payerr" role="alert">{sheet.err}</p>}
        <div className="jb-actions"><button className="jb-btn jb-btn--primary" type="button" data-jb="proof-send" disabled={!sheet.file || sheet.busy} aria-busy={sheet.busy || undefined} onClick={sendProof}>{sheet.busy ? 'Envoi…' : 'Envoyer ma commande'}</button>
          <button className="jb-btn jb-btn--ghost" type="button" data-jb="sheet-close" onClick={() => setSheet(null)}>Annuler</button></div></div>}
      {sheet.kind === 'pay' && <div className="jb-sheet__card jb-sheet__card--pay"><h2 id="jb-sheet-t" tabIndex={-1}>Payer {m.money.plain(sheet.amount)}</h2>
        <p>Commande n°{SP}{sheet.number} · paiement sécurisé par Stripe. La boutique ne voit jamais votre numéro de carte.</p>
        <form id="jb-payform" noValidate onSubmit={(e) => { e.preventDefault(); submitCard(); }}><div id="jb-payel" className="jb-payel" /><p className="jb-payerr" id="jb-payerr" role="alert" hidden={!sheet.err}>{sheet.err}</p>
          <div className="jb-actions"><button className="jb-btn" type="submit" id="jb-paybtn" disabled={sheet.busy} aria-busy={sheet.busy || undefined}>Payer {m.money.plain(sheet.amount)}</button>
            <button className="jb-btn jb-btn--ghost" type="button" data-jb="sheet-close" onClick={() => setSheet(null)}>Annuler</button></div></form></div>}
    </div>
  ) : null;

  return (
    <div className={pageStyles.page + ' jb' + (badgeOn ? '' : ' jb-nobadge')}>
      <link rel="stylesheet" href={m.fontUrl} precedence="default" />
      <main id="jb-main" className="jb-main" aria-busy="false">
        {preview && <p id="jb-preview" className="jb-preview" role="note">{frB(row.published ? 'Aperçu privé : ce lien montre la boutique telle qu’elle est maintenant.' : 'Aperçu privé : cette boutique n’est pas encore en ligne. Seules les personnes qui ont ce lien la voient.')}</p>}
        <div id="jb-store" ref={rootRef} className={storeStyles.root + ' jst jb-store' + (mounted ? '' : ' jb-ssr')} {...data} data-page={page} style={vars as CSSProperties} onClick={onRootClick}>
          {page === 'cart'
            ? <><Announcements m={m} /><Header m={m} go={go} count={j.count} page="cart" menu={menu} setMenu={setMenu} sectionTypes={cfg.sections.filter((s) => s.enabled).map((s) => s.type)} onWa={() => onWa(null)} /></>
            : <CheckoutHeader m={m} go={go} />}
          <main className={'jst-main jst-main--' + page}>
            {page === 'cart'
              ? <CartView m={m} j={j} go={go} nav={nav} setQty={(id, d) => setCartState({ ...j.cart, [id]: Math.min(20, Math.max(1, Math.round(Number(j.cart[id]) || 1) + d)) })}
                  remove={(id) => { const next = { ...j.cart }; delete next[id]; setCartState(next); if (!Object.keys(next).length) setCleared(true); }} />
              : <CheckoutView m={m} j={j} go={go} nav={nav} form={form} setField={setField} zoneErr={zoneErr} peek={peek} setPeek={setPeek} onOrder={onOrder} ordering={ordering}
                  onWa={onWa} promo={promoBox} phoneRef={phoneRef} communeRef={communeRef} orderRef={orderRef} />}
          </main>
          <Footer m={m} go={go} />
          {toast && <div className="jst-toast-dock"><p key={toast.n} className="jst-toast" role="status" style={{ top: toast.top }}><Ico name="chat" /><span>{toast.text}</span></p></div>}
        </div>
        <div className="jb-order" id="jb-order" role="note">
          <p>{frB(card ? 'Payez par carte bancaire (Visa, Mastercard, depuis n’importe quel pays) au moment de commander, ou envoyez votre commande sur WhatsApp.' : n ? 'Commandez ici : la boutique reçoit votre commande, et WhatsApp s’ouvre pour discuter avec elle. Vous payez avec la boutique (mobile money ou à la livraison).' : 'Commandez ici : la boutique reçoit votre commande et vous appelle pour la livraison. Vous payez avec elle (mobile money ou à la livraison).')}</p>
          {n && <a className="jb-btn" href={mounted ? waLink(orderMessage().text) : waLink('')} target="_blank" rel="noopener" data-jb="wa-order"><WaIcon />Commander sur WhatsApp</a>}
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
        <input ref={input} id="jb-promo-in" className="jst-input" type="text" autoComplete="off" autoCapitalize="characters" maxLength={24} placeholder="Votre code" defaultValue={promo ? promo.code : ''} />
        <button type="button" className="jb-btn jb-btn--ghost" data-jb="promo" onClick={() => apply(String(input.current?.value || '').toUpperCase().replace(/[^A-Z0-9-]/g, ''), setMsg)}>Appliquer</button>
      </div>
      <p className="jb-promo__msg" role="status">{msg}</p>
    </div>
  );
}
