'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import {
  addColor, addTextStyle, colorUses, colorValue, componentsOf, instancesOf, removeColor, removeComponent, removeTextStyle, renameComponent, textStyleOf,
  updateColor, updateTextStyle,
} from '@/lib/studio/assets';
import { mediaOf, removeMedia, weight, type MediaItem } from '@/lib/studio/library';
import { ColorBody, ColorPop } from './Paint';
import { BREAKPOINTS, type SiteDoc, type StudioNode, type TextSizes } from '@/lib/studio/doc';
import { fontById } from '@/lib/fonts';
import { fontFamily, STUDIO_FONTS } from '@/lib/studio/render';
import { ActionMenu, Num, Pick, Row, Text, kit } from './Kit';
import type { Upload } from './Inspector';
import e from './editor.module.css';

type Change = (fn: (d: SiteDoc) => SiteDoc, key?: string | null) => void;
const WEIGHT_NAME: Record<number, string> = { 300: 'Léger', 400: 'Normal', 500: 'Moyen', 600: 'Demi-gras', 700: 'Gras', 800: 'Très gras', 900: 'Noir' };

/** A colour field (the house card: its code, its opacity, the eyedropper, the site's colours, the recent ones): a token
 *  shows its name, and « Détacher » writes its value in the field. */
export function ColorPick({ doc, label, noneLabel, value, onChange }: { doc: SiteDoc; label: string; noneLabel: string; value: string | undefined; onChange: (v: string | undefined, key?: string) => void }) {
  return <ColorPop doc={doc} label={label} noneLabel={noneLabel} value={value} onChange={onChange} />;
}

/** « Ressources »: the site's components, text styles, colours and media. */
export function Resources({ doc, change, sel, editing, onInsert, onEdit, onCreate, upload, onReplace, onPlace }: {
  doc: SiteDoc; change: Change; sel: string[]; editing: string | null;
  onInsert: (compId: string) => void; onEdit: (compId: string) => void; onCreate: () => void;
  upload: Upload;
  /** « Remplacer »: a new file everywhere this one was */
  onReplace: (url: string, f: File) => Promise<void>;
  /** a click on a media: put it on the page (where « Insérer » puts things) */
  onPlace: (m: MediaItem) => void;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [styleOpen, setStyleOpen] = useState<string | null>(null);
  const [colorOpen, setColorOpen] = useState<string | null>(null);
  const comps = componentsOf(doc);
  const one = sel.length === 1 ? doc.nodes[sel[0]!] : undefined;
  const fromText: StudioNode | undefined = one?.type === 'text' && !one.master ? one : undefined;
  return (
    <div className={e.res}>
      <section className={e.resSec} aria-label="Composants">
        <div className={e.resHead}><h3>Composants</h3>
          <button type="button" className={kit.iconbtn} aria-label="Créer un composant" title="Créer un composant (Ctrl Alt K)" disabled={!sel.length || !!editing} onClick={onCreate}><Icon name="plus" size={16} /></button>
        </div>
        {!comps.length ? <p className={e.resNote}>Sélectionnez un élément, puis Ctrl Alt K.</p> : (
          <ul className={e.resList}>
            {comps.map((c) => {
              const count = instancesOf(doc, c.id).length;
              return (
                <li key={c.id} className={e.resItem} data-on={editing === c.id || undefined}>
                  <Icon name="template" size={14} />
                  {renaming === c.id ? (
                    <input className={e.rename} autoFocus defaultValue={c.name} aria-label="Nom du composant" maxLength={60}
                      onBlur={(ev) => { const v = ev.target.value.trim(); if (v && v !== c.name) change((d) => renameComponent(d, c.id, v)); setRenaming(null); }}
                      onKeyDown={(ev) => { if (ev.key === 'Enter') (ev.target as HTMLInputElement).blur(); if (ev.key === 'Escape') setRenaming(null); }} />
                  ) : (
                    <button type="button" className={e.resName} onDoubleClick={() => setRenaming(c.id)} onClick={() => onEdit(c.id)} title="Modifier le composant">
                      <b>{c.name}</b><small>{count} instance{count > 1 ? 's' : ''}</small>
                    </button>
                  )}
                  <button type="button" className={kit.iconbtn} aria-label={`Insérer ${c.name}`} title={editing ? 'Pas dans un composant' : 'Insérer'} disabled={!!editing} onClick={() => onInsert(c.id)}><Icon name="plus" size={14} /></button>
                  <ActionMenu label={`Menu du composant ${c.name}`} items={[
                    { label: 'Modifier', icon: 'edit', onSelect: () => onEdit(c.id) },
                    { label: 'Renommer', icon: 'text', onSelect: () => setRenaming(c.id) },
                    { label: 'Supprimer', icon: 'trash', danger: true, onSelect: () => { if (window.confirm(`Supprimer « ${c.name} » ? Ses instances restent, détachées.`)) change((d) => removeComponent(d, c.id)); } },
                  ]} />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={e.resSec} aria-label="Styles de texte">
        <div className={e.resHead}><h3>Styles de texte</h3>
          <button type="button" className={kit.iconbtn} aria-label="Nouveau style de texte" title={fromText ? 'Nouveau style, depuis ce texte' : 'Nouveau style'}
            onClick={() => { const r = addTextStyle(doc, fromText); change(() => r.doc); setStyleOpen(r.id); }}><Icon name="plus" size={16} /></button>
        </div>
        {!doc.textStyles?.length ? <p className={e.resNote}>Aucun style.</p> : (
          <ul className={e.resList}>
            {doc.textStyles.map((t) => (
              <li key={t.id} className={e.resItem}>
                <span className={e.aa} style={{ fontFamily: fontFamily(t.font), fontWeight: t.weight }} aria-hidden="true">Aa</span>
                <button type="button" className={e.resName} onClick={() => setStyleOpen(t.id)}><b>{t.name}</b><small>{fontById(t.font)?.name ?? 'Poppins'} · {t.size ?? 16} px</small></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={e.resSec} aria-label="Couleurs">
        <div className={e.resHead}><h3>Couleurs</h3>
          <button type="button" className={kit.iconbtn} aria-label="Nouvelle couleur" title="Nouvelle couleur" onClick={() => { const r = addColor(doc); change(() => r.doc); setColorOpen(r.id); }}><Icon name="plus" size={16} /></button>
        </div>
        {!doc.colors?.length ? <p className={e.resNote}>Aucune couleur.</p> : (
          <ul className={e.resList}>
            {doc.colors.map((c) => (
              <li key={c.id} className={e.resItem}>
                <i className={e.swatch} style={{ background: c.value }} aria-hidden="true" />
                <button type="button" className={e.resName} onClick={() => setColorOpen(c.id)}><b>{c.name}</b><small>{c.value}</small></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Media doc={doc} change={change} upload={upload} onReplace={onReplace} onPlace={onPlace} />

      {styleOpen && textStyleOf(doc, styleOpen) ? <TextStyleSheet doc={doc} id={styleOpen} change={change} onClose={() => setStyleOpen(null)} /> : null}
      {colorOpen && doc.colors?.some((c) => c.id === colorOpen) ? <ColorSheet doc={doc} id={colorOpen} change={change} onClose={() => setColorOpen(null)} /> : null}
    </div>
  );
}

function TextStyleSheet({ doc, id, change, onClose }: { doc: SiteDoc; id: string; change: Change; onClose: () => void }) {
  const t = textStyleOf(doc, id)!;
  const set = (patch: Parameters<typeof updateTextStyle>[2], key?: string) => change((d) => updateTextStyle(d, id, patch), key ?? `ts-${id}-${Object.keys(patch).join()}`);
  const font = fontById(t.font) ?? fontById('poppins')!;
  const users = Object.values(doc.nodes).filter((n) => n.textStyle === id).length;
  const sizes = (b: 'tablet' | 'phone', k: keyof TextSizes, v: number | undefined) => set({ [b]: { ...t[b], [k]: v } });
  return (
    <Sheet title="Style de texte" sub={`${users} texte${users > 1 ? 's' : ''}`} onClose={onClose}>
      <div className={`${kit.root} ${e.settings}`}>
        <Row label="Nom"><Text label="Nom du style" value={t.name} onChange={(v) => set({ name: v })} /></Row>
        <p className={e.tsPreview} style={{ fontFamily: fontFamily(t.font), fontWeight: t.weight, fontSize: Math.min(t.size ?? 16, 44), lineHeight: t.line, letterSpacing: t.letter, color: colorValue(doc, t.color) }}>Le soin de votre peau</p>
        <Row label="Police"><Pick label="Police du style" value={t.font ?? 'poppins'} onChange={(v) => set({ font: v })} options={STUDIO_FONTS.map((f) => ({ value: f.id, label: f.name, font: fontFamily(f.id) }))} /></Row>
        <Row label="Graisse"><Pick label="Graisse du style" value={String(t.weight ?? 400)} onChange={(v) => set({ weight: Number(v) })} options={font.weights.map((w) => ({ value: String(w), label: `${WEIGHT_NAME[w] ?? w} · ${w}` }))} /></Row>
        <Row label="Taille">
          <div className={kit.cols4} style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
            {BREAKPOINTS.map((b) => (
              <Num key={b.id} label={`Taille du style : ${b.label}`} pre={b.id === 'base' ? 'O' : b.id === 'tablet' ? 'Ta' : 'Té'} min={6} max={400}
                value={b.id === 'base' ? t.size : t[b.id]?.size} placeholder={String(b.id === 'phone' ? t.tablet?.size ?? t.size ?? 16 : t.size ?? 16)}
                onChange={(v, key) => (b.id === 'base' ? set({ size: v }, key) : sizes(b.id, 'size', v))} />
            ))}
          </div>
        </Row>
        <Row label="Ligne · Lettres">
          <div className={kit.cols}>
            <Num label="Interligne du style" pre="H" unit="×" min={0.5} max={4} step={0.05} value={t.line} placeholder="1.4" onChange={(v, key) => set({ line: v }, key)} />
            <Num label="Interlettrage du style" pre="L" unit="px" min={-20} max={40} step={0.1} value={t.letter} placeholder="0" onChange={(v, key) => set({ letter: v }, key)} />
          </div>
        </Row>
        <Row label="Couleur"><ColorPick doc={doc} label="Couleur du style" noneLabel="Celle du parent" value={t.color} onChange={(v) => set({ color: v })} /></Row>
        <p className={kit.hint}>Modifié ici, modifié sur chaque texte.</p>
        <button type="button" className={`${kit.btn} ${kit.btnBlock}`} onClick={() => { if (window.confirm(`Supprimer « ${t.name} » ? Les textes gardent son apparence.`)) { change((d) => removeTextStyle(d, id)); onClose(); } }}><Icon name="trash" size={14} />Supprimer le style</button>
      </div>
    </Sheet>
  );
}

function ColorSheet({ doc, id, change, onClose }: { doc: SiteDoc; id: string; change: Change; onClose: () => void }) {
  const c = doc.colors!.find((x) => x.id === id)!;
  const uses = colorUses(doc, id);
  return (
    <Sheet title="Couleur" sub={`Utilisée ${uses} fois`} onClose={onClose}>
      <div className={`${kit.root} ${e.settings}`}>
        <Row label="Nom"><Text label="Nom de la couleur" value={c.name} onChange={(v) => change((d) => updateColor(d, id, { name: v }))} /></Row>
        <ColorBody label="Valeur de la couleur" value={c.value} tokens={false} onChange={(hex, key) => change((d) => updateColor(d, id, { value: hex.slice(0, 7).toUpperCase() }), key ?? `color-${id}`)} />
        <p className={kit.hint}>Modifiée ici, modifiée partout.</p>
        <button type="button" className={`${kit.btn} ${kit.btnBlock}`} onClick={() => { change((d) => removeColor(d, id)); onClose(); }}><Icon name="trash" size={14} />Supprimer la couleur</button>
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ « Médias » */
/** The site's images, videos and files: a click puts one on the page, a drag puts it where it is dropped (on the
 *  canvas), « Remplacer » changes it everywhere, « Supprimer » warns when it is used. Sent by the button or dropped
 *  here. */
function Media({ doc, change, upload, onReplace, onPlace }: { doc: SiteDoc; change: Change; upload: Upload; onReplace: (url: string, f: File) => Promise<void>; onPlace: (m: MediaItem) => void }) {
  const list = mediaOf(doc);
  const file = useRef<HTMLInputElement>(null);
  const swap = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0);
  const [over, setOver] = useState(false);
  const [ask, setAsk] = useState<string | null>(null);
  const [swapping, setSwapping] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  const [copied, setCopied] = useState('');
  useEffect(() => { if (!copied) return; const t = window.setTimeout(() => setCopied(''), 2000); return () => window.clearTimeout(t); }, [copied]);
  const send = async (files: File[]) => {
    const ok = files.filter((f) => /^(image\/(jpeg|png|webp)|video\/(mp4|webm)|application\/pdf)$/.test(f.type));
    if (!ok.length) { if (files.length) setRefused(true); return; }
    setRefused(false);
    setBusy((b) => b + ok.length);
    for (const f of ok) { await upload(f, f.type === 'application/pdf' ? 'file' : f.type.startsWith('video/') ? 'video' : 'image'); setBusy((b) => b - 1); }
  };
  return (
    <section className={e.resSec} aria-label="Médias" data-over={over || undefined}
      onDragOver={(ev) => { if (ev.dataTransfer.types.includes('Files')) { ev.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
      onDrop={(ev) => { ev.preventDefault(); setOver(false); void send([...ev.dataTransfer.files]); }}>
      <div className={e.resHead}><h3>Médias</h3>
        <button type="button" className={kit.iconbtn} aria-label="Envoyer des médias" title="Envoyer des images, des vidéos ou des PDF" onClick={() => file.current?.click()}><Icon name="upload" size={16} /></button>
        <input ref={file} type="file" hidden multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,application/pdf" aria-label="Choisir des médias" onChange={(ev) => { const fs = [...(ev.target.files ?? [])]; ev.target.value = ''; void send(fs); }} />
        <input ref={swap} type="file" hidden accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,application/pdf" aria-label="Choisir le nouveau média" onChange={async (ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; const u = swapping; setSwapping(null); if (f && u) { setBusy((b) => b + 1); await onReplace(u, f); setBusy((b) => b - 1); } }} />
      </div>
      {busy ? <div className={e.rainbowBar} role="progressbar" aria-label="Envoi en cours" /> : null}
      {refused ? <p className={e.resNote} role="status">Images, vidéos ou PDF seulement.</p> : null}
      {!list.length ? <p className={e.resNote}>Glissez des images, des vidéos ou des PDF ici.</p> : (
        <ul className={e.mediaList} aria-label="Médias du site">
          {list.map((m) => (
            <li key={m.url} className={e.mediaItem} draggable onDragStart={(ev) => { ev.dataTransfer.effectAllowed = 'copy'; ev.dataTransfer.setData('application/x-jehre-media', m.url); ev.dataTransfer.setData('text/uri-list', m.url); }}>
              <div className={e.mediaRow}>
                <button type="button" className={e.mediaThumb} data-kind={m.kind} aria-label={`Placer ${m.name}`} title={m.kind === 'file' ? 'Placer un lien vers ce fichier sur la page' : 'Placer sur la page (ou glisser sur le canevas)'} onClick={() => onPlace(m)}>
                  {m.kind === 'image' ? <img src={m.url} alt="" loading="lazy" draggable={false} /> : m.kind === 'file' ? <span className={e.pdfBadge} aria-hidden="true">PDF</span> : <Icon name="video" size={16} />}
                </button>
                <span className={e.resName} style={{ cursor: 'default' }}><b title={m.name}>{m.name}</b><small>{[weight(m.size), m.uses ? `utilisé ${m.uses} fois` : 'pas utilisé'].filter(Boolean).join(' · ')}</small></span>
                <ActionMenu label={`Menu du média ${m.name}`} items={[
                  ...(m.kind === 'file' ? [
                    { label: 'Ouvrir', icon: 'external' as const, onSelect: () => { window.open(m.url, '_blank', 'noopener'); } },
                    { label: copied === m.url ? 'Lien copié' : 'Copier le lien', icon: 'link' as const, onSelect: () => { void navigator.clipboard?.writeText(m.url).then(() => setCopied(m.url), () => setCopied('')); } },
                  ] : []),
                  { label: 'Remplacer', icon: 'refresh', onSelect: () => { setSwapping(m.url); swap.current?.click(); } },
                  { label: 'Supprimer', icon: 'trash', danger: true, onSelect: () => { if (m.uses) setAsk(m.url); else change((d) => removeMedia(d, m.url)); } },
                ]} />
              </div>
              {ask === m.url ? (
                <div className={e.mediaAsk} role="alertdialog" aria-label="Utilisé ailleurs">
                  <p><Icon name="alert" size={13} />Utilisé ailleurs ({m.uses} fois). Il disparaîtra de ces endroits.</p>
                  <div><button type="button" className={kit.btn} onClick={() => setAsk(null)}>Annuler</button><button type="button" className={`${kit.btn} ${kit.btnPrimary}`} onClick={() => { change((d) => removeMedia(d, m.url)); setAsk(null); }}>Supprimer</button></div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
