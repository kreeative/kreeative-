import type { Metadata } from 'next';
import Script from 'next/script';
import { BookingName } from './BookingName';
import s from './rdv.module.css';

/* jehre.com/rdv/?b=<slug>: the booking page every store that takes appointments gets, with no site to build;
   ?b=<slug>&rdv=<token>: « my appointment » (the link of the confirmation e-mail). Everything inside is drawn by
   /connect/jeere-booking.js from what she set in Jehre › Rendez-vous (services, add-ons, team, hours, deposit,
   policies), as on the current site's rdv/ page; a seller with her own site puts the same script there instead. */

export const metadata: Metadata = {
  title: { absolute: 'Prendre rendez-vous · Jehre' },
  description: 'Réservez votre prestation en ligne : choisissez la prestation, le jour et l’heure.',
  robots: { index: false },
};

export default function BookingPage() {
  return (
    <div className={s.page}>
      <Script src="/connect/jeere-booking.js" data-store-param="b" data-source="jeere" strategy="afterInteractive" />
      <BookingName />
      <main className={s.wrap}>
        <header className={s.top}>
          <p className={s.k}>Prendre rendez-vous</p>
          <h1 className={s.name} id="name">Rendez-vous</h1>
          <p className={s.intro} data-jeere-intro="" />
        </header>
        <section className={s.card} aria-label="Réservation">
          <div data-jeere-booking=""><noscript><p>Pour réserver en ligne, activez JavaScript.</p></noscript></div>
        </section>
        <div className={s.info} id="info" hidden>
          <section className={s.card} aria-labelledby="h-hours">
            <h2 id="h-hours">Horaires</h2>
            <div data-jeere-hours="" />
            <p style={{ marginTop: 14 }} data-jeere-address="" />
          </section>
          <section className={s.card} aria-labelledby="h-rules">
            <h2 id="h-rules">À savoir</h2>
            <dl className={s.rules}>
              <div data-jeere-policy-wrap=""><dt>Acompte</dt><dd data-jeere-policy="deposit" /></div>
              <div data-jeere-policy-wrap=""><dt>Report et annulation</dt><dd data-jeere-policy="cancel" /></div>
              <div data-jeere-policy-wrap=""><dt>Retard</dt><dd data-jeere-policy="late" /></div>
              <div data-jeere-policy-wrap=""><dt>Paiement</dt><dd data-jeere-policy="payment" /></div>
              <div data-jeere-policy-wrap=""><dt>Avant de venir</dt><dd data-jeere-policy="prep" /></div>
            </dl>
          </section>
        </div>
      </main>
      <footer className={`${s.foot} ${s.wrap}`}>Rendez-vous pris avec <a href="/">Jehre</a> · © 2026 Jehre™. Tous droits réservés.</footer>
    </div>
  );
}
