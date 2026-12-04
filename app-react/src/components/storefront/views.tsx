import type { ReactNode, RefObject } from 'react';
import { NB, fr, plural, type Form, type Journey, type Line, type Model } from '@/lib/storefront';
import { Steps, type Go } from './chrome';

export type Nav = (page: 'home' | 'cart' | 'checkout') => void;
import { Btn, Ico, Media, PayChips, Price, Stepper, pname } from './parts';

/* The cart and the checkout pages, element for element the current site's render.js pageCart and pageCheckout. */

const feeText = (m: Model, fee: number | null): string => (fee === 0 ? 'offerte' : fee === null ? 'à confirmer' : m.money.price(fee));

function Row({ label, value, cls }: { label: ReactNode; value: ReactNode; cls?: string }) {
  return <div className={'jst-row' + (cls ? ' ' + cls : '')}><dt>{label}</dt><dd>{value}</dd></div>;
}

interface CartProps { m: Model; j: Journey; go: Go; nav: Nav; setQty: (id: string, delta: number) => void; remove: (id: string) => void }
export function CartView({ m, j, go, nav, setQty, remove }: CartProps) {
  const top = (
    <div className="jst-page-head">
      <a className="jst-back" href={go('home')} data-jst-action="go" data-page="home"><Ico name="back" /><span>Retour à la boutique</span></a>
      <h1 className="jst-h jst-page-title">Votre panier</h1>
      {j.lines.length > 0 && <p className="jst-page-sub">{plural(j.count, 'article', 'articles')}</p>}
    </div>
  );
  if (!j.lines.length) {
    return (
      <div className="jst-wrap jst-cart">{top}
        <div className="jst-cart-empty">
          <span className="jst-empty-ico" aria-hidden="true"><Ico name="bag" /></span>
          <p className="jst-h jst-cart-empty-title">Votre panier est vide</p>
          <p className="jst-cart-empty-text">{m.products.length ? 'Parcourez la boutique et ajoutez vos coups de cœur.' : 'Ajoutez vos produits dans l’éditeur' + NB + ': vos clients pourront les mettre au panier.'}</p>
          <Btn label="Continuer mes achats" size="lg" arrow onClick={() => nav('home')} />
        </div>
      </div>
    );
  }
  return (
    <div className="jst-wrap jst-cart">{top}
      <div className="jst-cart-grid">
        <ul className="jst-lines">{j.lines.map((l) => {
          const p = l.p;
          return (
            <li key={p.id} className="jst-line">
              <a className="jst-line-media" aria-hidden="true" tabIndex={-1} href={go('product', p.id)}><Media m={m} p={p} cls="jst-line-tile" /></a>
              <div className="jst-line-body">
                <div className="jst-line-top">
                  <div className="jst-line-info">
                    {p.category && <p className="jst-line-cat">{p.category}</p>}
                    <a className="jst-line-name" href={go('product', p.id)}>{pname(p)}</a>
                    <p className="jst-line-unit">{typeof p.price === 'number' ? m.money.price(p.price) + ' l’unité' : 'Prix à venir'}</p>
                  </div>
                  <p className="jst-line-total"><Price m={m} n={typeof p.price === 'number' ? l.total : null} /></p>
                </div>
                <div className="jst-line-actions">
                  <Stepper n={l.qty} label="Quantité" onDelta={(d) => setQty(p.id, d)} />
                  <button type="button" className="jst-remove" data-jst-action="remove" data-product={p.id} onClick={() => remove(p.id)}><Ico name="close" /><span>Retirer</span></button>
                </div>
              </div>
            </li>
          );
        })}</ul>
        <aside className="jst-summary jst-cart-summary">
          <h2 className="jst-h jst-summary-title">Récapitulatif</h2>
          <dl className="jst-rows"><Row label={<>Sous-total<span className="jst-row-sub">{plural(j.count, 'article', 'articles')}</span></>} value={<Price m={m} n={j.subtotal} />} cls="jst-row--total" /></dl>
          <p className="jst-note"><Ico name="truck" /><span>Frais de livraison calculés à l’étape suivante.</span></p>
          <Btn label="Passer au paiement" size="lg" block icon="lock" cls="jst-next" onClick={() => nav('checkout')} />
          <a className="jst-link jst-continue" href={go('home')} data-jst-action="go" data-page="home">Continuer mes achats</a>
          <div className="jst-summary-pay"><p className="jst-label"><Ico name="shield" /><span>Paiement sécurisé</span></p><PayChips m={m} /></div>
        </aside>
      </div>
    </div>
  );
}

function Totals({ m, j }: { m: Model; j: Journey }) {
  const z = j.zone;
  const fee = !z ? <span className="jst-price is-empty">{j.needZone ? 'À choisir' : 'À confirmer'}</span>
    : z.fee === 0 ? <span className="jst-price jst-free">Offerte</span>
    : z.fee === null ? <span className="jst-price is-empty">À confirmer</span> : <Price m={m} n={z.fee} />;
  return (
    <dl className="jst-rows">
      <Row label="Sous-total" value={<Price m={m} n={j.subtotal} />} />
      <Row label={<>Livraison{z && <span className="jst-row-sub">{z.name}</span>}</>} value={fee} />
      <Row label="Total" value={<Price m={m} n={j.total} />} cls="jst-row--total" />
    </dl>
  );
}
function MiniLine({ m, l }: { m: Model; l: Line }) {
  const p = l.p;
  return (
    <li className="jst-mini">
      <Media m={m} p={p} cls="jst-mini-tile" extra={<span className="jst-mini-q" aria-label={'Quantité' + NB + ': ' + l.qty}>{l.qty}</span>} />
      <div className="jst-mini-body"><p className="jst-mini-name">{pname(p)}</p>
        <p className="jst-mini-unit">{typeof p.price === 'number' ? l.qty + NB + '×' + NB + m.money.price(p.price) : 'Prix à venir'}</p>
      </div>
      <p className="jst-mini-total"><Price m={m} n={typeof p.price === 'number' ? l.total : null} /></p>
    </li>
  );
}

interface CheckoutProps {
  m: Model; j: Journey; go: Go; nav: Nav; form: Form; setField: (k: keyof Form, v: string) => void; zoneErr: boolean;
  peek: boolean; setPeek: (open: boolean) => void; onOrder: () => void; ordering: boolean; onWa: (anchor: HTMLElement | null) => void;
  promo: ReactNode; phoneRef: RefObject<HTMLInputElement | null>; communeRef: RefObject<HTMLSelectElement | null>; orderRef: RefObject<HTMLButtonElement | null>;
}
export function CheckoutView({ m, j, go, nav, form: f, setField, zoneErr, peek, setPeek, onOrder, ordering, onWa, promo, phoneRef, communeRef, orderRef }: CheckoutProps) {
  const uid = 'jst1-';
  const title = <h1 className="jst-h jst-page-title">Finaliser ma commande</h1>;
  if (!j.lines.length) {
    return (
      <div className="jst-wrap jst-co"><Steps active={2} go={go} />{title}
        <div className="jst-empty"><Ico name="spark" /><p>Votre panier est vide. Ajoutez un produit pour passer commande.</p></div>
        <div className="jst-co-alone"><Btn label="Retour à la boutique" size="lg" onClick={() => nav('home')} /></div>
      </div>
    );
  }
  const noPay = !m.payments.length;
  const recap = <><ul className="jst-mini-lines">{j.lines.map((l) => <MiniLine key={l.p.id} m={m} l={l} />)}</ul><Totals m={m} j={j} /></>;
  const peekBar = m.device === 'phone' && !noPay ? (
    <details className="jst-co-peek" open={peek} onToggle={(e) => setPeek((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="jst-co-peek-bar">
        <span className="jst-co-peek-bag"><Ico name="bag" /><span className="jst-co-peek-n" aria-hidden="true">{j.count > 99 ? '99+' : j.count}</span></span>
        <span className="jst-co-peek-label"><span className="jst-co-peek-show">Voir ma commande</span><span className="jst-co-peek-hide">Masquer ma commande</span>
          <span className="jst-vh">{' (' + plural(j.count, 'article', 'articles') + ')'}</span></span>
        <Price m={m} n={j.total} /><Ico name="down" cls="jst-co-peek-chev" />
      </summary>
      <div className="jst-co-peek-body">{recap}</div>
    </details>
  ) : null;
  const field = (id: string, label: string, control: ReactNode, help?: string) => (
    <div className={'jst-field jst-field--' + id}><label className="jst-label" htmlFor={uid + id}>{label}</label>{control}{help && <p className="jst-help">{help}</p>}</div>
  );
  const block = (n: number, heading: string, body: ReactNode) => (
    <section className="jst-co-block"><h2 className="jst-co-h"><span className="jst-co-n" aria-hidden="true"><span className="jst-co-n0">0</span>{n}</span><span>{heading}</span></h2>{body}</section>
  );
  const contact = block(1, 'Vos coordonnées', <div className="jst-fields">
    {field('first', 'Prénom', <input className="jst-input" id={uid + 'first'} type="text" autoComplete="given-name" maxLength={40} placeholder={'Ex.' + NB + ': Awa'} data-jst-field="first" value={f.first} onChange={(e) => setField('first', e.target.value)} />)}
    {field('phone', 'Numéro WhatsApp', <div className="jst-input-group"><span className="jst-prefix" aria-hidden="true">+225</span>
      <input ref={phoneRef} className="jst-input" id={uid + 'phone'} type="tel" inputMode="tel" autoComplete="tel-national" maxLength={20} placeholder="07 07 12 34 56" data-jst-field="phone" value={f.phone} onChange={(e) => setField('phone', e.target.value)} /></div>,
    'Pour confirmer la commande et suivre la livraison.')}
  </div>);
  const showErr = j.needZone && zoneErr;
  const commune = m.zones.length ? field('commune', 'Commune', <>
    <div className={'jst-select' + (j.zone ? '' : ' is-empty') + (showErr ? ' is-invalid' : '')}>
      <select ref={communeRef} className="jst-input" id={uid + 'commune'} data-jst-field="commune" value={j.zone ? j.zone.name : ''} onChange={(e) => setField('commune', e.target.value)}
        aria-invalid={showErr || undefined} aria-describedby={showErr ? uid + 'commune-err' : undefined}>
        {!j.zone && <option value="" disabled>Choisissez votre commune</option>}
        {m.zones.map((z) => <option key={z.name} value={z.name}>{z.name + ' — ' + feeText(m, z.fee)}</option>)}
      </select><Ico name="down" />
    </div>
    {showErr && <p className="jst-error" id={uid + 'commune-err'}><Ico name="pin" /><span>Choisissez votre commune{NB}: elle fixe les frais de livraison.</span></p>}
  </>) : null;
  const eta = j.needZone
    ? <p className="jst-eta is-empty"><Ico name="clock" /><span>Choisissez votre commune pour voir les frais et le délai.</span></p>
    : <p className="jst-eta"><Ico name="clock" /><span>Livraison estimée{NB}: <b>sous 24{NB}h{j.zone ? ' à ' + j.zone.name : ''}</b>, du lundi au samedi.</span></p>;
  const delivery = block(2, 'Livraison', <>{commune}
    {field('address', 'Adresse et repère', <textarea className="jst-input jst-textarea" id={uid + 'address'} rows={3} maxLength={240} placeholder={'Quartier, repère' + NB + ': ex. près de la pharmacie'} data-jst-field="address" value={f.address} onChange={(e) => setField('address', e.target.value)} />)}
    {eta}</>);
  const payBlock = block(3, 'Paiement', <div className="jst-pay" role="radiogroup" aria-label="Moyen de paiement">{m.payments.map((p) => {
    const on = !!j.pay && j.pay.key === p.key;
    return (
      <button key={p.key} type="button" className={'jst-pay-opt' + (on ? ' is-on' : '')} role="radio" aria-checked={on} data-jst-action="pay" data-pay={p.key} onClick={() => setField('pay', p.key)}>
        <span className="jst-radio" aria-hidden="true" />
        <span className="jst-pay-body"><span className="jst-pay-label">{p.label}</span>{p.hint && <span className="jst-pay-hint">{fr(p.hint)}</span>}</span>
        <span className="jst-pay-ico" aria-hidden="true"><Ico name={p.icon} /></span>
      </button>
    );
  })}</div>);
  const main = noPay
    ? <div className="jst-co-main"><div className="jst-co-none"><span className="jst-empty-ico" aria-hidden="true"><Ico name="chat" /></span>
        <p className="jst-h jst-co-none-title">Le paiement en ligne arrive bientôt</p>
        <p>Passez votre commande sur WhatsApp{NB}: {m.name} vous répond et vous indique comment payer.</p></div></div>
    : <div className="jst-co-main">{contact}{delivery}{payBlock}</div>;
  const cod = !!j.pay && j.pay.key === 'cod';
  const label = cod ? 'Confirmer la commande' : 'Payer ' + m.money.price(j.needZone ? j.subtotal : j.total) + (j.needZone ? ' + livraison' : '');
  let note = '';
  if (cod) note = j.needZone ? 'Vous paierez le livreur à la réception, livraison comprise.' : 'Vous paierez ' + m.money.price(j.total) + ' au livreur, à la réception.';
  else if (j.pay && j.pay.key === 'card') note = 'Vous saisirez votre carte sur la page sécurisée de notre partenaire.';
  else if (j.pay) note = 'Vous recevrez une demande ' + (j.needZone ? 'de paiement' : 'de ' + m.money.price(j.total)) + ' sur votre téléphone (' + j.pay.label + '). Validez-la avec votre code secret' + NB + ': ne le donnez jamais, ni au vendeur ni au livreur.';
  return (
    <div className="jst-wrap jst-co"><Steps active={2} go={go} />{peekBar}{title}
      <div className={'jst-co-grid' + (noPay ? ' is-nopay' : '')}>{main}
        <div className="jst-co-side">
          <aside className="jst-summary jst-co-summary">
            <div className="jst-summary-head"><h2 className="jst-h jst-summary-title">Votre commande</h2><a className="jst-link" href={go('cart')}>Modifier</a></div>
            {recap}
          </aside>
          <div className="jst-co-actions">
            {!noPay && <>
              {promo}
              <button ref={orderRef} type="button" className="jst-btn jst-btn--lg jst-btn--block jst-pay-btn" data-jst-action="order" disabled={ordering} aria-busy={ordering || undefined} onClick={() => onOrder()}>
                <Ico name={cod ? 'check' : 'lock'} /><span className="jst-btn-label">{label}</span>
              </button>
              <p className="jst-pay-note">{note}</p>
              <p className="jst-or"><span>ou</span></p>
            </>}
            <button type="button" className={'jst-btn jst-btn--lg jst-btn--block' + (noPay ? '' : ' jst-btn--ghost')} data-jst-action="wa" onClick={(e) => onWa(e.currentTarget)}>
              <Ico name="chat" /><span className="jst-btn-label">Commander sur WhatsApp</span>
            </button>
            {!noPay && <p className="jst-trust"><Ico name="shield" /><span>Paiement traité par un partenaire agréé par la BCEAO. Jehre ne garde jamais votre argent.</span></p>}
          </div>
        </div>
      </div>
    </div>
  );
}
