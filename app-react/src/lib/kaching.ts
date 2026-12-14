/* « Ka-ching ! »: the cash register when an order arrives, the sound file /admin/sons/ka-ching.mp3 as it is (only
   its silence trimmed). Browsers only let a page make a sound after a tap or a click on it: the first one anywhere on
   the dashboard unlocks it, and loads the file then. Off when « jehre-son » is « off ». */

export const KACHING_URL = '/admin/sons/ka-ching.mp3';

let ac: AudioContext | null = null;
let sound: Promise<AudioBuffer | null> | null = null;
function context(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ac ??= new AC();
  return ac;
}
/** The file, fetched and decoded once. */
function load(c: AudioContext): Promise<AudioBuffer | null> {
  sound ??= fetch(KACHING_URL).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
    .then((b) => c.decodeAudioData(b))
    .catch(() => { sound = null; return null; });   // tried again next time
  return sound;
}
/** The first tap or click on the page unlocks the sound (browsers ask for it) and loads it. */
export function unlockSound(): () => void {
  const on = () => { const c = context(); if (c) { void c.resume(); void load(c); } };
  window.addEventListener('pointerdown', on, { once: true });
  window.addEventListener('keydown', on, { once: true });
  return () => { window.removeEventListener('pointerdown', on); window.removeEventListener('keydown', on); };
}
export function soundOn(): boolean { try { return window.localStorage.getItem('jehre-son') !== 'off'; } catch { return true; } }
/** Ka-ching (if the sound is on and the page has been touched once). */
export function kaching(): void {
  if (!soundOn()) return;
  const c = context();
  if (!c) return;
  const go = async () => {
    const b = await load(c);
    if (!b || c.state !== 'running') return;
    const src = c.createBufferSource(); src.buffer = b; src.connect(c.destination); src.start();
  };
  if (c.state === 'running') void go(); else void c.resume().then(go, () => undefined);
}
