import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { NB, fr, logoHeight, plural, type Model } from '@/lib/storefront';
import { CLOUD_PATH, Ico, PayChips } from './parts';

/* What surrounds the cart and the checkout, as the current site's render.js draws it: the announcement bars placed
   first, the header (logo, menu, bag), the phone menu, the checkout's own header, the steps and the footer. */

export type Go = (page: 'home' | 'product' | 'page' | 'cart' | 'checkout', id?: string | null) => string;

const prettyPhone = (n: string): string => { const m = /^\+225(\d{10})$/.exec(n); return m ? '+225' + NB + m[1]!.replace(/(\d{2})(?=\d)/g, '$1' + NB) : n; };
const PageTitle = ({ title }: { title: string }) => (title ? <>{fr(title)}</> : <span className="jst-muted-inline">Page sans titre</span>);

export function Announcements({ m }: { m: Model }) {
  return <>{m.announcements.map((a) => {
    const text = fr(a.text.replace(/\s*\n\s*/g, ' ').trim());
    return (
      <section key={a.id} className="jst-sec jst-sec--announcement jst-on-accent" data-section-id={a.id} data-section-type="announcement">
        <div className="jst-ann"><div className="jst-wrap jst-ann-in">
          <span className="jst-ann-item">{text || <span className="jst-muted-inline">Écrivez ici votre annonce</span>}</span>
          {m.tpl === 'treichville' && text && [0, 1, 2].map((i) => <Fragment key={i}><span className="jst-ann-sep" aria-hidden="true">✦</span><span className="jst-ann-item jst-ann-rep" aria-hidden="true">{text}</span></Fragment>)}
        </div></div>
      </section>
    );
  })}</>;
}

const LOGO_MAX_W: Record<string, { phone: number; desktop: number }> = { header: { phone: 200, desktop: 360 }, headerName: { phone: 120, desktop: 220 }, checkout: { phone: 150, desktop: 260 }, footer: { phone: 220, desktop: 260 } };
const LOGO_MAX_H: Record<string, { phone: number; desktop: number }> = { checkout: { phone: 36, desktop: 48 }, footer: { phone: 48, desktop: 56 } };
function LogoImg({ m, where, withName }: { m: Model; where: 'header' | 'checkout' | 'footer'; withName: boolean }) {
  const b = m.brand!;
  const dev = m.device;
  const maxW = LOGO_MAX_W[withName && where === 'header' ? 'headerName' : where]![dev];
  const capH = LOGO_MAX_H[where]?.[dev] ?? 0;
  const h = Math.min(capH || 999, logoHeight(b.size, dev));
  return <img className="jst-logo-img" src={b.logo} alt={withName ? '' : m.name} style={{ height: h, maxWidth: maxW }} decoding="async" />;
}
function LogoInner({ m, where }: { m: Model; where: 'header' | 'checkout' }) {
  const b = m.brand;
  if (!b || !b.logo) return <>{m.name}</>;
  return <><LogoImg m={m} where={where} withName={b.showName} />{b.showName && <span className="jst-logo-name">{m.name}</span>}</>;
}
const logoCls = (m: Model): string => (m.brand && m.brand.logo ? ' has-img' + (m.brand.showName ? ' has-name' : '') : m.rawName ? '' : ' is-placeholder');
const DEFAULT_POS: Record<string, string> = { plateau: 'center', cocody: 'left', treichville: 'left' };
const posCls = (m: Model): string => (m.brand && m.brand.positionSet && m.brand.position !== DEFAULT_POS[m.tpl] ? ' jst-header--logo-' + m.brand.position : '');

const NAV_LABELS: Record<string, string> = { products: 'Boutique', categories: 'Catégories', reviews: 'Avis', about: 'À propos', delivery: 'Livraison', whatsapp: 'Contact' };

interface HeaderProps { m: Model; go: Go; count: number; page: 'cart'; menu: boolean; setMenu: (open: boolean) => void; sectionTypes: string[]; onWa: () => void }
/** The store's header on the cart: the menu (phone), the logo, the links (computer), search and the bag. */
export function Header({ m, go, count, menu, setMenu, sectionTypes, onWa }: HeaderProps) {
  const phone = m.device === 'phone';
  const open = phone && menu;
  const menuId = 'jst1-menu';
  const bagLabel = count ? 'Panier, ' + plural(count, 'article', 'articles') : 'Panier';
  // Computer: when the links do not fit beside the logo, section links give way first (from the last one), then the
  // links get tighter, then the first section link goes too: her pages stay (render.js fitNav)
  const [fit, setFit] = useState({ drop: 0, tight: false, step: 0, key: '' });
  const navRef = useRef<HTMLElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  // the web fonts change the widths: checked again once they are in (links only ever give way, as before)
  const [, setFonts] = useState(0);
  const fitKey = m.name + '|' + m.pages.map((p) => p.title + (p.inMenu ? 1 : 0)).join(',') + '|' + sectionTypes.join(',');
  useEffect(() => {
    if (phone || !document.fonts) return;
    const again = () => setFonts((n) => n + 1);
    void document.fonts.ready.then(again);
    document.fonts.addEventListener('loadingdone', again);
    return () => document.fonts.removeEventListener('loadingdone', again);
  }, [phone]);
  useLayoutEffect(() => {
    if (fit.key !== fitKey) { setFit({ drop: 0, tight: false, step: 0, key: fitKey }); return; }
    const nav = navRef.current, head = headRef.current;
    if (!nav || !nav.offsetWidth || !nav.querySelector('.jst-nav-link--page') || fit.step >= 8) return;
    const links = Array.from(nav.children) as HTMLElement[];
    const top = links.length ? links[0]!.offsetTop : 0;
    const nr = nav.getBoundingClientRect();
    const crowded = !!head && head.scrollWidth > head.clientWidth + 1;
    const out = crowded || links.some((l) => {
      if (!l.classList.contains('jst-nav-link--page')) return false;
      const r = l.getBoundingClientRect();
      return l.offsetTop !== top || r.right > nr.right + 1 || r.left < nr.left - 1;
    });
    if (!out) return;
    const secs = links.filter((l) => !l.classList.contains('jst-nav-link--page')).length;
    if (secs > 1) setFit({ ...fit, drop: fit.drop + 1, step: fit.step + 1 });
    else if (!fit.tight) setFit({ ...fit, tight: true, step: fit.step + 1 });
    else if (secs === 1) setFit({ ...fit, drop: fit.drop + 1, step: fit.step + 1 });
  });
  let nav: ReactNode = null;
  if (!phone) {
    // the section links (to the home page), then her pages put in the menu, 5 links at most
    const pages = m.pages.filter((p) => p.inMenu);
    const taken: Record<string, boolean> = {};
    pages.forEach((p) => { if (p.slug) taken[p.slug] = true; });
    const secs: string[] = [];
    const seen: Record<string, boolean> = {};
    const slug = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    sectionTypes.forEach((t) => { const label = NAV_LABELS[t]; if (label && !seen[label] && !taken[slug(label)] && secs.length < 4) { seen[label] = true; secs.push(label); } });
    if (!secs.length) secs.push('Boutique');
    const shown = pages.slice(0, 4);
    const kept = fit.key === fitKey ? secs.slice(0, 5 - shown.length).slice(0, Math.max(0, secs.slice(0, 5 - shown.length).length - fit.drop)) : secs.slice(0, 5 - shown.length);
    const tight = fit.key === fitKey && fit.tight;
    nav = (
      <nav ref={navRef} className={'jst-nav' + (tight ? ' is-tight' : '')} aria-label="Menu de la boutique" data-count={kept.length + shown.length}>
        {kept.map((label) => <a key={label} className="jst-nav-link" href={go('home')}>{label}</a>)}
        {shown.map((p) => <a key={p.id} className="jst-nav-link jst-nav-link--page" href={go('page', p.id)}><span className="jst-nav-txt"><PageTitle title={p.title} /></span></a>)}
      </nav>
    );
  }
  return (
    <header className={'jst-header' + posCls(m) + (open ? ' is-menu-open' : '')}>
      <div ref={headRef} className={'jst-wrap jst-header-in' + (!phone && fit.key === fitKey && fit.tight ? ' is-tight' : '')}>
        {phone
          ? <button type="button" className={'jst-icon-btn jst-menu' + (open ? ' is-open' : '')} aria-label={open ? 'Fermer le menu' : 'Menu'} aria-expanded={open} aria-controls={menuId} onClick={() => setMenu(!open)}><Ico name={open ? 'close' : 'menu'} /></button>
          : <button type="button" className="jst-icon-btn jst-menu" aria-label="Menu" tabIndex={-1}><Ico name="menu" /></button>}
        <a className={'jst-logo' + logoCls(m)} href={go('home')} data-jst-action="go" data-page="home"><LogoInner m={m} where="header" /></a>
        {nav}
        <div className="jst-header-actions">
          <button type="button" className="jst-icon-btn jst-search" aria-label="Rechercher" tabIndex={-1}><Ico name="search" /></button>
          <button type="button" className="jst-icon-btn jst-bag is-current" aria-label={bagLabel} onClick={() => { setMenu(false); window.scrollTo(0, 0); }}><Ico name="bag" />{count ? <span className="jst-bag-n" aria-hidden="true">{count > 99 ? '99+' : count}</span> : null}</button>
        </div>
      </div>
      {open && <Drawer m={m} go={go} count={count} menuId={menuId} close={() => setMenu(false)} onWa={onWa} />}
    </header>
  );
}

/** Phone: the menu under the header: home, her pages in the menu, the cart, the WhatsApp number. */
function Drawer({ m, go, count, menuId, close, onWa }: { m: Model; go: Go; count: number; menuId: string; close: () => void; onWa: () => void }) {
  const link = (key: string, label: ReactNode, href: string, cur: boolean, extra?: ReactNode, onClick?: () => void) => (
    <li key={key}><a className={'jst-drawer-link' + (cur ? ' is-current' : '')} aria-current={cur ? 'page' : undefined} href={href} onClick={onClick}>
      <span className="jst-drawer-label">{label}</span>{extra}<Ico name="chevron" cls="jst-drawer-chev" /></a></li>
  );
  return (
    <>
      <div className="jst-drawer" id={menuId}>
        <nav className="jst-wrap jst-drawer-in" aria-label="Menu de la boutique">
          <ul className="jst-drawer-list">
            {link('home', 'Accueil', go('home'), false)}
            {m.pages.filter((p) => p.inMenu).map((p) => link(p.id, <PageTitle title={p.title} />, go('page', p.id), false))}
            {link('cart', 'Panier', go('cart'), true, count ? <span className="jst-drawer-n" aria-label={plural(count, 'article', 'articles')}>{count > 99 ? '99+' : count}</span> : null, close)}
          </ul>
          {m.whatsapp && <a className="jst-drawer-wa" onClick={onWa}><Ico name="chat" /><span>Une question{NB}? <b>{prettyPhone(m.whatsapp)}</b></span></a>}
        </nav>
      </div>
      <button type="button" className="jst-drawer-scrim" aria-label="Fermer le menu" tabIndex={-1} onClick={close} />
    </>
  );
}

/** The checkout's header: back to the cart, the logo, « Paiement sécurisé ». */
export function CheckoutHeader({ m, go }: { m: Model; go: Go }) {
  return (
    <header className="jst-header jst-header--co">
      <div className="jst-wrap jst-co-head">
        <a className="jst-co-back" href={go('cart')} aria-label="Retour au panier"><Ico name="back" /><span>Panier</span></a>
        <a className={'jst-logo' + logoCls(m)} href={go('home')} data-jst-action="go" data-page="home"><LogoInner m={m} where="checkout" /></a>
        <span className="jst-secure"><Ico name="lock" /><span>Paiement sécurisé</span></span>
      </div>
    </header>
  );
}

/** Panier › Livraison et paiement › Confirmation */
export function Steps({ active, go }: { active: 2; go: Go }) {
  const labels = ['Panier', 'Livraison et paiement', 'Confirmation'];
  return (
    <nav className="jst-steps-nav" aria-label="Étapes de la commande">
      <ol className="jst-steps">{labels.map((label, i) => {
        const n = i + 1;
        const done = n < active;
        const inner = <><span className="jst-stp-dot" aria-hidden="true">{done ? <Ico name="check" /> : n}</span><span className="jst-stp-label">{label}</span></>;
        return (
          <li key={label} className={'jst-stp' + (done ? ' is-done' : '') + (n === active ? ' is-on' : '')} aria-current={n === active ? 'step' : undefined}>
            {n === 1 ? <a className="jst-stp-link" href={go('cart')}>{inner}</a> : inner}
          </li>
        );
      })}</ol>
    </nav>
  );
}

export function Footer({ m, go }: { m: Model; go: Go }) {
  const fpages = m.pages.filter((p) => p.inFooter);
  const contact: ReactNode[] = [];
  if (m.city) contact.push(<p key="city" className="jst-footer-line"><Ico name="pin" /><span>{m.city}</span></p>);
  if (m.whatsapp) contact.push(<a key="wa" className="jst-footer-line jst-footer-wa" href={'https://wa.me/' + m.whatsapp.slice(1)} target="_blank" rel="noopener noreferrer"><Ico name="chat" /><span>{'WhatsApp · ' + prettyPhone(m.whatsapp)}</span></a>);
  if (m.social.length) contact.push(<p key="soc" className="jst-footer-social">{m.social.map((n) => <a key={n.kind} className="jst-social" href={n.url} target="_blank" rel="noopener noreferrer" aria-label={n.label}><Ico name={n.kind} /></a>)}</p>);
  if (!contact.length) contact.push(<p key="none" className="jst-footer-muted">Ajoutez votre ville et votre numéro WhatsApp.</p>);
  const b = m.brand;
  return (
    <footer className="jst-footer">
      <div className="jst-wrap">
        <div className="jst-footer-top" data-cols={fpages.length ? 4 : 3}>
          <div className="jst-footer-brand">
            {b && b.logo
              ? <><p className="jst-footer-logo"><LogoImg m={m} where="footer" withName={b.showName} /></p>{b.showName && <p className="jst-h jst-footer-name">{m.name}</p>}</>
              : <p className="jst-h jst-footer-name">{m.name}</p>}
            {m.tagline && <p className="jst-footer-tag">{fr(m.tagline.replace(/\s*\n\s*/g, ' ').trim())}</p>}
          </div>
          {fpages.length > 0 && (
            <div className="jst-footer-col jst-footer-pages"><h3 className="jst-footer-h">Informations</h3>
              <ul className="jst-footer-links">{fpages.map((p) => <li key={p.id}><a className="jst-footer-link" href={go('page', p.id)}><PageTitle title={p.title} /></a></li>)}</ul>
            </div>
          )}
          <div className="jst-footer-col"><h3 className="jst-footer-h">Moyens de paiement</h3><PayChips m={m} /></div>
          <div className="jst-footer-col"><h3 className="jst-footer-h">Nous trouver</h3>{contact}</div>
        </div>
        <div className="jst-footer-bottom"><span>{'©' + NB + m.name}</span>
          <span className="jst-powered"><span className="jst-powered-by">Propulsé par</span><svg className="jst-powered-mark" viewBox="0 0 600 446" fill="currentColor" aria-hidden="true" focusable="false"><path fillRule="evenodd" d={CLOUD_PATH} /></svg><b>Jehre</b></span>
        </div>
      </div>
    </footer>
  );
}
