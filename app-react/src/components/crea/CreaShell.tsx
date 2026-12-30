'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, Logo, type IconName } from '@/components/ui/Icon';
import { useCrea } from './CreaContext';
import styles from './crea.module.css';

/* Jehre Créa's frame, built like the ambassadors' space (/parrain/): a bar on top (Jehre Créa, the tabs, her name)
   and a light board under it, rounded, with a soft bump that rises under the tab she is on and glides to the next.
   Its own colours: white and very light grey, never the ambassadors' black. Nothing of the stores' dashboard. */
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
  useEffect(() => setMenu(false), [path]);
  const isOn = (href: string) => href === '/crea/' ? /^\/crea\/(devis\/)?$/.test(path) || path === '/crea' || path === '/' : path.startsWith(href.slice(0, -1));
  const on = NAV.find((n) => isOn(n.href))?.href ?? '';
  // the editor takes the whole board: the bar stays, the page has no margins
  const full = /^\/crea\/mise-en-page\/?$/.test(path);
  const name = profile?.name || firstName || 'Mon compte';
  // the bump under the tab she is on glides to the next one
  const navRef = useRef<HTMLElement>(null);
  const [bump, setBump] = useState({ x: 0, w: 56, on: false });
  useLayoutEffect(() => {
    const place = () => {
      const nav = navRef.current, el = nav?.querySelector<HTMLElement>(`[data-tab="${on}"]`);
      if (!nav || !el) { setBump((b) => ({ ...b, on: false })); return; }
      setBump({ x: el.offsetLeft, w: el.offsetWidth, on: true });
    };
    place(); window.addEventListener('resize', place);
    void document.fonts?.ready.then(place);
    return () => window.removeEventListener('resize', place);
  }, [on]);

  return (
    <div className={styles.shell}>
      <header className={styles.top}>
        <Link className={styles.brand} href="/crea/" aria-label="Jehre Créa, mes devis">
          <Logo height={30} rainbow />
          <span>Créa</span>
        </Link>
        <nav className={styles.tabs} aria-label="Jehre Créa" ref={navRef}>
          <span className={styles.bump} style={{ transform: `translateX(${bump.x}px)`, width: bump.w, opacity: bump.on ? 1 : 0 }} aria-hidden="true" />
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} data-tab={n.href} className={styles.tab} aria-current={on === n.href ? 'page' : undefined} aria-label={n.label}>
              <Icon name={n.icon} size={20} /><span>{n.label}</span>
            </Link>
          ))}
        </nav>
        <div className={styles.me} ref={me}>
          <button type="button" className={styles.meBtn} aria-label="Mon compte" aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu((v) => !v)}>
            <span className={styles.avatar} aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {profile?.logo ? <img src={profile.logo} alt="" /> : name.slice(0, 1).toUpperCase()}
            </span>
            <span className={styles.who}><b>{name}</b><small>Créa</small></span>
          </button>
          {menu ? (
            <div className={styles.menu} role="menu">
              <Link role="menuitem" href="/crea/infos/"><Icon name="user" size={18} />Mes infos</Link>
              {hasStore ? <a role="menuitem" href="/admin/"><Icon name="store" size={18} />Aller sur Jehre</a> : null}
              <button role="menuitem" type="button" onClick={() => void logout()}><Icon name="logout" size={18} />Se déconnecter</button>
            </div>
          ) : null}
        </div>
      </header>
      <main className={[styles.panel, full ? styles.panelFull : ''].join(' ')}>
        <div key={path} className={styles.view}>{children}</div>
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

/** « Bonjour, Awa » and the day and time under it (the home of her space, like the ambassadors'), refreshed every
 *  30 seconds. */
export function useHello(name: string): { hello: string; when: string } {
  const [d, setD] = useState<Date | null>(null);
  useEffect(() => { setD(new Date()); const t = window.setInterval(() => setD(new Date()), 30000); return () => window.clearInterval(t); }, []);
  if (!d) return { hello: name ? `Bonjour, ${name}` : 'Bonjour', when: '' };
  const h = d.getHours();
  const day = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  return {
    hello: `${h >= 18 || h < 5 ? 'Bonsoir' : h >= 12 ? 'Bon après-midi' : 'Bonjour'}${name ? `, ${name}` : ''}`,
    when: day.charAt(0).toUpperCase() + day.slice(1) + ' · ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
  };
}

/** The day and time, in ink, at the start of a line under the greeting. */
export function When({ children }: { children: ReactNode }) { return <span className={styles.when}>{children}</span>; }

/** Something typed and not kept yet: leaving the page (another tab of her space, a link, closing it) asks first. */
export function useLeaveGuard(dirty: boolean): () => void {
  const off = useRef(false);
  useEffect(() => {
    if (!dirty) return;
    off.current = false;
    const warn = (e: BeforeUnloadEvent) => { if (!off.current) e.preventDefault(); };
    const click = (e: MouseEvent) => {
      if (off.current) return;
      const a = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey) return;
      if (a.href.startsWith('mailto:') || a.href.startsWith('https://wa.me')) return;
      if (!window.confirm('Vos changements ne sont pas enregistrés. Quitter quand même ?')) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', click, true);
    return () => { window.removeEventListener('beforeunload', warn); document.removeEventListener('click', click, true); };
  }, [dirty]);
  /** her changes are being kept and the page moves on: no question */
  return () => { off.current = true; };
}
