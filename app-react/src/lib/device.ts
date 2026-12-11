'use client';

import { supabase, SUPABASE_KEY, SUPABASE_URL } from './supabase';
import { isMirror } from './mirror';

/* Jehre on her phone: installed on the home screen (the dashboard's manifest, /admin/manifest.webmanifest) and told
   of every new order or appointment by a notification (the `push` function, the service worker /admin/sw.js), even
   when Jehre is closed. Same server as the previous dashboard (admin.js): the subscriptions it made still work.
   iPhone: notifications only once Jehre is opened from its home-screen icon (iOS 16.4 or later). */

const PUSH_FN = `${SUPABASE_URL}/functions/v1/push`;
const SW = '/admin/sw.js';

export type PushState = 'loading' | 'on' | 'off' | 'denied' | 'ios-install' | 'unsupported';
export type Device = 'ios' | 'android' | 'desktop';

export const isIos = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const device = (): Device => (isIos() ? 'ios' : /Android/i.test(navigator.userAgent) ? 'android' : 'desktop');
export const isInstalled = (): boolean =>
  (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const pushOk = (): boolean => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/* Android and Chrome / Edge on a computer hand over their own install window: kept for the « Installer » button */
interface InstallEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
let installEvt: InstallEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e as InstallEvent; listeners.forEach((f) => f()); });
  window.addEventListener('appinstalled', () => { installEvt = null; listeners.forEach((f) => f()); });
}
export const canPromptInstall = (): boolean => !!installEvt;
export function onInstallChange(f: () => void): () => void { listeners.add(f); return () => { listeners.delete(f); }; }
/** The browser's own install window, when it offers one: true if she installed. */
export async function promptInstall(): Promise<boolean> {
  const ev = installEvt;
  if (!ev) return false;
  installEvt = null;
  try { await ev.prompt(); const c = await ev.userChoice; return c.outcome === 'accepted'; } catch { return false; }
}

async function call(body: Record<string, unknown>): Promise<{ ok?: boolean; message?: string; publicKey?: string; sent?: number }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', apikey: SUPABASE_KEY };
  const { data } = await supabase().auth.getSession().catch(() => ({ data: { session: null } }));
  const token = data.session?.access_token;
  if (token) headers.Authorization = `Bearer ${token}`;
  else if (body.action !== 'key') return { ok: false, message: 'Connectez-vous pour recevoir les notifications.' };
  const r = await fetch(PUSH_FN, { method: 'POST', headers, body: JSON.stringify(body) }).catch(() => null);
  return r ? r.json().catch(() => ({ ok: false })) : { ok: false, message: 'Pas de connexion internet.' };
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  try { await navigator.serviceWorker.register(SW, { scope: '/admin/' }); return await navigator.serviceWorker.ready; } catch { return null; }
}

export async function pushState(): Promise<{ state: PushState; sub?: PushSubscription | null }> {
  if (!pushOk()) return { state: isIos() && !isInstalled() ? 'ios-install' : 'unsupported' };
  if (Notification.permission === 'denied') return { state: 'denied' };
  const reg = await registration();
  const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
  return { state: sub && Notification.permission === 'granted' ? 'on' : 'off', sub };
}

function bytes(b64: string): Uint8Array<ArrayBuffer> {
  const raw = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Notifications on this phone or computer. Returns the word to show her. */
export async function pushOn(): Promise<{ ok: boolean; text: string }> {
  if (isMirror()) return { ok: false, text: 'Pas depuis Atlas : c’est la vendeuse qui les active sur son téléphone.' };
  if (!pushOk()) return { ok: false, text: isIos() ? 'Ajoutez d’abord Jehre à l’écran d’accueil, puis ouvrez-le depuis son icône.' : 'Ce navigateur ne reçoit pas de notifications.' };
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, text: 'Notifications refusées. Autorisez-les dans les réglages du navigateur.' };
  const k = await call({ action: 'key' });
  if (!k?.ok || !k.publicKey) return { ok: false, text: k?.message || 'Les notifications ne sont pas prêtes. Réessayez plus tard.' };
  const reg = await registration();
  if (!reg) return { ok: false, text: 'L’appareil n’a pas pu être inscrit. Rechargez la page et réessayez.' };
  let sub: PushSubscription | null = null;
  try { sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(k.publicKey) })); } catch { sub = null; }
  if (!sub) return { ok: false, text: 'L’appareil n’a pas pu être inscrit. Réessayez.' };
  const ua = navigator.userAgent;
  const name = (isIos() ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Ordinateur') + (isInstalled() ? ' · app' : ' · navigateur');
  const j = await call({ action: 'subscribe', subscription: sub.toJSON(), device: name });
  if (!j?.ok) return { ok: false, text: j?.message || 'L’appareil n’a pas pu être enregistré.' };
  return { ok: true, text: 'Notifications activées sur cet appareil.' };
}

export async function pushOff(): Promise<string> {
  const st = await pushState();
  if (st.sub) { await call({ action: 'unsubscribe', endpoint: st.sub.endpoint }); await st.sub.unsubscribe().catch(() => false); }
  return 'Notifications coupées sur cet appareil.';
}

export async function pushTest(): Promise<string> {
  const j = await call({ action: 'test' });
  return j?.message || (j?.ok ? 'Notification de test envoyée.' : 'Le test n’est pas parti.');
}
