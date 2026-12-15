/*
 * Jehre — jeere-commande.js: the checkout of a designer's model, on the site itself (the kit: jehre.com/designers/kit/).
 *
 *   <script src="https://jehre.com/connect/jeere-connect.js" data-store="<slug>" defer></script>
 *   <script src="https://jehre.com/connect/jeere-commande.js" defer></script>      (after the connector)
 *
 * The designer draws the form; this script does the rest, the same for every model: the delivery zones and the
 * payment methods of HER store (its published fiche), the totals, the checks, the order sent to Jehre's `orders`
 * function (which recomputes every price and fee from the fiche, records the order in her dashboard and sends the
 * e-mails), the card payment (Stripe, `payments` function), the thank-you message. The store is the page's own
 * (data-store of the connector), so a model sold to many shops sends each order to the right shop.
 *
 * Markup (any element, any classes):
 *   [data-checkout]                 the checkout (hidden once the order is placed)
 *     <form data-checkout-form>     fields by name: name, phone (required), email, address (required), note
 *       <select data-communes>      the delivery zones (filled from her store)
 *       [data-pay="wave|orange|mtn|moov|cod|card"] each holding <input type="radio" name="pay" value="…">
 *                                   (a method she does not take is hidden; the one chosen gets class « is-on »)
 *       [data-err="name|phone|email|commune|address"]  the message under a field (class « is-on » when wrong)
 *       [data-checkout-alert]       a message (hidden when empty)      [data-checkout-submit]  the button
 *   [data-recap-fee] [data-recap-total]  the delivery fee and the total     (the lines: the connector's [data-jeere-lines])
 *   [data-merci] (hidden)           the thank-you: [data-merci-eyebrow] [data-merci-num] [data-merci-text]
 *                                   [data-merci-recap] [data-merci-actions]
 */
(function () {
  'use strict';
  if (window.JeereCommande) return;
  window.JeereCommande = { version: '1' };

  var SB = 'https://aezchxfvzfoqlvzchqyk.supabase.co';
  var KEY = 'sb_publishable_w0gqMepSQZn-DWRboBOR1w_rh6-jg_w';
  var NB = ' ';
  var PAY_LABELS = { wave: 'Wave', orange: 'Orange Money', mtn: 'MTN MoMo', moov: 'Moov Money', cod: 'Paiement à la livraison', card: 'Carte bancaire' };

  var root = document.querySelector('[data-checkout]');
  var form = document.querySelector('[data-checkout-form]');
  if (!root || !form) return;
  var conn = document.querySelector('script[data-store][src*="jeere-connect"]');
  var SLUG = String((window.JeereConnect && window.JeereConnect.store) || (conn && conn.getAttribute('data-store')) || '').toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(SLUG)) return;
  var LAST = SLUG + ':derniere-commande';
  var alertBox = form.querySelector('[data-checkout-alert]');
  var submit = form.querySelector('[data-checkout-submit]');
  var communes = form.querySelector('[data-communes]');
  var submitLabel = submit ? submit.textContent : '';
  var fiche = null, cardOk = false;

  function jc() { return window.JeereConnect || null; }
  function price(n) {
    var c = jc();
    if (c && typeof c.price === 'function') return c.price(n);
    return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, NB) + NB + 'FCFA';
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fn(name, body) {
    return fetch(SB + '/functions/v1/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }); });
  }
  function cart() { var c = jc(); return c ? c.cart() : { lines: [], count: 0, total: 0 }; }
  function field(name) { return form.elements ? form.elements[name] : null; }
  function val(name) { var f = field(name); return f && typeof f.value === 'string' ? f.value.trim() : ''; }

  function showAlert(text) {
    if (!alertBox) { if (text) window.alert(text); return; }
    alertBox.textContent = text;
    alertBox.hidden = !text;
    if (text) try { alertBox.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { /* old browser */ }
  }

  /* ------------------------------------------------------------ her store: delivery zones and payment methods */
  function loadFiche() {
    var url = SB + '/rest/v1/stores?slug=eq.' + SLUG + '&published=is.true&select=fiche';
    return fetch(url, { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) { fiche = rows && rows[0] && rows[0].fiche ? rows[0].fiche : null; applyFiche(); })
      .catch(function () { fiche = null; });
  }
  function zonesOf(f) {
    var out = null;
    (Array.isArray(f.sections) ? f.sections : []).forEach(function (s) {
      if (!out && s && s.type === 'delivery' && s.settings && Array.isArray(s.settings.zones)) out = s.settings.zones;
    });
    return out;
  }
  function applyFiche() {
    if (!fiche) return;
    var zones = zonesOf(fiche);
    if (communes && zones && zones.length) {
      var keep = communes.value;
      var html = '<option value="">Choisissez votre zone</option>';
      zones.forEach(function (z) {
        if (!z || !z.name) return;
        html += '<option value="' + esc(z.name) + '" data-fee="' + (Math.round(Number(z.fee)) || 0) + '">' + esc(z.name) + ' — ' + esc(price(z.fee)) + '</option>';
      });
      communes.innerHTML = html;
      communes.value = keep;
    }
    var p = fiche.payments || {};
    Object.keys(PAY_LABELS).forEach(function (k) {
      var el = form.querySelector('[data-pay="' + k + '"]');
      if (!el) return;
      if (k === 'card') { el.hidden = !(p.card === true && cardOk); return; }
      el.hidden = p[k] === false || (k === 'moov' && p.moov !== true);
    });
    var checked = form.querySelector('input[name="pay"]:checked');
    if (!checked || checked.closest('[hidden]')) { var first = form.querySelector('[data-pay]:not([hidden]) input'); if (first) first.checked = true; }
    if (p.card === true && !cardOk) {
      fn('payments', { action: 'available', slug: SLUG }).then(function (j) {
        cardOk = !!(j && j.card);
        var el = form.querySelector('[data-pay="card"]');
        if (el) el.hidden = !cardOk;
      }, function () { /* no card */ });
    }
    markPay();
    refreshTotals();
  }
  function markPay() {
    form.querySelectorAll('[data-pay]').forEach(function (l) { var i = l.querySelector('input'); l.classList.toggle('is-on', !!(i && i.checked)); });
  }
  form.addEventListener('change', function (e) { if (e.target && e.target.name === 'pay') markPay(); });

  /* ------------------------------------------------------------ totals */
  function fee() {
    if (!communes) return 0;
    var o = communes.options[communes.selectedIndex];
    return o && o.value ? Math.round(Number(o.getAttribute('data-fee')) || 0) : null;
  }
  function refreshTotals() {
    var c = cart(), f = fee();
    var feeEl = document.querySelector('[data-recap-fee]'), totEl = document.querySelector('[data-recap-total]');
    if (feeEl) feeEl.textContent = f === null ? 'Choisissez une zone' : (f ? price(f) : 'Offerte');
    if (totEl) totEl.textContent = price(c.total + (f || 0));
    if (submit) submit.disabled = !c.count;
  }
  document.addEventListener('jeere:cart', refreshTotals);
  document.addEventListener('jeere:ready', refreshTotals);
  if (communes) communes.addEventListener('change', function () { refreshTotals(); if (communes.getAttribute('aria-invalid')) setErr('commune', !communes.value); });

  /* ------------------------------------------------------------ checks */
  function setErr(name, bad) {
    var el = name === 'commune' ? communes : field(name);
    var msg = form.querySelector('[data-err="' + name + '"]');
    if (el) { if (bad) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid'); }
    if (msg) msg.classList.toggle('is-on', !!bad);
    return !bad;
  }
  function validate() {
    var ok = true;
    ok = setErr('name', !val('name')) && ok;
    ok = setErr('phone', val('phone').replace(/\D/g, '').length < 8) && ok;
    var em = val('email');
    ok = setErr('email', !!em && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) && ok;
    if (communes) ok = setErr('commune', !communes.value) && ok;
    ok = setErr('address', !val('address')) && ok;
    if (!ok) { var first = form.querySelector('[aria-invalid="true"]'); if (first) first.focus(); }
    return ok;
  }
  ['name', 'phone', 'email', 'address'].forEach(function (n) {
    var f = field(n);
    if (f && f.addEventListener) f.addEventListener('input', function () { if (f.getAttribute('aria-invalid')) validate(); });
  });

  /* ------------------------------------------------------------ the order */
  function busy(on) {
    if (!submit) return;
    submit.disabled = on;
    submit.setAttribute('aria-busy', on ? 'true' : 'false');
    submit.textContent = on ? 'Envoi de la commande…' : submitLabel;
  }
  function needsCapture(pay) {
    var p = fiche && fiche.store && fiche.store.pay ? fiche.store.pay : {};
    var num = function (v) { return /^\+?\d{8,15}$/.test(String(v || '').replace(/[^\d+]/g, '')); };
    if (pay === 'wave') return !/^https:\/\/pay\.wave\.com\//i.test(String(p.wave || '')) && num(p.wavePhone);
    return (pay === 'orange' || pay === 'mtn' || pay === 'moov') && num(p[pay]);
  }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    showAlert('');
    var c = cart();
    if (!c.count) { showAlert('Votre panier est vide : ajoutez un produit avant de commander.'); return; }
    if (!validate()) return;
    var payEl = form.querySelector('input[name="pay"]:checked');
    var pay = payEl ? payEl.value : 'cod';
    var items = {};
    c.lines.forEach(function (l) { items[l.id] = l.qty; });
    var customer = { name: val('name'), phone: val('phone'), email: val('email'), commune: communes ? communes.value : '', address: val('address') };
    // a transfer to her own number (Orange Money, MTN MoMo, Moov Money, Wave without a payment link): the order needs
    // the capture of the transfer, which only Jehre's checkout asks for (the `orders` function refuses it without)
    if (needsCapture(pay) && jc() && jc().checkoutUrl) { location.assign(jc().checkoutUrl()); return; }
    busy(true);
    fn('orders', { action: 'place', slug: SLUG, cart: items, customer: customer, payment: PAY_LABELS[pay] || '', note: val('note'), source: 'site' })
      .then(function (o) {
        if (!o || !o.ok) throw new Error((o && o.message) || 'La commande n’a pas pu être enregistrée.');
        var last = { number: o.number, total: o.total, subtotal: o.subtotal, fee: o.fee, lines: o.lines || [], pay: pay, phone: customer.phone, email: customer.email };
        try { sessionStorage.setItem(LAST, JSON.stringify(last)); } catch (x) { /* private mode */ }
        if (jc()) jc().clear();
        if (pay !== 'card') { busy(false); thanks(last, 'ok'); return; }
        return fn('payments', { action: 'checkout', orderId: o.orderId, returnUrl: location.origin + location.pathname }).then(function (p) {
          if (!p || !p.ok || !p.url) { busy(false); thanks(last, 'card-failed', (p && p.message) || ''); return; }
          location.assign(p.url);
        });
      })
      .catch(function (err) {
        busy(false);
        showAlert((err && err.message ? err.message + ' ' : '') + 'Vérifiez votre connexion et réessayez dans un instant.');
      });
  });

  /* ------------------------------------------------------------ the thank-you */
  function put(box, sel, t) { var el = box.querySelector(sel); if (el) el.textContent = t; }
  function thanks(o, state, detail) {
    var box = document.querySelector('[data-merci]');
    if (!box) { showAlert('Merci, votre commande est enregistrée' + (o && o.number ? ' (n° ' + o.number + ')' : '') + '.'); return; }
    root.hidden = true;
    box.hidden = false;
    put(box, '[data-merci-num]', o && o.number ? 'Commande n°' + NB + o.number : '');
    var mail = o && o.email ? ' Un récapitulatif part à ' + o.email + '.' : '';
    var phone = o && o.phone ? ' au ' + o.phone : '';
    var eyebrow = 'Commande enregistrée', text;
    if (state === 'paid') { eyebrow = 'Paiement reçu'; text = 'Votre commande est payée. La boutique vous appelle' + phone + ' pour la livraison.' + mail; }
    else if (state === 'cancelled') { eyebrow = 'Paiement annulé'; text = 'Votre commande est enregistrée mais pas encore payée. La boutique vous contacte' + phone + ' pour le paiement.'; }
    else if (state === 'card-failed') text = 'Le paiement par carte n’a pas pu s’ouvrir' + (detail ? ' (' + detail + ')' : '') + '. Votre commande est bien reçue : la boutique vous contacte' + phone + ' pour le paiement.';
    else text = 'Merci, la boutique a bien reçu votre commande. ' + (o && o.pay && o.pay !== 'cod'
      ? 'La boutique vous contacte' + phone + ' pour le paiement par ' + PAY_LABELS[o.pay] + ', puis pour la livraison.'
      : 'La boutique vous appelle' + phone + ' pour confirmer la livraison. Vous payez à la réception.') + mail;
    put(box, '[data-merci-eyebrow]', eyebrow);
    put(box, '[data-merci-text]', text);
    var actions = box.querySelector('[data-merci-actions]'); if (actions) actions.innerHTML = '';
    var recap = box.querySelector('[data-merci-recap]');
    if (recap) {
      if (o && o.lines && o.lines.length) {
        var h = '<ul>';
        o.lines.forEach(function (l) { h += '<li><span>' + esc(l.qty) + ' × ' + esc(l.name) + '</span><span>' + esc(price(l.amount)) + '</span></li>'; });
        if (o.fee) h += '<li><span>Livraison</span><span>' + esc(price(o.fee)) + '</span></li>';
        h += '<li data-merci-total><span>Total</span><span>' + esc(price(o.total)) + '</span></li></ul>';
        recap.innerHTML = h;
      } else recap.innerHTML = '';
    }
    window.scrollTo(0, 0);
  }

  // back from Stripe: ?paiement=ok|annule&commande=<n>
  var back = /[?&]paiement=(ok|annule)(?:&commande=(\d+))?/.exec(location.search);
  if (back) {
    var last = null;
    try { last = JSON.parse(sessionStorage.getItem(LAST) || 'null'); } catch (x) { last = null; }
    if (!last || (back[2] && String(last.number) !== back[2])) last = { number: back[2] ? Number(back[2]) : 0, lines: [] };
    try { history.replaceState(null, '', location.pathname); } catch (x) { /* keep */ }
    thanks(last, back[1] === 'ok' ? 'paid' : 'cancelled');
  }

  loadFiche();
  markPay();
  refreshTotals();
})();
