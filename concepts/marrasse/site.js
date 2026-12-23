/* Marrasse — the cart drawer and the phone menu. Products, prices, cart and order: jeere-connect.js (Jehre). */
(function () {
  'use strict';
  var cart = document.querySelector('[data-cart]'), veil = document.querySelector('.voile');
  var sheet = document.querySelector('[data-sheet]'), burger = document.querySelector('[data-menu]');
  function openCart(on) {
    if (!cart) return;
    cart.classList.toggle('open', on); if (veil) veil.classList.toggle('open', on);
    cart.setAttribute('aria-hidden', on ? 'false' : 'true');
  }
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target : null; if (!t) return;
    if (t.closest('[data-cart-open]')) { e.preventDefault(); openCart(true); return; }
    if (t.closest('[data-cart-close]')) { e.preventDefault(); openCart(false); return; }
    if (t.closest('[data-menu]')) { var o = !sheet.classList.contains('open'); sheet.classList.toggle('open', o); burger.setAttribute('aria-expanded', o ? 'true' : 'false'); return; }
    if (sheet && sheet.classList.contains('open') && t.closest('[data-sheet] a')) sheet.classList.remove('open');
    // a product added: the cart opens, so she sees it is in
    if (t.closest('[data-jeere-add]') && !t.closest('[data-jeere-add]').disabled) setTimeout(function () { openCart(true); }, 60);
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') openCart(false); });
  // the counter on the bag: hidden at 0
  document.addEventListener('jeere:cart', function (e) {
    var n = e.detail && e.detail.count;
    document.querySelectorAll('.badge[data-jeere-count]').forEach(function (b) { if (n) b.removeAttribute('data-zero'); else b.setAttribute('data-zero', ''); });
  });
})();
