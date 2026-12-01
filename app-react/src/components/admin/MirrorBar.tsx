'use client';

import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Icon } from '@/components/ui/Icon';
import { Toast } from '@/components/ui/Toast';
import { endMirror, MIRROR_BLOCKED, MIRROR_CHANGED, mirrorInfo, setMirrorEdit, type MirrorInfo } from '@/lib/mirror';
import styles from './MirrorBar.module.css';

const SMALL = 'jehre-mirror-small', POS = 'jehre-mirror-pos';
type Pos = { x: number; y: number };
const readPos = (): Pos | null => { try { const p = JSON.parse(sessionStorage.getItem(POS) ?? 'null') as Pos | null; return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : null; } catch { return null; } };

/** The bar of a mirror tab (opened from Atlas): whose account this is, read only or editing, and the way out.
 *  It never hides her page: it folds into a small round eye (« Réduire »), and it can be moved with a finger or the
 *  mouse anywhere on the screen. Its place and its size are kept for the whole visit of this account (this tab). */
export function MirrorBar() {
  const [m, setM] = useState<MirrorInfo | null>(null);
  const [toast, setToast] = useState('');
  const [small, setSmall] = useState(false);
  const [pos, setPos] = useState<Pos | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ dx: number; dy: number; sx: number; sy: number; moved: boolean } | null>(null);
  useEffect(() => { try { setSmall(sessionStorage.getItem(SMALL) === '1'); } catch { /* full */ } setPos(readPos()); }, []);
  const fold = (v: boolean) => { setSmall(v); try { sessionStorage.setItem(SMALL, v ? '1' : '0'); } catch { /* this time only */ } };
  // a finger or the mouse moves it; a tap without moving stays a tap
  const down = (e: RPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || !box.current) return;
    const r = box.current.getBoundingClientRect();
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top, sx: e.clientX, sy: e.clientY, moved: false };
  };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current, el = box.current;
      if (!d || !el) return;
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 6) return;
      d.moved = true;
      const w = el.offsetWidth, h = el.offsetHeight;
      setPos({ x: Math.max(4, Math.min(window.innerWidth - w - 4, e.clientX - d.dx)), y: Math.max(4, Math.min(window.innerHeight - h - 4, e.clientY - d.dy)) });
    };
    const up = () => {
      const d = drag.current; drag.current = null;
      if (d?.moved) { setPos((p) => { try { if (p) sessionStorage.setItem(POS, JSON.stringify(p)); } catch { /* this time only */ } return p; }); window.setTimeout(() => { moved.current = false; }, 0); moved.current = true; }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  }, []);
  const moved = useRef(false);
  // opened where the small eye was, or on a smaller screen: always whole inside the screen
  useEffect(() => {
    const el = box.current;
    if (!el || !pos) return;
    const x = Math.max(4, Math.min(window.innerWidth - el.offsetWidth - 4, pos.x)), y = Math.max(4, Math.min(window.innerHeight - el.offsetHeight - 4, pos.y));
    if (x !== pos.x || y !== pos.y) setPos({ x, y });
  }, [small, pos, m]);
  useEffect(() => {
    setM(mirrorInfo());
    const changed = () => setM(mirrorInfo());
    const blocked = (e: Event) => setToast((e as CustomEvent<{ never?: boolean }>).detail?.never ? 'Le miroir ne fait jamais ça à sa place.' : 'Lecture seule : rien n’a été modifié.');
    window.addEventListener(MIRROR_CHANGED, changed);
    window.addEventListener(MIRROR_BLOCKED, blocked);
    return () => { window.removeEventListener(MIRROR_CHANGED, changed); window.removeEventListener(MIRROR_BLOCKED, blocked); };
  }, []);
  if (!m) return null;
  const who = m.name || m.email;
  const edit = () => {
    if (m.edit) { setMirrorEdit(false); return; }
    if (window.confirm(`Modifier le compte de ${who} ? Ce que vous changez sera enregistré dans son compte, comme si elle l’avait fait.`)) setMirrorEdit(true);
  };
  const place = pos ? { left: pos.x, top: pos.y, bottom: 'auto', transform: 'none' } : undefined;
  return (
    <>
      {small ? (
        <div ref={box} className={styles.dot} data-edit={m.edit ? 'on' : undefined} style={place} role="region" aria-label="Miroir d’un compte">
          <button type="button" onPointerDown={down} onClick={() => { if (!moved.current) fold(false); }} aria-label={`Miroir : ${who}, ${m.edit ? 'modification activée' : 'lecture seule'}. Ouvrir`} title={who}><Icon name="eye" size={18} /></button>
        </div>
      ) : (
        <div ref={box} className={styles.bar} data-edit={m.edit ? 'on' : undefined} style={place} role="region" aria-label="Miroir d’un compte">
          <span className={styles.grip} onPointerDown={down} title="Déplacer"><Icon name="eye" size={16} /><span className={styles.who}><b>{who}</b><small>{m.edit ? 'Modification activée' : 'Lecture seule'}</small></span></span>
          {m.canEdit ? <button type="button" className={styles.btn} onClick={edit}>{m.edit ? 'Lecture seule' : 'Modifier'}</button> : null}
          <button type="button" className={styles.btn} onClick={endMirror}>Quitter</button>
          <button type="button" className={styles.fold} onClick={() => fold(true)} aria-label="Réduire" title="Réduire"><Icon name="shrink" size={14} /></button>
        </div>
      )}
      {toast ? <Toast onDone={() => setToast('')} ms={3500}>{toast}</Toast> : null}
    </>
  );
}
