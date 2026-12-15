'use client';

import { useState, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { MAX_OPTIONS, MAX_VALUES, OPTION_NAMES, cleanOptions, labelOf, syncVariants, type ProductOption, type Variant } from '@/lib/variants';
import styles from './VariantEditor.module.css';

/* « Options » in a product's sheet: her options (Taille, Couleur, Longueur, Poids… any name), their values, then one
   line per combination with its price, its pieces in stock, « Rupture » and « Masquer ». */
export function VariantEditor({ options, variants, stock, basePrice, unit, onChange, onStock }: {
  options: ProductOption[]; variants: Variant[]; stock: Record<string, string>; basePrice: number; unit: string;
  onChange: (options: ProductOption[], variants: Variant[]) => void; onStock: (variantId: string, value: string) => void;
}) {
  // what she is typing for each option, before it becomes a value
  const [typing, setTyping] = useState<Record<number, string>>({});
  const set = (next: ProductOption[]) => {
    const kept = cleanOptions(next);
    onChange(next, kept.length ? syncVariants(kept, variants, basePrice) : []);
  };
  const addValue = (i: number) => {
    const words = (typing[i] ?? '').split(/[,;\n]/).map((w) => w.trim()).filter(Boolean);
    if (!words.length) return;
    set(options.map((o, k) => (k === i ? { ...o, values: [...o.values, ...words.filter((w) => !o.values.includes(w))].slice(0, MAX_VALUES) } : o)));
    setTyping((t) => ({ ...t, [i]: '' }));
  };
  const onKey = (i: number) => (e: KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addValue(i); } };
  const patch = (id: string, p: Partial<Variant>) => onChange(options, variants.map((v) => (v.id === id ? { ...v, ...p } : v)));

  return (
    <div className={styles.box}>
      <span className={styles.label}>Options <span className={styles.muted}>taille, couleur, poids…</span></span>
      {options.map((o, i) => (
        <div key={i} className={styles.option}>
          <div className={styles.optionHead}>
            <Field label={`Option ${i + 1}`} value={o.name} maxLength={30} placeholder="Taille" list="jehre-option-names"
              onChange={(e) => set(options.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
            <button type="button" className={styles.remove} aria-label={`Retirer l’option ${o.name || i + 1}`} onClick={() => set(options.filter((_, k) => k !== i))}><Icon name="trash" size={16} /></button>
          </div>
          {o.values.length ? (
            <ul className={styles.values} aria-label={`Choix de ${o.name || 'l’option'}`}>
              {o.values.map((v) => (
                <li key={v}>{v}<button type="button" aria-label={`Retirer ${v}`} onClick={() => set(options.map((x, k) => (k === i ? { ...x, values: x.values.filter((y) => y !== v) } : x)))}><Icon name="close" size={12} /></button></li>
              ))}
            </ul>
          ) : null}
          <div className={styles.add}>
            <Field label={`Valeurs de ${o.name || 'l’option'}`} value={typing[i] ?? ''} maxLength={120} placeholder={o.name === 'Couleur' ? 'Noir, Miel' : o.name === 'Poids' ? '250 g, 500 g' : 'S, M, L'}
              hint="Séparez par des virgules, ou Entrée." onKeyDown={onKey(i)} onChange={(e) => setTyping((t) => ({ ...t, [i]: e.target.value }))} />
            <Button variant="secondary" icon="plus" onClick={() => addValue(i)}>Ajouter</Button>
          </div>
        </div>
      ))}
      <datalist id="jehre-option-names">{OPTION_NAMES.map((n) => <option key={n} value={n} />)}</datalist>
      {options.length < MAX_OPTIONS ? (
        <Button variant="secondary" icon="plus" onClick={() => set([...options, { name: options.some((o) => o.name === 'Taille') ? '' : 'Taille', values: [] }])}>
          {options.length ? 'Ajouter une option' : 'Ajouter des options'}
        </Button>
      ) : null}

      {variants.length ? (
        <div className={styles.variants}>
          <span className={styles.label}>{variants.length} variante{variants.length > 1 ? 's' : ''} <span className={styles.muted}>prix et stock de chacune</span></span>
          <ul>
            {variants.map((v) => {
              const out = v.available === false || stock[v.id] === '0';
              return (
                <li key={v.id} className={styles.variant} data-hidden={v.hidden || undefined} data-out={(!v.hidden && out) || undefined}>
                  <div className={styles.vHead}>
                    <b>{labelOf(v)}</b>
                    {v.hidden ? <small>Masquée</small> : out ? <small className={styles.out}>Rupture</small> : null}
                  </div>
                  <div className={styles.vFields}>
                    <Field label="Prix" unit={unit} inputMode="numeric" value={String(v.price)} aria-label={`Prix de ${labelOf(v)}`}
                      onChange={(e) => patch(v.id, { price: Number(e.target.value.replace(/[^\d]/g, '')) || 0 })} />
                    <Field label="Stock" inputMode="numeric" placeholder="Sans limite" value={stock[v.id] ?? ''} aria-label={`Stock de ${labelOf(v)}`}
                      onChange={(e) => onStock(v.id, e.target.value.replace(/[^\d]/g, '').slice(0, 7))} />
                  </div>
                  <div className={styles.vActs}>
                    <button type="button" className={styles.chip} data-kind="out" aria-pressed={v.available === false} onClick={() => patch(v.id, { available: v.available === false ? undefined : false })}>
                      {v.available === false ? 'Remettre en vente' : 'Rupture de stock'}
                    </button>
                    <button type="button" className={styles.chip} data-kind="hide" aria-pressed={!!v.hidden} onClick={() => patch(v.id, { hidden: v.hidden ? undefined : true })}>
                      {v.hidden ? 'Afficher' : 'Masquer'}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
