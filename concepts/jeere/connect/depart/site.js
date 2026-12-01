/* DÉPART — the model's own behaviour. Here only the filters of the catalogue: a button [data-filter] shows the cards
   whose data-cat matches (« tout »: every card). Jehre renames the buttons to the shop's categories and adds cards
   for every product, so the cards are read at each click, never kept from the start. */
(function () {
  'use strict';
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-filter]') : null;
    if (!b) return;
    var cat = b.getAttribute('data-filter');
    document.querySelectorAll('[data-filter]').forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
    document.querySelectorAll('[data-catalog] > [data-jeere-product]').forEach(function (c) {
      c.hidden = cat !== 'tout' && c.getAttribute('data-cat') !== cat;
    });
  });
})();
