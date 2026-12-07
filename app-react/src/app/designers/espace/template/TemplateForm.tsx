'use client';

import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Field, Select } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { Toast } from '@/components/ui/Toast';
import { modelBase } from '@/lib/designerKit';
import { money } from '@/lib/format';
import {
  deleteTemplate, designerShare, fileLinks, fileName, getTemplate, httpsOk, KIND_LABEL, MAX_SHOTS, priceOk, readPrice, removeFiles, saveTemplate, SPACE, SPACE_LOGIN,
  STATUS_LABEL, STATUS_TONE, submitTemplate, TEMPLATE_MAX, TEMPLATE_MIN, uploadFile, withdrawTemplate, type Draft, type Template, type TemplateKind, type TemplateStatus, type TestResult,
} from '@/lib/gallery';
import { TestProgress, TestReport, TestStage, useModelTest } from '../../test/useModelTest';
import { useDesigner } from '../useDesigner';
import styles from '../espace.module.css';

const KINDS: TemplateKind[] = ['boutique', 'rendez-vous'];
const DAY = 24 * 3600e3;
const SHOT_MAX = 5 * 1024 * 1024, ZIP_MAX = 50 * 1024 * 1024;
const PRICE_RULE = `De ${money(TEMPLATE_MIN)} à ${money(TEMPLATE_MAX)}.`;

/** A template of the designer: new, or opened (?id=). A draft is written as she likes; « Tester » runs the test of the
 *  kit on its demo; « Envoyer pour validation » only once that test passes. Sent, it no longer changes (« Retirer »). */
export function TemplateForm() {
  const [who] = useDesigner();
  const [id, setId] = useState<string | null>(null);
  const [isNew, setIsNew] = useState(true);
  const [loaded, setLoaded] = useState<'loading' | 'ok' | 'missing' | 'error'>('loading');
  const [status, setStatus] = useState<TemplateStatus>('brouillon');
  const [reason, setReason] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [trade, setTrade] = useState('');
  const [kind, setKind] = useState<TemplateKind>('boutique');
  const [priceText, setPriceText] = useState('');
  const [demo, setDemo] = useState('');
  const [filesPath, setFilesPath] = useState<string | null>(null);
  const [shots, setShots] = useState<string[]>([]);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [pages, setPages] = useState<Draft['pages']>([]);
  const [result, setResult] = useState<TestResult | null>(null);
  const [testedAt, setTestedAt] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState('');
  const [toast, setToast] = useState('');
  const test = useModelTest();
  const shotInput = useRef<HTMLInputElement>(null);
  const zipInput = useRef<HTMLInputElement>(null);
  const userId = who.state === 'in' ? who.userId : '';

  // a new template gets its id at once (its files are kept under it), an opened one is read
  useEffect(() => {
    if (who.state === 'new') { window.location.replace(SPACE); return; }
    if (who.state !== 'in') return;
    const asked = new URLSearchParams(window.location.search).get('id');
    if (!asked) { setId(crypto.randomUUID()); setLoaded('ok'); return; }
    void getTemplate(asked).then((t) => {
      if (t === undefined) { setLoaded('error'); return; }
      if (!t) { setLoaded('missing'); return; }
      fill(t); setIsNew(false); setLoaded('ok');
    });
  }, [who.state]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const all = [...shots, ...(filesPath ? [filesPath] : [])].filter((p) => !links[p]); if (all.length) void fileLinks(all).then((l) => setLinks((x) => ({ ...x, ...l }))); }, [shots, filesPath]);   // eslint-disable-line react-hooks/exhaustive-deps

  function fill(t: Template) {
    setId(t.id); setStatus(t.status); setReason(t.refusal_reason); setName(t.name); setTrade(t.trade); setKind(t.kind);
    setPriceText(String(t.price)); setDemo(t.demo_url ?? ''); setFilesPath(t.files_path); setShots(t.shots ?? []); setPages(t.pages ?? []);
    setResult(t.test_result); setTestedAt(t.tested_at);
  }

  if (who.state === 'loading' || who.state === 'new' || (who.state === 'in' && loaded === 'loading')) return <CloudLoader full label="Ouverture…" />;
  if (who.state === 'out') return <div className={styles.wrap}><section className={styles.gate}><Icon name="cloud" size={40} /><h1>Votre espace designer</h1><p>Connectez-vous avec votre compte Jehre.</p><ButtonLink href={SPACE_LOGIN} icon="user">Se connecter</ButtonLink></section></div>;
  if (who.state === 'error' || loaded === 'error') return <div className={styles.wrap}><Notice tone="error" action={<ButtonLink variant="secondary" href={SPACE}>Mon espace</ButtonLink>}>Le serveur n’a pas répondu. Réessayez.</Notice></div>;
  if (loaded === 'missing') return <div className={styles.wrap}><Notice tone="error" action={<ButtonLink variant="secondary" href={SPACE}>Mon espace</ButtonLink>}>Ce template est introuvable.</Notice></div>;

  const price = readPrice(priceText);
  const base = modelBase(demo);
  const fresh = !!testedAt && Date.now() - Date.parse(testedAt) < DAY;
  const passed = !!result && result.fail === 0 && !!base && result.url === base && fresh;
  const locked = status === 'en_attente' || status === 'valide';
  const working = !!busy || test.busy;
  const clear = (k: string) => setErrors((e) => { if (!(k in e)) return e; const n = { ...e }; delete n[k]; return n; });

  function check(): boolean {
    const bad: Record<string, string> = {};
    if (name.trim().length < 2) bad.name = 'Le nom du template.';
    if (trade.trim().length < 2) bad.trade = 'Pour quel métier ? (beauté, mode, traiteur…)';
    if (!priceOk(price)) bad.price = `Le prix va de ${money(TEMPLATE_MIN)} à ${money(TEMPLATE_MAX)}.`;
    if (demo.trim() && !httpsOk(demo)) bad.demo = 'Un lien https://';
    if (!demo.trim() && !filesPath) bad.demo = 'Le lien de la démo, ou le .zip du template.';
    setErrors(bad); setFailed('');
    return !Object.keys(bad).length;
  }
  const draft = (): Draft => ({
    id: id!, designer_id: userId, name: name.trim(), trade: trade.trim(), kind, price, demo_url: demo.trim() ? (base ?? demo.trim()) : null,
    files_path: filesPath, pages, shots, test_result: result, tested_at: testedAt,
  });
  async function save(quiet = false): Promise<boolean> {
    if (!check()) return false;
    setBusy('save');
    const r = await saveTemplate(draft(), isNew);
    setBusy('');
    if (!r.ok) { setFailed(r.message); return false; }
    if (isNew) { setIsNew(false); window.history.replaceState(null, '', `?id=${r.template.id}`); }
    fill(r.template);
    if (!quiet) setToast('Brouillon enregistré.');
    return true;
  }
  async function runTest() {
    clear('demo'); setFailed('');
    if (!httpsOk(demo)) { setErrors((e) => ({ ...e, demo: 'Collez le lien https:// de la démo.' })); return; }
    const r = await test.run(demo);
    if (!r) { setErrors((e) => ({ ...e, demo: 'Collez le lien https:// de la démo.' })); return; }
    const count = (l: string) => r.checks.filter((c) => c.level === l).length;
    setResult({ url: r.url, fail: count('fail'), warn: count('warn'), ok: count('ok'), checks: r.checks.map((c) => ({ id: c.id, group: c.group, level: c.level, title: c.title, ...(c.fix ? { fix: c.fix } : {}), ...(c.anchor ? { anchor: c.anchor } : {}) })) });
    setTestedAt(new Date().toISOString());
    setDemo(r.url);
    if (r.manifest) {
      setPages(r.manifest.pages.map((p) => ({ path: p.path, name: p.name, ...(p.role ? { role: p.role } : {}) })));
      if ((KINDS as string[]).includes(r.manifest.type)) setKind(r.manifest.type as TemplateKind);
    }
  }
  async function send() {
    if (!passed) { setFailed('Le test doit passer sans faute avant l’envoi.'); return; }
    if (!(await save(true))) return;
    setBusy('send');
    const r = await submitTemplate(id!);
    setBusy('');
    if (!r.ok) { setFailed(r.message); return; }
    fill(r.template);
    setToast('Envoyé à Jehre pour validation.');
  }
  async function withdraw() {
    if (!window.confirm(status === 'valide' ? 'Retirer ce template de la galerie ? Il redevient un brouillon.' : 'Retirer ce template ? Il redevient un brouillon.')) return;
    setBusy('withdraw');
    const r = await withdrawTemplate(id!);
    setBusy('');
    if (!r.ok) { setFailed(r.message); return; }
    fill(r.template);
    setToast('Template retiré : c’est de nouveau un brouillon.');
  }
  async function remove() {
    if (!window.confirm('Supprimer ce template ?')) return;
    setBusy('delete');
    if (!isNew && !(await deleteTemplate(id!))) { setBusy(''); setFailed('La suppression n’a pas marché. Réessayez.'); return; }
    await removeFiles([...shots, ...(filesPath ? [filesPath] : [])]);
    window.location.assign(SPACE);
  }
  async function pickShots(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).slice(0, MAX_SHOTS - shots.length);
    e.target.value = '';
    if (!files.length) return;
    if (files.some((f) => !/^image\/(png|jpeg|webp)$/.test(f.type) || f.size > SHOT_MAX)) { setFailed('Des images PNG, JPG ou WebP, 5 Mo au plus.'); return; }
    setBusy('shots'); setFailed('');
    const got: string[] = [];
    for (const f of files) { const p = await uploadFile(userId, id!, f, fileName(f, 'capture')); if (p) got.push(p); }
    setBusy('');
    if (got.length < files.length) setFailed('Une capture n’a pas pu être envoyée. Réessayez.');
    setShots((s) => [...s, ...got]);
  }
  async function pickZip(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!/\.zip$/i.test(f.name) || f.size > ZIP_MAX) { setFailed('Un fichier .zip, 50 Mo au plus.'); return; }
    setBusy('zip'); setFailed('');
    const p = await uploadFile(userId, id!, new File([f], f.name, { type: 'application/zip' }), fileName(new File([], 'x', { type: 'application/zip' }), 'fichiers'));
    setBusy('');
    if (!p) { setFailed('Le .zip n’a pas pu être envoyé. Réessayez.'); return; }
    if (filesPath && filesPath !== p) void removeFiles([filesPath]);
    setFilesPath(p); clear('demo');
  }

  const title = isNew ? 'Nouveau template' : name || 'Mon template';
  return (
    <div className={styles.split}>
      <section className={styles.side} aria-label="Le template">
        <a className={styles.back} href={SPACE}><Icon name="back" size={16} />Mon espace</a>
        <div className={styles.head}><h1>{title}</h1>{isNew ? null : <span className={styles.pill} data-tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</span>}</div>

        {status === 'en_attente' ? <Notice title="En attente">Jehre vérifie votre template. Vous verrez la réponse ici.</Notice> : null}
        {status === 'valide' ? <Notice tone="ok" title="Validé">Il entrera dans la galerie des templates.</Notice> : null}
        {reason && !locked ? <Notice tone="error" title="Refusé par Jehre">{reason}</Notice> : null}

        {locked ? (
          <>
            <dl className={styles.facts}>
              <div><dt>Type</dt><dd>{KIND_LABEL[kind]}</dd></div>
              <div><dt>Métier</dt><dd>{trade}</dd></div>
              <div><dt>Prix</dt><dd>{money(price)}</dd></div>
              <div><dt>Pour vous (70 %)</dt><dd>{money(designerShare(price))}</dd></div>
              {demo ? <div><dt>Démo</dt><dd><a href={demo} target="_blank" rel="noopener">{demo.replace(/^https:\/\//, '')}</a></dd></div> : null}
            </dl>
            <Shots shots={shots} links={links} />
            <div className={styles.acts}><Button variant="secondary" icon="undo" busy={busy === 'withdraw'} onClick={() => void withdraw()}>Retirer</Button></div>
          </>
        ) : (
          <form className={styles.form} onSubmit={(e) => { e.preventDefault(); void save(); }} noValidate>
            <Field label="Nom du template" placeholder="KORA" maxLength={60} value={name} onChange={(e) => { setName(e.target.value); clear('name'); }} error={errors.name} disabled={working} />
            <div className={styles.two}>
              <Field label="Métier visé" placeholder="Beauté, mode…" maxLength={60} value={trade} onChange={(e) => { setTrade(e.target.value); clear('trade'); }} error={errors.trade} disabled={working} />
              <Select label="Type" options={KINDS.map((k) => KIND_LABEL[k])} value={KIND_LABEL[kind]} onChange={(e) => setKind(KINDS.find((k) => KIND_LABEL[k] === e.target.value) ?? 'boutique')} disabled={working} />
            </div>
            <Field label="Prix" unit="FCFA" inputMode="numeric" placeholder="45 000" value={priceText} onChange={(e) => { setPriceText(e.target.value); clear('price'); }} error={errors.price} disabled={working}
              hint={priceOk(price) ? `Pour vous : ${money(designerShare(price))} par vente (70 %).` : PRICE_RULE} />
            <Field label="Lien de la démo" type="url" inputMode="url" placeholder="https://mon-template.netlify.app/" value={demo} onChange={(e) => { setDemo(e.target.value); clear('demo'); }} error={errors.demo} disabled={working}
              hint="Le test se fait sur cette adresse." />
            <div className={styles.acts}><Button variant="secondary" icon="play" busy={test.busy} disabled={!!busy} onClick={() => void runTest()}>Tester</Button></div>

            <div className={styles.files}>
              <span>Fichiers du template <small className={styles.muted}>(.zip, facultatif)</small></span>
              {filesPath ? <div className={styles.zip}><Icon name="file" size={16} /><span>{filesPath.split('/').pop()}</span><Button variant="quiet" icon="trash" onClick={() => { void removeFiles([filesPath]); setFilesPath(null); }} disabled={working}>Retirer</Button></div> : null}
              <div className={styles.acts}><Button variant="secondary" icon="upload" busy={busy === 'zip'} disabled={working} onClick={() => zipInput.current?.click()}>{filesPath ? 'Remplacer le .zip' : 'Déposer le .zip'}</Button></div>
              <input ref={zipInput} type="file" accept=".zip,application/zip" hidden onChange={(e) => void pickZip(e)} aria-label="Fichier .zip du template" />
            </div>

            <div className={styles.files}>
              <span>Captures <small className={styles.muted}>({shots.length}/{MAX_SHOTS})</small></span>
              <Shots shots={shots} links={links} onRemove={working ? undefined : (p) => { void removeFiles([p]); setShots((s) => s.filter((x) => x !== p)); }} />
              {shots.length < MAX_SHOTS ? <div className={styles.acts}><Button variant="secondary" icon="image" busy={busy === 'shots'} disabled={working} onClick={() => shotInput.current?.click()}>Ajouter des captures</Button></div> : null}
              <input ref={shotInput} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => void pickShots(e)} aria-label="Captures du template" />
            </div>

            {failed ? <Notice tone="error">{failed}</Notice> : null}
            <div className={styles.acts}>
              <Button icon="send" busy={busy === 'send'} disabled={working || !passed} onClick={() => void send()}>Envoyer pour validation</Button>
              <Button type="submit" variant="secondary" busy={busy === 'save'} disabled={working && busy !== 'save'}>Enregistrer</Button>
              <Button variant="quiet" icon="trash" busy={busy === 'delete'} disabled={working} onClick={() => void remove()}>Supprimer</Button>
            </div>
            {!passed ? <p className={styles.muted}>Pour l’envoyer, la démo doit passer le test sans faute.</p> : null}
          </form>
        )}
        {locked && failed ? <Notice tone="error">{failed}</Notice> : null}

        <TestProgress steps={test.steps} />
        <TestReport checks={test.checks ?? result?.checks ?? null} />
      </section>
      <TestStage test={test} empty={locked ? 'La démo s’affiche ici pendant un test.' : 'Cliquez sur « Tester » : la démo s’affiche ici.'} />
      {toast ? <Toast onDone={() => setToast('')}>{toast}</Toast> : null}
    </div>
  );
}

/** Her captures, small, each with « Retirer » while it is a draft. */
function Shots({ shots, links, onRemove }: { shots: string[]; links: Record<string, string>; onRemove?: (path: string) => void }) {
  if (!shots.length) return null;
  return (
    <ul className={styles.shots} aria-label="Captures">
      {shots.map((p, i) => (
        <li key={p}>
          {links[p] ? <img src={links[p]} alt={`Capture ${i + 1}`} /> : null}
          {onRemove ? <Button className={styles.iconOnly} variant="secondary" icon="trash" title="Retirer" aria-label={`Retirer la capture ${i + 1}`} onClick={() => onRemove(p)}>{''}</Button> : null}
        </li>
      ))}
    </ul>
  );
}
