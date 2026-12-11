'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/Button';
import { Icon, type IconName } from '@/components/ui/Icon';
import { plate } from '@/components/ui/Plate';
import { Sheet } from '@/components/ui/Sheet';
import { Toast } from '@/components/ui/Toast';
import { canPromptInstall, device, isInstalled, onInstallChange, promptInstall, pushOff, pushOn, pushState, pushTest, type Device, type PushState } from '@/lib/device';
import styles from './AppSetup.module.css';

const HIDE_KEY = 'jehre-appsetup-hidden';

/* « Jehre sur votre téléphone »: install Jehre on the home screen, then turn on its notifications (a new order, an
   appointment, a card payment). On the home page while something is left to do (she can hide it); always in
   Paramètres, with « Envoyer un test » and « Couper ». */
export function AppSetup({ place }: { place: 'home' | 'settings' }) {
  const [installed, setInstalled] = useState(true);
  const [push, setPush] = useState<PushState>('loading');
  const [hidden, setHidden] = useState(true);
  const [steps, setSteps] = useState(false);
  const [busy, setBusy] = useState('');
  const [toast, setToast] = useState('');

  const refresh = useCallback(() => { setInstalled(isInstalled()); void pushState().then((s) => setPush(s.state)); }, []);
  useEffect(() => {
    refresh();
    try { setHidden(place === 'home' && window.localStorage.getItem(HIDE_KEY) === '1'); } catch { setHidden(false); }
    return onInstallChange(refresh);
  }, [place, refresh]);

  if (place === 'home' && (hidden || push === 'loading' || (installed && (push === 'on' || push === 'unsupported' || push === 'denied')))) return null;

  async function install() {
    if (canPromptInstall()) { const ok = await promptInstall(); if (ok) { setToast('Jehre est installé.'); refresh(); } return; }
    setSteps(true);
  }
  async function on() {
    setBusy('on');
    const r = await pushOn();
    setBusy(''); setToast(r.text); refresh();
  }
  async function off() { setBusy('off'); setToast(await pushOff()); setBusy(''); refresh(); }
  async function test() { setBusy('test'); setToast(await pushTest()); setBusy(''); }
  const hide = () => { setHidden(true); try { window.localStorage.setItem(HIDE_KEY, '1'); } catch { /* shown again next time */ } };

  const pushText: Record<PushState, string> = {
    loading: 'Un instant…',
    on: 'Activées sur cet appareil.',
    off: 'Une alerte à chaque commande, même Jehre fermé.',
    denied: 'Bloquées dans ce navigateur. Autorisez-les dans ses réglages.',
    'ios-install': 'Sur iPhone : installez d’abord Jehre, puis ouvrez-le depuis son icône.',
    unsupported: 'Ce navigateur ne reçoit pas de notifications.',
  };

  return (
    <section className={`${plate.plate} ${styles.box}`} aria-labelledby={`h-app-${place}`}>
      <div className={styles.head}>
        <h2 id={`h-app-${place}`}>Jehre sur votre téléphone</h2>
        {place === 'home' ? <button type="button" className={styles.close} onClick={hide} aria-label="Masquer"><Icon name="close" size={18} /></button> : null}
      </div>
      <ul className={styles.rows}>
        <Row icon="phone" title="Installer Jehre" text={installed ? 'Installé sur cet appareil.' : 'Une icône sur l’écran d’accueil, comme une appli.'} done={installed}
          action={installed ? null : <Button onClick={() => void install()} iconEnd="arrow">Installer</Button>} />
        <Row icon="bell" title="Notifications" text={pushText[push]} done={push === 'on'}
          action={push === 'off' ? <Button busy={busy === 'on'} onClick={() => void on()}>Activer</Button>
            : push === 'ios-install' ? <Button variant="secondary" onClick={() => setSteps(true)}>Comment ?</Button>
            : push === 'on' && place === 'settings' ? <span className={styles.pair}><Button variant="secondary" busy={busy === 'test'} onClick={() => void test()}>Envoyer un test</Button><Button variant="quiet" busy={busy === 'off'} onClick={() => void off()}>Couper</Button></span>
            : null} />
      </ul>
      {steps ? <InstallSteps onClose={() => setSteps(false)} /> : null}
      {/* outside the plate: its glass would hold the toast inside it */}
      {toast ? createPortal(<Toast className={styles.toast} onDone={() => setToast('')} ms={5000}>{toast}</Toast>, document.body) : null}
    </section>
  );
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

const STEPS: Record<Device, { title: string; app: string; steps: React.ReactNode[] }> = {
  ios: { title: 'iPhone', app: 'Safari', steps: [
    <>Ouvrez <b>jehre.com/admin</b> dans <b>Safari</b>.</>,
    <>Touchez <b>Partager</b> <Icon name="upload" size={16} /> en bas de l’écran.</>,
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
};

function InstallSteps({ onClose }: { onClose: () => void }) {
  const [mine, setMine] = useState<Device>('ios');
  useEffect(() => setMine(device()), []);
  const order: Device[] = [mine, ...(['ios', 'android', 'desktop'] as Device[]).filter((d) => d !== mine)];
  return (
    <Sheet title="Installer Jehre" sub="Quelques secondes." onClose={onClose}>
      <div className={styles.devices}>
        {order.map((d, i) => (
          <section key={d} className={styles.device} data-mine={i === 0 || undefined}>
            <h3><Icon name={d === 'desktop' ? 'desktop' : 'phone'} size={18} />{STEPS[d].title}<small>{STEPS[d].app}</small></h3>
            <ol>{STEPS[d].steps.map((s, k) => <li key={k}>{s}</li>)}</ol>
          </section>
        ))}
      </div>
    </Sheet>
  );
}
