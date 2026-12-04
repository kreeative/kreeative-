'use client';

import type { ReactNode } from 'react';
import { isContainer, type AppearFx, type Breakpoint, type Ease, type LoopFx, type ScrollFx, type SiteDoc, type StateFx, type Style, type StyleKey, type StudioNode } from '@/lib/studio/doc';
import { Group, Num, Pick, Row, Switch, kit } from './Kit';
import { ColorPick } from './Resources';
import e from './editor.module.css';

const APPEAR = [{ value: 'none', label: 'Aucune' }, { value: 'fade', label: 'Fondu' }, { value: 'up', label: 'Vers le haut' }, { value: 'down', label: 'Vers le bas' },
  { value: 'left', label: 'Vers la gauche' }, { value: 'right', label: 'Vers la droite' }, { value: 'scale', label: 'Zoom' }];
const EASES = [{ value: 'out', label: 'Douce' }, { value: 'ease', label: 'Normale' }, { value: 'inOut', label: 'Entrée et sortie' }, { value: 'in', label: 'Accélérée' }, { value: 'linear', label: 'Linéaire' }, { value: 'spring', label: 'Rebond' }];
const LOOPS = [{ value: 'none', label: 'Aucune' }, { value: 'float', label: 'Flotter' }, { value: 'pulse', label: 'Pulser' }, { value: 'spin', label: 'Tourner' }, { value: 'ticker', label: 'Défilant' }];
const SCROLLS = [{ value: 'none', label: 'Aucun' }, { value: 'fade', label: 'Fondu' }, { value: 'scale', label: 'Zoom' }];
const clean = <T extends object>(o: T): T | undefined => { const x = Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')) as T; return Object.keys(x).length ? x : undefined; };

/** « Effets »: first how it looks (`visual`: opacity, corners, shadows, blur), then how it moves: Apparition and
 *  Défilement per size (a dot when changed for this size); Survol, Appui and Boucle are the same at every size. */
export function EffectsGroup({ doc, n, s, base, bp, set, setBase, over, visual, visualOn }: {
  doc: SiteDoc; n: StudioNode; s: Style; base: Style; bp: Breakpoint;
  set: (p: Style, key?: string) => void; setBase: (p: Style, key?: string) => void; over: (k: StyleKey | StyleKey[]) => boolean;
  visual?: ReactNode; visualOn?: boolean;
}) {
  const a = s.appear, sc = s.scroll, loop = base.loop;
  const container = isContainer(n);
  const setA = (p: Partial<AppearFx>, key?: string) => set({ appear: { kind: a?.kind ?? 'fade', ...a, ...p } }, key);
  const setS = (p: Partial<ScrollFx>, key?: string) => set({ scroll: clean({ ...sc, ...p }) }, key);
  const setL = (p: Partial<LoopFx>, key?: string) => setBase({ loop: { kind: loop?.kind ?? 'float', ...loop, ...p } }, key);
  const on = !!(a && a.kind !== 'none') || !!base.hover || !!base.press || !!sc || !!(loop && loop.kind !== 'none');
  return (
    <Group title="Effets" open={on || !!visualOn}>
      {visual}
      {visual ? <div className={e.subHead}><span>Animations</span></div> : null}
      <Row label="Apparition" over={over('appear')}>
        <Pick label="Apparition" value={a?.kind ?? 'none'} options={APPEAR} onChange={(v) => set({ appear: v === 'none' && bp === 'base' ? undefined : { ...a, kind: v as AppearFx['kind'] } })} />
      </Row>
      {a && a.kind !== 'none' ? (
        <>
          <Row label="Durée · Délai" over={over('appear')}>
            <div className={kit.cols}>
              <Num label="Durée de l’apparition" pre="D" unit="ms" min={0} max={5000} step={50} value={a.dur} placeholder="600" onChange={(v, key) => setA({ dur: v }, key)} />
              <Num label="Délai de l’apparition" pre="R" unit="ms" min={0} max={5000} step={50} value={a.delay} placeholder="0" onChange={(v, key) => setA({ delay: v }, key)} />
            </div>
          </Row>
          <Row label="Courbe" over={over('appear')}><Pick label="Courbe de l’apparition" value={a.ease ?? 'out'} options={EASES} onChange={(v) => setA({ ease: v as Ease })} /></Row>
          <Row label="Répéter"><Switch label="À chaque passage" on={!!a.repeat} onChange={(v) => setA({ repeat: v || undefined })} /></Row>
          {container ? (
            <Row label="Décaler" over={over('stagger')}><Num label="Décaler les enfants" pre="↧" unit="ms" min={0} max={2000} step={10} value={s.stagger} placeholder="0" onChange={(v, key) => set({ stagger: v || undefined }, key)} /></Row>
          ) : null}
          {container && s.stagger ? <p className={kit.hint}>Les enfants apparaissent l’un après l’autre.</p> : null}
        </>
      ) : null}

      <StateRows doc={doc} title="Survol" fx={base.hover} dur={base.fxDur} ease={base.fxEase} onChange={(fx) => setBase({ hover: fx })} setBase={setBase} />
      <StateRows doc={doc} title="Appui" fx={base.press} onChange={(fx) => setBase({ press: fx })} setBase={setBase} />

      <Row label="Parallaxe" over={over('scroll')}>
        <Num label="Vitesse de parallaxe" pre="P" unit="%" min={-100} max={100} value={sc?.parallax} placeholder="0" onChange={(v, key) => setS({ parallax: v || undefined }, key)} />
      </Row>
      <Row label="Défilement" over={over('scroll')}>
        <Pick label="Effet lié au défilement" value={sc?.kind ?? 'none'} options={SCROLLS} onChange={(v) => setS({ kind: v === 'none' ? (bp === 'base' ? undefined : 'none') : v as ScrollFx['kind'] })} />
      </Row>
      {sc?.kind && sc.kind !== 'none' ? (
        <Row label="De · À" over={over('scroll')}>
          <div className={kit.cols}>
            <Num label="Valeur de départ" pre="De" unit="%" min={0} max={200} value={sc.from} placeholder={sc.kind === 'fade' ? '0' : '80'} onChange={(v, key) => setS({ from: v }, key)} />
            <Num label="Valeur d’arrivée" pre="À" unit="%" min={0} max={200} value={sc.to} placeholder="100" onChange={(v, key) => setS({ to: v }, key)} />
          </div>
        </Row>
      ) : null}
      {s.position !== 'sticky' ? null : <p className={kit.hint}>Collante : elle reste en haut en défilant.</p>}

      <Row label="Boucle">
        <Pick label="Boucle" value={loop?.kind ?? 'none'} options={LOOPS.filter((l) => l.value !== 'ticker' || container)} onChange={(v) => setBase({ loop: v === 'none' ? undefined : { ...loop, kind: v as LoopFx['kind'] } })} />
      </Row>
      {loop && loop.kind !== 'none' ? (
        <Row label="Durée"><Num label="Durée de la boucle" pre="D" unit="s" min={0.2} max={120} step={0.1} value={loop.dur} placeholder={loop.kind === 'ticker' ? '20' : loop.kind === 'spin' ? '8' : '3'} onChange={(v, key) => setL({ dur: v }, key)} /></Row>
      ) : null}
      {loop?.kind === 'ticker' ? <p className={kit.hint}>Ses enfants défilent sans fin.</p> : null}
      <p className={kit.hint}>Survol, appui et boucle : à toutes les tailles.</p>
    </Group>
  );
}

/** « Survol » or « Appui »: a switch, then what changes (the transition is shared). */
function StateRows({ doc, title, fx, dur, ease, onChange, setBase }: {
  doc: SiteDoc; title: string; fx: StateFx | undefined; dur?: number; ease?: Ease; onChange: (fx: StateFx | undefined) => void; setBase: (p: Style, key?: string) => void;
}) {
  const put = (p: Partial<StateFx>) => onChange({ ...fx, ...p });
  const lower = title.toLowerCase();
  return (
    <>
      <Row label={title}><Switch label={title} on={!!fx} onChange={(v) => onChange(v ? (title === 'Survol' ? { scale: 103 } : { scale: 97 }) : undefined)} /></Row>
      {fx ? (
        <>
          <Row label="Opacité · Éch.">
            <div className={kit.cols}>
              <Num label={`Opacité au ${lower}`} pre="O" unit="%" min={0} max={100} value={fx.opacity} placeholder="100" onChange={(v) => put({ opacity: v })} />
              <Num label={`Échelle au ${lower}`} pre="E" unit="%" min={10} max={300} value={fx.scale} placeholder="100" onChange={(v) => put({ scale: v })} />
            </div>
          </Row>
          <Row label="Rotation · X · Y">
            <div className={kit.cols4} style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
              <Num label={`Rotation au ${lower}`} pre="↻" unit="°" min={-360} max={360} value={fx.rotate} placeholder="0" onChange={(v) => put({ rotate: v })} />
              <Num label={`Décalage X au ${lower}`} pre="X" min={-400} max={400} value={fx.x} placeholder="0" onChange={(v) => put({ x: v })} />
              <Num label={`Décalage Y au ${lower}`} pre="Y" min={-400} max={400} value={fx.y} placeholder="0" onChange={(v) => put({ y: v })} />
            </div>
          </Row>
          <Row label="Fond"><ColorPick doc={doc} label={`Fond au ${lower}`} noneLabel="Inchangé" value={fx.fill} onChange={(v) => put({ fill: v })} /></Row>
          <Row label="Texte"><ColorPick doc={doc} label={`Texte au ${lower}`} noneLabel="Inchangé" value={fx.color} onChange={(v) => put({ color: v })} /></Row>
          <Row label="Ombre"><Num label={`Ombre au ${lower}`} pre="F" unit="px" min={0} max={120} value={fx.shadow} placeholder="0" onChange={(v) => put({ shadow: v })} /></Row>
          {title === 'Survol' ? (
            <>
              <Row label="Transition"><Num label="Durée de la transition" pre="D" unit="ms" min={0} max={3000} step={10} value={dur} placeholder="200" onChange={(v, key) => setBase({ fxDur: v }, key)} /></Row>
              <Row label="Courbe"><Pick label="Courbe de la transition" value={ease ?? 'ease'} options={EASES} onChange={(v) => setBase({ fxEase: v as Ease })} /></Row>
            </>
          ) : null}
        </>
      ) : null}
    </>
  );
}
