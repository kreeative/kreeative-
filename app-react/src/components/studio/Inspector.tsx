'use client';

import { useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { fontById } from '@/lib/fonts';
import { uploadPhoto, uploadVideo, UPLOAD_ERROR, VIDEO_ERROR } from '@/lib/media';
import { myUserId } from '@/lib/studio/api';
import {
  anchorsOf, blockOf, BREAKPOINTS, EMBED_LABEL, isContainer, isOverride, isShared, JEHRE_LABEL, pageLink, pageOf, pageRoot, parentOf, resetStyle, resolveStyle, setShared, setStyle, slugify,
  subtree, TYPE_LABEL, updateNode,
  type Breakpoint, type JehreBlock, type JehreRole, type SiteDoc, type Style, type StyleKey, type StudioNode,
} from '@/lib/studio/doc';
import { EMBED_HINT, embedSrc } from '@/lib/studio/embed';
import { iconLabel, searchIcons } from '@/lib/studio/iconNames';
import { activePromos, categoriesOf, currencyOf, productsOf, promoAmount, socialLinks, whatsappNumber, type StoreData } from '@/lib/studio/jehre';
import type { IconName } from '@/components/ui/icons';
import { fontFamily, STUDIO_FONTS } from '@/lib/studio/render';
import {
  addTextStyle, applyTextStyle, detachInstance, detachTextStyle, instanceOf, overridesOf, resetOverride, setVariant, textStyleAt, textStyleOf,
} from '@/lib/studio/assets';
import { Group, Num, Pick, Row, Seg, Switch, Text, kit } from './Kit';
import { ColorPick } from './Resources';
import { EffectsGroup } from './Effects';
import e from './editor.module.css';

const SIZE_MODES = [{ value: 'fixed', label: 'Fixe' }, { value: 'relative', label: 'Relative' }, { value: 'fill', label: 'Remplir' }, { value: 'fit', label: 'Ajuster' }];
const TAGS = [{ value: 'h1', label: 'Titre 1 (h1)' }, { value: 'h2', label: 'Titre 2 (h2)' }, { value: 'h3', label: 'Titre 3 (h3)' }, { value: 'h4', label: 'Titre 4 (h4)' }, { value: 'h5', label: 'Titre 5 (h5)' }, { value: 'h6', label: 'Titre 6 (h6)' }, { value: 'p', label: 'Paragraphe (p)' }];
const BOX_TAGS = [{ value: 'div', label: 'Bloc (div)' }, { value: 'header', label: 'En-tête (header)' }, { value: 'section', label: 'Section (section)' }, { value: 'nav', label: 'Menu (nav)' }, { value: 'footer', label: 'Pied de page (footer)' }];
const WEIGHT_NAME: Record<number, string> = { 300: 'Léger', 400: 'Normal', 500: 'Moyen', 600: 'Demi-gras', 700: 'Gras', 800: 'Très gras', 900: 'Noir' };

/** The style of the selection, for the size being edited. A value set on Tablette or Téléphone only changes that size
 *  (a dot before its label); « Réinitialiser » brings back the bigger size's values. */
export function Inspector({ doc, sel, bp, setBp, change, data, select, pageId, onPageSettings, onCode, onEditComp }: {
  doc: SiteDoc; sel: string[]; bp: Breakpoint; setBp: (b: Breakpoint) => void; change: (fn: (d: SiteDoc) => SiteDoc, key?: string | null) => void;
  data: StoreData | null; select: (ids: string[]) => void; pageId: string; onPageSettings: () => void;
  /** « Code »: the selected element's HTML and CSS */
  onCode: () => void;
  /** « Modifier le composant » */
  onEditComp: (compId: string) => void;
}) {
  const nodes = sel.map((i) => doc.nodes[i]).filter((n): n is StudioNode => !!n);
  const n = nodes[0];
  const overrides = bp !== 'base' ? nodes.filter((x) => x.style[bp] && Object.keys(x.style[bp]!).length).length : 0;
  const head = (
    <div className={e.inspHead}>
      <Seg label="Taille d’écran modifiée" value={bp} onChange={setBp}
        options={BREAKPOINTS.map((b) => ({ value: b.id, label: b.label, icon: b.id === 'base' ? 'desktop' as const : b.id === 'tablet' ? 'tablet' as const : 'phone' as const }))} />
      <p className={e.bpLine}>
        <span>{BREAKPOINTS.find((b) => b.id === bp)!.label}{bp === 'base' ? ' · 1200 px et plus' : bp === 'tablet' ? ' · 810 à 1199 px' : ' · moins de 810 px'}</span>
        {overrides ? <button type="button" className={`${kit.btn} ${kit.btnGhost}`} onClick={() => change((d) => resetStyle(d, sel, bp as Exclude<Breakpoint, 'base'>))}>Réinitialiser</button> : null}
      </p>
    </div>
  );
  const pageBtn = (
    <Group title="Page">
      <Row label="Page"><span className={kit.label} style={{ color: 'var(--jk-ink)' }}>{pageOf(doc, pageId).title}</span></Row>
      <button type="button" className={`${kit.btn} ${kit.btnBlock}`} onClick={onPageSettings}><Icon name="gear" size={14} />Réglages de la page</button>
    </Group>
  );
  if (!n) return <div>{head}{pageId.startsWith('comp:') ? null : pageBtn}<p className={e.nothing}>Sélectionnez un élément.</p></div>;

  const s = resolveStyle(n, bp);
  const parent = parentOf(doc, n.id);
  const ps = parent ? resolveStyle(parent, bp) : undefined;
  const ids = nodes.map((x) => x.id);
  const set = (patch: Style, key?: string) => change((d) => setStyle(d, ids, bp, patch), key ?? `style-${Object.keys(patch).join(',')}-${ids.join(',')}-${bp}`);
  const setBase = (patch: Style, key?: string) => change((d) => setStyle(d, ids, 'base', patch), key ?? `style-${Object.keys(patch).join(',')}-${ids.join(',')}-base`);
  /* an instance follows its component: only its place and size (its root), its texts, images, links, visibility */
  const inst = n.instance ? n : undefined;
  const part = !n.instance && !!n.master;
  const fixedStyle = nodes.some((x) => x.master);
  const ts = textStyleOf(doc, n.textStyle);
  const tsVals = ts ? textStyleAt(ts, bp) : {};
  const over = (k: StyleKey | StyleKey[]) => (Array.isArray(k) ? k : [k]).some((x) => nodes.some((m) => isOverride(m, bp, x)));
  const num = (label: string, k: StyleKey, o: { pre?: string; unit?: string; min?: number; max?: number; step?: number; ph?: string } = {}) => (
    <Num label={label} value={s[k] as number | undefined} pre={o.pre} unit={o.unit} min={o.min} max={o.max} step={o.step} placeholder={o.ph}
      onChange={(v, key) => set({ [k]: v } as Style, key)} />
  );
  const container = isContainer(n);
  const isPage = n.type === 'page';
  const layout = s.layout ?? 'none';
  const font = fontById(s.font ?? (isPage ? 'poppins' : undefined));
  const weights = (font ?? fontById('poppins')!).weights;

  return (
    <div key={ids.join(',')}>
      {head}
      <div className={e.selName}>
        <b>{nodes.length > 1 ? `${nodes.length} éléments` : n.name}</b><span>{inst ? 'Instance' : n.block ? 'Bloc Jehre' : n.embed ? EMBED_LABEL[n.embed.kind] : TYPE_LABEL[n.type]}</span>
      </div>
      {nodes.length === 1 && (inst || part) ? <ComponentGroup doc={doc} n={n} change={change} onEditComp={onEditComp} select={select} /> : null}

      {isPage ? pageBtn : null}
      {nodes.length === 1 ? <JehreGroup doc={doc} n={n} bp={bp} change={change} data={data} select={select} /> : null}
      {n.type === 'video' && nodes.length === 1 ? <VideoGroup n={n} change={change} /> : null}
      {n.type === 'embed' && nodes.length === 1 ? <EmbedGroup n={n} change={change} /> : null}
      {n.type === 'icon' && nodes.length === 1 && !fixedStyle ? <IconGroup doc={doc} n={n} s={s} set={set} over={over} change={change} /> : null}

      {!isPage ? (
        <Group title="Position">
          <Row label="Type" over={over('position')}>
            <Pick label="Position" value={s.position ?? 'relative'} onChange={(v) => {
              const p = v as Style['position'];
              set(p === 'relative' ? { position: undefined, left: undefined, top: undefined, right: undefined, bottom: undefined } : { position: p, left: s.left ?? 0, top: s.top ?? 0 });
            }} options={[{ value: 'relative', label: 'Dans le flux' }, { value: 'absolute', label: 'Absolue' }, { value: 'fixed', label: 'Fixe à l’écran' }, { value: 'sticky', label: 'Collante' }]} />
          </Row>
          {s.position && s.position !== 'relative' ? (
            <Row label="X · Y" over={over(['left', 'top'])}><div className={kit.cols}>{num('Gauche', 'left', { pre: 'X', unit: 'px' })}{num('Haut', 'top', { pre: 'Y', unit: 'px' })}</div></Row>
          ) : null}
        </Group>
      ) : null}

      {!isPage ? (
        <Group title="Taille">
          {(['width', 'height'] as const).map((dim) => {
            const mk = dim === 'width' ? 'widthMode' : 'heightMode';
            const mode = s[mk] ?? 'fit';
            return (
              <Row key={dim} label={dim === 'width' ? 'Largeur' : 'Hauteur'} over={over([mk, dim])}>
                <div className={kit.cols}>
                  <Pick label={dim === 'width' ? 'Largeur' : 'Hauteur'} value={mode} options={SIZE_MODES} onChange={(v) => {
                    const m = v as Style['widthMode'];
                    const el = (m === 'fixed' || m === 'relative') ? (s[dim] ?? (m === 'relative' ? 100 : dim === 'width' ? 240 : 160)) : undefined;
                    set({ [mk]: m, [dim]: m === 'relative' && (s[dim] ?? 0) > 100 ? 100 : el } as Style);
                  }} />
                  {mode === 'fixed' || mode === 'relative' ? num(dim === 'width' ? 'Largeur en chiffres' : 'Hauteur en chiffres', dim, { pre: dim === 'width' ? 'L' : 'H', unit: mode === 'relative' ? '%' : 'px', min: 0 }) : <span />}
                </div>
              </Row>
            );
          })}
          <Row label="Min · Max" over={over(['minW', 'maxW', 'minH', 'maxH'])}>
            <div className={kit.cols}>{num('Largeur min', 'minW', { pre: '↤', min: 0 })}{num('Largeur max', 'maxW', { pre: '↦', min: 0 })}</div>
          </Row>
          <Row label="" over={false}>
            <div className={kit.cols}>{num('Hauteur min', 'minH', { pre: '↥', min: 0 })}{num('Hauteur max', 'maxH', { pre: '↧', min: 0 })}</div>
          </Row>
        </Group>
      ) : null}

      {container && !fixedStyle ? (
        <Group title="Mise en page">
          <Row label="Type" over={over('layout')}>
            <Seg label="Mise en page" value={layout} onChange={(v) => set({ layout: v, ...(v === 'grid' && !s.columns ? { columns: 2 } : {}), ...(v === 'stack' && !s.direction ? { direction: 'column' } : {}) })}
              options={[{ value: 'none', label: 'Libre' }, { value: 'stack', label: 'Stack' }, { value: 'grid', label: 'Grille' }]} />
          </Row>
          {layout === 'stack' ? (
            <>
              <Row label="Direction" over={over('direction')}>
                <Seg label="Direction" value={s.direction ?? 'column'} onChange={(v) => set({ direction: v })} options={[{ value: 'row', label: 'Horizontale', icon: 'arrowRight' }, { value: 'column', label: 'Verticale', icon: 'arrowDown' }]} />
              </Row>
              <Row label="Distribution" over={over('distribute')}>
                <Pick label="Distribution" value={s.distribute ?? 'start'} onChange={(v) => set({ distribute: v as Style['distribute'] })}
                  options={[{ value: 'start', label: 'Au début' }, { value: 'center', label: 'Au centre' }, { value: 'end', label: 'À la fin' }, { value: 'between', label: 'Espacés' }, { value: 'around', label: 'Autour' }]} />
              </Row>
              <Row label="Alignement" over={over('align')}>
                <Pick label="Alignement" value={s.align ?? 'start'} onChange={(v) => set({ align: v as Style['align'] })}
                  options={[{ value: 'start', label: 'Début' }, { value: 'center', label: 'Centre' }, { value: 'end', label: 'Fin' }, { value: 'stretch', label: 'Étirer' }]} />
              </Row>
              <Row label="À la ligne" over={over('wrap')}><Switch label="Retour à la ligne" on={!!s.wrap} onChange={(v) => set({ wrap: v || undefined })} /></Row>
            </>
          ) : null}
          {layout === 'grid' ? (
            <>
              <Row label="Colonnes" over={over('columns')}>{num('Colonnes', 'columns', { min: 1, max: 12 })}</Row>
              <Row label="Alignement" over={over('align')}>
                <Pick label="Alignement" value={s.align ?? 'stretch'} onChange={(v) => set({ align: v as Style['align'] })}
                  options={[{ value: 'start', label: 'Début' }, { value: 'center', label: 'Centre' }, { value: 'end', label: 'Fin' }, { value: 'stretch', label: 'Étirer' }]} />
              </Row>
            </>
          ) : null}
          {layout !== 'none' ? <Row label="Espacement" over={over('gap')}>{num('Espacement', 'gap', { pre: '↔', unit: 'px', min: 0 })}</Row> : null}
          <Row label="Marges int." over={over(['padT', 'padR', 'padB', 'padL'])}>
            <div className={kit.cols4}>{num('Marge haut', 'padT', { min: 0, ph: '0' })}{num('Marge droite', 'padR', { min: 0, ph: '0' })}{num('Marge bas', 'padB', { min: 0, ph: '0' })}{num('Marge gauche', 'padL', { min: 0, ph: '0' })}</div>
          </Row>
        </Group>
      ) : null}

      {n.type !== 'text' && n.type !== 'image' && n.type !== 'icon' && n.type !== 'embed' && !fixedStyle ? (
        <Group title="Remplissage">
          <Row label="Couleur" over={over('fill')}><ColorPick doc={doc} label="Remplissage" noneLabel="Aucune" value={s.fill} onChange={(v) => set({ fill: v })} /></Row>
          <Row label="Image" over={over('bgImage')}><Text label="Image de fond (adresse)" placeholder="https://…" value={s.bgImage ?? ''} onChange={(v) => set({ bgImage: v.trim() || undefined })} /></Row>
          {s.bgImage ? <Row label="Ajustement" over={over('bgSize')}><Seg label="Ajustement de l’image de fond" value={s.bgSize ?? 'cover'} onChange={(v) => set({ bgSize: v })} options={[{ value: 'cover', label: 'Couvrir' }, { value: 'contain', label: 'Contenir' }]} /></Row> : null}
        </Group>
      ) : null}

      {n.type === 'image' && !(n.role === 'photo' && blockOf(doc, n.id)) && !fixedStyle ? <ImageGroup n={n} s={s} set={set} over={over} change={change} /> : null}
      {n.type === 'image' && n.role === 'photo' && blockOf(doc, n.id) ? (
        <Group title="Image">
          <p className={kit.hint}>La photo vient du produit.</p>
          <Row label="Ajustement" over={over('fit')}>
            <Seg label="Ajustement de l’image" value={s.fit ?? 'cover'} onChange={(v) => set({ fit: v })} options={[{ value: 'cover', label: 'Couvrir' }, { value: 'contain', label: 'Contenir' }]} />
          </Row>
        </Group>
      ) : null}

      {(n.type === 'text' || container) && !fixedStyle ? (
        <Group title="Texte" open={n.type === 'text' || isPage}>
          {n.type === 'text' && nodes.length === 1 ? (
            <Row label="Style">
              <div className={e.tokenRow}>
                <Pick label="Style de texte" value={n.textStyle && ts ? n.textStyle : ''} placeholder="Aucun" onChange={(v) => {
                  if (v === '__new') { const r = addTextStyle(doc, n); change(() => applyTextStyle(r.doc, [n.id], r.id)); return; }
                  change((d) => (v ? applyTextStyle(d, ids, v) : detachTextStyle(d, ids)));
                }} options={[{ value: '', label: 'Aucun' }, ...(doc.textStyles ?? []).map((t) => ({ value: t.id, label: t.name, font: fontFamily(t.font) })), { value: '__new', label: 'Nouveau style depuis ce texte' }]} />
                {ts ? <button type="button" className={kit.iconbtn} aria-label="Détacher le style" title="Détacher le style" onClick={() => change((d) => detachTextStyle(d, ids))}><Icon name="link" size={14} /></button> : null}
              </div>
            </Row>
          ) : null}
          <Row label="Police" over={over('font')}>
            <Pick label="Police" value={s.font ?? ''} placeholder={ts ? STUDIO_FONTS.find((f) => f.id === tsVals.font)?.name ?? 'Du style' : 'Celle du parent'} onChange={(v) => set({ font: v || undefined })}
              options={[...(isPage ? [] : [{ value: '', label: 'Celle du parent' }]), ...STUDIO_FONTS.map((f) => ({ value: f.id, label: f.name, font: fontFamily(f.id) }))]} />
          </Row>
          <Row label="Graisse" over={over('weight')}>
            <Pick label="Graisse" value={String(s.weight ?? '')} placeholder="Normal" onChange={(v) => set({ weight: v ? Number(v) : undefined })}
              options={[{ value: '', label: 'Celle du parent' }, ...weights.map((w) => ({ value: String(w), label: `${WEIGHT_NAME[w] ?? w} · ${w}` }))]} />
          </Row>
          <Row label="Taille" over={over('size')}>{num('Taille du texte', 'size', { pre: 'T', unit: 'px', min: 6, max: 400, ph: tsVals.size !== undefined ? String(tsVals.size) : undefined })}</Row>
          <Row label="Lettres · Ligne" over={over(['letter', 'line'])}>
            <div className={kit.cols}>{num('Interlettrage', 'letter', { pre: 'L', unit: 'px', min: -20, max: 40, step: 0.1, ph: String(tsVals.letter ?? 0) })}{num('Interligne', 'line', { pre: 'H', unit: '×', min: 0.5, max: 4, step: 0.05, ph: String(tsVals.line ?? 1.5) })}</div>
          </Row>
          <Row label="Alignement" over={over('textAlign')}>
            <Seg label="Alignement du texte" value={s.textAlign ?? 'left'} onChange={(v) => set({ textAlign: v })}
              options={[{ value: 'left', label: 'À gauche', icon: 'alignLeft' }, { value: 'center', label: 'Centré', icon: 'alignCenter' }, { value: 'right', label: 'À droite', icon: 'alignRight' }]} />
          </Row>
          <Row label="Couleur" over={over('color')}><ColorPick doc={doc} label="Couleur du texte" noneLabel={ts ? 'Celle du style' : 'Celle du parent'} value={s.color} onChange={(v) => set({ color: v })} /></Row>
          {ts ? <p className={kit.hint}>Style « {ts.name} » : vos valeurs ici passent devant.</p> : null}
          {n.type === 'text' ? (
            <Row label="Balise"><Pick label="Balise" value={n.tag ?? 'p'} options={TAGS} onChange={(v) => change((d) => updateNode(d, n.id, { tag: v as StudioNode['tag'] }))} /></Row>
          ) : null}
        </Group>
      ) : null}

      {!fixedStyle ? (
      <Group title="Apparence" open={!isPage}>
        <Row label="Coins" over={over('radius')}>{num('Coins', 'radius', { pre: '◜', unit: 'px', min: 0, ph: '0' })}</Row>
        <Row label="Bordure" over={over(['borderWidth', 'borderStyle'])}>
          <div className={kit.cols}>
            {num('Épaisseur de la bordure', 'borderWidth', { pre: 'B', unit: 'px', min: 0, max: 40, ph: '0' })}
            <Seg label="Style de la bordure" value={s.borderStyle ?? 'solid'} onChange={(v) => set({ borderStyle: v })} options={[{ value: 'solid', label: 'Plein' }, { value: 'dashed', label: 'Tirets' }]} />
          </div>
        </Row>
        {s.borderWidth ? <Row label="Couleur" over={over('borderColor')}><ColorPick doc={doc} label="Couleur de la bordure" noneLabel="Noir" value={s.borderColor} onChange={(v) => set({ borderColor: v })} /></Row> : null}
        <Row label="Ombre" over={over(['shadowX', 'shadowY', 'shadowBlur'])}>
          <div className={kit.cols4} style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>{num('Ombre X', 'shadowX', { pre: 'X', ph: '0' })}{num('Ombre Y', 'shadowY', { pre: 'Y', ph: '0' })}{num('Flou de l’ombre', 'shadowBlur', { pre: 'F', min: 0, ph: '0' })}</div>
        </Row>
        {s.shadowBlur || s.shadowX || s.shadowY ? <Row label="Couleur" over={over('shadowColor')}><ColorPick doc={doc} label="Couleur de l’ombre" noneLabel="Gris doux" value={s.shadowColor} onChange={(v) => set({ shadowColor: v })} /></Row> : null}
        <Row label="Opacité" over={over('opacity')}>{num('Opacité', 'opacity', { pre: 'O', unit: '%', min: 0, max: 100, ph: '100' })}</Row>
        {!isPage ? <Row label="Visible" over={over('visible')}><Switch label="Visible à cette taille" on={s.visible !== false} onChange={(v) => set({ visible: v ? undefined : false })} /></Row> : null}
        {container ? <Row label="Rogner" over={over('clip')}><Switch label="Rogner ce qui dépasse" on={!!s.clip} onChange={(v) => set({ clip: v || undefined })} /></Row> : null}
      </Group>
      ) : null}
      {inst && !part ? <Group title="Apparence"><Row label="Visible" over={over('visible')}><Switch label="Visible à cette taille" on={s.visible !== false} onChange={(v) => set({ visible: v ? undefined : false })} /></Row></Group> : null}

      {!isPage && !fixedStyle ? <EffectsGroup doc={doc} n={n} s={s} base={resolveStyle(n, 'base')} bp={bp} set={set} setBase={setBase} over={over} /> : null}

      {!isPage && !n.block && !n.role && nodes.length === 1 ? <LinkGroup doc={doc} n={n} pageId={pageId} change={change} container={container && !fixedStyle} /> : null}
      {!isPage && nodes.length === 1 && !n.role && !part ? <PlaceGroup doc={doc} n={n} pageId={pageId} change={change} /> : null}
      {!isPage && nodes.length === 1 ? (
        <Group title="Code" open={false}>
          <button type="button" className={`${kit.btn} ${kit.btnBlock}`} onClick={onCode}><Icon name="text" size={14} />Voir le code</button>
          <p className={kit.hint}>Son HTML et son CSS, en lecture seule.</p>
        </Group>
      ) : null}
      {parent && ps?.layout === 'none' && parent.type !== 'page' && !s.position ? <p className={e.nothing}>Astuce : dans un cadre, « Absolue » place l’élément librement.</p> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ « Lien », « Section » */
/** A link: to a page of the site (and a section of it: « faire défiler jusqu’à »), or to an address. */
function LinkGroup({ doc, n, pageId, change, container }: { doc: SiteDoc; n: StudioNode; pageId: string; change: Change; container: boolean }) {
  const pl = pageLink(n.href);
  const [mode, setMode] = useState<'page' | 'url'>(n.href && !pl ? 'url' : 'page');
  const setHref = (v: string) => change((d) => updateNode(d, n.id, { href: v || undefined }));
  const pages = doc.pages.filter((p) => p.kind !== 'product');
  const target = pl && doc.pages.some((p) => p.id === pl.page) ? pl.page : '';
  const anchors = target ? anchorsOf(doc, target) : [];
  return (
    <Group title="Lien" open={!!n.href}>
      <Row label="Vers">
        <Seg label="Type de lien" value={mode} onChange={(m) => { setMode(m); if ((m === 'page') !== !!pl && n.href) setHref(''); }}
          options={[{ value: 'page', label: 'Page' }, { value: 'url', label: 'Adresse' }]} />
      </Row>
      {mode === 'page' ? (
        <>
          <Row label="Page">
            <Pick label="Page du lien" value={target} placeholder="Aucune" onChange={(v) => setHref(v ? `page:${v}` : '')}
              options={[{ value: '', label: 'Aucune' }, ...pages.map((p) => ({ value: p.id, label: `${p.title}${p.id === pageId ? ' (cette page)' : ''}` }))]} />
          </Row>
          {target ? (
            <Row label="Section">
              <Pick label="Section du lien" value={pl?.anchor ?? ''} onChange={(v) => setHref(`page:${target}${v ? `#${v}` : ''}`)}
                options={[{ value: '', label: 'Haut de page' }, ...anchors.map((a) => ({ value: a.anchor, label: `${a.name} · #${a.anchor}` }))]} />
            </Row>
          ) : null}
          {target && !anchors.length ? <p className={kit.hint}>Une section : donnez-lui une ancre.</p> : null}
        </>
      ) : (
        <Row label="Adresse"><Text label="Lien (adresse)" placeholder="https://…" value={pl ? '' : n.href ?? ''} onChange={(v) => setHref(v.trim())} /></Row>
      )}
      {container ? <Row label="Balise"><Pick label="Balise" value={n.tag ?? 'div'} options={BOX_TAGS} onChange={(v) => change((d) => updateNode(d, n.id, { tag: v as StudioNode['tag'] }))} /></Row> : null}
    </Group>
  );
}

/** Its anchor (where a link « vers une section » goes) and, for a section of the page, « Sur toutes les pages ». */
function PlaceGroup({ doc, n, pageId, change }: { doc: SiteDoc; n: StudioNode; pageId: string; change: Change }) {
  const onPage = !!pageRoot(doc, pageId).children?.includes(n.id);
  const shared = isShared(doc, n.id);
  const setAnchor = (v: string) => {
    const base = slugify(v);
    const others = new Set(anchorsOf(doc, pageId).filter((a) => a.id !== n.id).map((a) => a.anchor));
    let a = base, i = 2;
    while (a && others.has(a)) a = `${base}-${i++}`;
    change((d) => updateNode(d, n.id, { anchor: a || undefined }));
  };
  return (
    <Group title="Ancre" open={!!n.anchor || shared}>
      <Row label="Nom"><Text label="Ancre de la section" placeholder="contact" value={n.anchor ?? ''} onChange={setAnchor} /></Row>
      {onPage ? <Row label="Partout"><Switch label="Sur toutes les pages" on={shared} onChange={(v) => change((d) => setShared(d, n.id, v, pageId))} /></Row> : null}
      {shared ? <p className={kit.hint}>Sur toutes les pages : modifié ici, modifié partout.</p> : null}
    </Group>
  );
}

function ImageGroup({ n, s, set, over, change }: { n: StudioNode; s: Style; set: (p: Style) => void; over: (k: StyleKey) => boolean; change: (fn: (d: SiteDoc) => SiteDoc) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function send(f: File) {
    setBusy(true); setErr('');
    const r = await uploadPhoto(f, myUserId());
    setBusy(false);
    if (r.ok) change((d) => updateNode(d, n.id, { src: r.url }));
    else setErr(UPLOAD_ERROR[r.error]);
  }
  return (
    <Group title="Image">
      <Row label="Source"><Text label="Adresse de l’image" placeholder="https://…" value={n.src ?? ''} onChange={(v) => change((d) => updateNode(d, n.id, { src: v.trim() }))} /></Row>
      <Row label="">
        <button type="button" className={`${kit.btn} ${kit.btnBlock}`} disabled={busy} onClick={() => file.current?.click()}><Icon name="upload" size={14} />{busy ? 'Envoi…' : 'Envoyer une image'}</button>
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="Choisir une image" onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) void send(f); }} />
      </Row>
      {err ? <p className={kit.hint} role="alert">{err}</p> : null}
      <Row label="Texte alt"><Text label="Texte alternatif" placeholder="Ce que montre l’image" value={n.alt ?? ''} onChange={(v) => change((d) => updateNode(d, n.id, { alt: v }))} /></Row>
      <Row label="Ajustement" over={over('fit')}>
        <Seg label="Ajustement de l’image" value={s.fit ?? 'cover'} onChange={(v) => set({ fit: v })} options={[{ value: 'cover', label: 'Couvrir' }, { value: 'contain', label: 'Contenir' }, { value: 'fill', label: 'Étirer' }]} />
      </Row>
    </Group>
  );
}

/* ------------------------------------------------------------------ « Bloc Jehre » */
type Change = (fn: (d: SiteDoc) => SiteDoc, key?: string | null) => void;
const RATIOS = [{ value: '1', label: '1:1' }, { value: '0.8', label: '4:5' }, { value: '0.75', label: '3:4' }, { value: '1.7778', label: '16:9' }];
const PARTS: { role: JehreRole; label: string }[] = [{ role: 'photo', label: 'Photo' }, { role: 'name', label: 'Nom' }, { role: 'price', label: 'Prix' }, { role: 'desc', label: 'Description' }, { role: 'gallery', label: 'Galerie' }, { role: 'add', label: 'Bouton' }];

/** What a block shows of her store. Her products, prices, photos and services are never changed here: they come from
 *  her dashboard. */
function JehreGroup({ doc, n, bp, change, data, select }: { doc: SiteDoc; n: StudioNode; bp: Breakpoint; change: Change; data: StoreData | null; select: (ids: string[]) => void }) {
  const blk = blockOf(doc, n.id);
  if (!blk?.block) return null;
  const b = blk.block;
  if (blk.id !== n.id) {
    return (
      <Group title="Bloc Jehre">
        <p className={kit.hint}>Partie du bloc « {JEHRE_LABEL[b.kind]} ».{n.role === 'name' || n.role === 'price' || n.role === 'desc' ? ' Ce texte vient du produit.' : ''}</p>
        <button type="button" className={`${kit.btn} ${kit.btnBlock}`} onClick={() => select([blk.id])}>Sélectionner le bloc</button>
      </Group>
    );
  }
  const f = data?.fiche ?? null;
  const setBlock = (patch: Partial<JehreBlock>) => change((d) => updateNode(d, blk.id, { block: { ...b, ...patch } }));
  const parts = subtree(doc, blk.id).map((i) => doc.nodes[i]!).filter((x) => x.role && x.id !== blk.id);
  const partOf = (r: JehreRole) => parts.filter((x) => x.role === r);
  const toggle = (r: JehreRole, on: boolean) => change((d) => partOf(r).reduce((acc, x) => updateNode(acc, x.id, { hidden: on ? undefined : true }), d));
  const products = productsOf(f);
  const store = !data ? 'Lecture de la boutique…' : f ? `${data.slug} · ${products.length} produit${products.length > 1 ? 's' : ''}` : `${data.slug} · non publiée`;
  const cards = b.kind === 'products' || b.kind === 'product';
  const photo = partOf('photo')[0];
  return (
    <Group title="Bloc Jehre">
      <Row label="Bloc"><span className={kit.label} style={{ color: 'var(--jk-ink)' }}>{JEHRE_LABEL[b.kind]}</span></Row>
      <Row label="Boutique"><span className={kit.label} title={store}>{store}</span></Row>
      {b.kind === 'products' ? (
        <>
          <Row label="Produits">
            <Pick label="Produits" value={b.source ?? 'all'} onChange={(v) => setBlock({ source: v as JehreBlock['source'], ...(v === 'category' && !b.category ? { category: categoriesOf(f)[0] ?? '' } : {}) })}
              options={[{ value: 'all', label: 'Tous les produits' }, { value: 'category', label: 'Une catégorie' }]} />
          </Row>
          {b.source === 'category' ? (
            <Row label="Catégorie">
              {categoriesOf(f).length
                ? <Pick label="Catégorie" value={b.category ?? ''} onChange={(v) => setBlock({ category: v })} options={categoriesOf(f).map((c) => ({ value: c, label: c }))} />
                : <Text label="Catégorie" placeholder="Nom de la catégorie" value={b.category ?? ''} onChange={(v) => setBlock({ category: v.trim() })} />}
            </Row>
          ) : null}
          <Row label="Nombre"><Num label="Nombre de produits" value={b.limit || undefined} min={0} max={60} placeholder="Tous" onChange={(v) => setBlock({ limit: v || undefined })} /></Row>
          <Row label="Colonnes">
            <div className={kit.cols4} style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
              {BREAKPOINTS.map((x) => (
                <Num key={x.id} label={`Colonnes : ${x.label}`} pre={x.id === 'base' ? 'O' : x.id === 'tablet' ? 'Ta' : 'Té'} value={resolveStyle(blk, x.id).columns} min={1} max={8}
                  onChange={(v, key) => change((d) => setStyle(d, [blk.id], x.id, { columns: v }), key ?? `cols-${x.id}`)} />
              ))}
            </div>
          </Row>
        </>
      ) : null}
      {b.kind === 'product' && b.current ? <p className={kit.hint}>Le produit de chaque page. Celui montré ici : Réglages de la page.</p> : null}
      {b.kind === 'product' && !b.current ? (
        <Row label="Produit">
          {products.length
            ? <Pick label="Produit" value={b.product ?? ''} placeholder="Choisir" onChange={(v) => setBlock({ product: v })} options={products.map((p) => ({ value: p.id, label: p.name }))} />
            : <span className={kit.label}>Aucun produit publié</span>}
        </Row>
      ) : null}
      {cards ? (
        <>
          {photo ? (
            <Row label="Format">
              <Seg label="Format de la photo" value={String(resolveStyle(photo, bp).aspect ?? '')} onChange={(v) => change((d) => setStyle(d, partOf('photo').map((x) => x.id), 'base', { aspect: Number(v), heightMode: 'fit' }))} options={RATIOS} />
            </Row>
          ) : null}
          {PARTS.filter((x) => partOf(x.role).length).map((x) => (
            <Row key={x.role} label={x.label}><Switch label={`Afficher : ${x.label}`} on={!partOf(x.role)[0]!.hidden} onChange={(v) => toggle(x.role, v)} /></Row>
          ))}
          <p className={kit.hint}>Les produits se gèrent dans le tableau de bord.</p>
        </>
      ) : null}
      {b.kind === 'cart' ? <p className={kit.hint}>Ouvre le panier Jehre de la boutique.</p> : null}
      {b.kind === 'booking' ? <p className={kit.hint}>Les étapes de réservation. Prestations et horaires : Jehre › Rendez-vous.</p> : null}
      {b.kind === 'appointment' ? <p className={kit.hint}>Le rendez-vous de la cliente, ouvert depuis son e-mail : voir, déplacer, annuler.</p> : null}
      {b.kind === 'hours' ? <p className={kit.hint}>Horaires et adresse : Jehre › Rendez-vous.</p> : null}
      {b.kind === 'services' ? (
        <Row label="Catégorie">
          <Pick label="Catégorie de prestations" value={b.category ?? ''} onChange={(v) => setBlock({ category: v || undefined })}
            options={[{ value: '', label: 'Toutes' }, ...[...new Set([...(data?.serviceCats ?? []), ...(b.category ? [b.category] : [])])].map((c) => ({ value: c, label: c }))]} />
        </Row>
      ) : null}
      {b.kind === 'promo' ? <PromoRows b={b} blk={blk} doc={doc} change={change} data={data} setBlock={setBlock} /> : null}
      {b.kind === 'reviews' ? <p className={kit.hint}>Les avis sont des textes de la page : modifiez-les sur la page.</p> : null}
      {b.kind === 'social' ? <p className={kit.hint}>{socialLinks(f).length ? socialLinks(f).map((x) => x.label).join(' · ') : 'Aucun réseau : le bloc reste caché.'} Réglage : Paramètres › Boutique.</p> : null}
      {b.kind === 'whatsapp' ? (
        <>
          <Row label="Numéro"><span className={kit.label}>{whatsappNumber(f) ? `+${whatsappNumber(f)}` : 'Aucun numéro'}</span></Row>
          <Row label="Message"><Text label="Premier message" placeholder="Bonjour !" value={b.message ?? ''} onChange={(v) => setBlock({ message: v.trim() || undefined })} /></Row>
          {!whatsappNumber(f) ? <p className={kit.hint}>Sans numéro, le bouton n’est pas publié.</p> : null}
        </>
      ) : null}
    </Group>
  );
}

function PromoRows({ b, blk, doc, change, data, setBlock }: { b: JehreBlock; blk: StudioNode; doc: SiteDoc; change: Change; data: StoreData | null; setBlock: (p: Partial<JehreBlock>) => void }) {
  const list = activePromos(data?.promos ?? []);
  const cur = currencyOf(data?.fiche ?? null);
  const text = subtree(doc, blk.id).map((i) => doc.nodes[i]!).find((x) => x.role === 'promo');
  return (
    <>
      <Row label="Code">
        {list.length
          ? <Pick label="Code promo" value={b.promo ?? ''} placeholder="Choisir" onChange={(v) => setBlock({ promo: v })} options={list.map((p) => ({ value: p.code, label: `${p.code} · ${promoAmount(p, cur)}` }))} />
          : <span className={kit.label}>Aucun code actif</span>}
      </Row>
      {text ? <Row label="Texte"><Text label="Texte du bandeau" value={text.text ?? ''} onChange={(v) => change((d) => updateNode(d, text.id, { text: v }))} /></Row> : null}
      <p className={kit.hint}>{'{remise}'} et {'{code}'} sont remplacés. Sans code actif, le bandeau n’est pas publié.</p>
    </>
  );
}

/* ------------------------------------------------------------------ a video, an embed, an icon */
function VideoGroup({ n, change }: { n: StudioNode; change: Change }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const o = n.video ?? {};
  const setO = (patch: Partial<NonNullable<StudioNode['video']>>) => change((d) => updateNode(d, n.id, { video: { ...o, ...patch } }));
  async function send(f: File) {
    setBusy(true); setErr('');
    const r = await uploadVideo(f, myUserId());
    setBusy(false);
    if (r.ok) change((d) => updateNode(d, n.id, { src: r.url }));
    else setErr(VIDEO_ERROR[r.error]);
  }
  return (
    <Group title="Vidéo">
      <Row label="Source"><Text label="Adresse de la vidéo (mp4)" placeholder="https://….mp4" value={n.src ?? ''} onChange={(v) => change((d) => updateNode(d, n.id, { src: v.trim() }))} /></Row>
      <Row label="">
        <button type="button" className={`${kit.btn} ${kit.btnBlock}`} disabled={busy} onClick={() => file.current?.click()}><Icon name="upload" size={14} />{busy ? 'Envoi…' : 'Envoyer une vidéo'}</button>
        <input ref={file} type="file" accept="video/mp4,video/webm" hidden aria-label="Choisir une vidéo" onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) void send(f); }} />
      </Row>
      {err ? <p className={kit.hint} role="alert">{err}</p> : null}
      <Row label="Lecture auto"><Switch label="Lecture automatique" on={!!o.autoplay} onChange={(v) => setO({ autoplay: v || undefined, ...(v ? { muted: true } : {}) })} /></Row>
      <Row label="En boucle"><Switch label="En boucle" on={!!o.loop} onChange={(v) => setO({ loop: v || undefined })} /></Row>
      <Row label="Sans le son"><Switch label="Sans le son" on={!!o.muted || !!o.autoplay} onChange={(v) => setO({ muted: v || undefined })} /></Row>
      <Row label="Commandes"><Switch label="Commandes" on={!!o.controls} onChange={(v) => setO({ controls: v || undefined })} /></Row>
    </Group>
  );
}

function EmbedGroup({ n, change }: { n: StudioNode; change: Change }) {
  const kind = n.embed?.kind ?? 'youtube';
  const url = n.embed?.url ?? '';
  const ok = !!embedSrc(kind, url);
  return (
    <Group title={EMBED_LABEL[kind]}>
      <Row label="Lien"><Text label={EMBED_HINT[kind]} placeholder={kind === 'maps' ? 'Adresse ou lien' : 'https://…'} value={url} onChange={(v) => change((d) => updateNode(d, n.id, { embed: { kind, url: v.trim() } }))} /></Row>
      <p className={kit.hint} role="status">{!url ? EMBED_HINT[kind] + '.' : ok ? 'Lien reconnu.' : 'Lien non reconnu.'}</p>
    </Group>
  );
}

function IconGroup({ doc, n, s, set, over, change }: { doc: SiteDoc; n: StudioNode; s: Style; set: (p: Style, key?: string) => void; over: (k: StyleKey | StyleKey[]) => boolean; change: Change }) {
  const [q, setQ] = useState('');
  const list = searchIcons(q).slice(0, 48);
  return (
    <Group title="Icône">
      <input className={kit.input} type="search" aria-label="Rechercher une icône" placeholder="Rechercher" value={q} onChange={(ev) => setQ(ev.target.value)} spellCheck={false} />
      <div className={e.iconGrid} role="group" aria-label="Icônes">
        {list.map((name) => (
          <button key={name} type="button" aria-label={`Icône ${iconLabel(name)}`} title={iconLabel(name)} aria-pressed={n.icon === name}
            onClick={() => change((d) => updateNode(d, n.id, { icon: name as IconName }))}><Icon name={name} size={18} /></button>
        ))}
      </div>
      <Row label="Taille" over={over(['width', 'height'])}>
        <Num label="Taille de l’icône" pre="T" unit="px" min={8} max={400} value={s.width} onChange={(v, key) => set({ widthMode: 'fixed', heightMode: 'fixed', width: v, height: v }, key)} />
      </Row>
      <Row label="Couleur" over={over('color')}><ColorPick doc={doc} label="Couleur de l’icône" noneLabel="Celle du parent" value={s.color} onChange={(v) => set({ color: v })} /></Row>
    </Group>
  );
}

/* ------------------------------------------------------------------ « Composant » */
const OVER_LABEL: Record<string, string> = { text: 'texte', src: 'image', alt: 'texte alt', href: 'lien', hidden: 'visibilité' };
/** An instance: its component, its look (« Défaut » or « Survol » held), what it changes, « Détacher ». A part of an
 *  instance: its text, image, link and visibility of its own; the rest is the component's. */
function ComponentGroup({ doc, n, change, onEditComp, select }: { doc: SiteDoc; n: StudioNode; change: Change; onEditComp: (id: string) => void; select: (ids: string[]) => void }) {
  const root = instanceOf(doc, n.id);
  if (!root?.instance) return null;
  const comp = doc.components?.[root.instance.of];
  const overs = overridesOf(doc, root.id);
  const mine = n.over ? Object.keys(n.over) : [];
  return (
    <Group title="Composant">
      <Row label="Composant"><span className={kit.label} style={{ color: 'var(--jk-ink)' }}>{comp?.name ?? '—'}</span></Row>
      {n.instance ? (
        <Row label="Variante">
          <Seg label="Variante de l’instance" value={n.instance.variant ?? 'default'} onChange={(v) => change((d) => setVariant(d, n.id, v === 'hover' ? 'hover' : undefined))}
            options={[{ value: 'default', label: 'Défaut' }, { value: 'hover', label: 'Survol' }]} />
        </Row>
      ) : null}
      {!n.instance && n.type === 'text' ? <Row label="Texte"><Text area label="Texte de cette instance" value={n.text ?? ''} onChange={(v) => change((d) => updateNode(d, n.id, { text: v }))} /></Row> : null}
      {!n.instance && n.type === 'image' ? <Row label="Image"><Text label="Image de cette instance" placeholder="https://…" value={n.src ?? ''} onChange={(v) => change((d) => updateNode(d, n.id, { src: v.trim() }))} /></Row> : null}
      {!n.instance ? <Row label="Visible"><Switch label="Visible dans cette instance" on={!n.hidden} onChange={(v) => change((d) => updateNode(d, n.id, { hidden: v ? undefined : true }))} /></Row> : null}
      {mine.length ? (
        <div className={e.inline}>
          <span className={kit.hint} style={{ flex: 1 }}>Remplacé : {mine.map((k) => OVER_LABEL[k] ?? k).join(', ')}.</span>
          <button type="button" className={kit.btn} onClick={() => change((d) => resetOverride(d, n.id))}>Rétablir</button>
        </div>
      ) : null}
      {n.instance && overs.length ? (
        <ul className={e.overList} aria-label="Remplacements">
          {overs.map((o) => <li key={o.id}><button type="button" onClick={() => select([o.id])}>{doc.nodes[o.id]?.name}</button><span>{o.keys.map((k) => OVER_LABEL[k] ?? k).join(', ')}</span></li>)}
        </ul>
      ) : null}
      <div className={kit.cols}>
        <button type="button" className={kit.btn} onClick={() => onEditComp(root.instance!.of)}><Icon name="edit" size={14} />Modifier</button>
        <button type="button" className={kit.btn} onClick={() => { change((d) => detachInstance(d, root.id)); select([root.id]); }}><Icon name="link" size={14} />Détacher</button>
      </div>
      <p className={kit.hint}>{n.instance ? 'Le style vient du composant : modifié là-bas, modifié partout.' : 'Partie du composant. Texte, image, lien et visibilité : propres à cette instance.'}</p>
    </Group>
  );
}
