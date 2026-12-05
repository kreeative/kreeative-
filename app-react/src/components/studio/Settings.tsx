'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ButtonLink } from '@/components/ui/Button';
import { ColorField } from '@/components/ui/ColorField';
import { Icon } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import { newId, setSettings, setSite, LANG_RE, type Redirect, type SiteDoc, type SiteSeo, type SocialKind } from '@/lib/studio/doc';
import { fontsUsed } from '@/lib/studio/render';
import { checkRedirects, cleanFrom, cleanTo, REDIRECT_ERROR } from '@/lib/studio/redirects';
import { addLocale, coverage, defaultLang, KNOWN_LANGS, langName, removeLocale } from '@/lib/studio/i18n';
import { SOCIAL_KINDS, SOCIAL_LABEL, socialUrl } from '@/lib/studio/widgets';
import { storeDomain } from '@/lib/studio/api';
import { CustomCode, ImagePick } from './PageSettings';
import { IconBtn, Pick, Row, Seg, Switch, Text, kit } from './Kit';
import e from './editor.module.css';

type Change = (fn: (d: SiteDoc) => SiteDoc, key?: string | null) => void;
export type SettingsSection = 'general' | 'domain' | 'redirects' | 'seo' | 'social' | 'langs' | 'forms' | 'code';
const SECTIONS: { id: SettingsSection; label: string; icon: Parameters<typeof Icon>[0]['name'] }[] = [
  { id: 'general', label: 'Général', icon: 'gear' }, { id: 'domain', label: 'Domaine', icon: 'globe' }, { id: 'redirects', label: 'Redirections', icon: 'arrowRight' },
  { id: 'seo', label: 'Référencement', icon: 'search' }, { id: 'social', label: 'Réseaux', icon: 'users' }, { id: 'langs', label: 'Langues', icon: 'text' },
  { id: 'forms', label: 'Formulaires', icon: 'mail' }, { id: 'code', label: 'Code', icon: 'brush' },
];

/** « Réglages du site »: a whole panel, its sections in a column on the left (a click goes to one). */
export function SiteSettings({ doc, change, onClose, name, onRename, slug, section, onTranslate }: {
  doc: SiteDoc; change: Change; onClose: () => void; name: string; onRename: (v: string) => void; slug: string; section?: SettingsSection; onTranslate: (code: string) => void;
}) {
  const body = useRef<HTMLDivElement>(null);
  const [cur, setCur] = useState<SettingsSection>(section ?? 'general');
  const go = (id: SettingsSection, smooth = true) => { setCur(id); body.current?.querySelector(`[data-sec="${id}"]`)?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' }); };
  useEffect(() => { if (section) requestAnimationFrame(() => go(section, false)); }, [section]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Sheet title="Réglages du site" onClose={onClose} expandable defaultFull wide>
      <div className={`${kit.root} ${e.siteSet}`}>
        <nav className={e.siteNav} aria-label="Sections des réglages">
          {SECTIONS.map((s) => <button key={s.id} type="button" aria-current={cur === s.id || undefined} onClick={() => go(s.id)}><Icon name={s.icon} size={14} />{s.label}</button>)}
        </nav>
        <div ref={body} className={e.siteBody}>
          <Sec id="general" title="Général">
            <Row label="Nom"><Text label="Nom du site" value={name} onChange={(v) => { if (v.trim()) onRename(v.trim().slice(0, 80)); }} /></Row>
            <Row label="Favicon"><ImagePick label="Icône de l’onglet" value={doc.site?.favicon} fav onChange={(v) => change((d) => setSite(d, { favicon: v }))} /></Row>
            <Row label="Couleur"><div className={e.color}><ColorField label="Couleur du thème" noneLabel="Aucune" value={doc.site?.themeColor ?? ''} onChange={(v) => change((d) => setSite(d, { themeColor: v }))} /></div></Row>
            <p className={kit.hint}>La barre du navigateur sur téléphone.</p>
            <Row label="Langue"><Pick label="Langue du site" value={defaultLang(doc)} onChange={(v) => change((d) => removeLocale(setSite(d, { lang: v === 'fr' ? undefined : v }), v))} options={KNOWN_LANGS.map((l) => ({ value: l.code, label: l.name }))} /></Row>
            <Row label="Polices">
              <ul className={e.fonts} aria-label="Polices Google utilisées">{fontsUsed(doc).map((f) => <li key={f.id} className={kit.tag}>{f.name}</li>)}</ul>
            </Row>
          </Sec>
          <Sec id="domain" title="Domaine"><Domain slug={slug} /></Sec>
          <Sec id="redirects" title="Redirections"><Redirects doc={doc} change={change} /></Sec>
          <Sec id="seo" title="Référencement"><Seo doc={doc} change={change} name={name} /></Sec>
          <Sec id="social" title="Réseaux"><Social doc={doc} change={change} /></Sec>
          <Sec id="langs" title="Langues"><Langs doc={doc} change={change} onTranslate={onTranslate} /></Sec>
          <Sec id="forms" title="Formulaires">
            <Row label="Par e-mail"><Switch label="Nouveaux formulaires : recevoir par e-mail" on={!!doc.forms?.mail} onChange={(v) => change((d) => setSettings(d, { forms: { ...d.forms, mail: v || undefined } }))} /></Row>
            <Row label="WhatsApp"><Switch label="Nouveaux formulaires : ouvrir WhatsApp" on={!!doc.forms?.wa} onChange={(v) => change((d) => setSettings(d, { forms: { ...d.forms, wa: v || undefined } }))} /></Row>
            <p className={kit.hint}>Pour chaque nouveau formulaire. Les réponses restent aussi dans Entrées.</p>
          </Sec>
          <Sec id="code" title="Code"><CustomCode doc={doc} change={change} /></Sec>
        </div>
      </div>
    </Sheet>
  );
}
function Sec({ id, title, children }: { id: SettingsSection; title: string; children: React.ReactNode }) {
  return <section data-sec={id} className={e.siteSec} aria-label={title}><h3>{title}</h3><div className={e.settings}>{children}</div></section>;
}

/** her address, and her own domain as her dashboard shows it (connected there, never here) */
function Domain({ slug }: { slug: string }) {
  const [d, setD] = useState<{ domain: string | null; status: string | null } | null | 'error'>(null);
  useEffect(() => { void storeDomain(slug).then((x) => setD(x ?? 'error')); }, [slug]);
  const status = d && d !== 'error' && d.domain ? (d.status === 'verified' ? 'Relié' : d.status === 'error' || d.status === 'failed' ? 'À vérifier' : 'En attente') : null;
  return (
    <>
      <Row label="Adresse"><span className={e.value}>{slug}.store.jehre.com</span></Row>
      <Row label="Domaine">
        {d === null ? <span className={e.value}>…</span> : d === 'error' ? <span className={e.value}>Indisponible</span>
          : d.domain ? <span className={e.value}><b>{d.domain}</b><span className={e.pubState} data-on={status === 'Relié' ? '' : undefined}>{status}</span></span> : <span className={e.value}>Aucun</span>}
      </Row>
      <div><ButtonLink variant="secondary" href="/admin/domaine/" icon="globe">{d && d !== 'error' && d.domain ? 'Gérer le domaine' : 'Relier un domaine'}</ButtonLink></div>
      <p className={kit.hint}>Le domaine se relie dans le tableau de bord de la boutique.</p>
    </>
  );
}

/** from → to, 301 / 302; /blog/* → /journal/*; what is wrong said on its row (a loop too) */
function Redirects({ doc, change }: { doc: SiteDoc; change: Change }) {
  const list = doc.redirects ?? [];
  const bad = useMemo(() => checkRedirects(list), [list]);
  const set = (l: Redirect[]) => change((d) => setSettings(d, { redirects: l }));
  const patch = (id: string, p: Partial<Redirect>) => set(list.map((r) => (r.id === id ? { ...r, ...p } : r)));
  return (
    <>
      {list.length ? (
        <ul className={e.redirs} aria-label="Redirections">
          {list.map((r, i) => (
            <li key={r.id} data-bad={bad[r.id] ? '' : undefined}>
              <div className={e.redirRow}>
                <Text label={`Départ ${i + 1}`} value={r.from} placeholder="/ancienne-page/" onChange={(v) => patch(r.id, { from: cleanFrom(v) })} />
                <Icon name="arrowRight" size={14} />
                <Text label={`Arrivée ${i + 1}`} value={r.to} placeholder="/nouvelle-page/" onChange={(v) => patch(r.id, { to: cleanTo(v) })} />
                <div className={e.redirCode}><Seg label={`Code ${i + 1}`} value={String(r.code) as '301' | '302'} onChange={(v) => patch(r.id, { code: v === '302' ? 302 : 301 })} options={[{ value: '301', label: '301' }, { value: '302', label: '302' }]} /></div>
                <IconBtn icon="trash" label={`Supprimer la redirection ${i + 1}`} onClick={() => set(list.filter((x) => x.id !== r.id))} />
              </div>
              {bad[r.id] && (r.from || r.to) ? <p className={e.err} role="alert">{REDIRECT_ERROR[bad[r.id]!]}</p> : null}
            </li>
          ))}
        </ul>
      ) : <p className={kit.hint}>Aucune redirection.</p>}
      <div><button type="button" className={kit.btn} onClick={() => set([...list, { id: newId(Object.fromEntries(list.map((r) => [r.id, 1]))), from: '', to: '', code: 301 }])}><Icon name="plus" size={14} />Ajouter une redirection</button></div>
      <p className={kit.hint}>301 : pour toujours. 302 : pour un temps. /blog/* → /journal/* : tout un dossier.</p>
    </>
  );
}

function Seo({ doc, change, name }: { doc: SiteDoc; change: Change; name: string }) {
  const s = doc.seo ?? {};
  const set = (p: Partial<SiteSeo>) => change((d) => {
    const seo: SiteSeo = { ...d.seo, ...p };
    (Object.keys(seo) as (keyof SiteSeo)[]).forEach((k) => { if (seo[k] === undefined || seo[k] === '') delete seo[k]; });
    return setSettings(d, { seo });
  });
  const [canonErr, setCanonErr] = useState('');
  const tpl = s.template ?? '';
  const sample = tpl ? tpl.replace(/%s/g, 'À propos') : `À propos · ${name}`;
  return (
    <>
      <Row label="Titre"><Text label="Modèle du titre" value={tpl} placeholder={`%s — ${name}`} onChange={(v) => set({ template: v.includes('%s') ? v.slice(0, 120) : undefined })} /></Row>
      <p className={kit.hint}>%s : le nom de la page. Exemple : {sample}</p>
      <Row label="Description"><Text area label="Description par défaut" value={s.description ?? ''} placeholder="Une phrase sur le site" onChange={(v) => set({ description: v.trim().slice(0, 300) || undefined })} /></Row>
      <Row label="Image"><ImagePick label="Image de partage par défaut" value={s.image} onChange={(v) => set({ image: v })} /></Row>
      <Row label="Masquer"><div className={e.line}><span>Ne pas référencer le site</span><Switch label="Ne pas référencer le site" on={!!s.noindex} onChange={(v) => set({ noindex: v || undefined })} /></div></Row>
      <Row label="Plan du site"><div className={e.line}><span>Publier le plan du site</span><Switch label="Plan du site" on={s.sitemap !== false} onChange={(v) => set({ sitemap: v ? undefined : false })} /></div></Row>
      <Row label="Canonique"><Text label="Adresse principale" value={s.canonical ?? ''} placeholder="https://www.monsite.com" onChange={(v) => {
        const t = v.trim().replace(/\/+$/, '').toLowerCase();
        if (t && !/^https:\/\/[a-z0-9.-]+$/.test(t)) { setCanonErr('Une adresse comme https://www.monsite.com'); return; }
        setCanonErr(''); set({ canonical: t || undefined });
      }} /></Row>
      {canonErr ? <p className={e.err} role="alert">{canonErr}</p> : <p className={kit.hint}>Vide : l’adresse du site.</p>}
    </>
  );
}

function Social({ doc, change }: { doc: SiteDoc; change: Change }) {
  const list = doc.social ?? [];
  const set = (kind: SocialKind, url: string) => change((d) => {
    const cur = d.social ?? [];
    const next = cur.some((x) => x.kind === kind) ? cur.map((x) => (x.kind === kind ? { ...x, url } : x)) : [...cur, { kind, url }];
    return setSettings(d, { social: next.filter((x) => x.url) });
  });
  return (
    <>
      {SOCIAL_KINDS.map((k) => {
        const v = list.find((x) => x.kind === k)?.url ?? '';
        return (
          <div key={k} className={e.row2}>
            <Row label={SOCIAL_LABEL[k]}><Text label={`${SOCIAL_LABEL[k]} du site`} value={v} placeholder={k === 'whatsapp' ? 'Numéro' : '@nom ou lien'} onChange={(x) => set(k, x.trim())} /></Row>
            {v && !socialUrl(k, v) ? <p className={e.err} role="alert">Lien non reconnu.</p> : null}
          </div>
        );
      })}
      <p className={kit.hint}>Repris par le bloc « Réseaux sociaux ».</p>
    </>
  );
}

function Langs({ doc, change, onTranslate }: { doc: SiteDoc; change: Change; onTranslate: (code: string) => void }) {
  const def = defaultLang(doc);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const free = KNOWN_LANGS.filter((l) => l.code !== def && !doc.locales?.some((x) => x.code === l.code));
  const add = (c: string, nm?: string) => {
    if (!LANG_RE.test(c)) { setErr('Un code comme en, wo ou pt-BR.'); return; }
    setErr(''); change((d) => addLocale(d, c, nm)); setCode('');
  };
  return (
    <>
      <ul className={e.langs} aria-label="Langues du site">
        <li><b>{langName(def)}</b><small>Par défaut</small></li>
        {(doc.locales ?? []).map((l) => {
          const c = coverage(doc, l.code);
          return (
            <li key={l.code}>
              <b>{l.name}</b><small>/{l.code}/ · {c.done} / {c.total} traduits</small>
              <button type="button" className={kit.btn} onClick={() => onTranslate(l.code)}>Traduire</button>
              <IconBtn icon="trash" label={`Retirer ${l.name}`} onClick={() => change((d) => removeLocale(d, l.code))} />
            </li>
          );
        })}
      </ul>
      <Row label="Ajouter"><Pick label="Ajouter une langue" value="" placeholder="Choisir une langue" options={free.map((l) => ({ value: l.code, label: l.name }))} onChange={(v) => add(v)} /></Row>
      <Row label="Autre"><Text label="Code d’une autre langue" value={code} placeholder="sus, kg, pt-BR…" onChange={(v) => { const t = v.trim(); if (t) add(t.includes('-') ? t.split('-')[0]!.toLowerCase() + '-' + t.split('-')[1]!.toUpperCase() : t.toLowerCase()); }} /></Row>
      {err ? <p className={e.err} role="alert">{err}</p> : <p className={kit.hint}>Chaque langue est publiée sous /code/. Sans traduction : le texte par défaut.</p>}
    </>
  );
}
