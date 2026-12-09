'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { nobarWidth } from '@/lib/nobar';
import { evaluate, knownManifest, modelBase, readManifest, testFiche, TEST_PRODUCT, TEST_STORE, verdict, type CartReport, type Check, type Manifest, type PageReport, type PageRun } from '@/lib/designerKit';
import styles from '../designers.module.css';

const DESK = 1280, PHONE = 390;
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
type Step = { name: string; state: 'wait' | 'now' | 'done' | 'fail' };

/** The test of a model: its pages opened one by one in a frame, filled with a test store of 16 products, read from
 *  inside (jeere-connect.js answers), on a computer then on a phone; then one line per rule. Nothing is saved. */
export function Tester() {
  const [url, setUrl] = useState('');
  const [bad, setBad] = useState('');
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState<Step[]>([]);
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [src, setSrc] = useState('');
  const [width, setWidth] = useState(DESK);
  const [room, setRoom] = useState({ w: 800, h: 600 });
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const waiters = useRef<((d: Record<string, unknown>) => boolean)[]>([]);
  const seq = useRef(0);

  // every message of the page under test goes to whoever waits for it
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow || !e.data || typeof e.data !== 'object') return;
      waiters.current = waiters.current.filter((w) => !w(e.data as Record<string, unknown>));
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setRoom({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  function wait<T>(match: (d: Record<string, unknown>) => T | undefined, ms: number): Promise<T | null> {
    return new Promise((ok) => {
      let done = false;
      const w = (d: Record<string, unknown>) => { const v = match(d); if (v === undefined || done) return false; done = true; ok(v); return true; };
      waiters.current.push(w);
      setTimeout(() => { if (!done) { done = true; waiters.current = waiters.current.filter((x) => x !== w); ok(null); } }, ms);
    });
  }
  async function open(address: string): Promise<string | null> {
    const ready = wait((d) => (d.jeereConnect === 'ready' ? String(d.store ?? '') : undefined), 15000);
    setSrc(''); await sleep(30); setSrc(address);
    return ready;
  }
  async function ask<T>(msg: Record<string, unknown>, key: string, origin: string, ms = 8000): Promise<T | null> {
    const n = ++seq.current;
    const got = wait((d) => (d[key] === n ? (d as T) : undefined), ms);
    try { frame.current?.contentWindow?.postMessage({ ...msg, [key]: n }, origin); } catch { return null; }
    return got;
  }

  async function run(e?: FormEvent) {
    e?.preventDefault();
    const base = modelBase(url);
    if (!base) { setBad('Collez l’adresse https:// de la page d’accueil de votre modèle.'); return; }
    setBad(''); setBusy(true); setChecks(null);
    const origin = new URL(base).origin, fiche = testFiche();
    const known = knownManifest(base);
    setSteps([{ name: 'La fiche du modèle', state: 'now' }]);
    setWidth(DESK);
    // 1. the home page, then its sheet (jehre.json, read by the page itself)
    let manifest: Manifest | null = known, problems: string[] = [];
    const first = await open(base);
    if (!known) {
      if (first === null) problems = ['La page d’accueil ne répond pas : le script Jehre manque, ou l’hébergeur interdit de l’afficher dans une autre page.'];
      else {
        const r = await ask<{ manifest?: unknown; error?: string }>({ url: `${base}jehre.json` }, 'jeereManifest', origin);
        if (!r || r.error) problems = [r?.error === 'json' ? 'Le fichier jehre.json n’est pas du JSON valable.' : 'Le fichier jehre.json est introuvable à la racine du modèle.'];
        else ({ manifest, problems } = readManifest(r.manifest));
      }
    }
    const pages = manifest?.pages.filter((p) => p.role) ?? [];
    const list: Step[] = [{ name: 'La fiche du modèle', state: manifest && !problems.length ? 'done' : 'fail' }, ...pages.map((p) => ({ name: p.name, state: 'wait' as const }))];
    setSteps(list);
    // 2. each page: the test store in it, read on a computer, then on a phone
    const runs: PageRun[] = [];
    let cart: CartReport | null = null;
    const mark = (i: number, state: Step['state']) => { list[i + 1] = { name: pages[i]!.name, state }; setSteps([...list]); };
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i]!;
      mark(i, 'now');
      setWidth(DESK);
      const store = await open(base + p.path + (p.role === 'produit' ? `?p=p${TEST_PRODUCT}` : ''));
      if (store === null) { runs.push({ page: p, ready: false }); mark(i, 'fail'); continue; }
      try { frame.current?.contentWindow?.postMessage({ jeerePreview: store, fiche, edit: false, store: TEST_STORE }, origin); } catch { /* read as it is */ }
      await sleep(1600);
      const desk = await ask<{ report?: PageReport }>({}, 'jeereAudit', origin);
      if ((!cart || !cart.ok) && (desk?.report?.cart?.add ?? 0) > 0) cart = (await ask<{ report?: CartReport }>({ cart: true }, 'jeereAudit', origin))?.report ?? cart;
      setWidth(PHONE); await sleep(900);
      const phone = await ask<{ report?: PageReport }>({}, 'jeereAudit', origin);
      runs.push({ page: p, ready: true, store, desk: desk?.report ?? { error: 'La page n’a pas répondu au test.' }, phone: phone?.report });
      mark(i, 'done');
    }
    setWidth(DESK);
    // at the end, the home page with the test store in it
    if (pages.length) {
      const st = await open(base);
      if (st !== null) try { frame.current?.contentWindow?.postMessage({ jeerePreview: st, fiche, edit: false, store: TEST_STORE }, origin); } catch { /* the model's own content */ }
    }
    setChecks(evaluate(manifest, problems, runs, cart, !!known));
    setBusy(false);
  }

  const v = checks ? verdict(checks) : null;
  const groups = checks ? Array.from(new Set(checks.map((c) => c.group))) : [];
  const phone = width === PHONE;
  const scale = Math.min(1, room.w / (phone ? PHONE + 40 : DESK));
  return (
    <div className={styles.test}>
      <section className={styles.side}>
        <h1>Tester un modèle</h1>
        <p>Collez l’adresse de votre modèle en ligne. Jehre l’essaie avec une boutique de 16 produits, sur ordinateur et sur téléphone.</p>
        <form className={styles.form} onSubmit={run}>
          <Field label="Adresse du modèle" type="url" inputMode="url" placeholder="https://mon-modele.netlify.app/" value={url} onChange={(e) => setUrl(e.target.value)} error={bad || undefined} disabled={busy} />
          <Button type="submit" busy={busy} iconEnd="arrow">Tester</Button>
          <button type="button" className={styles.try} disabled={busy} onClick={() => setUrl('https://jehre.com/connect/depart/')}>Essayer avec <b>le modèle de départ</b></button>
        </form>
        {steps.length ? (
          <ol className={styles.progress} aria-label="Avancement">
            {steps.map((s) => <li key={s.name} data-state={s.state}><span className={styles.dot} aria-hidden="true" />{s.name}</li>)}
          </ol>
        ) : null}
        {v ? (
          <div className={styles.summary} data-ok={v.fail === 0 ? '' : undefined} role="status">
            <span className={styles.badge}><Icon name={v.fail === 0 ? 'check' : 'alert'} size={20} /></span>
            <div>
              <b>{v.fail === 0 ? 'Prêt pour Jehre' : `${v.fail} point${v.fail > 1 ? 's' : ''} à corriger`}</b>
              <span>{v.ok} réussi{v.ok > 1 ? 's' : ''}{v.warn ? ` · ${v.warn} conseil${v.warn > 1 ? 's' : ''}` : ''}</span>
            </div>
          </div>
        ) : null}
        {groups.map((g) => (
          <div key={g} className={styles.group}>
            <h2>{g}</h2>
            <ul className={styles.checks}>
              {checks!.filter((c) => c.group === g).map((c) => (
                <li key={c.id} className={styles.check} data-level={c.level}>
                  <Icon name={c.level === 'ok' ? 'check' : c.level === 'fail' ? 'close' : 'alert'} size={16} />
                  <div>
                    <b>{c.title}</b>
                    {c.fix ? <p>{c.fix} {c.anchor ? <a href={`/designers/kit/#${c.anchor}`} target="_blank" rel="noopener">Voir le kit</a> : null}</p> : null}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
      <section className={styles.stage} aria-label="Le modèle testé">
        <div className={styles.stageBar}><span>{src ? (phone ? 'Téléphone · 390 px' : 'Ordinateur · 1 280 px') : 'Aperçu'}</span><span>Boutique d’essai</span></div>
        <div className={styles.frameBox} ref={box} data-phone={phone ? '' : undefined}>
          {src ? (
            <iframe ref={frame} title="Modèle testé" src={src} width={width} height={Math.round(room.h / scale)}
              data-nobar="" style={{ ...nobarWidth(width), transform: phone ? `translateX(calc(-50% + var(--nobar-x, 0px) * ${scale / 2})) scale(${scale})` : `scale(${scale})`, transformOrigin: phone ? '50% 0' : '0 0' }} />
          ) : <p className={styles.empty}>Le modèle s’affichera ici pendant le test.</p>}
        </div>
      </section>
    </div>
  );
}
