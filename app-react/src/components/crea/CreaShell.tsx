'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, Logo, type IconName } from '@/components/ui/Icon';
import { useCrea } from './CreaContext';
import styles from './crea.module.css';

/* Jehre Créa's frame: its own menu (Devis, Clients, Mise en page, Mes infos), a floating card on the left on a
   computer and a bar at the bottom on a phone. Nothing of the stores' dashboard: the two spaces stay apart. */
const NAV: { href: string; label: string; icon: IconName }[] = [
  { href: '/crea/', label: 'Devis', icon: 'receipt' },
  { href: '/crea/clients/', label: 'Clients', icon: 'users' },
  { href: '/crea/mise-en-page/', label: 'Mise en page', icon: 'brush' },
  { href: '/crea/infos/', label: 'Mes infos', icon: 'user' },
];

export function CreaShell({ children }: { children: ReactNode }) {
  const path = usePathname() ?? '/crea/';
  const { firstName, profile, hasStore, logout } = useCrea();
  const [menu, setMenu] = useState(false);
  const me = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const out = (e: MouseEvent) => { if (me.current && !me.current.contains(e.target as Node)) setMenu(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
    document.addEventListener('mousedown', out); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc); };
  }, [menu]);
  const isOn = (href: string) => href === '/crea/' ? /^\/crea\/(devis\/)?$/.test(path) || path === '/crea' || path === '/' : path.startsWith(href.slice(0, -1));
  // the editor takes the whole screen on a computer: the menu stays, the page has no margins
  const full = /^\/crea\/mise-en-page\/?$/.test(path);
  const name = profile?.name || firstName || 'Mon compte';

  return (
    <div className={styles.shell}>
      <aside className={styles.side}>
        <Link className={styles.logo} href="/crea/" aria-label="Jehre Créa, mes devis">
          <Logo height={34} rainbow />
          <span className={styles.brand}>Créa</span>
        </Link>
        <nav className={styles.nav} aria-label="Jehre Créa">
          {NAV.map((n) => {
            const on = isOn(n.href);
            return <Link key={n.href} href={n.href} className={[styles.item, on ? styles.on : ''].join(' ')} aria-current={on ? 'page' : undefined}><Icon name={n.icon} size={18} /><span>{n.label}</span></Link>;
          })}
        </nav>
        <div className={styles.me} ref={me}>
          <button type="button" className={styles.meBtn} aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu((v) => !v)}>
            <span className={styles.avatar} aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {profile?.logo ? <img src={profile.logo} alt="" /> : name.slice(0, 1).toUpperCase()}
            </span>
            <span className={styles.meName}>{name}</span>
            <Icon name="down" size={14} />
          </button>
          {menu ? (
            <div className={styles.menu} role="menu">
              {hasStore ? <a role="menuitem" href="/admin/"><Icon name="store" size={18} />Aller sur Jehre</a> : null}
              <button role="menuitem" type="button" onClick={() => void logout()}><Icon name="logout" size={18} />Se déconnecter</button>
            </div>
          ) : null}
        </div>
      </aside>
      <main className={[styles.main, full ? styles.mainFull : ''].join(' ')}>
        <div key={path} className={styles.page}>{children}</div>
      </main>
    </div>
  );
}

/** The title of a page, its one-line summary and its main action. */
export function CreaHead({ title, sub, action }: { title: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    <header className={styles.head}>
      <div><h1>{title}</h1>{sub ? <p>{sub}</p> : null}</div>
      {action ? <div className={styles.headAction}>{action}</div> : null}
    </header>
  );
}

/** What a page shows when there is nothing yet. */
export function CreaEmpty({ icon, title, children, action }: { icon: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className={styles.empty}>
      <span className={styles.emptyIcon}><Icon name={icon} size={22} /></span>
      <h2>{title}</h2>
      {children ? <p>{children}</p> : null}
      {action}
    </div>
  );
}

/** A status, as a small pill. */
export function Pill({ tone, children }: { tone: string; children: ReactNode }) {
  return <span className={styles.pill} data-tone={tone}>{children}</span>;
}
