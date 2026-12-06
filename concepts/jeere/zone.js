/* Jehre — Jehre's own prices, from ONE place, in the visitor's money.
 * The prices: asked to the payment server (billing, action « prices »), the same figures it charges. A price changed
 * there shows on every public page by itself. The figures below are only the fallback while it answers (or if it
 * can't): the page never shows an empty price.
 * The money (/api/geo): in the franc CFA zones, FCFA. In Canada and anywhere else: the Canadian dollar prices. In the
 * United States, the euro zone and Morocco: about the same amount in dollars, euros or dirhams (« ≈ »), since Stripe
 * converts at checkout and the buyer pays the conversion.
 * Where a price goes:
 *   [data-plan="essentiel"]  <b>3 500</b> <span data-unit>FCFA / mois</span>   (home page plan cards)
 *   [data-model="seve"]      <b>50 000 FCFA</b>                                (home page model cards)
 *   [data-price="model:seve" | "plan:essentiel" | "install" | "install-extra" | "option"]  the whole amount;
 *     data-per="mois" adds « / mois ».
 *   [data-zone-note]  « Montants approximatifs… » where the amounts are only about right. */
(function () {
  'use strict';
  var NB = ' ';
  var BILLING = 'https://aezchxfvzfoqlvzchqyk.supabase.co/functions/v1/billing';
  var KEY = 'jehre-prix';
  // fallback: [FCFA, $ CA]
  var PLAN = { essentiel: [3500, 9], croissance: [7500, 19], pro: [15000, 39], business: [30000, 75], entreprise: [60000, 149] };
  // [FCFA, $ CA, FCFA before, $ CA before] (the two « before » prices only during an offer, shown struck through)
  var MODEL = {
    seve: [50000, 119.99], soyeuse: [50000, 119.99], michou: [100000, 239.99], anse: [300000, 729.99], guillemot: [300000, 729.99],
    regard: [50000, 119.99], vernie: [50000, 119.99], minuit: [50000, 119.99]
  };
  var ONE = { install: [100000, 249.99], 'install-extra': [5000, 11.99], option: [25000, 59.99] };
  var z = null;

  function n(v) { return typeof v === 'number' && isFinite(v) && v >= 0; }
  // the server's answer → the tables above (only figures it gives; a missing one keeps the fallback)
  function take(p) {
    if (!p || !p.ok) return false;
    var cad = p.cad || {}, k;
    var b = p.boutique || {};
    for (k in b) if (b[k] && n(b[k].month)) PLAN[k] = [b[k].month, cad.boutique && n(cad.boutique[k]) ? cad.boutique[k] / 100 : (PLAN[k] || [0, 0])[1]];
    var xm = (p.xof && p.xof.models) || {};
    for (k in xm) {
      if (!n(xm[k])) continue;
      var c = cad.models && n(cad.models[k]) ? cad.models[k] / 100 : null;
      if (k === 'option-produits') ONE.option = [xm[k], c != null ? c : ONE.option[1]];
      else MODEL[k] = [xm[k], c != null ? c : (MODEL[k] || [0, 0])[1]];
    }
    var xi = p.xof && p.xof.install;
    if (xi && n(xi.base)) ONE.install = [xi.base, n(cad.install) ? cad.install / 100 : ONE.install[1]];
    if (xi && n(xi.extra)) ONE['install-extra'] = [xi.extra, n(cad.installExtra) ? cad.installExtra / 100 : ONE['install-extra'][1]];
    return true;
  }

  function en() { return /^en/i.test(document.documentElement.getAttribute('lang') || ''); }
  function num(v, d) {
    return new Intl.NumberFormat(en() ? 'en-US' : 'fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).format(v).replace(/[ \s]/g, NB);
  }
  // an amount: [the figure, the money after it]
  function parts(xof, cad) {
    if (!z || z.show === 'XOF') return [num(xof, 0), 'FCFA'];
    if (z.show === 'CAD') return [num(cad, cad % 1 ? 2 : 0), '$' + NB + 'CA'];
    var v = Math.round(cad * z.rate);
    return ['≈' + NB + num(v, 0), z.show === 'USD' ? '$' + NB + 'US' : z.show === 'MAD' ? 'DH' : '€'];
  }
  function of(key) {
    var i = key.indexOf(':'), kind = i < 0 ? key : key.slice(0, i), id = i < 0 ? '' : key.slice(i + 1);
    if (kind === 'plan') return PLAN[id];
    if (kind === 'model') return MODEL[id];
    return ONE[key];
  }
  function draw() {
    var month = en() ? 'month' : 'mois';
    document.querySelectorAll('[data-plan]').forEach(function (p) {
      var x = PLAN[p.getAttribute('data-plan')], b = p.querySelector('b'), u = p.querySelector('[data-unit]');
      if (!x || !b || !u) return;
      var a = parts(x[0], x[1]);
      b.textContent = a[0];
      u.textContent = a[1] + ' / ' + month;
    });
    document.querySelectorAll('[data-model]').forEach(function (p) {
      var x = MODEL[p.getAttribute('data-model')], b = p.querySelector('b');
      if (!x || !b) return;
      var a = parts(x[0], x[1]);
      b.textContent = a[0] + NB + a[1];
      var s = p.querySelector('s');
      if (s && x[2]) {
        var w = parts(x[2], x[3]);
        var t = s.lastChild && s.lastChild.nodeType === 3 ? s.lastChild : s.appendChild(document.createTextNode(''));
        t.textContent = w[0] + NB + w[1];
      }
    });
    document.querySelectorAll('[data-price]').forEach(function (e) {
      var x = of(e.getAttribute('data-price'));
      if (!x) return;
      var a = parts(x[0], x[1]), per = e.getAttribute('data-per');
      e.textContent = a[0] + NB + a[1] + (per ? ' / ' + (en() ? 'month' : per) : '');
    });
    // outside the franc CFA zones, the sentence « En FCFA, au mois. » becomes « Au mois. »
    var lead = document.querySelector('[data-i18n="price.lead"]');
    if (lead && z && z.show !== 'XOF') lead.textContent = lead.textContent.replace(/En FCFA, au mois\./, 'Au mois.').replace(/In FCFA, monthly\./, 'Monthly.');
    document.querySelectorAll('[data-zone-note]').forEach(function (note) {
      var other = z && (z.show === 'USD' || z.show === 'EUR' || z.show === 'MAD');
      note.hidden = !other;
      note.textContent = other ? (en() ? 'Approximate amounts: the exact price in your money shows at checkout.' : 'Montants approximatifs : le prix exact dans votre monnaie s’affiche au paiement.') : '';
    });
  }
  function ready(fn) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn); else fn(); }

  document.addEventListener('jehre-lang', draw);
  // the prices seen earlier in this visit: drawn at once, then asked again
  try { if (take(JSON.parse(sessionStorage.getItem(KEY) || 'null'))) ready(draw); } catch (e) { /* asked below */ }
  fetch(BILLING, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"action":"prices"}', credentials: 'omit' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (p) {
      if (!take(p)) return;
      try { sessionStorage.setItem(KEY, JSON.stringify({ ok: true, boutique: p.boutique, cad: p.cad, xof: p.xof })); } catch (e) { /* asked again next page */ }
      ready(draw);
    })
    .catch(function () { /* the page keeps the prices written in it */ });
  fetch('/api/geo', { credentials: 'omit' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
    if (!j || !/^(XOF|CAD|USD|EUR|MAD)$/.test(j.show)) return;
    z = { show: j.show, rate: Number(j.rate) || 1 };
    ready(draw);
  }).catch(function () { /* the page keeps its FCFA prices */ });
})();
