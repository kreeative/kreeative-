'use client';

import Link from 'next/link';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react';
import { HelpBody } from '@/components/help/HelpAnswers';
import { ButtonLink } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { ICONS } from '@/components/ui/icons';
import { contactLink, helpForPage, searchHelp, type HelpItem } from '@/lib/help';
import { reduced } from '@/lib/motion';
import styles from './HelpBubble.module.css';

/** One message of the conversation: her question, or Jehre's answer (the best answer found, with 1 or 2 close
 *  questions to tap), or « Je n'ai pas trouvé ». The answers come from the local search of ../../lib/help.ts: no AI. */
type Message =
  | { id: number; from: 'me'; text: string }
  | { id: number; from: 'jehre'; item: HelpItem; more: HelpItem[] }
  | { id: number; from: 'jehre'; none: string };

const TYPING_MS = 400;

/** The help of the dashboard: a small round button at the bottom right (above the bar of a phone) that opens a small
 *  floating conversation, like the chat of an app. Her question on the right, Jehre's answer on the left: its steps,
 *  its capture and the button to the right screen. The conversation stays while the dashboard is open. Échap or a
 *  click beside it closes it, and the focus comes back to the button. */
export function HelpBubble({ path, helpPage }: { path: string; helpPage: string }) {
  const [shown, setShown] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [thread, setThread] = useState<Message[]>([]);
  const [typing, setTyping] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const win = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const nextId = useRef(1);

  const close = useCallback((focus = true) => {
    if (!shown || leaving) return;
    setLeaving(true);
    window.setTimeout(() => { setShown(false); setLeaving(false); }, reduced() ? 0 : 180);
    if (focus) button.current?.focus();
  }, [shown, leaving]);

  // Échap, or a click beside the window (the round button toggles it by itself)
  useEffect(() => {
    if (!shown) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
    const away = (e: MouseEvent) => {
      const t = e.target as Node;
      if (win.current?.contains(t) || button.current?.contains(t)) return;
      close(false);
      window.setTimeout(() => button.current?.focus(), 0);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', away);
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', away); };
  }, [shown, close]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  /** Her question (typed, or a question tapped): it shows on the right, then Jehre answers after a short « … ». */
  const ask = useCallback((text: string, picked?: HelpItem) => {
    const q = text.trim();
    if (!q) return;
    setThread((t) => [...t, { id: nextId.current++, from: 'me', text: q }]);
    setTyping(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const found = searchHelp(q);
      const best = picked ?? found[0];
      const answer: Message = best
        ? { id: nextId.current++, from: 'jehre', item: best, more: (picked ? searchHelp(picked.q) : found).filter((x) => x.id !== best.id).slice(0, 2) }
        : { id: nextId.current++, from: 'jehre', none: q };
      setTyping(false);
      setThread((t) => [...t, answer]);
    }, reduced() ? 0 : TYPING_MS);
  }, []);

  return (
    <>
      <button ref={button} type="button" className={styles.bubble} data-open={shown && !leaving ? '' : undefined} aria-label="Une question ?" title="Une question ?" aria-haspopup="dialog" aria-expanded={shown && !leaving} onClick={() => (shown ? close() : setShown(true))}>
        <Icon name={shown && !leaving ? 'close' : 'chat'} size={22} />
      </button>
      {shown ? (
        <HelpChat box={win} path={path} helpPage={helpPage} thread={thread} typing={typing} leaving={leaving} onAsk={ask} onClose={() => close()} />
      ) : null}
    </>
  );
}

interface ChatProps {
  box: RefObject<HTMLDivElement | null>;
  path: string; helpPage: string; thread: Message[]; typing: boolean; leaving: boolean;
  onAsk: (text: string, picked?: HelpItem) => void; onClose: () => void;
}

function HelpChat({ box, path, helpPage, thread, typing, leaving, onAsk, onClose }: ChatProps) {
  const here = useMemo(() => helpForPage(path), [path]);
  const [text, setText] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { field.current?.focus({ preventScroll: true }); }, []);

  // the field grows with her words, up to 3 lines
  useLayoutEffect(() => {
    const f = field.current;
    if (!f) return;
    f.style.height = 'auto';
    f.style.height = `${Math.min(f.scrollHeight, 3 * 21 + 16)}px`;
  }, [text]);

  // a phone's keyboard: the window rises above it (the visible part of the screen, visualViewport)
  useEffect(() => {
    const vv = window.visualViewport;
    const el = box.current;
    if (!vv || !el) return;
    const fit = () => {
      const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      if (kb > 40) { el.dataset.kb = ''; el.style.setProperty('--kb', `${kb}px`); el.style.setProperty('--vvh', `${vv.height}px`); }
      else { delete el.dataset.kb; }
    };
    fit();
    vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit);
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); };
  }, [box]);

  // each new message comes into view: the end of the conversation, or, for a long answer, her question at the top
  useEffect(() => {
    const l = list.current;
    if (!l) return;
    const mine = [...l.querySelectorAll<HTMLElement>('[data-from="me"]')].pop();
    const end = l.scrollHeight - l.clientHeight;
    const to = mine && !typing ? Math.min(end, mine.offsetTop - 12) : end;
    l.scrollTo({ top: to, behavior: reduced() ? 'auto' : 'smooth' });
  }, [thread.length, typing]);

  const send = () => { if (!text.trim()) return; onAsk(text); setText(''); field.current?.focus(); };
  const onKey = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
  };
  const chips = (items: HelpItem[], label: string) => (
    <div className={styles.chips} role="group" aria-label={label}>
      {items.map((x) => <button key={x.id} type="button" className={styles.chip} data-help={x.id} onClick={() => onAsk(x.q, x)}>{x.q}</button>)}
    </div>
  );

  return (
    <div ref={box} className={styles.win} role="dialog" aria-label="Aide Jehre" data-leaving={leaving || undefined}>
      <header className={styles.head}>
        <Cloud />
        <h2 className={styles.name}>Aide Jehre</h2>
        <button type="button" className={styles.x} aria-label="Fermer" title="Fermer" onClick={onClose}><Icon name="close" size={18} /></button>
      </header>

      <div ref={list} className={styles.thread} role="log" aria-live="polite" aria-label="Conversation">
        <div className={styles.jehre} data-from="jehre">
          <p className={styles.say}>Bonjour, une question ?</p>
          {chips(here, 'Questions de cette page')}
        </div>
        {thread.map((m) => (m.from === 'me' ? (
          <div key={m.id} className={styles.me} data-from="me"><p>{m.text}</p></div>
        ) : 'none' in m ? (
          <div key={m.id} className={styles.jehre} data-from="jehre" data-none="">
            <p className={styles.say}>Je n’ai pas trouvé. Une vraie personne vous répond.</p>
            {(() => { const c = contactLink(m.none); return <ButtonLink href={c.href} target="_blank" rel="noopener" variant="secondary" icon={c.whatsapp ? 'chat' : 'mail'}>{c.label}</ButtonLink>; })()}
          </div>
        ) : (
          <div key={m.id} className={styles.jehre} data-from="jehre" data-help={m.item.id}>
            <div className={styles.card}>
              <p className={styles.q}>{m.item.q}</p>
              <HelpBody item={m.item} />
            </div>
            {m.more.length ? chips(m.more, 'Questions proches') : null}
          </div>
        )))}
        {typing ? <div className={styles.jehre} data-from="jehre" aria-label="Jehre écrit"><p className={styles.dots}><i /><i /><i /></p></div> : null}
        <Link className={styles.all} href={helpPage} onClick={onClose}>Toutes les questions<Icon name="chevron" size={14} /></Link>
      </div>

      <form className={styles.compose} onSubmit={(e) => { e.preventDefault(); send(); }}>
        <textarea ref={field} className={styles.field} rows={1} enterKeyHint="send" autoComplete="off" placeholder="Posez votre question" aria-label="Posez votre question" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} />
        <button type="submit" className={styles.send} aria-label="Envoyer" title="Envoyer" disabled={!text.trim()}><Icon name="up" size={18} /></button>
      </form>
    </div>
  );
}

/** Jehre's cloud in the logo's rainbow, as `Logo rainbow` draws it, with a gradient of its own: `Logo`'s gradient has
 *  one id for every logo of the page, and the first one (the menu's, hidden on a phone) would leave this one empty. */
function Cloud() {
  const id = `jehre-help-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const icon = ICONS.cloud;
  const grad = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0.35"><stop offset="0" stop-color="#E8467C"/><stop offset=".17" stop-color="#F08A3C"/><stop offset=".34" stop-color="#F0C414"/><stop offset=".5" stop-color="#22C97E"/><stop offset=".67" stop-color="#1E9BE0"/><stop offset=".84" stop-color="#6A4CFF"/><stop offset="1" stop-color="#C13CE0"/></linearGradient></defs>`;
  return <svg className={styles.cloud} height={22} width={Math.round((22 * 600) / 446)} viewBox={icon.viewBox} role="img" aria-label="Jehre" focusable="false" fill={`url(#${id})`} dangerouslySetInnerHTML={{ __html: grad + icon.body }} />;
}
