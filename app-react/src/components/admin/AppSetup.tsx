'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/Button';
import { Icon, type IconName } from '@/components/ui/Icon';
import { plate } from '@/components/ui/Plate';
import { Sheet } from '@/components/ui/Sheet';
import { Toast } from '@/components/ui/Toast';
import { canPromptInstall, device, isInstalled, onInstallChange, promptInstall, pushOff, pushOn, pushState, pushTest, type Device, type PushState } from '@/lib/device';
import { useLang } from '@/lib/lang';
import { isApp } from '@/lib/app';
import banner from './ReferralBanner.module.css';
import styles from './AppSetup.module.css';

const HIDE_KEY = 'jehre-appsetup-hidden';

/** « Installer »: the phone's own install window when it offers one (Android, Chrome, Edge), else the steps of her
 *  device (iPhone above all). Returns true when the steps are to be shown. */
export async function startInstall(): Promise<boolean> {
  if (canPromptInstall()) { await promptInstall(); return false; }
  return true;
}

/** Her install state, kept up to date. */
function useDevice() {
  const [installed, setInstalled] = useState(true);
  const [push, setPush] = useState<PushState>('loading');
  const refresh = useCallback(() => { setInstalled(isInstalled()); void pushState().then((s) => setPush(s.state)); }, []);
  useEffect(() => { refresh(); return onInstallChange(refresh); }, [refresh]);
  return { installed, push, refresh };
}

/* On the dashboard's home: one short card, like the referral one (white, grey text, no coloured edge).
   Not installed: « Installez Jehre ». Installed but no notifications: « Activez les notifications ». Hidden with the
   cross (kept on this device), or once both are done. */
export function AppBanner() {
  const { installed, push, refresh } = useDevice();
  const [hidden, setHidden] = useState(true);
  const [leaving, setLeaving] = useState(false);
  const [steps, setSteps] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  useEffect(() => { try { setHidden(window.localStorage.getItem(HIDE_KEY) === '1'); } catch { setHidden(false); } }, []);

  const notifs = installed && push === 'off';
  if (isApp() || hidden || push === 'loading' || (installed && !notifs)) return toast ? <Note text={toast} onDone={() => setToast('')} /> : null;
  const close = () => { setLeaving(true); try { window.localStorage.setItem(HIDE_KEY, '1'); } catch { /* shown again next time */ } setTimeout(() => setHidden(true), 180); };
  async function act() {
    if (!notifs) { if (await startInstall()) setSteps(true); else refresh(); return; }
    setBusy(true); const r = await pushOn(); setBusy(false); setToast(r.text); refresh();
  }

  return (
    <>
      <div className={banner.banner} role="status" aria-label="Jehre sur votre téléphone" data-leaving={leaving || undefined}>
        <Icon name={notifs ? 'bell' : 'phone'} size={20} className={banner.icon} />
        <p className={banner.text}>{notifs ? <><b>Activez les notifications</b> : une alerte à chaque commande.</> : <><b>Installez Jehre</b> sur votre téléphone.</>}</p>
        <button type="button" className={`${banner.see} ${styles.seeBtn}`} onClick={() => void act()} disabled={busy}>{notifs ? 'Activer' : 'Installer'}</button>
        <button type="button" className={banner.close} onClick={close} aria-label="Masquer"><Icon name="close" size={18} /></button>
      </div>
      {steps ? <InstallSteps onClose={() => setSteps(false)} /> : null}
      {toast ? <Note text={toast} onDone={() => setToast('')} /> : null}
    </>
  );
}

/* « Jehre sur votre téléphone » in Paramètres: install, and the notifications with « Envoyer un test » and « Couper ». */
export function AppSetup() {
  const { installed, push, refresh } = useDevice();
  const [steps, setSteps] = useState(false);
  const [busy, setBusy] = useState('');
  const [toast, setToast] = useState('');

  async function install() { if (await startInstall()) setSteps(true); else refresh(); }
  async function on() { setBusy('on'); const r = await pushOn(); setBusy(''); setToast(r.text); refresh(); }
  async function off() { setBusy('off'); setToast(await pushOff()); setBusy(''); refresh(); }
  async function test() { setBusy('test'); setToast(await pushTest()); setBusy(''); }

  if (isApp()) return null;      // already on her phone; its notifications are the app's own

  const pushText: Record<PushState, string> = {
    loading: 'Un instant…',
    on: 'Activées sur cet appareil.',
    off: 'Une alerte à chaque commande, même Jehre fermé.',
    denied: 'Bloquées dans ce navigateur. Autorisez-les dans ses réglages.',
    'ios-install': 'Sur iPhone : installez d’abord Jehre, puis ouvrez-le depuis son icône.',
    unsupported: 'Ce navigateur ne reçoit pas de notifications.',
  };

  return (
    <section className={`${plate.plate} ${styles.box}`} aria-labelledby="h-app">
      <div className={styles.head}><h2 id="h-app">Jehre sur votre téléphone</h2></div>
      <ul className={styles.rows}>
        <Row icon="phone" title="Installer Jehre" text={installed ? 'Installé sur cet appareil.' : 'Une icône sur l’écran d’accueil, comme une appli.'} done={installed}
          action={installed ? null : <Button onClick={() => void install()} iconEnd="arrow">Installer</Button>} />
        <Row icon="bell" title="Notifications" text={pushText[push]} done={push === 'on'}
          action={push === 'off' ? <Button busy={busy === 'on'} onClick={() => void on()}>Activer</Button>
            : push === 'ios-install' ? <Button variant="secondary" onClick={() => setSteps(true)}>Comment ?</Button>
            : push === 'on' ? <span className={styles.pair}><Button variant="secondary" busy={busy === 'test'} onClick={() => void test()}>Envoyer un test</Button><Button variant="quiet" busy={busy === 'off'} onClick={() => void off()}>Couper</Button></span>
            : null} />
      </ul>
      {steps ? <InstallSteps onClose={() => setSteps(false)} /> : null}
      {toast ? <Note text={toast} onDone={() => setToast('')} /> : null}
    </section>
  );
}

/** The word after an action, outside the plates (their glass would hold it inside), above the bottom bar on a phone. */
function Note({ text, onDone }: { text: string; onDone: () => void }) {
  return createPortal(<Toast className={styles.toast} onDone={onDone} ms={5000}>{text}</Toast>, document.body);
}

function Row({ icon, title, text, done, action }: { icon: IconName; title: string; text: string; done: boolean; action: React.ReactNode }) {
  return (
    <li className={styles.row} data-done={done || undefined}>
      <span className={styles.ico} aria-hidden="true">{done ? <Icon name="check" size={16} /> : <Icon name={icon} size={20} />}</span>
      <span className={styles.main}><b>{title}</b><small>{text}</small></span>
      {action}
    </li>
  );
}

type Steps = Record<Device, { title: string; app: string; steps: React.ReactNode[] }>;
const SHARE = <Icon name="upload" size={16} />;
const STEPS: Record<'fr' | 'en', Steps> = {
  fr: {
    ios: { title: 'iPhone', app: 'Safari', steps: [
      <>Ouvrez <b>jehre.com/admin</b> dans <b>Safari</b>.</>,
      <>Touchez <b>Partager</b> {SHARE} en bas de l’écran.</>,
      <>Touchez <b>« Sur l’écran d’accueil »</b>, puis <b>« Ajouter »</b>.</>,
      <>Ouvrez Jehre depuis son icône et activez les notifications.</>,
    ] },
    android: { title: 'Android', app: 'Chrome', steps: [
      <>Ouvrez <b>jehre.com/admin</b> dans <b>Chrome</b>.</>,
      <>Touchez le menu <b>⋮</b> en haut à droite.</>,
      <>Touchez <b>« Installer l’application »</b>, puis <b>« Installer »</b>.</>,
    ] },
    desktop: { title: 'Ordinateur', app: 'Chrome ou Edge', steps: [
      <>Ouvrez <b>jehre.com/admin</b> dans <b>Chrome</b> ou <b>Edge</b>.</>,
      <>Cliquez l’icône <b>Installer</b> au bout de la barre d’adresse.</>,
      <>Confirmez avec <b>« Installer »</b>.</>,
    ] },
  },
  en: {
    ios: { title: 'iPhone', app: 'Safari', steps: [
      <>Open <b>jehre.com/admin</b> in <b>Safari</b>.</>,
      <>Tap <b>Share</b> {SHARE} at the bottom of the screen.</>,
      <>Tap <b>“Add to Home Screen”</b>, then <b>“Add”</b>.</>,
      <>Open Jehre from its icon and turn on notifications.</>,
    ] },
    android: { title: 'Android', app: 'Chrome', steps: [
      <>Open <b>jehre.com/admin</b> in <b>Chrome</b>.</>,
      <>Tap the <b>⋮</b> menu at the top right.</>,
      <>Tap <b>“Install app”</b>, then <b>“Install”</b>.</>,
    ] },
    desktop: { title: 'Computer', app: 'Chrome or Edge', steps: [
      <>Open <b>jehre.com/admin</b> in <b>Chrome</b> or <b>Edge</b>.</>,
      <>Click the <b>Install</b> icon at the end of the address bar.</>,
      <>Confirm with <b>“Install”</b>.</>,
    ] },
  },
};

/** The steps to install Jehre, those of her device first. */
export function InstallSteps({ onClose }: { onClose: () => void }) {
  const lang = useLang();
  const [mine, setMine] = useState<Device>('ios');
  useEffect(() => setMine(device()), []);
  const order: Device[] = [mine, ...(['ios', 'android', 'desktop'] as Device[]).filter((d) => d !== mine)];
  const all = STEPS[lang];
  return (
    <Sheet title={lang === 'en' ? 'Install Jehre' : 'Installer Jehre'} sub={lang === 'en' ? 'A few seconds.' : 'Quelques secondes.'} onClose={onClose}>
      <div className={styles.devices}>
        {order.map((d, i) => (
          <section key={d} className={styles.device} data-mine={i === 0 || undefined}>
            <h3><Icon name={d === 'desktop' ? 'desktop' : 'phone'} size={18} />{all[d].title}<small>{all[d].app}</small></h3>
            <ol>{all[d].steps.map((s, k) => <li key={k}>{s}</li>)}</ol>
          </section>
        ))}
      </div>
    </Sheet>
  );
}
