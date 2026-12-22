'use client';

import { forwardRef, useImperativeHandle, useState, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { MAX_OPTIONS, MAX_VALUES, OPTION_NAMES, cleanOptions, labelOf, syncVariants, type ProductOption, type Variant } from '@/lib/variants';
import styles from './VariantEditor.module.css';

/* « Options » in a product's sheet: her options (Taille, Couleur, Longueur, Poids… any name), their values, then one
   line per combination with its price, its pieces in stock, « Rupture » and « Masquer ». */
/** `flush()`: the values she typed without Entrée become values (the sheet calls it as it saves) */
export interface VariantEditorHandle { flush: () => ProductOption[] }

export const VariantEditor = forwardRef<VariantEditorHandle, {
  options: ProductOption[]; variants: Variant[]; stock: Record<string, string>; basePrice: number; unit: string;
  /** her saved options (page « Options »): one tap adds one with all its values */
  saved?: ProductOption[];
  onChange: (options: ProductOption[], variants: Variant[]) => void; onStock: (variantId: string, value: string) => void;
}>(function VariantEditor({ options, variants, stock, basePrice, unit, saved = [], onChange, onStock }, ref) {
  // what she is typing for each option, before it becomes a value
  const [typing, setTyping] = useState<Record<number, string>>({});
  const set = (next: ProductOption[]) => {
    const kept = cleanOptions(next);
    onChange(next, kept.length ? syncVariants(kept, variants, basePrice) : []);
  };
  // what she typed in each « Valeurs » field, joined to its option's values (nothing she wrote is lost)
  const withTyped = (list: ProductOption[]) => list.map((o, k) => {
    const words = (typing[k] ?? '').split(/[,;\n]/).map((w) => w.trim()).filter(Boolean);
    return words.length ? { ...o, values: [...o.values, ...words.filter((w) => !o.values.includes(w))].slice(0, MAX_VALUES) } : o;
  });
  const flush = () => {
    const next = withTyped(options);
    if (Object.values(typing).some((t) => t.trim())) { set(next); setTyping({}); }
    return next;
  };
  useImperativeHandle(ref, () => ({ flush }));
  const addValue = (i: number) => {
    const words = (typing[i] ?? '').split(/[,;\n]/).map((w) => w.trim()).filter(Boolean);
    if (!words.length) return;
    set(options.map((o, k) => (k === i ? { ...o, values: [...o.values, ...words.filter((w) => !o.values.includes(w))].slice(0, MAX_VALUES) } : o)));
    setTyping((t) => ({ ...t, [i]: '' }));
  };
  // a saved option not yet on this product, added with all its values (she takes away the ones she does not sell)
  const same = (a: string, b: string) => a.trim().toLocaleLowerCase('fr') === b.trim().toLocaleLowerCase('fr');
  const offer = saved.filter((o) => !options.some((x) => same(x.name, o.name)));
  const applySaved = (o: ProductOption) => {
    const blank = options.findIndex((x) => !x.name.trim() && !x.values.length);
    const next = blank >= 0 ? options.map((x, k) => (k === blank ? { name: o.name, values: o.values.slice(0, MAX_VALUES) } : x)) : [...options, { name: o.name, values: o.values.slice(0, MAX_VALUES) }];
    set(withTyped(next).slice(0, MAX_OPTIONS)); setTyping({});
  };
  // a name she writes that is one of her saved options: its values come with it
  const rename = (i: number, name: string) => {
    // only while its values are none, or still those of the saved option it was (she has not chosen her own yet)
    const o = options[i], was = o ? saved.find((x) => same(x.name, o.name)) : undefined;
    const untouched = !!o && !(typing[i] ?? '').trim() && (!o.values.length || (!!was && was.values.join('|') === o.values.join('|')));
    const hit = untouched ? saved.find((x) => same(x.name, name)) : undefined;
    set(options.map((x, k) => (k !== i ? x : hit ? { name: hit.name, values: hit.values.slice(0, MAX_VALUES) } : { ...x, name })));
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
              onChange={(e) => rename(i, e.target.value)} />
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
      <datalist id="jehre-option-names">{[...saved.map((o) => o.name), ...OPTION_NAMES.filter((n) => !saved.some((o) => same(o.name, n)))].map((n) => <option key={n} value={n} />)}</datalist>
      {offer.length && options.filter((o) => o.name.trim() || o.values.length).length < MAX_OPTIONS ? (
        <div className={styles.saved} role="group" aria-label="Vos options">
          <span className={styles.muted}>Vos options</span>
          {offer.map((o) => (
            <button key={o.name} type="button" className={styles.savedChip} onClick={() => applySaved(o)} aria-label={`Ajouter ${o.name} : ${o.values.join(', ')}`}>
              <Icon name="plus" size={14} /><b>{o.name}</b><small>{o.values.slice(0, 3).join(', ')}{o.values.length > 3 ? '…' : ''}</small>
            </button>
          ))}
        </div>
      ) : null}
      {options.length < MAX_OPTIONS ? (
        <Button variant="secondary" icon="plus" onClick={() => { const name = options.some((o) => same(o.name, 'Taille')) ? '' : 'Taille', hit = name ? saved.find((x) => same(x.name, name)) : undefined;
          set([...withTyped(options), { name, values: hit ? hit.values.slice(0, MAX_VALUES) : [] }]); setTyping({}); }}>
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
});
