/* Jehre — the free guide « Pourquoi vos ventes sur WhatsApp et Instagram ne décollent pas » (fiche/…pdf).
 * A small window opens a few seconds after a visitor arrives on the home page: her e-mail address, and the
 * `fiche` function e-mails her the guide from bonjour@jehre.com (one e-mail per address, ever). Not shown to
 * someone who already has an account, nor in English (the guide is in French), nor twice: closed or sent,
 * it does not come back for 30 days. */
(function () {
  'use strict';
  var URL = 'https://aezchxfvzfoqlvzchqyk.supabase.co/functions/v1/fiche';
  var KEY = 'sb_publishable_w0gqMepSQZn-DWRboBOR1w_rh6-jg_w';
  var PDF = '/fiche/ventes-whatsapp-instagram.pdf';
  var SEEN = 'jeere-fiche';
  var DELAY = 6000, AGAIN = 30 * 864e5;

  function en() { return /^en/i.test(document.documentElement.getAttribute('lang') || ''); }
  function seen() {
    try { var o = JSON.parse(localStorage.getItem(SEEN) || 'null'); return !!(o && o.at && Date.now() - o.at < AGAIN); } catch (e) { return false; }
  }
  function mark(how) { try { localStorage.setItem(SEEN, JSON.stringify({ how: how, at: Date.now() })); } catch (e) { /* no storage */ } }
  function known() { try { return !!localStorage.getItem('jeere-account'); } catch (e) { return false; } }
  function src() { try { var o = JSON.parse(localStorage.getItem('jeere-ref') || 'null'); return o && o.src ? String(o.src).slice(0, 40) : ''; } catch (e) { return ''; } }
  function busy() { return !!document.querySelector('dialog[open]'); }

  function build() {
    var d = document.createElement('dialog');
    d.className = 'appel fiche';
    d.id = 'fiche';
    d.setAttribute('aria-labelledby', 'fiche-t');
    d.innerHTML =
      '<form class="appel__form fiche__form" id="fiche-form" novalidate>' +
        '<button class="appel__x" type="button" data-fiche-close aria-label="Fermer"><svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" aria-hidden=\"true\"><path d=\"M6 6l12 12M18 6L6 18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"/></svg></button>' +
        '<img class="fiche__logo" src="/fiche/jehre.webp" width="240" height="130" alt="Jehre">' +
        '<p class="fiche__k">Fiche gratuite</p>' +
        '<h2 class="appel__t fiche__t" id="fiche-t">Pourquoi vos ventes sur WhatsApp et Instagram ne décollent pas</h2>' +
        '<p class="fiche__p">5 raisons, et quoi faire. 3 minutes de lecture.</p>' +
        '<label class="appel__l"><span>Votre e-mail</span><input name="email" type="email" inputmode="email" autocomplete="email" maxlength="160" placeholder="vous@exemple.com" required></label>' +
        '<input class="fiche__hp" name="site" tabindex="-1" autocomplete="off" aria-hidden="true">' +
        '<p class="appel__err" id="fiche-err" hidden></p>' +
        '<button class="btn btn--primary appel__go" type="submit">Recevoir la fiche</button>' +
        '<p class="fiche__note">Un seul e-mail. Pas de spam.</p>' +
      '</form>' +
      '<div class="appel__done" id="fiche-done" hidden>' +
        '<h2 class="appel__t">C’est envoyé&nbsp;!</h2>' +
        '<p>Regardez votre boîte mail (et les spams).</p>' +
        '<a class="btn btn--line" href="' + PDF + '" target="_blank" rel="noopener">La lire maintenant</a>' +
        '<button class="btn btn--primary" type="button" data-fiche-close>OK</button>' +
      '</div>';
    document.body.appendChild(d);
    return d;
  }

  function open() {
    if (en() || known() || seen() || busy() || document.hidden) return;
    var d = document.getElementById('fiche') || build();
    var form = d.querySelector('#fiche-form'), done = d.querySelector('#fiche-done'), err = d.querySelector('#fiche-err');
    var close = function () { mark(done.hidden ? 'closed' : 'sent'); if (d.close) d.close(); else d.removeAttribute('open'); };
    d.querySelectorAll('[data-fiche-close]').forEach(function (b) { b.addEventListener('click', close); });
    d.addEventListener('cancel', function () { mark('closed'); });
    d.addEventListener('click', function (e) { if (e.target === d) close(); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = String(form.email.value || '').trim();
      err.hidden = true;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { err.textContent = 'Vérifiez votre adresse e-mail.'; err.hidden = false; form.email.focus(); return; }
      var go = form.querySelector('.appel__go');
      go.disabled = true;
      fetch(URL, {
        method: 'POST',
        headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email, src: src(), site: form.site.value || '' })
      }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (b) { return { ok: r.ok && b && b.ok }; }); })
        .catch(function () { return { ok: false }; })
        .then(function (r) {
          go.disabled = false;
          if (!r.ok) { err.textContent = 'Ça n’a pas marché. Réessayez dans un instant.'; err.hidden = false; return; }
          mark('sent');
          form.hidden = true; done.hidden = false;
        });
    });
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
    // no ring on the close button, no keyboard popping up on a phone: nothing focused until she taps
    if (document.activeElement && d.contains(document.activeElement)) document.activeElement.blur();
    mark('shown');
  }

  function later() { setTimeout(open, DELAY); }
  if (document.readyState === 'complete') later(); else window.addEventListener('load', later);
})();
