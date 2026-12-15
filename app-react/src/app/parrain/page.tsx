'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ButtonLink } from '@/components/ui/Button';
import { Icon, Logo, type IconName } from '@/components/ui/Icon';
import { Ambassador, SacLoader, type AmbassadorView } from '@/components/parrain/Ambassador';
import { completeLogin, readAccount, signOut, type Account } from '@/lib/account';
import { currentUser, emailVerified, hasPassword } from '@/lib/auth';
import { claimReferral, myAmbassador, type AmbassadorProfile } from '@/lib/referral';
import { AccountView, Avatar, ProfileView, WelcomeSheet } from '@/components/parrain/Profile';
import { QuizSheet } from '@/components/parrain/Quiz';
import { Guide } from '@/components/parrain/Guide';
import { quizDone } from '@/lib/ambassadorQuiz';
import styles from './parrain.module.css';
import { Landing } from './Landing';

/* /parrain/ : l'espace d'un ambassadeur, à part comme Atlas. Pas de boutique, pas de produits : son argent, son lien,
   ses amies. Sans compte : « Rejoindre le parrainage » (l'inscription la ramène ici, sans lui demander de boutique). */
const BACK = '/parrain/';
type View = Exclude<AmbassadorView, 'all'> | 'guide' | 'compte' | 'parametres';
const TABS: [Exclude<View, 'compte' | 'parametres'>, string, IconName][] = [['home', 'Menu', 'home'], ['amies', 'Filleuls', 'users'], ['gains', 'Argent', 'wallet'], ['guide', 'Guide', 'book']];
const HASH: Record<string, View> = { '': 'home', '#gains': 'gains', '#amies': 'amies', '#guide': 'guide', '#compte': 'compte', '#parametres': 'parametres' };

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

  if (state === 'loading') return <SacLoader full label="Ouverture de ton espace…" />;
  if (state === 'out') return <Landing />;
  return <Space account={account} />;
}

function Space({ account }: { account: Account | null }) {
  const [view, setView] = useState<View>('home');
  // his profile: the welcome the first time, « Mon compte » behind the round icon
  const [profile, setProfile] = useState<AmbassadorProfile | null>(null);
  const [welcome, setWelcome] = useState(false);
  // the space reloads its link only when he changes it (not when his profile first arrives)
  const [linkRev, setLinkRev] = useState(0);
  const saved = (p: AmbassadorProfile) => { if (profile && p.code !== profile.code) setLinkRev((n) => n + 1); setProfile(p); };
  // the quiz (step 2 of the welcome); welcomed before it existed: shown alone, once a visit, until he answers
  const [quiz, setQuiz] = useState<boolean | null>(null);
  const [askQuiz, setAskQuiz] = useState(false);
  useEffect(() => {
    const mine = myAmbassador();
    void mine.then((p) => { setProfile(p); if (p && !p.welcomed) setWelcome(true); });
    void Promise.all([mine, quizDone()]).then(([p, q]) => {
      setQuiz(q);
      if (p && p.welcomed && q === false) { try { if (!sessionStorage.getItem('jehre-quiz-vu')) setAskQuiz(true); } catch { setAskQuiz(true); } }
    });
  }, []);
  const closeQuiz = () => { setAskQuiz(false); try { sessionStorage.setItem('jehre-quiz-vu', '1'); } catch { /* shown again next time */ } };
  useEffect(() => {
    const read = () => setView(HASH[window.location.hash] ?? 'home');
    read(); window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  const go = useCallback((v: View) => {
    setView(v);
    history.replaceState(null, '', v === 'home' ? BACK : `${BACK}#${v}`);
    window.scrollTo({ top: 0 });
  }, []);
  const name = profile?.name || account?.firstName || '';
  const now = useNow();
  const h = now.getHours();
  const hello = `${h >= 18 || h < 5 ? 'Bonsoir' : h >= 12 ? 'Bon après-midi' : 'Bonjour'}${name ? `, ${name}` : ''}`;
  const title = view === 'gains' ? 'Mon argent' : view === 'amies' ? 'Tous mes filleuls' : view === 'guide' ? 'Le guide' : view === 'compte' ? 'Mon profil' : view === 'parametres' ? 'Paramètres' : hello;
  const day = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const when = day.charAt(0).toUpperCase() + day.slice(1) + ' · ' + now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  // the bump under the tab she is on glides to the next one
  const navRef = useRef<HTMLElement>(null);
  const [bump, setBump] = useState({ x: 0, w: 56, on: false });
  useLayoutEffect(() => {
    const place = () => {
      const nav = navRef.current, el = nav?.querySelector<HTMLElement>(`[data-tab="${view}"]`);
      if (!nav || !el) { setBump((b) => ({ ...b, on: false })); return; }
      setBump({ x: el.offsetLeft, w: el.offsetWidth, on: true });
    };
    place(); window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [view]);
  async function logout() { await signOut(); window.location.replace(BACK); }
  // right after signing up, the welcome (and its quiz) is a page of its own, in place of the space
  const onboarding = welcome && profile ? 'welcome' : askQuiz ? 'quiz' : null;

  return (
    <div className={styles.shell}>
      <header className={styles.top}>
        <a href={BACK} className={styles.brand} aria-label="Jehre, mon espace parrainage"><Logo height={30} /></a>
        <nav className={styles.tabs} aria-label="Mon espace" ref={navRef} style={onboarding === 'welcome' ? { visibility: 'hidden' } : undefined}>
          <span className={styles.bump} style={{ transform: `translateX(${bump.x}px)`, width: bump.w, opacity: bump.on ? 1 : 0 }} aria-hidden="true" />
          {TABS.map(([id, label, icon]) => (
            <button key={id} type="button" data-tab={id} className={styles.tab} aria-current={view === id ? 'page' : undefined} aria-label={label} onClick={() => { if (askQuiz) closeQuiz(); go(id); }}>
              <Icon name={icon} size={20} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className={styles.me}>
          <button type="button" className={styles.meBtn} aria-label="Mon compte" aria-current={view === 'compte' || view === 'parametres' ? 'page' : undefined} onClick={() => { if (askQuiz) closeQuiz(); go('compte'); }}>
            <Avatar className={styles.avatar} photo={profile?.photo ?? ''} />
            <span className={styles.who}><b>{name || 'Mon compte'}</b><small>Parrainage</small></span>
          </button>
        </div>
      </header>
      <main className={styles.panel}>
        {onboarding === 'welcome' && profile ? <WelcomeSheet page profile={profile} quizDone={quiz === true} onClose={() => setWelcome(false)} onSaved={(p) => { saved(p); setWelcome(false); window.scrollTo({ top: 0 }); }} />
        : onboarding === 'quiz' ? <QuizSheet page onClose={closeQuiz} onDone={() => { setQuiz(true); setAskQuiz(false); }} />
        : <>
        <div className={styles.head}>
          <h1>{title}</h1>
          <p>{view === 'home' ? <><span className={styles.when}>{when}</span> · jusqu’à 25 % pour toi en argent, 10 % de réduction pour ton filleul.</> : view === 'gains' ? 'Ce que tu as gagné, ce qui arrive, tes retraits.' : view === 'guide' ? 'Tout pour présenter Jehre et répondre aux commerçants.' : view === 'compte' ? 'Ton palier et ton historique.' : view === 'parametres' ? 'Ta photo, ton nom, où recevoir ton argent et ton lien.' : 'Tous ceux qui se sont inscrits avec ton lien.'}</p>
        </div>
        <div key={view} className={styles.view}>
          {view === 'compte'
            ? (profile ? <ProfileView profile={profile} onSettings={() => go('parametres')} /> : <SacLoader />)
            : view === 'parametres'
            ? (profile ? <AccountView profile={profile} storeName={account?.storeName} onSaved={saved} onLogout={() => void logout()} onBack={() => go('compte')} /> : <SacLoader />)
            : view === 'guide' ? <Guide code={profile?.code ?? ''} />
            : <Ambassador key={linkRev} view={view} />}
        </div>
        </>}
      </main>
    </div>
  );
}
