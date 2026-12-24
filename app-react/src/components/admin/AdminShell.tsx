'use client';

import { useSwipeDown } from '@/components/ui/useSwipeDown';
import { sitesEditor } from '@/lib/tishe';
import { CardGate } from '@/components/admin/CardGate';
import { cardNeed } from '@/lib/billing';
import { isApp } from '@/lib/app';
import Link from 'next/link';
import { Sheet } from '@/components/ui/Sheet';
import { useOrders } from '@/components/admin/useOrders';
import { productsOf } from '@/lib/stores';
import { usePathname, useRouter } from 'next/navigation';
import { ATLAS_URL } from '@/lib/security';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon, Logo, type IconName } from '@/components/ui/Icon';
import { signOut } from '@/lib/account';
import { modelBySlug, isBooking } from '@/lib/models';
import { useShopOn } from '@/components/admin/ShopGate';
import { storeIcon, storeName, storeUrl } from '@/lib/stores';
import { useAdmin } from './AdminContext';
import { TISHE } from '@/lib/tishe';
import { usePill } from '@/lib/motion';
import { HelpBubble } from './HelpBubble';
import styles from './AdminShell.module.css';

interface NavItem { href: string; label: string; icon: IconName; group?: string; more?: boolean; /** a page outside this app (a plain link) */ ext?: boolean; /** opens in a new tab */ blank?: boolean }
/** Her account's settings (« Mon compte »): photo, password, double check, devices, data. */
export const MY_ACCOUNT = '/admin/mon-compte/';
/** The answers to the questions that come back (« Aide »): ../../app/admin/aide/, ../../lib/help.ts */
export const HELP_PAGE = '/admin/aide/';
// Atlas, Jehre's admin space, at its own address: for its team only (asked to the server, ../../lib/security.ts)
const ATLAS: NavItem = { href: ATLAS_URL, label: 'Atlas', icon: 'shield', group: 'Équipe Jehre', more: true, ext: true, blank: true };
// the founder's own websites (kreeative.xyz, Aïssa Kee, client sites), edited in the Studio: for her only
const MY_SITES: NavItem = { href: '/studio/mes-sites/', label: 'Mes sites', icon: 'pages', group: 'Kreeative', more: true, ext: true };
// a booking model (REGARD, VERNIE, MINUIT): appointments and services come first, as orders and products do for a shop
const RDV: NavItem[] = [
  { href: '/admin/', label: 'Accueil', icon: 'home' },
  { href: '/admin/rendez-vous/', label: 'Rendez-vous', icon: 'receipt' },
  { href: '/admin/prestations/', label: 'Prestations', icon: 'tag' },
];
// `more`: on a phone the bar shows the first three; the others are behind « Plus »
const SHOP: NavItem[] = [
  { href: '/admin/', label: 'Accueil', icon: 'home' },
  { href: '/admin/commandes/', label: 'Commandes', icon: 'receipt' },
  { href: '/admin/produits/', label: 'Produits', icon: 'tag' },
  { href: '/admin/collections/', label: 'Collections', icon: 'layers', more: true },
  { href: '/admin/options/', label: 'Options', icon: 'gridCells', more: true },
  { href: '/admin/en-direct/', label: 'En direct', icon: 'eye', more: true },
  { href: '/admin/clients/', label: 'Clients', icon: 'users', more: true },
  { href: '/admin/promos/', label: 'Codes promo', icon: 'discount', more: true },
  { href: '/admin/paniers/', label: 'Paniers abandonnés', icon: 'bag', more: true },
  { href: '/admin/editeur/', label: 'Éditeur', icon: 'edit', group: 'Boutique en ligne', more: true },
  { href: '/admin/modeles/', label: 'Modèles', icon: 'template', more: true },
  { href: '/admin/branding/', label: 'Branding', icon: 'brush', more: true },
  { href: '/admin/paiements/', label: 'Paiements', icon: 'wallet', group: 'Réglages', more: true },
  { href: '/admin/livraison/', label: 'Livraison', icon: 'truck', more: true },
  { href: '/admin/equipe/', label: 'Associés', icon: 'users', more: true },
  { href: '/admin/abonnement/', label: 'Abonnement', icon: 'star', more: true },
  { href: '/admin/parrainage/', label: 'Parrainage', icon: 'userAdd', more: true },
  { href: '/admin/domaine/', label: 'Nom de domaine', icon: 'external', more: true },
  { href: '/admin/parametres/', label: 'Paramètres', icon: 'gear', more: true },
  { href: HELP_PAGE, label: 'Aide', icon: 'help', more: true },
];

// the pages for selling products, shown on a booking site only with the option
const SELLING = ['/admin/collections/', '/admin/options/', '/admin/paniers/'];

// The Ivory Sukundu: its own pages (its data stays on its site, ../../lib/tishe.ts)
// its pages: its data stays on its site (../../lib/tishe.ts)
// its mail (@theivorysukundu.com): for the founder only, not its partners
const STORE_MAIL = '/admin/courriels/';
const TISHE_NAV: NavItem[] = [
  { href: '/admin/', label: 'Accueil', icon: 'home' },
  { href: '/admin/commandes/', label: 'Commandes', icon: 'receipt' },
  { href: '/admin/produits/', label: 'Produits', icon: 'tag' },
  { href: '/admin/en-direct/', label: 'En direct', icon: 'eye', more: true },
  { href: '/admin/clients/', label: 'Clientes', icon: 'users', more: true },
  { href: STORE_MAIL, label: 'Courriels', icon: 'mail', more: true },
  { href: '/admin/promos/', label: 'Codes promo', icon: 'discount', more: true },
  { href: '/admin/le-site/', label: 'Le site', icon: 'edit', group: 'Boutique en ligne', more: true },
  { href: '/admin/bandeau/', label: 'Bandeau et soldes', icon: 'text', more: true },
  { href: '/admin/livraison/', label: 'Livraison', icon: 'truck', group: 'Réglages', more: true },
  { href: '/admin/abonnement/', label: 'Abonnement', icon: 'star', more: true },
  { href: '/admin/parametres/', label: 'Paramètres', icon: 'gear', more: true },
];

/** The frame of the dashboard: the store and the menu on the left (a bar at the bottom on a phone), the page on the right. */
export function AdminShell({ children }: { children: ReactNode }) {
  const { account, stores, store, selectStore, model, tishe, avatar, atlas } = useAdmin();
  const router = useRouter();
  const [founder, setFounder] = useState(false);
  useEffect(() => { let on = true; void sitesEditor(account.userId).then((x) => { if (on) setFounder(x); }); return () => { on = false; }; }, [account.userId]);
  // a booking site without the option « vente de produits »: no Collections, Options nor Paniers abandonnés (Produits
  // stays: the option is bought there)
  const shopOn = useShopOn();
  const NAV = useMemo(() => { const base = tishe.on ? TISHE_NAV.filter((n) => founder || n.href !== STORE_MAIL) : isBooking(store?.slug, model) ? [...RDV, ...SHOP.slice(1).filter((n) => shopOn === true || !SELLING.includes(n.href)).map((n) => ({ ...n, more: true }))] : SHOP; return [...base, ...(founder ? [MY_SITES] : []), ...(atlas ? [ATLAS] : [])]; }, [model, store?.slug, tishe.on, founder, atlas, shopOn]);
  // the stores of the switcher: hers, then The Ivory Sukundu for the founder and its partners
  const picks = [...stores.map((s) => ({ id: s.id, name: storeName(s) })), ...(tishe.allowed ? [{ id: 'ext:tishe', name: TISHE.name }] : [])];
  const pickId = tishe.on ? 'ext:tishe' : store?.id ?? '';
  const viewUrl = tishe.on ? TISHE.site : store ? storeUrl(store, model) : '';
  const shownName = tishe.on ? TISHE.name : store ? storeName(store) : '';
  const shownIcon = tishe.on ? TISHE.icon : store ? storeIcon(store) : '';
  const [iconBroken, setIconBroken] = useState('');
  const path = usePathname();
  // the free month asks for her card first (the plans page stays open, to choose another plan)
  // only a store taken offline waits for the card; during the free month the dashboard is hers, without asking
  // (the plans page says it quietly)
  // (in the app, where nothing is paid, her account and the help stay open too)
  const gate = !tishe.on && !/^\/admin\/abonnement\/?$/.test(path) && !(isApp() && /^\/admin\/(mon-compte|aide)(\/|$)/.test(path)) && cardNeed(store) === 'offline' ? 'offline' : null;
  const [menu, setMenu] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const me = useRef<HTMLDivElement>(null);
  // the menu closes by itself: a choice, Échap, a click outside, another page; it leaves with a short fade
  const closeMenu = useCallback(() => {
    setLeaving((was) => { if (!was) window.setTimeout(() => { setMenu(false); setLeaving(false); }, 160); return true; });
  }, []);
  useEffect(() => { setMenu(false); setLeaving(false); }, [path]);
  const [panel, setPanel] = useState<'' | 'search' | 'help'>('');
  const [query, setQuery] = useState('');
  const { orders } = useOrders(panel === 'search' ? store?.id ?? null : null);
  useEffect(() => { setPanel(''); setQuery(''); }, [path]);
  const sheet = useRef<HTMLDivElement>(null);
  useSwipeDown(sheet, closeMenu, menu);      // « Plus » on a phone: pulled down, it closes
  // on a computer every page is already in the bar: her name goes straight to « Mon compte ». On a phone it is « Plus ».
  const openAccount = () => { if (window.matchMedia('(min-width: 821px)').matches) { router.push(MY_ACCOUNT); return; } if (menu) closeMenu(); else setMenu(true); };
  // links written for the current dashboard (« Choisir ce modèle » on a model's demo: /admin/#boutique/modele/<nom>)
  useEffect(() => {
    const m = /^#boutique(?:\/modele\/([a-z]+))?/.exec(window.location.hash);
    if (m) window.location.replace(m[1] ? `/admin/modeles/?choisir=${m[1]}` : '/admin/modeles/');
    // a notification's link written for the previous dashboard (/admin/#commandes)
    const old = /^#(commandes|rendez-vous|paiements|produits)\b/.exec(window.location.hash);
    if (old && window.location.pathname === '/admin/') window.location.replace(`/admin/${old[1]}/`);
  }, []);
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { closeMenu(); me.current?.querySelector('button')?.focus(); } };
    const away = (e: MouseEvent) => { if (!me.current?.contains(e.target as Node)) closeMenu(); };
    window.addEventListener('keydown', onKey); document.addEventListener('mousedown', away);
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', away); };
  }, [menu, closeMenu]);

  // the page she is on: its mark is ONE pill that slides from item to item (the snappy spring), on a computer
  const navRef = useRef<HTMLElement>(null);
  usePill(navRef, `.${styles.on}[aria-current="page"]:not(.${styles.tabOnly})`, path);
  // …and it is in view: a long menu on a low screen scrolls to it by itself
  useEffect(() => {
    const nav = navRef.current, on = nav?.querySelector<HTMLElement>(`.${styles.on}[aria-current="page"]`);
    if (!nav || !on) return;
    const n = nav.getBoundingClientRect(), r = on.getBoundingClientRect(), gap = 28;
    if (r.bottom > n.bottom - gap) nav.scrollTop += r.bottom - n.bottom + gap;
    else if (r.top < n.top + gap) nav.scrollTop += r.top - n.top - gap;
  }, [path, NAV.length]);
  const lastPath = useRef(path);
  useEffect(() => {
    const nav = navRef.current;
    if (!nav || lastPath.current === path) return;
    lastPath.current = path;
    nav.dataset.moving = '';
    const t = window.setTimeout(() => { delete nav.dataset.moving; }, 380);
    return () => window.clearTimeout(t);
  }, [path]);
  const isOn = (href: string) => (href === '/admin/' ? path === '/admin' || path === '/admin/' : path.startsWith(href.slice(0, -1)));
  const logout = async () => { await signOut(); window.location.assign('/compte/#connexion'); };
  const initial = (account.firstName || account.email || 'J').slice(0, 1).toUpperCase();

  return (
    <div className={styles.shell}>
      <aside className={styles.side}>
        <Link className={styles.logo} href="/admin/" aria-label="Jehre, accueil du tableau de bord"><Logo height={38} rainbow /></Link>

        {picks.length > 0 && (store || tishe.on) ? (
          <div className={styles.store}>
            <label className={styles.storeLabel} htmlFor="store-pick">Boutique</label>
            <div className={styles.storePick}>
              <select id="store-pick" value={pickId} onChange={(e) => selectStore(e.target.value)} disabled={picks.length < 2}>
                {picks.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              {picks.length > 1 ? <Icon name="down" size={14} /> : null}
            </div>
            <a className={styles.storeLink} href={viewUrl} target="_blank" rel="noopener"><Icon name="eye" size={16} />Voir la boutique</a>
          </div>
        ) : null}

        <nav ref={navRef} className={styles.nav} aria-label="Tableau de bord">
          <span data-pill="" className={styles.navPill} aria-hidden="true" />
          {NAV.map((n) => {
            const on = isOn(n.href);
            return (
              <Fragment key={n.href}>
                {n.group ? <p className={styles.group}>{n.group}</p> : null}
                {n.ext ? <a href={n.href} {...(n.blank ? { target: '_blank', rel: 'noopener' } : {})} className={[styles.item, n.more ? styles.more : ''].join(' ')}><Icon name={n.icon} size={18} /><span>{n.label}</span></a>
                  : <Link href={n.href} className={[styles.item, on ? styles.on : '', n.more ? styles.more : ''].join(' ')} aria-current={on ? 'page' : undefined}><Icon name={n.icon} size={18}/><span className={styles.tabWord}>{n.label}</span></Link>}
              </Fragment>
            );
          })}
          {/* on a phone, the fourth tab: her online store (her model, and from there the editor) */}
          {(() => { const href = tishe.on ? '/admin/le-site/' : '/admin/modeles/'; const on = tishe.on ? /^\/admin\/le-site(\/|$)/.test(path) : /^\/admin\/(modeles|editeur)(\/|$)/.test(path); return <Link href={href} className={[styles.item, styles.tabOnly, on ? styles.on : ''].join(' ')} aria-current={on ? 'page' : undefined}><Icon name="store" size={18} /><span className={styles.tabWord}>Boutique</span></Link>; })()}
        </nav>

        <div className={styles.me} ref={me}>
          <button type="button" className={styles.meBtn} aria-expanded={menu && !leaving} aria-haspopup="menu" onClick={openAccount}>
            <span className={styles.avatar} aria-hidden="true">{avatar ? <img src={avatar} alt="" /> : initial}</span>
            <span className={styles.plus}><Icon name="menu" size={20} /><span className={styles.tabWord}>Plus</span></span>
            <span className={styles.meName}>{account.firstName || 'Mon compte'}</span>
            <span className={styles.chev}><Icon name="down" size={14} /></span>
          </button>
          {menu ? (<>
            <div className={styles.menuScrim} data-leaving={leaving || undefined} onClick={closeMenu} aria-hidden="true" />
            <div className={styles.menu} ref={sheet} role="menu" data-leaving={leaving || undefined} onClick={(e) => { if ((e.target as Element).closest('a, button')) closeMenu(); }}>
              <span className={styles.menuHandle} aria-hidden="true" />
              {/* on a phone the whole menu is here, the four tabs of the bar included; the page she is on wears the rainbow edge */}
              {NAV.map((n) => {
                const on = !n.ext && isOn(n.href);
                return (
                  <Fragment key={n.href}>
                    {n.group ? <p className={styles.menuGroup} aria-hidden="true">{n.group}</p> : null}
                    {n.ext ? <a role="menuitem" href={n.href} {...(n.blank ? { target: '_blank', rel: 'noopener' } : {})} className={styles.moreItem}><Icon name={n.icon} size={16} />{n.label}</a>
                      : <Link role="menuitem" href={n.href} className={[styles.moreItem, on ? styles.menuOn : ''].join(' ')} aria-current={on ? 'page' : undefined}><Icon name={n.icon} size={16} />{n.label}</Link>}
                  </Fragment>
                );
              })}
              <p className={styles.menuGroup} aria-hidden="true">Compte</p>
              <Link role="menuitem" href={MY_ACCOUNT}><Icon name="user" size={18} />Mon compte</Link>
              <button role="menuitem" type="button" onClick={() => void logout()}><Icon name="logout" size={18} />Se déconnecter</button>
              <span className={styles.menuCloseRow}><button type="button" className={styles.menuClose} aria-label="Fermer le menu"><Icon name="close" size={22} /></button></span>
            </div>
          </>) : null}
        </div>
      </aside>

      {/* on a phone: her store on top (and a way to change it), the search, the help, her account */}
      {/^\/admin\/(editeur|modeles\/apercu)\/?$/.test(path) ? null : (
        <header className={styles.topbar}>
          {store || tishe.on ? (
            <label className={styles.topStore}>
              {shownIcon && iconBroken !== shownIcon
                ? <img className={styles.topIcon} src={shownIcon} alt="" aria-hidden="true" onError={() => setIconBroken(shownIcon)} />
                : <span className={styles.topMark} aria-hidden="true">{shownName.slice(0, 1).toUpperCase()}</span>}
              <span className={styles.topName}>{shownName}</span>
              {picks.length > 1 ? <Icon name="down" size={14} /> : null}
              <select aria-label="Boutique" value={pickId} onChange={(e) => selectStore(e.target.value)} disabled={picks.length < 2}>
                {picks.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          ) : <Link className={styles.topStore} href="/admin/" aria-label="Jehre, accueil du tableau de bord"><Logo height={28} rainbow /></Link>}
          <div className={styles.topActs}>
            {store ? <button type="button" className={styles.topBtn} onClick={() => setPanel('search')} aria-label="Rechercher"><Icon name="search" size={20} /></button> : null}
            <button type="button" className={styles.topBtn} onClick={() => setPanel('help')} aria-label="Aide"><Icon name="info" size={20} /></button>
            <Link className={styles.topMe} href={MY_ACCOUNT} aria-label="Mon compte">{avatar ? <img src={avatar} alt="" /> : initial}</Link>
          </div>
        </header>
      )}
      {panel === 'search' && store ? (() => {
        const q = query.trim().toLowerCase();
        const prods = q ? productsOf(store).filter((p) => `${p.name} ${p.category}`.toLowerCase().includes(q)).slice(0, 6) : [];
        const ords = q ? (orders ?? []).filter((o) => `${o.number} ${o.customer.name ?? ''} ${o.customer.phone ?? ''}`.toLowerCase().includes(q)).slice(0, 6) : [];
        return (
          <Sheet title="Rechercher" onClose={() => setPanel('')}>
            <input className={styles.find} type="search" autoFocus placeholder="Un produit, une cliente, un numéro de commande" aria-label="Rechercher un produit ou une commande" value={query} onChange={(e) => setQuery(e.target.value)} />
            {q && !prods.length && !ords.length ? <p className={styles.findNone}>{orders === null ? 'Recherche…' : 'Rien ne correspond.'}</p> : null}
            {ords.length ? <ul className={styles.findList} aria-label="Commandes">{ords.map((o) => <li key={o.id}><Link href={`/admin/commandes/?c=${o.number}`}><Icon name="receipt" size={18} /><span>N° {o.number} · {o.customer.name || 'Cliente'}</span></Link></li>)}</ul> : null}
            {prods.length ? <ul className={styles.findList} aria-label="Produits">{prods.map((p) => <li key={p.id}><Link href="/admin/produits/"><Icon name="tag" size={18} /><span>{p.name}</span></Link></li>)}</ul> : null}
          </Sheet>
        );
      })() : null}
      {panel === 'help' ? (
        <Sheet title="Aide" sub="Une vraie personne vous répond, en français." onClose={() => setPanel('')}>
          <ul className={styles.findList}>
            <li><Link href={HELP_PAGE}><Icon name="help" size={18} /><span>Questions fréquentes</span></Link></li>
            <li><a href="mailto:bonjour@jehre.com"><Icon name="mail" size={18} /><span>Écrire à l’équipe Jehre</span></a></li>
            <li><button type="button" onClick={() => { try { window.localStorage.removeItem('jehre-steps-hidden'); } catch { /* nothing kept */ } window.location.assign('/admin/'); }}><Icon name="check" size={18} /><span>Afficher les premiers pas</span></button></li>
            <li><a href="/admin/editeur/?visite=1"><Icon name="edit" size={18} /><span>Revoir la visite de l’éditeur</span></a></li>
            <li><Link href={MY_ACCOUNT}><Icon name="user" size={18} /><span>Mon compte</span></Link></li>
          </ul>
        </Sheet>
      ) : null}

      {/* the help, in a small round button at the bottom right: not over the editor or a model shown full screen, not on
          the page « Aide » itself, not on The Ivory Sukundu (its answers are Jehre's) */}
      {/^\/admin\/(editeur|modeles\/apercu|aide)\/?$/.test(path) ? null : <HelpBubble path={path} helpPage={HELP_PAGE} />}

      {/* each page comes in with a soft fade. The editor and the model viewer cover the screen (position: fixed):
          they are not wrapped in anything that moves */}
      <main className={styles.main}>{gate ? <div className={styles.page}><CardGate need={gate} /></div> : /^\/admin\/(editeur|modeles\/apercu)\/?$/.test(path) ? children : <div key={path} className={styles.page}>{children}</div>}</main>
    </div>
  );
}

/** The title of a page, its one-line summary and its main action. */
export function PageHead({ title, sub, action }: { title: ReactNode; sub?: string; action?: ReactNode }) {
  return (
    <header className={styles.head}>
      <div><h1>{title}</h1>{sub ? <p>{sub}</p> : null}</div>
      {action ? <div className={styles.headAction}>{action}</div> : null}
    </header>
  );
}

/** What a page shows when there is nothing yet (its own file: the help panel uses it too). */
export { Empty } from './Empty';
