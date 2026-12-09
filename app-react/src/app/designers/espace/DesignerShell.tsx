'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, Logo, type IconName } from '@/components/ui/Icon';
import { useSwipeDown } from '@/components/ui/useSwipeDown';
import { signOut } from '@/lib/account';
import { usePill } from '@/lib/motion';
import { designerHref } from '@/lib/gallery';
import { useDesignerSpace } from './DesignerContext';
// the very frame of the sellers' dashboard (AdminShell): its card on the left, its rainbow mark, its bar at the bottom
import styles from '@/components/admin/AdminShell.module.css';
import own from './shell.module.css';

interface NavItem { href: string; label: string; icon: IconName; group?: string; /** behind « Plus » on a phone */ more?: boolean; /** a page outside the space (the kit, the test) */ ext?: boolean }
export const SPACE_NAV: NavItem[] = [
  { href: '/designers/espace/', label: 'Accueil', icon: 'home' },
  { href: '/designers/espace/templates/', label: 'Mes templates', icon: 'template' },
  { href: '/designers/espace/template/', label: 'Nouveau', icon: 'plus' },
  { href: '/designers/espace/gains/', label: 'Gains', icon: 'wallet', more: true },
  { href: '/designers/espace/abonnement/', label: 'Abonnement', icon: 'sparkle', more: true },
  { href: '/designers/kit/', label: 'Le kit', icon: 'layers', group: 'Ressources', more: true, ext: true },
  { href: '/designers/test/', label: 'Tester un template', icon: 'play', more: true, ext: true },
  { href: '/designers/espace/profil/', label: 'Mon profil', icon: 'user', group: 'Mon compte', more: true },
];
const PROFILE = '/designers/espace/profil/';

/** The designer's dashboard: the same frame as the sellers' one, with her pages only (no orders, products, clients…). */
export function DesignerShell({ children }: { children: ReactNode }) {
  const { designer, email } = useDesignerSpace();
  // her public page, once she has a handle
  const NAV = designer.handle ? [...SPACE_NAV, { href: designerHref(designer.handle), label: 'Ma page publique', icon: 'eye' as IconName, more: true, ext: true }] : SPACE_NAV;
  const path = usePathname();
  const here = path.endsWith('/') ? path : `${path}/`;
  const isOn = (href: string) => here === href;
  const [menu, setMenu] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const me = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const closeMenu = useCallback(() => {
    setLeaving((was) => { if (!was) window.setTimeout(() => { setMenu(false); setLeaving(false); }, 160); return true; });
  }, []);
  useEffect(() => { setMenu(false); setLeaving(false); }, [path]);
  useSwipeDown(sheet, closeMenu, menu);
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeMenu(); };
    const away = (e: MouseEvent) => { if (!me.current?.contains(e.target as Node)) closeMenu(); };
    window.addEventListener('keydown', onKey); document.addEventListener('mousedown', away);
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', away); };
  }, [menu, closeMenu]);
  const navRef = useRef<HTMLElement>(null);
  usePill(navRef, `.${styles.on}[aria-current="page"]`, path);
  const logout = async () => { await signOut(); window.location.assign('/designers/'); };
  const initial = (designer.public_name || email || 'J').slice(0, 1).toUpperCase();
  const label = (n: NavItem) => (n.href === '/designers/espace/template/' ? <><span className={own.long}>Nouveau template</span><span className={own.short}>Nouveau</span></> : <span>{n.label}</span>);

  return (
    <div className={`${styles.shell} ${own.shell}`}>
      <aside className={`${styles.side} ${own.side}`}>
        <Link className={styles.logo} href="/designers/espace/" aria-label="Jehre, accueil de mon espace designer"><Logo height={38} rainbow /></Link>
        <p className={own.tag}>Espace designer</p>
        <nav ref={navRef} className={styles.nav} aria-label="Espace designer">
          <span data-pill="" className={styles.navPill} aria-hidden="true" />
          {NAV.map((n) => {
            const on = isOn(n.href);
            const cls = [styles.item, on ? styles.on : '', n.more ? styles.more : ''].join(' ');
            return (
              <Fragment key={n.href}>
                {n.group ? <p className={styles.group}>{n.group}</p> : null}
                {n.ext ? <a href={n.href} className={cls}><Icon name={n.icon} size={18} />{label(n)}</a>
                  : <Link href={n.href} className={cls} aria-current={on ? 'page' : undefined}><Icon name={n.icon} size={18} />{label(n)}</Link>}
              </Fragment>
            );
          })}
        </nav>
        <div className={styles.me} ref={me}>
          <button type="button" className={styles.meBtn} aria-expanded={menu && !leaving} aria-haspopup="menu" onClick={() => (menu ? closeMenu() : setMenu(true))}>
            <span className={styles.avatar} aria-hidden="true">{initial}</span>
            <span className={styles.plus}><Icon name="menu" size={20} /><span>Plus</span></span>
            <span className={styles.meName}>{designer.public_name}</span>
            <span className={styles.chev}><Icon name="down" size={14} /></span>
          </button>
          {menu ? (<>
            <div className={styles.menuScrim} data-leaving={leaving || undefined} onClick={closeMenu} aria-hidden="true" />
            <div className={styles.menu} ref={sheet} role="menu" data-leaving={leaving || undefined} onClick={(e) => { if ((e.target as Element).closest('a, button')) closeMenu(); }}>
              <span className={styles.menuHandle} aria-hidden="true" />
              {NAV.filter((n) => n.more && n.href !== PROFILE).map((n) => (n.ext
                ? <a key={n.href} role="menuitem" href={n.href} className={styles.moreItem}><Icon name={n.icon} size={18} />{n.label}</a>
                : <Link key={n.href} role="menuitem" href={n.href} className={styles.moreItem}><Icon name={n.icon} size={18} />{n.label}</Link>))}
              <Link role="menuitem" href={PROFILE}><Icon name="user" size={18} />Mon profil</Link>
              <button role="menuitem" type="button" onClick={() => void logout()}><Icon name="logout" size={18} />Se déconnecter</button>
            </div>
          </>) : null}
        </div>
      </aside>

      {/* on a phone: the logo on top, her profile on the right */}
      <header className={styles.topbar}>
        <Link className={styles.topStore} href="/designers/espace/" aria-label="Jehre, accueil de mon espace designer"><Logo height={28} rainbow gradientId="jehre-rainbow-top" /><span className={own.topTag}>Designer</span></Link>
        <div className={styles.topActs}>
          <a className={styles.topBtn} href="/designers/kit/" aria-label="Le kit"><Icon name="layers" size={20} /></a>
          <Link className={styles.topMe} href={PROFILE} aria-label="Mon profil">{initial}</Link>
        </div>
      </header>

      <main className={styles.main}><div key={path} className={styles.page}>{children}</div></main>
    </div>
  );
}
