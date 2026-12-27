import type { ReactNode, RefObject } from 'react';
import { NB, plural, type Form, type Journey, type Line, type Model } from '@/lib/storefront';
import { plain, type Place } from '@/lib/address';
import { AddressField } from './AddressField';
import { Ico, Media, Price, Stepper } from './parts';
import type { Done, ProofBox } from './StoreFront';

/* The cart and the checkout, in Jehre's design: her name at the top, her photos, the order in a few steps. */

export type Go = (page: 'home' | 'product' | 'cart' | 'checkout', id?: string | null) => string;
export type Nav = (page: 'home' | 'cart' | 'checkout') => void;

const feeText = (m: Model, fee: number): string => (fee === 0 ? 'offerte' : m.money.price(fee));

/** The top bar: back to her site, her logo or her name, the bag. */
export function Header({ m, go, count }: { m: Model; go: Go; count: number }) {
  return (
    <header className="jst-head">
      <a className="jst-back" href={go('home')} data-jst-action="go" data-page="home" aria-label="Retour à la boutique"><Ico name="back" /><span>Boutique</span></a>
      <a className="jst-brand" href={go('home')} data-jst-action="go" data-page="home">
        {m.logo ? <img src={m.logo} alt={m.name} /> : <span>{m.name}</span>}
      </a>
      <a className="jst-bag" href={go('cart')} aria-label={'Panier' + (count ? ', ' + plural(count, 'article', 'articles') : '')}>
        <Ico name="bag" />{count ? <span className="jst-bag-n" aria-hidden="true">{count > 99 ? '99+' : count}</span> : null}
      </a>
    </header>
  );
}

function Row({ label, value, cls }: { label: ReactNode; value: ReactNode; cls?: string }) {
  return <div className={'jst-row' + (cls ? ' ' + cls : '')}><dt>{label}</dt><dd>{value}</dd></div>;
}

interface CartProps { m: Model; j: Journey; go: Go; nav: Nav; setQty: (id: string, delta: number) => void; remove: (id: string) => void }
export function CartView({ m, j, go, nav, setQty, remove }: CartProps) {
  if (!j.lines.length) {
    return (
      <div className="jst-wrap">
        <div className="jst-empty">
          <span className="jst-empty-ico" aria-hidden="true"><Ico name="bag" /></span>
          <h1 className="jst-title">Votre panier est vide</h1>
          <button type="button" className="jst-btn jst-btn--rainbow" onClick={() => nav('home')}><span>Voir la boutique</span></button>
        </div>
      </div>
    );
  }
  return (
    <div className="jst-wrap">
      <div className="jst-page-head"><h1 className="jst-title">Panier</h1><p className="jst-page-sub">{plural(j.count, 'article', 'articles')}</p></div>
      <div className="jst-grid">
        <ul className="jst-lines">{j.lines.map((l) => {
          const p = l.p;
          const pid = p.id.split('--')[0]!;
          return (
            <li key={p.id} className="jst-line">
              <a className="jst-line-media" aria-hidden="true" tabIndex={-1} href={go('product', pid)}><Media p={p} /></a>
              <div className="jst-line-body">
                <a className="jst-line-name" href={go('product', pid)}>{p.name || 'Produit'}</a>
                <p className="jst-line-unit">{m.money.price(p.price)}</p>
                <div className="jst-line-actions">
                  <Stepper n={l.qty} onDelta={(d) => setQty(p.id, d)} />
                  <button type="button" className="jst-remove" data-jst-action="remove" data-product={p.id} onClick={() => remove(p.id)}><Ico name="trash" /><span>Retirer</span></button>
                </div>
              </div>
              <p className="jst-line-total"><Price m={m} n={l.total} /></p>
            </li>
          );
        })}</ul>
        <aside className="jst-summary jst-cart-summary">
          <dl className="jst-rows"><Row label="Sous-total" value={<Price m={m} n={j.subtotal} />} cls="jst-row--total" /></dl>
          <p className="jst-note">Livraison calculée à l’étape suivante.</p>
          <button type="button" className="jst-btn jst-btn--rainbow jst-btn--block" onClick={() => nav('checkout')}><span>Passer au paiement</span></button>
          <a className="jst-link" href={go('home')} data-jst-action="go" data-page="home">Continuer mes achats</a>
        </aside>
      </div>
    </div>
  );
}

function MiniLine({ m, l }: { m: Model; l: Line }) {
  return (
    <li className="jst-mini">
      <Media p={l.p} cls="jst-mini-tile" extra={<span className="jst-mini-q" aria-label={'Quantité' + NB + ': ' + l.qty}>{l.qty}</span>} />
      <p className="jst-mini-name">{l.p.name || 'Produit'}</p>
      <p className="jst-mini-total"><Price m={m} n={l.total} /></p>
    </li>
  );
}

/** The order is recorded: its number, what to do next, in the page. */
export function DoneView({ done, text, back }: { done: Done; text: string; back: () => void }) {
  return (
    <div className="jst-wrap">
      <section className="jst-done" id="jst-done" aria-labelledby="jst-done-t">
        <h1 className="jst-title" id="jst-done-t" tabIndex={-1}>{done.title}</h1>
        <p className="jst-done-text" role="status">{text}</p>
        {done.actions}
        <button type="button" className="jst-ask" data-jb="done-back" onClick={back}><span>Revenir à la boutique</span></button>
      </section>
    </div>
  );
}

interface CheckoutProps {
  slug: string; m: Model; j: Journey; go: Go; nav: Nav; form: Form; setField: (k: keyof Form, v: string) => void; zoneErr: boolean;
  onOrder: () => void; ordering: boolean; onWa: (anchor: HTMLElement | null) => void; promo: ReactNode;
  phoneRef: RefObject<HTMLInputElement | null>; communeRef: RefObject<HTMLSelectElement | null>; proof: ProofBox | null; dueNow: number;
}
export function CheckoutView({ slug, m, j, go, nav, form: f, setField, zoneErr, onOrder, ordering, onWa, promo, phoneRef, communeRef, proof, dueNow }: CheckoutProps) {
  const uid = 'jst1-';
  if (!j.lines.length) {
    return (
      <div className="jst-wrap">
        <div className="jst-empty">
          <span className="jst-empty-ico" aria-hidden="true"><Ico name="bag" /></span>
          <h1 className="jst-title">Votre panier est vide</h1>
          <button type="button" className="jst-btn jst-btn--rainbow" onClick={() => nav('home')}><span>Voir la boutique</span></button>
        </div>
      </div>
    );
  }
  const noPay = !m.payments.length;
  const field = (id: string, label: string, control: ReactNode) => (
    <div className={'jst-field jst-field--' + id}><label className="jst-label" htmlFor={uid + id}>{label}</label>{control}</div>
  );
  const showErr = j.needZone && zoneErr;
  // the address she touched names one of the store's communes: it is chosen for her, unless she already chose one
  const onPlace = (p: Place) => {
    if (j.zone) return;
    const areas = p.areas.map(plain), z = m.zones.find((x) => areas.includes(plain(x.name)));
    if (z) setField('commune', z.name);
  };
  const commune = m.zones.length ? field('commune', 'Commune', <>
    <div className={'jst-select' + (showErr ? ' is-invalid' : '')}>
      <select ref={communeRef} className="jst-input" id={uid + 'commune'} data-jst-field="commune" value={j.zone ? j.zone.name : ''} onChange={(e) => setField('commune', e.target.value)}
        aria-invalid={showErr || undefined} aria-describedby={showErr ? uid + 'commune-err' : undefined}>
        {!j.zone && <option value="" disabled>Choisissez</option>}
        {m.zones.map((z) => <option key={z.name} value={z.name}>{z.name + ' · ' + feeText(m, z.fee)}</option>)}
      </select><Ico name="down" />
    </div>
    {showErr && <p className="jst-error" id={uid + 'commune-err'}>Choisissez votre commune.</p>}
  </>) : null;
  const fee = !j.zone ? <span className="jst-muted">{j.needZone ? 'À choisir' : 'À confirmer'}</span> : j.zone.fee === 0 ? <span>Offerte</span> : <Price m={m} n={j.zone.fee} />;
  const cod = !!j.pay && j.pay.key === 'cod';
  const label = proof ? 'Envoyer ma commande' : cod ? 'Confirmer la commande' : 'Commander · ' + m.money.price(j.total);
  return (
    <div className="jst-wrap">
      <div className="jst-page-head"><h1 className="jst-title">Paiement</h1></div>
      <div className="jst-grid">
        <div className="jst-co-main">
          {noPay ? <section className="jst-block"><p className="jst-note">{m.name} ne prend pas encore de commande en ligne.</p></section> : <>
            <section className="jst-block"><h2 className="jst-h2">Vos coordonnées</h2>
              <div className="jst-fields">
                {field('first', 'Nom', <input className="jst-input" id={uid + 'first'} type="text" autoComplete="name" maxLength={40} data-jst-field="first" value={f.first} onChange={(e) => setField('first', e.target.value)} />)}
                {field('phone', 'Téléphone WhatsApp', <input ref={phoneRef} className="jst-input" id={uid + 'phone'} type="tel" inputMode="tel" autoComplete="tel" maxLength={20} data-jst-field="phone" value={f.phone} onChange={(e) => setField('phone', e.target.value)} />)}
                {field('email', 'E-mail (pour la confirmation)', <input className="jst-input" id={uid + 'email'} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" maxLength={120} required data-jst-field="email" value={f.email || ''} onChange={(e) => setField('email', e.target.value)} />)}
              </div>
            </section>
            <section className="jst-block"><h2 className="jst-h2">Livraison</h2>
              <div className="jst-fields">{commune}
                <AddressField uid={uid} slug={slug} value={f.address} onChange={(v) => setField('address', v)} onPlace={onPlace} />
              </div>
            </section>
            <section className="jst-block"><h2 className="jst-h2">Paiement</h2>
              <div className="jst-pay" role="radiogroup" aria-label="Moyen de paiement">{m.payments.map((p) => {
                const on = !!j.pay && j.pay.key === p.key;
                return (
                  <button key={p.key} type="button" className={'jst-pay-opt' + (on ? ' is-on' : '')} role="radio" aria-checked={on} data-jst-action="pay" data-pay={p.key} onClick={() => setField('pay', p.key)}>
                    <span className="jst-radio" aria-hidden="true" />
                    <span className="jst-pay-body"><span className="jst-pay-label">{p.label}</span>{on && <span className="jst-pay-hint">{p.hint}</span>}</span>
                    <Ico name={p.icon} />
                  </button>
                );
              })}</div>
              {proof && <div className="jb-proof" id="jb-proof">
                <p className="jst-proof-amt"><span>{proof.rest > 0 ? 'Acompte' : 'À payer'} · {proof.label}</span><b>{m.money.price(proof.amount)}</b></p>
                {proof.rest > 0 && <p className="jb-proof__note">{'Le reste, ' + m.money.price(proof.rest) + ', se paie à la livraison.'}</p>}
                <ol className="jb-proof__steps">
                  <li><p>1. Envoyez le montant à ce numéro</p>
                    <div className="jb-proof__num"><b>{proof.number}</b><button className="jb-btn jb-btn--ghost" type="button" onClick={proof.copy}>{proof.copied ? 'Copié' : 'Copier'}</button></div></li>
                  <li><p>2. Ajoutez la capture du transfert</p>
                    <label className={'jb-proof__drop' + (proof.file ? ' has-file' : '')}>
                      <input type="file" accept="image/*" data-jb="proof-file" onChange={(e) => { proof.pick(e.target.files?.[0]); e.target.value = ''; }} />
                      {proof.file ? <><img src={proof.file} alt="Votre capture" /><span>Changer la capture</span></> : <span><Ico name="plus" />Ajouter la capture</span>}
                    </label></li>
                </ol>
                {proof.err && <p className="jb-payerr" role="alert">{proof.err}</p>}
              </div>}
            </section>
          </>}
        </div>
        <aside className="jst-summary jst-co-summary">
          <div className="jst-summary-head"><h2 className="jst-h2">Votre commande</h2><a className="jst-link" href={go('cart')}>Modifier</a></div>
          <ul className="jst-minis">{j.lines.map((l) => <MiniLine key={l.p.id} m={m} l={l} />)}</ul>
          <dl className="jst-rows">
            <Row label="Sous-total" value={<Price m={m} n={j.subtotal} />} />
            {m.zones.length > 0 && <Row label={'Livraison' + (j.zone ? ' · ' + j.zone.name : '')} value={fee} />}
            <Row label="Total" value={<Price m={m} n={j.total} />} cls="jst-row--total" />
            {dueNow > 0 && <Row label="Acompte à payer maintenant" value={<Price m={m} n={dueNow} />} />}
          </dl>
          {!noPay && <>
            {promo}
            <button type="button" className="jst-btn jst-btn--rainbow jst-btn--block" data-jst-action="order" data-jb={proof ? 'proof-send' : undefined} disabled={ordering || (!!proof && !proof.file)} aria-busy={ordering || undefined} onClick={() => onOrder()}>
              <span>{ordering ? 'Envoi…' : label}</span>
            </button>
          </>}
          <button type="button" className="jst-ask" data-jst-action="wa" onClick={(e) => onWa(e.currentTarget)}>
            <Ico name="chat" /><span>Une question{NB}? Écrire à la boutique</span>
          </button>
        </aside>
      </div>
    </div>
  );
}
