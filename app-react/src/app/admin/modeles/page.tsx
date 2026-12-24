'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAdmin } from '@/components/admin/AdminContext';
import { PageHead } from '@/components/admin/AdminShell';
import { useSave } from '@/components/admin/useSave';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Field, TextArea } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { Modal } from '@/components/ui/Modal';
import { ChoiceCard } from '@/components/ui/ChoiceCard';
import { money } from '@/lib/format';
import { converted, payNote, useZone, zprice } from '@/lib/zone';
import { CUSTOM_FROM, CUSTOM_SITES, INSTALL_CAD, INSTALL_EXTRA, INSTALL_EXTRA_CAD, MODELS, SHOP_OPTION_CAD, SHOP_OPTION_LATER_CAD, SHOP_OPTION_LATER_PRICE, SHOP_OPTION_PRICE, askTeam, buyModel, editorSite, installPrice, modelBySlug, modelPreview, modelThumb, withModel, type Model } from '@/lib/models';
import { createStore, saveFiche, storeName, storeUrl } from '@/lib/stores';
import { Icon } from '@/components/ui/Icon';
import { SiteShot } from '@/components/admin/SiteShot';
import { isApp } from '@/lib/app';
import { Empty } from '@/components/admin/Empty';
import { myReferralOffer, type ReferralOffer } from '@/lib/referral';
import styles from './modeles.module.css';

type Way = 'self' | 'install' | 'custom';
const NOTE: Record<Way, string> = {
  self: 'Payé une seule fois. L’abonnement de la boutique est à part.',
  install: 'Vous remplissez le formulaire, vous le lisez et le signez, puis vous payez. Ensuite, vous envoyez vos photos et vos textes.',
  custom: 'Rien à payer maintenant. On vous écrit sur WhatsApp pour fixer l’appel.',
};
const ACTION: Record<Way, string> = { self: 'Payer par carte', install: 'Remplir le formulaire', custom: 'Demander un appel' };

/** The designer models: a site drawn for one trade, paid once. Same cards and same words as the current dashboard. */
export default function ModelsPage() {
  const app = isApp();      // in the app: her site and the models she already has, nothing to buy
  const z = useZone();
  const { account, store, reload, models: owned, model: current } = useAdmin();
  const { busy, problem, write } = useSave();
  const [open, setOpen] = useState<Model | null>(null);
  const [message, setMessage] = useState<{ tone: 'ok' | 'info'; text: string; edit?: boolean } | null>(null);
  const [arriving, setArriving] = useState('');
  // a seller who has her site sees HER shop here; all the models come under « Voir plus de modèles »
  const [all, setAll] = useState(false);
  // her friend's offer (−10 % on her model, applied by the payment server): shown near the prices
  const [offer, setOffer] = useState<ReferralOffer | null>(null);
  useEffect(() => { let on = true; if (!app) void myReferralOffer().then((o) => { if (on) setOffer(o); }); return () => { on = false; }; }, [app]);
  const less = (n: number) => Math.round(n * 0.9);
  const now = useRef({ owned, store, current });
  now.current = { owned, store, current };

  // Back from the card payment. The payment server writes the purchase a moment after the card is accepted: the
  // account is read again until the model is in it, then it is put on her store (made for her if she has none yet),
  // so the site she just bought is in her account at once, ready to edit.
  useEffect(() => {
    if (!arriving) return;
    let on = true;
    const m = modelBySlug(arriving)!;
    void (async () => {
      for (let i = 0; on && i < 10 && !now.current.owned.includes(arriving); i++) { await new Promise((r) => setTimeout(r, i ? 2500 : 0)); if (on) { await reload(); await new Promise((r) => setTimeout(r, 60)); } }
      if (!on) return;
      if (!now.current.owned.includes(arriving)) { setArriving(''); setMessage({ tone: 'info', text: `Paiement reçu. Le modèle ${m.name} arrive dans votre compte dans un instant : rechargez la page.` }); return; }
      // a buyer without a store got one when her account was read again (AdminContext); here the model is only
      // put on a store she already had, when it is not the one in use
      await new Promise((r) => setTimeout(r, 60));
      const st = now.current.store;
      if (st && now.current.current !== arriving) { await saveFiche(st, withModel(st.fiche, arriving, now.current.current)); await reload(); }
      if (!on) return;
      setArriving(''); setMessage({ tone: 'ok', text: `Paiement reçu. Le modèle ${m.name} est à vous, il est dans votre compte.`, edit: true });
    })();
    return () => { on = false; };
  }, [arriving]);   // eslint-disable-line react-hooks/exhaustive-deps
  // back from the card payment (?modele=ok&nom=…), or sent here to choose one model (?choisir=…)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const paid = q.get('modele'), m = modelBySlug(q.get('nom') ?? q.get('choisir') ?? '');
    if (paid === 'ok') { if (m) { setMessage({ tone: 'info', text: `Paiement reçu. Nous mettons le modèle ${m.name} dans votre compte…` }); setArriving(m.slug); } else setMessage({ tone: 'ok', text: 'Paiement reçu. Votre modèle est à vous.' }); }
    else if (paid === 'annule') setMessage({ tone: 'info', text: 'Paiement annulé. Rien n’a été prélevé.' });
    else if (m && !isApp()) { setOpen(m); setAll(true); }
    if (q.has('tous') && !isApp()) setAll(true);
    if (paid || q.has('choisir')) window.history.replaceState(null, '', window.location.pathname);
  }, []);

  const close = useCallback(() => setOpen(null), []);

  async function use(m: Model) {
    if (busy || !owned.includes(m.slug) || current === m.slug) return;
    // she bought it before having a store: her store is made now, with this model
    if (!store) { if (await createStore(account.storeName || 'Ma boutique', m.slug)) { await reload(); setMessage({ tone: 'ok', text: `Votre boutique utilise maintenant le modèle ${m.name}.`, edit: true }); } return; }
    if (await write(withModel(store.fiche, m.slug, current))) setMessage({ tone: 'ok', text: `Votre boutique utilise maintenant le modèle ${m.name}.`, edit: true });
  }

  const notices = (<>
      {message ? <div className={styles.notice}><Notice tone={message.tone} action={message.edit ? <ButtonLink href={store ? `/admin/editeur/?b=${store.id}` : '/admin/editeur/'} icon="edit">Modifier mon site</ButtonLink> : undefined}>{message.text}</Notice></div> : null}
      {problem ? <div className={styles.notice}><Notice tone="error">{problem === 'conflict' ? 'Votre boutique a été modifiée ailleurs. Rechargez la page, puis réessayez.' : 'Le modèle n’a pas pu être enregistré. Vérifiez votre connexion, puis réessayez.'}</Notice></div> : null}
  </>);
  const mineNow = current ? modelBySlug(current) : undefined;
  if (store && mineNow && !all && !arriving) {
    const others = MODELS.filter((m) => owned.includes(m.slug) && m.slug !== mineNow.slug);
    const url = storeUrl(store, current);
    return (
      <>
        <PageHead title="Ma boutique" sub={storeName(store)} />
        {notices}
        <div className={styles.mineWrap}>
        <section className={styles.mine} aria-label="Votre site">
          <a className={styles.mineShot} href={`/admin/editeur/?b=${store.id}`} aria-label="Modifier mon site">
            <SiteShot url={url} published={!!store.published} draft={editorSite(store.slug, mineNow.slug)} slug={store.slug} fiche={store.fiche} thumb={modelThumb(mineNow.slug)} name={storeName(store)} />
          </a>
          <div className={styles.mineBody}>
            <p className={styles.mineState} data-on={store.published ? '' : undefined}><i aria-hidden="true" />{store.published ? 'En ligne' : 'Pas encore en ligne'}</p>
            <p className={styles.mineName}>Modèle {mineNow.name}</p>
            <p className={styles.kind}>{url.replace(/^https:\/\//, '')}</p>
            <div className={styles.mineActs}>
              <ButtonLink href={`/admin/editeur/?b=${store.id}`} icon="edit">Modifier mon site</ButtonLink>
              <ButtonLink variant="secondary" href={url} target="_blank" rel="noopener" icon="eye">Voir ma boutique</ButtonLink>
            </div>
          </div>
        </section>
        <div className={styles.mineSide}>
        <ul className={styles.mineLinks} aria-label="Réglages de la boutique">
          {([['/admin/produits/', 'tag', 'Produits', 'Photos, prix, catégories'], ['/admin/branding/', 'brush', 'Branding', 'Logo, couleurs, boutons'], ['/admin/paiements/', 'wallet', 'Paiements', 'Wave, Stripe, mobile money'], ['/admin/domaine/', 'link', 'Adresse du site', 'Votre nom de domaine']] as const).map(([href, icon, title, sub]) => (
            <li key={href}><a href={href}><span aria-hidden="true"><Icon name={icon} size={20} /></span><span><b>{title}</b><small>{sub}</small></span><Icon name="chevron" size={16} /></a></li>
          ))}
        </ul>
        {others.length ? (
          <section className={styles.mineOthers} aria-label="Vos autres modèles">
            <h2>Vos autres modèles</h2>
            <ul>{others.map((m) => <li key={m.slug}><span>{m.name}<small>{m.kind}</small></span><Button variant="secondary" busy={busy} onClick={() => void use(m)}>Utiliser</Button></li>)}</ul>
          </section>
        ) : null}
        {app ? null : <button type="button" className={styles.more} onClick={() => { setAll(true); window.scrollTo(0, 0); }}><Icon name="template" size={18} />Voir plus de modèles<Icon name="chevron" size={16} /></button>}
        </div>
        </div>
      </>
    );
  }

  return (
    <>
      {store && mineNow ? <button type="button" className={styles.backMine} onClick={() => { setAll(false); window.scrollTo(0, 0); }}><Icon name="back" size={16} />Ma boutique</button> : null}
      <PageHead title={app ? 'Vos modèles' : 'Modèles de designer'} sub={app ? undefined : owned.length > 1
        ? 'Les modèles achetés sont à vous : passez de l’un à l’autre quand vous voulez, vos textes et vos photos sont gardés pour chacun.'
        : 'Un site dessiné pour votre métier, payé une seule fois. Vous le remplissez vous-même, ou notre équipe l’installe pour vous.'} />
      {notices}
      {offer ? <p className={styles.offer}><Icon name="discount" size={18} /><span><b>−10 % offerts par {offer.name}</b>, jusqu’au {new Date(offer.expiresAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</span></p> : null}

      {app && !owned.length ? <Empty icon="template" title="Aucun modèle pour l’instant">Les modèles de votre compte s’affichent ici.</Empty> : null}
      <ul className={styles.grid}>
        {MODELS.filter((m) => !app || owned.includes(m.slug)).map((m) => {
          const mine = owned.includes(m.slug);
          return (
            <li key={m.slug} className={styles.card} data-tier={m.tier}>
              <a className={styles.shot} href={modelPreview(m.slug)} aria-label={`Voir la démo du modèle ${m.name}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={modelThumb(m.slug)} alt="" width={640} height={400} loading="lazy" decoding="async" />
              </a>
              <div className={styles.body}>
                <p className={styles.name}>{m.name}</p>
                <p className={styles.kind}>{m.kind}</p>
                {app ? null : <p className={styles.price}>{m.installIncluded ? <span>À partir de </span> : null}<strong>{zprice(z, m.price, m.cad)}</strong>{m.was ? <> <s>{zprice(z, m.was, m.wasCad ?? m.cad * 2)}</s></> : null}{offer && !mine ? <span className={styles.offerPrice}>−10 % : <b>{zprice(z, less(m.price), less(m.cad))}</b></span> : null}</p>}
                <div className={styles.acts}>
                  {current === m.slug ? <ButtonLink href={store ? `/admin/editeur/?b=${store.id}` : '/admin/editeur/'} icon="edit" aria-label={`Modifier mon site ${m.name}`}>Modifier</ButtonLink>
                    : mine ? <Button busy={busy} onClick={() => void use(m)}>Utiliser ce modèle</Button>
                      : <Button onClick={() => setOpen(m)} aria-label={`Choisir le modèle ${m.name}`}>Choisir</Button>}
                  <ButtonLink variant="secondary" href={modelPreview(m.slug)}>Voir la démo</ButtonLink>
                </div>
                {mine ? <p className={styles.small}>{current === m.slug ? <b>Modèle utilisé</b> : null}{current === m.slug ? ' · ' : ''}Acheté · il est à vous</p> : null}
              </div>
            </li>
          );
        })}
        {(app ? [] : CUSTOM_SITES).map((c) => (
          <li key={c.slug} className={styles.card} data-tier="gold">
            <a className={styles.shot} href={c.demo} aria-label={`Voir la démo du site ${c.name}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={modelThumb(c.slug)} alt="" width={640} height={400} loading="lazy" decoding="async" />
            </a>
            <div className={styles.body}>
              <p className={styles.name}>{c.name}</p>
              <p className={styles.kind}>{c.kind}</p>
              <p className={styles.price}><span>À partir de </span><strong>{zprice(z, c.price, c.cad)}</strong></p>
              <div className={styles.acts}>
                <ButtonLink href={c.ask} aria-label={`Choisir le site ${c.name}`}>Choisir</ButtonLink>
                <ButtonLink variant="secondary" href={c.demo}>Voir la démo</ButtonLink>
              </div>
            </div>
          </li>
        ))}
      </ul>

      {open && !app ? <Choose key={open.slug} model={open} onClose={close} firstName={account.firstName} phone={account.phone} email={account.email ?? ''}
        storeId={store?.id ?? ''} shopName={store?.fiche.store?.name ?? account.storeName ?? ''} sells={store?.fiche.store?.tagline ?? ''}
        offer={offer && !owned.includes(open.slug) ? offer.name : ''}
        onAsked={(text) => { setOpen(null); setMessage({ tone: 'ok', text }); }} /> : null}
    </>
  );
}

/** « Comment voulez-vous l’installer ? »: she fills it herself (card payment), the team installs it (a quote),
 *  or a made-to-measure site (a call). Only the first one is paid here. */
function Choose({ model: m0, onClose, onAsked, firstName, phone, email, storeId, shopName, sells, offer = '' }: {
  model: Model; onClose: () => void; onAsked: (text: string) => void; firstName: string; phone: string; email: string; storeId: string; shopName: string; sells: string;
  /** her sponsor's name when her −10 % is still open: the model's price is shown with it (the payment server applies it) */
  offer?: string;
}) {
  const z = useZone();
  // with her friend's offer, the model itself costs 10 % less (the installation and the option keep their price)
  const m = offer ? { ...m0, price: Math.round(m0.price * 0.9), cad: Math.round(m0.cad * 0.9) } : m0;
  const [way, setWay] = useState<Way>('self');
  // a booking site: selling products too is an option (+25 000 F)
  const [shop, setShop] = useState(false);
  const [count, setCount] = useState('1 à 10');
  const [photos, setPhotos] = useState('Oui');
  const [logo, setLogo] = useState('Oui');
  const [wa, setWa] = useState(phone);
  const [need, setNeed] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [waError, setWaError] = useState('');
  const pick = (w: Way) => { setWay(w); setError(''); setWaError(''); };

  async function go() {
    setError(''); setWaError('');
    if (way === 'self' || m.installIncluded) {
      setBusy(true);
      const r = await buyModel(m.slug, { storeId, shopName, sells, shop: !!m.rdv && shop });
      if (!r.ok) { setBusy(false); setError(r.message); }
      return;
    }
    if (way === 'install') { window.location.assign(`/admin/modeles/installation/?m=${m.slug}${m.rdv && shop ? '&produits=1' : ''}`); return; }
    if (wa.replace(/\D/g, '').length < 8) { setWaError('Écrivez un numéro WhatsApp complet, avec l’indicatif.'); return; }
    const quote = false;
    setBusy(true);
    const r = await askTeam({
      firstName: firstName || shopName || 'Cliente Jehre', whatsapp: wa.trim(), link: shopName,
      need: (quote ? `DEVIS INSTALLATION. Modèle : ${m.name}. Produits : ${count}. Photos prêtes : ${photos}. Logo : ${logo}. E-mail : ${email}. ` : `Modèle regardé : ${m.name}. `) + need.trim(),
      source: quote ? 'devis-installation' : 'tableau-de-bord',
    });
    setBusy(false);
    if (r.ok) onAsked(quote ? 'C’est noté. Vous recevez votre devis sur WhatsApp très vite.' : 'C’est noté. On vous écrit sur WhatsApp très vite pour votre site sur mesure.');
    else setError(r.message);
  }

  const options: { id: Way; title: string; price: string; text: string }[] = [
    { id: 'self', title: 'Je remplis moi-même', price: m.rdv ? `À partir de ${zprice(z, m.price, m.cad)}` : zprice(z, m.price, m.cad), text: 'Vous ajoutez vous-même vos produits, vos prix et vos photos depuis votre tableau de bord.' },
    { id: 'install', title: 'Jehre installe tout pour moi', price: `À partir de ${zprice(z, m.price + installPrice(m), m.cad + INSTALL_CAD)}`, text: `Nous mettons tout en place : jusqu’à 10 produits et 2 séries de corrections, ${zprice(z, INSTALL_EXTRA, INSTALL_EXTRA_CAD)} par produit en plus. Un formulaire à remplir et à signer, puis vous payez.` },
    { id: 'custom', title: 'Un site 100 % sur mesure', price: `À partir de ${zprice(z, CUSTOM_FROM, 72999)}`, text: 'Vous ne voulez pas d’un modèle ? Le designer de Kreeative dessine un site unique, rien que pour vous. Un site complet comme The Ivory Sukundu : 500 000 FCFA. On en parle d’abord ensemble.' },
  ];

  return (
    <Modal title={`Modèle ${m.name}`} sub={`${m.kind}. Les photos et les textes du modèle sont remplacés par les vôtres.`} onClose={onClose}>
      <a className={styles.big} href={modelPreview(m.slug)} aria-label={`Voir la démo du modèle ${m.name}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={modelThumb(m.slug)} alt="" width={640} height={400} />
      </a>
      <h2 className={styles.question}>Comment voulez-vous l’installer ?</h2>
      {offer ? <p className={styles.offer}><Icon name="discount" size={18} /><span><b>−10 % offerts par {offer}</b> sur le modèle</span></p> : null}
      {m.installIncluded ? <p className={styles.lead}><strong>{zprice(z, m.price, m.cad)}</strong>, payé une seule fois, installation par notre équipe incluse.{payNote(z) ? ` ${payNote(z, m.cad)}` : ''}</p> : (
        <>
          <div className={styles.opts} role="radiogroup" aria-label="Qui installe votre boutique">
            {options.map((o) => <ChoiceCard key={o.id} type="radio" name="model-way" value={o.id} checked={way === o.id} onChange={() => pick(o.id)} title={o.title} aside={o.price} text={o.text} />)}
          </div>
          {way === 'custom' ? (
            <div className={styles.form}>
              <Field label="Votre numéro WhatsApp" type="tel" inputMode="tel" maxLength={30} placeholder="+225 07 07 12 34 56" value={wa} onChange={(e) => setWa(e.target.value)} error={waError} />
              <TextArea label="Précisions" optional rows={3} maxLength={800} value={need} onChange={(e) => setNeed(e.target.value)} />
            </div>
          ) : null}
          {m.rdv && way !== 'custom' ? <ChoiceCard type="checkbox" checked={shop} onChange={(e) => setShop(e.target.checked)} title="Vendre aussi des produits" text={`Panier et paiement sur votre site · +${zprice(z, SHOP_OPTION_PRICE, SHOP_OPTION_CAD)}`} hint={`${zprice(z, SHOP_OPTION_LATER_PRICE, SHOP_OPTION_LATER_CAD)} plus tard.`} /> : null}
          <p className={styles.small}>{NOTE[way]}{m.rdv && way === 'self' && !converted(z) ? ` Total : ${zprice(z, m.price + (shop ? SHOP_OPTION_PRICE : 0), m.cad + (shop ? SHOP_OPTION_CAD : 0))}.` : ''}{m.rdv && way === 'install' ? ` Total : à partir de ${zprice(z, m.price + installPrice(m) + (shop ? SHOP_OPTION_PRICE : 0), m.cad + INSTALL_CAD + (shop ? SHOP_OPTION_CAD : 0))}.` : ''}{way !== 'custom' && payNote(z) ? ` ${payNote(z, way === 'self' ? m.cad + (m.rdv && shop ? SHOP_OPTION_CAD : 0) : undefined)}` : ''}</p>
        </>
      )}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className={styles.foot}>
        <Button variant="secondary" onClick={onClose}>Plus tard</Button>
        <Button busy={busy} onClick={() => void go()}>{m.installIncluded ? ACTION.self : ACTION[way]}</Button>
      </div>
    </Modal>
  );
}
