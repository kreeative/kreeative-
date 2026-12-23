import { useEffect, useRef, useState } from 'react';
import { addressText, EMPTY_ADDRESS, type AddressParts, type Place } from '@/lib/address';
import { Ico } from './parts';

/* The delivery address: she types, addresses are proposed under the field; the one she touches fills the street or the
   neighbourhood, the city and the country, which she may correct, plus a landmark. Or she writes it all by hand. What she
   typed without choosing anything is kept as it is: an order never waits for a proposal. */
interface Props { uid: string; slug: string; value: string; onChange: (v: string) => void; onPlace: (p: Place) => void }

export function AddressField({ uid, slug, value, onChange, onPlace }: Props) {
  const [parts, setParts] = useState<AddressParts | null>(null);
  const [found, setFound] = useState<{ q: string; places: Place[] }>({ q: '', places: [] });
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const goTo = useRef<'line' | 'hint' | 'search' | null>(null);
  const lineRef = useRef<HTMLInputElement>(null), hintRef = useRef<HTMLInputElement>(null), searchRef = useRef<HTMLInputElement>(null);
  const q = value.trim(), listId = uid + 'address-list';

  useEffect(() => {
    if (parts || !open || q.length < 3) return;
    const stop = new AbortController();
    const t = setTimeout(() => {
      fetch('/b/' + slug + '/adresses.json?q=' + encodeURIComponent(q.slice(0, 80)), { signal: stop.signal })
        .then((r) => (r.ok ? r.json() : { places: [] }))
        .then((j: { places?: Place[] }) => { setFound({ q, places: Array.isArray(j.places) ? j.places : [] }); setAt(-1); }, () => { /* she writes it by hand */ });
    }, 280);
    return () => { clearTimeout(t); stop.abort(); };
  }, [q, open, parts, slug]);
  useEffect(() => {
    const w = goTo.current; goTo.current = null;
    (w === 'line' ? lineRef : w === 'hint' ? hintRef : w === 'search' ? searchRef : null)?.current?.focus();
  }, [parts]);

  const put = (p: AddressParts) => { setParts(p); onChange(addressText(p)); };
  const choose = (p: Place) => { goTo.current = 'hint'; setOpen(false); put({ ...EMPTY_ADDRESS, line: p.line, city: p.city, country: p.country }); onPlace(p); };
  const byHand = () => { goTo.current = 'line'; setOpen(false); put({ ...EMPTY_ADDRESS, line: q.slice(0, 80) }); };
  const again = () => { goTo.current = 'search'; setParts(null); setFound({ q: '', places: [] }); onChange(''); };

  if (parts) {
    const field = (k: keyof AddressParts, label: string, max: number, more: React.InputHTMLAttributes<HTMLInputElement> & { ref?: React.Ref<HTMLInputElement> } = {}) => (
      <div className={'jst-field jst-field--' + k}><label className="jst-label" htmlFor={uid + 'address-' + k}>{label}</label>
        <input className="jst-input" id={uid + 'address-' + k} type="text" maxLength={max} data-jst-field={'address-' + k} value={parts[k]} onChange={(e) => put({ ...parts, [k]: e.target.value })} {...more} />
      </div>
    );
    return (
      <div className="jst-address">
        {field('line', 'Rue ou quartier', 80, { ref: lineRef, autoComplete: 'street-address' })}
        <div className="jst-address-two">
          {field('city', 'Ville', 40, { autoComplete: 'address-level2' })}
          {field('country', 'Pays', 30, { autoComplete: 'country-name' })}
        </div>
        {field('hint', 'Repère', 40, { ref: hintRef, placeholder: 'Immeuble, étage, portail' })}
        <button type="button" className="jst-link jst-address-by" data-jst-action="address-search" onClick={again}><Ico name="search" /><span>Chercher une autre adresse</span></button>
      </div>
    );
  }

  const list = open && q.length >= 3 ? found.places : [];
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { setOpen(false); return; }
    if (!list.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((n) => (n + (e.key === 'ArrowDown' ? 1 : -1) + list.length + (n < 0 && e.key === 'ArrowUp' ? 1 : 0)) % list.length); }
    else if (e.key === 'Enter' && list[at]) { e.preventDefault(); choose(list[at]); }
  };
  return (
    <div className="jst-field jst-field--address" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <label className="jst-label" htmlFor={uid + 'address'}>Adresse</label>
      <div className="jst-seek">
        <Ico name="pin" />
        <input ref={searchRef} className="jst-input" id={uid + 'address'} type="text" maxLength={200} placeholder="Tapez votre rue ou votre quartier" data-jst-field="address" autoComplete="off" value={value}
          role="combobox" aria-expanded={list.length > 0} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={list[at] ? listId + '-' + at : undefined}
          onFocus={() => setOpen(true)} onChange={(e) => { setOpen(true); onChange(e.target.value); }} onKeyDown={onKey} />
      </div>
      {list.length > 0 && <div className="jst-places">
        <ul id={listId} role="listbox" aria-label="Adresses proposées">{list.map((p, i) => (
          <li key={[p.line, p.city, p.country].join('|')} id={listId + '-' + i} role="option" aria-selected={i === at} className={i === at ? 'is-on' : undefined}
            onMouseDown={(e) => e.preventDefault()} onClick={() => choose(p)}>
            <Ico name="pin" /><span><b>{p.line || p.city}</b><small>{[p.line ? p.city : '', p.country].filter(Boolean).join(', ')}</small></span>
          </li>
        ))}</ul>
        <p className="jst-places-by">© OpenStreetMap</p>
      </div>}
      <button type="button" className="jst-link jst-address-by" data-jst-action="address-hand" onMouseDown={(e) => e.preventDefault()} onClick={byHand}><span>Écrire l’adresse à la main</span></button>
    </div>
  );
}
