'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ButtonLink } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Icon, Logo, type IconName } from '@/components/ui/Icon';
import { Ambassador, type AmbassadorView } from '@/components/parrain/Ambassador';
import { completeLogin, readAccount, signOut, type Account } from '@/lib/account';
import { currentUser, emailVerified, hasPassword } from '@/lib/auth';
import { claimReferral } from '@/lib/referral';
import styles from './parrain.module.css';

/* /parrain/ : l'espace d'une ambassadrice, à part comme Atlas. Pas de boutique, pas de produits : son argent, son lien,
   ses amies. Sans compte : « Devenir ambassadrice » (l'inscription la ramène ici, sans lui demander de boutique). */
const BACK = '/parrain/';
const TABS: [Exclude<AmbassadorView, 'all'>, string, IconName][] = [['home', 'Menu', 'home'], ['amies', 'Filleules', 'users'], ['gains', 'Argent', 'wallet']];
const HASH: Record<string, Exclude<AmbassadorView, 'all'>> = { '': 'home', '#gains': 'gains', '#amies': 'amies' };

/** The time now, refreshed every 30 seconds (the greeting and the clock under it). */
function useNow(): Date {
  const [d, setD] = useState(() => new Date());
  useEffect(() => { const t = window.setInterval(() => setD(new Date()), 30000); return () => window.clearInterval(t); }, []);
  return d;
}

export default function ParrainPage() {
  const [state, setState] = useState<'loading' | 'out' | 'in'>('loading');
  const [account, setAccount] = useState<Account | null>(null);
  useEffect(() => {
    let on = true;
    void currentUser().then(async (user) => {
      if (!on) return;
      if (!user) { setState('out'); return; }
      // every account: an e-mail confirmed and a password, done on the account page, which brings her back here
      if (!emailVerified(user) || !hasPassword(user)) { window.location.replace(`/compte/?retour=${encodeURIComponent(BACK)}#connexion`); return; }
      const acc = readAccount() ?? await completeLogin(user).catch(() => null);
      void claimReferral();
      if (!on) return;
      setAccount(acc); setState('in');
    });
    return () => { on = false; };
  }, []);

  if (state === 'loading') return <CloudLoader full label="Ouverture de ton espace…" />;
  if (state === 'out') return (
    <main className={styles.gate}>
      <section className={styles.gateCard}>
        <Logo height={40} rainbow />
        <h1>Espace ambassadrice</h1>
        <p>Invite tes amies sur Jehre et gagne <b>10 %</b> en argent sur chaque modèle, <b>15 %</b> sur un site sur mesure.</p>
        <div className={styles.gateActs}>
          <ButtonLink variant="rainbow" block href={`/compte/?retour=${encodeURIComponent(BACK)}`} iconEnd="arrow">Devenir ambassadrice</ButtonLink>
          <ButtonLink variant="secondary" block href={`/compte/?retour=${encodeURIComponent(BACK)}#connexion`} icon="user">Se connecter</ButtonLink>
        </div>
      </section>
    </main>
  );
  return <Space account={account} />;
}

function Space({ account }: { account: Account | null }) {
  const [view, setView] = useState<Exclude<AmbassadorView, 'all'>>('home');
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const read = () => setView(HASH[window.location.hash] ?? 'home');
    read(); window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  const go = useCallback((v: Exclude<AmbassadorView, 'all'>) => {
    setView(v);
    history.replaceState(null, '', v === 'home' ? BACK : `${BACK}#${v}`);
    window.scrollTo({ top: 0 });
  }, []);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent | KeyboardEvent) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menuRef.current?.contains(e.target as Node)) setMenu(false); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [menu]);
  const name = account?.firstName || '';
  const now = useNow();
  const h = now.getHours();
  const hello = `${h >= 18 || h < 5 ? 'Bonsoir' : h >= 12 ? 'Bon après-midi' : 'Bonjour'}${name ? `, ${name}` : ''}`;
  const title = view === 'gains' ? 'Mon argent' : view === 'amies' ? 'Toutes mes filleules' : hello;
  const day = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const when = day.charAt(0).toUpperCase() + day.slice(1) + ' · ' + now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  // the bump under the tab she is on glides to the next one
  const navRef = useRef<HTMLElement>(null);
  const [bump, setBump] = useState({ x: 0, on: false });
  useLayoutEffect(() => {
    const place = () => {
      const nav = navRef.current, el = nav?.querySelector<HTMLElement>(`[data-tab="${view}"]`);
      if (!nav || !el) return;
      setBump({ x: el.offsetLeft + el.offsetWidth / 2, on: true });
    };
    place(); window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [view]);
  async function logout() { await signOut(); window.location.replace(BACK); }

  return (
    <div className={styles.shell}>
      <header className={styles.top}>
        <a href={BACK} className={styles.brand} aria-label="Jehre, mon espace ambassadrice"><Logo height={30} /></a>
        <nav className={styles.tabs} aria-label="Mon espace" ref={navRef}>
          <span className={styles.bump} style={{ transform: `translateX(${bump.x}px)`, opacity: bump.on ? 1 : 0 }} aria-hidden="true" />
          {TABS.map(([id, label, icon]) => (
            <button key={id} type="button" data-tab={id} className={styles.tab} aria-current={view === id ? 'page' : undefined} aria-label={label} onClick={() => go(id)}>
              <Icon name={icon} size={20} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className={styles.me} ref={menuRef}>
          <button type="button" className={styles.meBtn} aria-label="Mon compte" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
            <span className={styles.avatar} aria-hidden="true">{(name || 'J').slice(0, 1).toUpperCase()}</span>
            <span className={styles.who}><b>{name || 'Mon compte'}</b><small>Ambassadrice</small></span>
            <Icon name="down" size={16} />
          </button>
          {menu ? (
            <div className={styles.menu} role="menu" aria-label="Mon compte">
              {account?.storeName ? <a role="menuitem" href="/admin/"><Icon name="dashboard" size={18} />Ma boutique</a> : null}
              <button type="button" role="menuitem" onClick={() => void logout()}><Icon name="logout" size={18} />Se déconnecter</button>
            </div>
          ) : null}
        </div>
      </header>
      <main className={styles.panel}>
        <div className={styles.head}>
          <h1>{title}</h1>
          <p>{view === 'home' ? <><span className={styles.when}>{when}</span> · 10 % pour toi en argent, 10 % de réduction pour ton amie.</> : view === 'gains' ? 'Ce que tu as gagné, ce qui arrive, tes retraits.' : 'Toutes les filleules inscrites avec ton lien.'}</p>
        </div>
        <div key={view} className={styles.view}><Ambassador view={view} /></div>
      </main>
    </div>
  );
}
