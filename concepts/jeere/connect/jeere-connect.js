/*
 * Jehre Connect — jeere-connect.js: a custom-designed site sells with a Jehre store (classic script, no library).
 *
 *   <script src="https://jehre.com/connect/jeere-connect.js" data-store="<slug>" defer></script>
 *
 * The site keeps its own design. This script reads the store's PUBLISHED fiche from Supabase (REST, the
 * publishable key: row level security only shows published rows, never the owner), puts the store's names,
 * prices, descriptions and photos into the site's own markup, keeps a cart in localStorage (one per store)
 * and sends the buyer to the store's Jehre cart: https://jehre.com/b/<slug>/panier?panier=p1:2,p3:1
 * (b/b.js fills the cart from that parameter; the order then leaves on WhatsApp, as on any Jehre store).
 * If Supabase cannot be reached or the store is not published, the page keeps its hard-coded content and
 * its cart still works (prices read from the page); nothing here ever throws into the site.
 *
 * Markup (any element, any classes; ids are the fiche's product ids: p1, p2… as in the Jehre editor):
 *   [data-jeere-product="p1"]            a product card. Gets data-jeere-state="on" | "off" (off: missing from
 *                                        the fiche or out of stock; its add buttons are disabled, « Épuisé »)
 *     [data-jeere-name] [data-jeere-desc] text from the fiche (only where the page is in French: the fiche is)
 *     [data-jeere-price]                 « 7 000 FCFA » (also data-jeere-amount="7000")
 *     [data-jeere-photo]                 an <img>: src from the fiche's https image (the page's own if it fails)
 *     [data-jeere-add]                   adds 1 (data-jeere-soldout="…": the label when sold out, default « Épuisé »)
 *   Outside a card, the same attributes take the id as their value: <span data-jeere-price="p1">.
 *   [data-jeere-inc="p1"] [data-jeere-dec="p1"] [data-jeere-remove="p1"]   +1, −1 (0 removes), remove
 *   [data-jeere-count]  the number of items      [data-jeere-total]  the total, « 16 000 FCFA »
 *   [data-jeere-lines]  filled with one line per item: from its <template data-jeere-line> if it has one
 *                       ([data-jeere-name], [data-jeere-qty], [data-jeere-price], [data-jeere-line-total],
 *                       [data-jeere-photo], [data-jeere-inc], [data-jeere-dec], [data-jeere-remove]; « {name} »
 *                       in an attribute is replaced), and its <template data-jeere-empty> when the cart is empty
 *   [data-jeere-social]  filled with the seller's networks (Instagram, TikTok, Facebook, set in Jehre > Parametres >
 *                        Boutique): one round icon link each, in the site's own colour; hidden when she has none
 * In the Jehre editor (the site framed as its preview) the fiche being edited is received by postMessage
 * ({ jeerePreview: <slug>, fiche }, from jehre.com only) and shown in place of the published one.
 *   [data-jeere-checkout]  goes to the Jehre cart (same tab); disabled (aria-disabled on a link) when empty
 * Script attributes: data-store (required), data-default-cart="p1:1,p2:1" (the cart of a first visit only).
 *
 * 'jeere:update' { status, products } each time the editor's preview sends a new fiche.
 * Events on document: 'jeere:ready' { status, products } once the fiche is read (or not: status 'offline' |
 * 'notfound'), 'jeere:cart' { store, lines, count, total, url } after every change (and on ready).
 * window.JeereConnect = { ready: Promise, status(), products(), product(id), cart(), add(id, q), set(id, q),
 *   clear(), checkoutUrl(), refresh(), formatPrice: null }   (a site may set formatPrice(n) to its own format)
 */
(function () {
  'use strict';

  /* A model's demo is seen inside Jehre, by a seller who has an account (jehre.com/modeles/<modèle>/). Opened on
     its own — at its address on kreeative.xyz, or at the address Jehre's frame loads — it goes to that page,
     which asks for the account. Only the seven demos, and only as the top page: inside Jehre's frame, in the
     dashboard, in the editors, and on a seller's own store (another address) nothing changes. */
  try {
    var jmHost = location.hostname, jmSlug = null;
    var jmA = /^\/concepts\/(anse|seve|soyeuse|michou|regard|vernie|minuit)(?:\/|$)/.exec(location.pathname);
    var jmB = /^\/modeles\/voir\/(anse|seve|soyeuse|michou|regard|vernie|minuit)(?:\/|$)/.exec(location.pathname);
    if (jmA && /^(www\.)?kreeative\.xyz$/.test(jmHost)) jmSlug = jmA[1];
    else if (jmB && /^(jehre\.com|jeere\.kreeative\.xyz)$/.test(jmHost)) jmSlug = jmB[1];
    if (jmSlug && window.top === window.self) {
      document.documentElement.style.visibility = 'hidden';
      location.replace('https://jehre.com/modeles/' + jmSlug + '/');
      return;
    }
  } catch (e) { /* a frame we may not look out of: we are inside one, nothing to do */ }

  if (window.JeereConnect && window.JeereConnect.version) return; // the script twice on one page

  var SB_URL = 'https://aezchxfvzfoqlvzchqyk.supabase.co';
  var SB_KEY = 'sb_publishable_w0gqMepSQZn-DWRboBOR1w_rh6-jg_w';
  var STORE_ORIGIN = 'https://jehre.com';
  var NB = '\u00a0';
  var QMAX = 20;
  var TIMEOUT = 6000;
  var ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

  var me = document.currentScript || document.querySelector('script[data-store][src*="jeere-connect"]');
  var slug = String((me && me.getAttribute('data-store')) || '').trim().toLowerCase();
  var slugOk = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug) && slug.indexOf('--') === -1;
  var KEY = 'jeere-connect:' + slug;

  var S = { status: 'loading', products: null, cart: {}, pick: {} };
  var api;

  /* ---------------------------------------------------------------- helpers */

  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function str(v) { return typeof v === 'string' ? v : (typeof v === 'number' && isFinite(v) ? String(v) : ''); }
  // A price: whole FCFA, cents in dollars and euros
  function toPrice(v) {
    if (typeof v === 'number') return isFinite(v) ? money(v) : null;
    if (typeof v === 'string' && /\d/.test(v)) { var n = Number(v.replace(/[^\d.,-]/g, '').replace(',', '.')); return isFinite(n) ? money(n) : null; }
    return null;
  }
  function toInt(v) {
    if (typeof v === 'number') return isFinite(v) ? Math.round(v) : null;
    if (typeof v === 'string' && /\d/.test(v)) { var n = Number(v.replace(/[^\d.-]/g, '')); return isFinite(n) ? Math.round(n) : null; }
    return null;
  }
  function clampQ(q) { return Math.max(0, Math.min(QMAX, Math.round(Number(q) || 0))); }
  function $$(sel, ctx) { try { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); } catch (e) { return []; } }
  function attrSel(name, id) { return '[' + name + '="' + String(id).replace(/["\\]/g, '') + '"]'; }
  var preview = false; // shown inside the Jehre editor, with the fiche being edited (see init)
  function httpsImg(v) {
    if (preview && typeof v === 'string' && /^data:image\/(png|jpe?g|webp|gif|avif);base64,[A-Za-z0-9+\/=]+$/.test(v)) return v; // a photo she just chose, not yet online
    return typeof v === 'string' && v.length < 600 && /^https:\/\/[^\s"'<>\\]+$/i.test(v) ? v : '';
  }
  // « 7 000 FCFA », never broken across lines (the money format of creer/render.js)
  // The store's currency (fiche: store.currency): « 7 000 FCFA », « 24,99 $ CA », « 25 € »
  var CUR = { XOF: ['FCFA', 1], CAD: ['$' + NB + 'CA', 100], USD: ['$' + NB + 'US', 100], EUR: ['€', 100], MAD: ['DH', 100] };
  var cur = 'XOF';
  function money(n) { var k = CUR[cur][1]; return Math.round((Number(n) || 0) * k) / k; }
  function jeerePrice(n) {
    var x = money(n), k = CUR[cur][1], neg = x < 0 ? '-' : '', a = Math.abs(x), whole = Math.floor(a), c = Math.round((a - whole) * k);
    var s = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, NB) + (k > 1 && c ? ',' + (c < 10 ? '0' : '') + c : '');
    return neg + s + NB + CUR[cur][0];
  }
  function fmt(n) {
    if (api && typeof api.formatPrice === 'function') { try { var s = api.formatPrice(n); if (typeof s === 'string' && s) return s; } catch (e) { /* the default */ } }
    return jeerePrice(n);
  }
  function french(el) {
    var l = el && el.closest ? el.closest('[lang]') : null;
    var lang = (l ? l.getAttribute('lang') : document.documentElement.getAttribute('lang')) || 'fr';
    return /^fr\b/i.test(lang);
  }
  function emit(name, detail) {
    try { document.dispatchEvent(new CustomEvent(name, { detail: detail })); } catch (e) { /* very old browser */ }
  }

  /* ---------------------------------------------------------------- the catalogue */

  // The fiche's products (creer/data.js: { id, name, price, description, image, … }) by id
  function readFiche(f) {
    var map = {};
    var c = isObj(f.store) && typeof f.store.currency === 'string' ? f.store.currency.toUpperCase() : 'XOF';
    cur = CUR[c] ? c : 'XOF';
    var stock = isObj(f.stock) ? f.stock : null;
    (Array.isArray(f.products) ? f.products : []).forEach(function (p) {
      if (!isObj(p) || typeof p.id !== 'string' || !ID_RE.test(p.id) || map[p.id]) return;
      var price = toPrice(p.price);
      var off = p.available === false || p.soldOut === true || p.hidden === true || toInt(p.stock) === 0 ||
        (stock && toInt(stock[p.id]) === 0);
      // her variants (Produits › Options): the visible ones, each with its price, photo and stock (`<id>--<variant>`)
      var opts = (Array.isArray(p.options) ? p.options : []).filter(function (o) { return isObj(o) && str(o.name).trim() && Array.isArray(o.values); }).slice(0, 3);
      var vars = [];
      if (opts.length && Array.isArray(p.variants)) p.variants.forEach(function (v) {
        if (!isObj(v) || typeof v.id !== 'string' || !ID_RE.test(v.id) || v.hidden === true || !Array.isArray(v.values) || v.values.length !== opts.length) return;
        var vp = toPrice(v.price);
        vars.push({ id: v.id, values: v.values.map(function (x) { return str(x).trim(); }), price: vp === null || vp < 0 ? (price || 0) : vp, image: httpsImg(v.image),
          available: v.available !== false && !(stock && toInt(stock[p.id + '--' + v.id]) === 0) });
      });
      var options = vars.length ? opts.map(function (o, i) {
        var used = {}; vars.forEach(function (v) { used[v.values[i]] = true; });
        return { name: str(o.name).trim(), values: o.values.map(function (x) { return str(x).trim(); }).filter(function (x) { return used[x]; }) };
      }) : [];
      var from = false;
      if (vars.length) {
        var onSale = vars.filter(function (v) { return v.available; });
        if (!onSale.length) off = true;
        var pool = (onSale.length ? onSale : vars).map(function (v) { return v.price; });
        price = Math.min.apply(Math, pool);
        from = vars.some(function (v) { return v.price !== vars[0].price; });
      }
      map[p.id] = {
        id: p.id, name: str(p.name).trim(), price: price === null || price < 0 ? null : price,
        category: str(p.category).trim(), description: str(p.description).trim(), image: httpsImg(p.image) || (Array.isArray(p.images) ? httpsImg(p.images[0]) : ''), images: (Array.isArray(p.images) ? p.images : [p.image]).map(httpsImg).filter(Boolean).slice(0, 8), available: !off, badge: str(p.badge),
        options: options, variants: vars, from: from
      };
    });
    return map;
  }
  function card(id) { return document.querySelector(attrSel('data-jeere-product', id)); }
  // What the page itself says about a product (before the fiche, or without it)
  function fromPage(id) {
    var c = card(id);
    if (!c) return null;
    var n = c.querySelector('[data-jeere-name]');
    var pr = c.querySelector('[data-jeere-price]');
    var price = toInt(c.getAttribute('data-price'));
    if (price === null && pr) price = toInt(pr.getAttribute('data-jeere-amount')) !== null ? toInt(pr.getAttribute('data-jeere-amount')) : toInt(pr.textContent);
    var ph = c.querySelector('img[data-jeere-photo]');
    return { id: id, name: n ? n.textContent.trim() : id, price: price === null ? 0 : price, description: '', image: ph ? ph.currentSrc || ph.src : '', available: true };
  }
  // a variant's key: « p1--v2 » → [product, variant]
  function splitKey(id) { var i = String(id || '').indexOf('--'); return i > 0 ? [id.slice(0, i), id.slice(i + 2)] : null; }
  function variantOf(p, vid) { if (!p || !p.variants) return null; for (var i = 0; i < p.variants.length; i++) if (p.variants[i].id === vid) return p.variants[i]; return null; }
  function product(id) {
    var k = splitKey(id);
    if (k) {
      var b = S.products ? S.products[k[0]] : null, v = variantOf(b, k[1]);
      if (!b || !v) return null;
      return { id: id, name: (b.name || k[0]) + ' — ' + v.values.join(' · '), price: v.price, description: b.description, image: v.image || b.image, available: b.available && v.available };
    }
    if (S.products) {
      var p = S.products[id];
      if (!p) return null;
      var page = fromPage(id);
      return { id: id, name: p.name || (page ? page.name : id), price: p.price !== null ? p.price : (page ? page.price : 0), description: p.description, image: p.image || (page ? page.image : ''), available: p.available };
    }
    return fromPage(id);
  }
  function sellable(id) {
    if (!ID_RE.test(String(id || ''))) return false;
    if (splitKey(id)) { var pv = product(id); return !!(pv && pv.available); }
    if (S.products) { var p = S.products[id]; return !!(p && p.available && !(p.variants && p.variants.length)); }
    return true; // before the fiche (or without it): the page decides
  }
  // on sale at all (a product with options: one of its variants at least)
  function onSale(id) {
    if (S.products && !splitKey(id)) { var p = S.products[id]; return !!(p && p.available); }
    return sellable(id);
  }

  /* ---------------------------------------------------------------- the cart */

  function parseCart(text) {
    var out = {};
    String(text || '').split(',').forEach(function (kv) {
      var i = kv.lastIndexOf(':');
      var id = (i > 0 ? kv.slice(0, i) : kv).trim();
      var q = i > 0 ? parseInt(kv.slice(i + 1), 10) : 1;
      if (ID_RE.test(id) && q > 0) out[id] = clampQ((out[id] || 0) + q);
    });
    return out;
  }
  function loadCart() {
    var raw = null;
    try { raw = window.localStorage.getItem(KEY); } catch (e) { raw = null; }
    var saved = null;
    try { saved = raw ? JSON.parse(raw) : null; } catch (e) { saved = null; }
    var items = saved && isObj(saved.items) ? saved.items : (raw === null && me ? parseCart(me.getAttribute('data-default-cart')) : {});
    var cart = {};
    Object.keys(items).forEach(function (id) { var q = clampQ(items[id]); if (ID_RE.test(id) && q > 0) cart[id] = q; });
    S.cart = cart;
    // back from the store's checkout with the order placed (?jeere=commande): the cart is empty again
    if (/[?&]jeere=commande\b/.test(location.search)) {
      S.cart = {};
      try { window.localStorage.setItem(KEY, JSON.stringify({ v: 1, items: {}, at: Date.now() })); } catch (e) { /* ok */ }
      var q = location.search.replace(/([?&])jeere=commande&?/, '$1').replace(/[?&]$/, '');
      try { history.replaceState(history.state, '', location.pathname + q + location.hash); } catch (e) { /* keep it */ }
    }
  }
  function saveCart() {
    try { window.localStorage.setItem(KEY, JSON.stringify({ v: 1, items: S.cart, at: Date.now() })); } catch (e) { /* private mode: the cart lives on the page */ }
  }
  // Ids the store does not sell (any more) leave the cart once the fiche is known
  function prune() {
    if (!S.products) return false;
    var changed = false;
    Object.keys(S.cart).forEach(function (id) { if (!sellable(id)) { delete S.cart[id]; changed = true; } });
    return changed;
  }
  function cartDetail() {
    var lines = [], count = 0, total = 0;
    Object.keys(S.cart).forEach(function (id) {
      var q = S.cart[id];
      var p = product(id) || { id: id, name: id, price: 0, image: '' };
      var t = money((p.price || 0) * q);
      count += q; total = money(total + t);
      lines.push({ id: id, name: p.name, price: p.price || 0, qty: q, total: t, image: p.image || '' });
    });
    return { store: slug, status: S.status, lines: lines, count: count, total: total, url: checkoutUrl() };
  }
  function checkoutUrl() {
    var ids = Object.keys(S.cart);
    var base = STORE_ORIGIN + '/b/' + encodeURIComponent(slug) + '/panier';
    // ?retour=: « Retour à la boutique » on the checkout comes back to this page of her site
    var back = location.protocol === 'https:' ? '&retour=' + encodeURIComponent(location.origin + location.pathname) : '';
    return ids.length ? base + '?panier=' + ids.map(function (id) { return encodeURIComponent(id) + ':' + S.cart[id]; }).join(',') + back : base;
  }
  function changed() { saveCart(); render(); emit('jeere:cart', cartDetail()); }
  function set(id, q) {
    id = String(id || '');
    if (!ID_RE.test(id)) return false;
    q = clampQ(q);
    if (q > 0 && !sellable(id)) return false;
    if (q > 0) S.cart[id] = q; else delete S.cart[id];
    changed();
    return true;
  }
  function add(id, q) { return set(id, (S.cart[String(id || '')] || 0) + (q === undefined ? 1 : Math.round(Number(q) || 0))); }

  /* ---------------------------------------------------------------- the page */

  var originals = typeof WeakMap === 'function' ? new WeakMap() : null;
  function remember(el) {
    if (!originals || originals.has(el)) return;
    originals.set(el, { text: el.innerHTML, label: el.getAttribute('aria-label'), disabled: el.disabled === true });
  }
  /* The product a product page shows: ?p=<id> (her cards add it), else the one her site names for this address
   * (<meta name="jeere-product">: every product page is served from the model's one product page). */
  function wantedProduct() {
    var w = new URLSearchParams(location.search).get('p');
    if (w) return w;
    var m = document.querySelector('meta[name="jeere-product"]');
    return m ? m.getAttribute('content') || '' : '';
  }
  /* The product page's own words that belong to the product (its description, the end of the « Boutique / … / »
   * line): her product's, from Produits, never a fixed text of the page. Marked once, before the page's texts are
   * numbered, the same way in the editor and on her site. The models write the description without data-jeere-desc
   * (SÈVE, SOYEUSE, ANSE: a paragraph « …__desc »; MICHOU: the paragraph of « détails du produit »). */
  function pageMain() {
    if (!onProductPage()) return null;
    return $$('main[data-jeere-product], [data-jeere-product][data-jeere-page]')[0] || document.querySelector('main [data-jeere-product]');
  }
  function markProductPage() {
    var main = pageMain();
    if (!main) return;
    var mark = function (el) { el.setAttribute('data-jeere-desc', ''); el.setAttribute('data-jeere-page-desc', ''); keepOrig(el); };
    $$('[class*="__desc"]', main).forEach(function (el) { if (!el.hasAttribute('data-jeere-desc') && !el.querySelector('[data-jeere-name],[data-jeere-price]')) mark(el); });
    if (!main.querySelector('[data-jeere-desc]')) $$('details', main).some(function (d) { var sm = d.querySelector('summary'), p = d.querySelector('p'); if (sm && p && /d[ée]tail|description/i.test(sm.textContent)) { mark(p); return true; } return false; });
    var fil = document.querySelector('.fil > span:last-child:not([aria-hidden])');
    if (fil && !fil.children.length) { fil.setAttribute('data-jeere-page-name', ''); keepOrig(fil); }
  }
  function idOf(el, attr) {
    var v = el.getAttribute(attr);
    if (v) return v;
    var c = el.closest ? el.closest('[data-jeere-product]') : null;
    return c ? c.getAttribute('data-jeere-product') : '';
  }
  function outsideLines(el) { return !(el.closest && el.closest('[data-jeere-lines]')); }

  // Her model site, like a theme: each product case of the page (its own number, kept in data-jeere-slot-…) shows
  // the product she chose for it in the editor (store.slots), or is hidden ('-'). Done before bind(), and again each
  // time the editor sends a new fiche, so everything after works with the real product id (the cart too).
  var SLOT_ATTRS = ['product', 'name', 'desc', 'price', 'photo', 'add', 'inc', 'dec', 'remove'];
  function plainName(t) { return String(t || '').replace(/\s+/g, ' ').trim().toLowerCase(); }
  function keepModelNames() {
    $$('[data-jeere-product]').forEach(function (c) {
      if (c.hasAttribute('data-jeere-model-name')) return;
      var n = c.querySelector('[data-jeere-name]');
      c.setAttribute('data-jeere-model-name', n ? plainName(n.textContent) : '');
    });
  }
  // The catalogue (a grid marked data-catalog): ALL her products, in her order, one card each. The model's cards take
  // her first products; more products get more cards, copies of the model's last card (data-jeere-extra); cards left
  // over have no product. Returns, for each card's own number, the product it shows ('-': none).
  function catalogs(fiche) {
    var out = {}, prods = (fiche && Array.isArray(fiche.products) ? fiche.products : []).filter(function (p) { return p && typeof p.id === 'string' && ID_RE.test(p.id); });
    if (!prods.length || !plainOn()) return out;      // the model's own demo page keeps its demo
    $$('[data-catalog]').forEach(function (grid, g) {
      var kids = Array.prototype.filter.call(grid.children, function (c) { return c.hasAttribute('data-jeere-product'); });
      var base = kids.filter(function (c) { return !c.hasAttribute('data-jeere-extra'); }), extra = kids.filter(function (c) { return c.hasAttribute('data-jeere-extra'); });
      if (!base.length) return;
      if (!grid.jeereTpl) grid.jeereTpl = base[base.length - 1].cloneNode(true);   // the model's card, untouched
      var need = Math.max(0, prods.length - base.length);
      while (extra.length > need) { var gone = extra.pop(); if (gone.parentNode) gone.parentNode.removeChild(gone); }
      for (var k = extra.length; k < need; k++) {
        var c = grid.jeereTpl.cloneNode(true), id = 'c' + g + '-' + (base.length + k + 1);
        c.setAttribute('data-jeere-extra', ''); c.setAttribute('data-jeere-product', id);
        c.removeAttribute('data-jeere-model-name');
        c.classList.remove('reveal');                                      // shown at once (no entrance on scroll)
        var last = extra.length ? extra[extra.length - 1] : base[base.length - 1];
        last.parentNode.insertBefore(c, last.nextSibling);
        extra.push(c);
      }
      base.concat(extra).forEach(function (c, i) {
        var slot = c.getAttribute('data-jeere-slot-product') || c.getAttribute('data-jeere-product');
        if (slot && ID_RE.test(slot)) out[slot] = prods[i] ? prods[i].id : '-';
      });
    });
    return out;
  }
  function remapSlots(fiche) {
    try { keepModelNames(); } catch (e) { /* the cases keep their model's words */ }
    var map = fiche && isObj(fiche.store) && isObj(fiche.store.slots) ? fiche.store.slots : {};
    try {
      var q = isObj(fiche.store) && isObj(fiche.store.site) && isObj(fiche.store.site.q) ? fiche.store.site.q : {}, base = pagePath(), own = {};
      // her choices: « p1 » (an older choice, every page) then « <page>|p1 » (this page only), which wins
      Object.keys(map).forEach(function (k) { if (k.indexOf('|') < 0) own[k] = map[k]; });
      Object.keys(map).forEach(function (k) { var i = k.lastIndexOf('|'); if (i > 0 && k.slice(0, i) === base) own[k.slice(i + 1)] = map[k]; });
      var all0 = sections(), sk0 = secKeys(all0, base);
      all0.forEach(function (sec, n) {
        var cat = isObj(q[sk0[n]]) ? str(q[sk0[n]].cat).trim() : '';
        if (!cat) return;
        var prods = (Array.isArray(fiche.products) ? fiche.products : []).filter(function (p) { return p && p.id && String(p.category || '').trim() === cat; });
        $$('[data-jeere-product]', sec).filter(outsideLines).forEach(function (el, i) {
          var slot = el.getAttribute('data-jeere-slot-product') || el.getAttribute('data-jeere-product');
          if (slot && ID_RE.test(slot)) own[slot] = prods[i] ? prods[i].id : '-';
        });
      });
      // the catalogue shows all her products by itself
      var auto = catalogs(fiche);
      Object.keys(auto).forEach(function (k) { own[k] = auto[k]; });
      // a product page opened from one of her cards (…/produits/…/?p=<id>): that product
      var want = wantedProduct();
      if (want && ID_RE.test(want) && (Array.isArray(fiche.products) ? fiche.products : []).some(function (p) { return p && p.id === want; })) {
        var pg = $$('main[data-jeere-product], [data-jeere-product][data-jeere-page]');
        if (!pg.length && /\/produits?\/[^/]+\/?$/.test(location.pathname)) { var f0 = document.querySelector('[data-jeere-product]'); if (f0) pg = [f0]; }
        pg.forEach(function (el) { var sl = el.getAttribute('data-jeere-slot-product') || el.getAttribute('data-jeere-product'); if (sl && ID_RE.test(sl)) own[sl] = want; });
      }
      map = own;
    } catch (e) { /* the cases keep her own choice */ }
    SLOT_ATTRS.forEach(function (n) {
      var a = 'data-jeere-' + n, keep = 'data-jeere-slot-' + n;
      $$('[' + a + ']').filter(outsideLines).forEach(function (el) {
        var slot = el.getAttribute(keep);
        if (slot === null) { slot = el.getAttribute(a); if (!slot || !ID_RE.test(slot)) return; el.setAttribute(keep, slot); }
        var to = typeof map[slot] === 'string' ? map[slot] : slot;
        if (n === 'product') {
          if (to === '-') { if (!el.hasAttribute('data-jeere-hid')) { el.setAttribute('data-jeere-hid', el.style.display || ''); el.style.display = 'none'; } }
          else if (el.hasAttribute('data-jeere-hid')) { el.style.display = el.getAttribute('data-jeere-hid'); el.removeAttribute('data-jeere-hid'); }
        }
        el.setAttribute(a, to === '-' ? slot : to);
      });
    });
  }

  // A product CARD (one of several side by side), not the page of one product
  function isCard(c) { return !!(c && c.parentElement && c.parentElement.querySelectorAll(':scope > [data-jeere-product]').length > 1); }
  // On a seller's own store (not the model's demo), what a card says of the DEMO product goes: the old price, the
  // « -19 % », « noir délavé · xs à xl ». Its label (Nouveau…) follows her product's own.
  var DEMO_STORES = { michou: 1, seve: 1, soyeuse: 1, anse: 1, regard: 1, vernie: 1, minuit: 1 };
  var BADGE_FR = { 'new': 'Nouveau', best: 'Best-seller', promo: 'Promo' };
  function cleanCards() {
    if (!plainOn() && !inEditor) return;
    $$('[data-jeere-product]').filter(isCard).forEach(function (c) {
      var p = S.products && S.products[c.getAttribute('data-jeere-product')];
      Array.prototype.forEach.call(c.querySelectorAll('s, del, [class*="promo"], [class*="meta"]'), function (el) {
        if (el.hasAttribute('data-jeere-price') || el.hasAttribute('data-jeere-name') || el.querySelector('[data-jeere-price],[data-jeere-name],[data-jeere-photo]')) return;
        el.style.display = 'none';
      });
      Array.prototype.forEach.call(c.querySelectorAll('[class*="tag"], [class*="badge"]'), function (el) {
        if (el.children.length || el.hasAttribute('data-jeere-price') || el.hasAttribute('data-jeere-name')) return;
        var t = p && BADGE_FR[p.badge];
        if (t) { el.textContent = t; el.style.display = ''; } else el.style.display = 'none';
      });
    });
  }
  var inEditor = false;

  // Names, prices, descriptions, photos and states from the fiche (once it is read)
  function bind() {
    fullCss();
    // a seller's shop (not the model's own demo): what is drawn for hers only
    if (plainOn()) document.documentElement.setAttribute('data-jeere-hers', ''); else document.documentElement.removeAttribute('data-jeere-hers');
    if (!S.products) return;
    try { cleanCards(); } catch (e) { /* the card keeps what it had */ }
    $$('[data-jeere-product]').forEach(function (c) {
      var id = c.getAttribute('data-jeere-product');
      c.setAttribute('data-jeere-state', onSale(id) ? 'on' : 'off');
    });
    $$('[data-jeere-name],[data-jeere-desc],[data-jeere-price],[data-jeere-photo]').filter(outsideLines).forEach(function (el) {
      var id = el.hasAttribute('data-jeere-name') ? idOf(el, 'data-jeere-name') : el.hasAttribute('data-jeere-desc') ? idOf(el, 'data-jeere-desc') :
        el.hasAttribute('data-jeere-price') ? idOf(el, 'data-jeere-price') : idOf(el, 'data-jeere-photo');
      var p = id && S.products[id];
      if (!p) return;
      if (el.hasAttribute('data-jeere-name') && p.name && french(el)) { if (el.textContent !== p.name) el.textContent = p.name; }
      else if (el.hasAttribute('data-jeere-desc') && p.description && french(el)) { if (el.textContent !== p.description) el.textContent = p.description; }
      else if (el.hasAttribute('data-jeere-price') && p.price !== null) { var pt = (p.from ? 'À partir de ' : '') + fmt(p.price); if (el.textContent !== pt) el.textContent = pt; el.setAttribute('data-jeere-amount', String(p.price)); }
      else if (el.hasAttribute('data-jeere-photo') && el.tagName === 'IMG' && p.image && el.getAttribute('src') !== p.image && el.src !== p.image) {
        var was = el.getAttribute('src'), wasSet = el.getAttribute('srcset'), wasSizes = el.getAttribute('sizes');
        el.addEventListener('error', function back() {
          el.removeEventListener('error', back);
          if (wasSet) el.setAttribute('srcset', wasSet);
          if (wasSizes) el.setAttribute('sizes', wasSizes);
          if (was) el.setAttribute('src', was);
        });
        el.removeAttribute('srcset');
        el.removeAttribute('sizes');
        el.setAttribute('src', p.image);
      }
    });
    $$('img[data-jeere-photo]').filter(outsideLines).forEach(function (el) { var id = idOf(el, 'data-jeere-photo'); fillPhoto(el, id && S.products[id]); light(el); });
    try { cards(); } catch (e) { /* the cards keep the model's words */ }
    try { galleries(); } catch (e) { /* the page keeps its one photo */ }
    try { pageWords(); } catch (e) { /* the page keeps the model's words */ }
    $$('[data-jeere-add]').filter(outsideLines).forEach(function (b) {
      var id = idOf(b, 'data-jeere-add');
      if (!id) return;
      remember(b);
      var o = originals ? originals.get(b) : null;
      var p = product(id);
      if (onSale(id) || (inEditor && !p && plainOn())) {
        if (b.getAttribute('data-jeere-off') === '1') {
          b.removeAttribute('data-jeere-off');
          if (o) { b.innerHTML = o.text; if (o.label === null) b.removeAttribute('aria-label'); else b.setAttribute('aria-label', o.label); }
          if ('disabled' in b) b.disabled = o ? o.disabled : false;
          b.removeAttribute('aria-disabled');
        }
      } else {
        var label = b.hasAttribute('data-jeere-soldout') ? b.getAttribute('data-jeere-soldout') : 'Épuisé';
        b.setAttribute('data-jeere-off', '1');
        if (b.textContent !== label) b.textContent = label;
        b.setAttribute('aria-label', 'Épuisé' + (p && p.name ? ' : ' + p.name : ''));
        if ('disabled' in b) b.disabled = true;
        b.setAttribute('aria-disabled', 'true');
      }
    });
    try { variantsPicker(); } catch (e) { /* the product is bought as before */ }
  }

  function fillLine(node, l) {
    var all = [node].concat($$('*', node));
    all.forEach(function (el) {
      for (var i = 0; i < el.attributes.length; i++) {
        var a = el.attributes[i];
        if (a.value.indexOf('{name}') !== -1 || a.value.indexOf('{qty}') !== -1) el.setAttribute(a.name, a.value.split('{name}').join(l.name).split('{qty}').join(String(l.qty)));
      }
      if (el.hasAttribute('data-jeere-name')) el.textContent = l.name;
      if (el.hasAttribute('data-jeere-qty')) el.textContent = String(l.qty);
      if (el.hasAttribute('data-jeere-price')) el.textContent = fmt(l.price);
      if (el.hasAttribute('data-jeere-line-total')) el.textContent = fmt(l.total);
      if (el.hasAttribute('data-jeere-photo') && el.tagName === 'IMG' && l.image) el.setAttribute('src', l.image);
      ['data-jeere-inc', 'data-jeere-dec', 'data-jeere-remove'].forEach(function (k) { if (el.hasAttribute(k)) el.setAttribute(k, l.id); });
      if (el.hasAttribute('data-jeere-inc') && l.qty >= QMAX && 'disabled' in el) el.disabled = true;
    });
    if (node.setAttribute) node.setAttribute('data-jeere-line', l.id);
  }
  function defaultLine() {
    var d = document.createElement('div');
    d.className = 'jeere-line';
    d.innerHTML = '<span data-jeere-name></span> <button type="button" data-jeere-dec aria-label="Retirer un {name}">−</button> ' +
      '<span data-jeere-qty></span> <button type="button" data-jeere-inc aria-label="Ajouter un {name}">+</button> <span data-jeere-line-total></span>';
    return d;
  }
  function renderLines(box, detail) {
    // Keep the focus on the same control across the redraw (the − / + of a line)
    var act = document.activeElement, keep = null;
    if (act && box.contains(act)) {
      ['data-jeere-inc', 'data-jeere-dec', 'data-jeere-remove'].forEach(function (k) { if (!keep && act.hasAttribute(k)) keep = { k: k, id: act.getAttribute(k) }; });
    }
    var tpl = box.querySelector('template[data-jeere-line]');
    var empty = box.querySelector('template[data-jeere-empty]');
    Array.prototype.slice.call(box.childNodes).forEach(function (n) { if (!(n.nodeType === 1 && n.tagName === 'TEMPLATE')) box.removeChild(n); });
    var frag = document.createDocumentFragment();
    if (!detail.lines.length) {
      if (empty && empty.content) frag.appendChild(empty.content.cloneNode(true));
    } else {
      detail.lines.forEach(function (l) {
        var part = tpl && tpl.content ? tpl.content.cloneNode(true) : defaultLine();
        var roots = part.nodeType === 11 ? Array.prototype.slice.call(part.children || part.childNodes).filter(function (n) { return n.nodeType === 1; }) : [part];
        roots.forEach(function (r) { fillLine(r, l); });
        frag.appendChild(part);
      });
    }
    box.appendChild(frag);
    if (keep) {
      var again = box.querySelector(attrSel(keep.k, keep.id)) || box.querySelector('[data-jeere-inc],[data-jeere-dec],[data-jeere-remove]');
      if (again && !again.disabled) { try { again.focus({ preventScroll: true }); } catch (e) { again.focus(); } }
    }
  }
  // Her networks (fiche.store.social: handles, cleaned by the Jehre app), in every [data-jeere-social]
  var SOCIAL = {
    instagram: { label: 'Instagram', re: /^[A-Za-z0-9._]{1,30}$/, url: function (h) { return 'https://www.instagram.com/' + h + '/'; },
      svg: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r=".6" fill="currentColor"/>' },
    tiktok: { label: 'TikTok', re: /^[A-Za-z0-9._]{2,24}$/, url: function (h) { return 'https://www.tiktok.com/@' + h; },
      svg: '<path d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5"/><path d="M14 4c.4 2.6 2.2 4.4 5 4.6"/>' },
    facebook: { label: 'Facebook', re: /^[A-Za-z0-9.\-]{2,80}$/, url: function (h) { return 'https://www.facebook.com/' + h; },
      svg: '<path d="M14.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.6 1.6-1.6h1.6V4.3a21 21 0 0 0-2.4-.1c-2.4 0-4 1.4-4 4.1v2.2H8.6v3h2.7V21"/>' }
  };
  /* Her shop's extras (never in the editor's preview): her trackers, Meta Pixel and Google Analytics 4 (Paramètres),
     with « add to cart ». No round WhatsApp button on her site any more (decided 4 Dec 2026: it spoils the design). */
  function shopExtras(fiche) {
    if (inEditor || preview || !isObj(fiche) || !isObj(fiche.store)) return;
    var st = fiche.store;
    var t = isObj(st.tracking) ? st.tracking : {}, px = String(t.metaPixel || '').replace(/\D/g, ''), ga = String(t.ga4 || '').trim().toUpperCase();
    if (window.__jeereTracking) return;
    window.__jeereTracking = true;
    if (/^\d{8,20}$/.test(px)) {
      /* eslint-disable */
      !function (f, b, e, v, n, a2, s2) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; a2 = b.createElement(e); a2.async = !0; a2.src = v; s2 = b.getElementsByTagName(e)[0]; s2.parentNode.insertBefore(a2, s2); }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
      window.fbq('init', px); window.fbq('track', 'PageView');
    }
    if (/^G-[A-Z0-9]{4,15}$/.test(ga)) {
      var g = document.createElement('script'); g.async = true; g.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(ga); document.head.appendChild(g);
      window.dataLayer = window.dataLayer || []; window.gtag = function () { window.dataLayer.push(arguments); }; window.gtag('js', new Date()); window.gtag('config', ga);
    }
  }
  function shopTrack(ev) {
    try { if (window.fbq) window.fbq('track', ev); } catch (e) { /* ignore */ }
    try { if (window.gtag && ev === 'AddToCart') window.gtag('event', 'add_to_cart'); } catch (e) { /* ignore */ }
  }
  function drawSocial(fiche) {
    var boxes = $$('[data-jeere-social]');
    if (!boxes.length) return;
    var soc = isObj(fiche) && isObj(fiche.store) && isObj(fiche.store.social) ? fiche.store.social : {};
    var nets = ['instagram', 'tiktok', 'facebook'].filter(function (k) { return typeof soc[k] === 'string' && SOCIAL[k].re.test(soc[k]); });
    if (!document.getElementById('jeere-social-css')) {
      var st = document.createElement('style'); st.id = 'jeere-social-css';
      st.textContent = '[data-jeere-social]{display:flex;flex-wrap:wrap;gap:10px}[data-jeere-social][hidden],[data-jeere-social-fallback][hidden]{display:none!important}' +
        '.jeere-social{display:inline-grid;place-items:center;width:40px;height:40px;border-radius:50%;border:1px solid currentColor;color:inherit;opacity:.85;text-decoration:none;transition:opacity .15s,transform .15s}' +
        '.jeere-social:hover{opacity:1;transform:translateY(-1px)}.jeere-social svg{width:19px;height:19px}';
      document.head.appendChild(st);
    }
    boxes.forEach(function (box) {
      box.innerHTML = '';
      nets.forEach(function (k) {
        var a = document.createElement('a');
        a.className = 'jeere-social'; a.href = SOCIAL[k].url(soc[k]); a.target = '_blank'; a.rel = 'noopener noreferrer';
        a.setAttribute('aria-label', SOCIAL[k].label + ' · ' + (k === 'facebook' ? soc[k] : '@' + soc[k]));
        a.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + SOCIAL[k].svg + '</svg>';
        box.appendChild(a);
      });
      box.hidden = !nets.length;
    });
    // the site's own placeholder (« instagram · tiktok » in words) gives way to her real links
    $$('[data-jeere-social-fallback]').forEach(function (el) { el.hidden = !!nets.length; });
  }

  /* A product page (the product is the page itself, not a card in a list) whose product has several photos: they slide
   * in the frame of the big one (a finger, or two arrows with a mouse), small dots say which. Removed when the product
   * has one photo again. */
  /* A card that shows ANOTHER product than the model's (she chose it for this case): what the card says about the
   * model's product goes with it. Its label (« Best-seller », « Nouveau ») becomes her product's, or goes; its small
   * line (« Gels douche », « 3 paquets · 18 pouces ») becomes her category, or goes; an old price or a « -19 % » goes.
   * Its photo: her product's; else the model's photo of that product when it has a card on the page; else a plain
   * light square (never the photo of another product). A card back on the model's product gets back all of it. */
  var NO_PHOTO = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="800" viewBox="0 0 640 800"><rect width="640" height="800" fill="#F2F2EF"/><g fill="none" stroke="#C9C9C2" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"><rect x="250" y="330" width="140" height="120" rx="22"/><circle cx="290" cy="372" r="12"/><path d="M262 440l42-42 30 30 18-18 36 36"/></g></svg>');
  /* « Plain »: on a seller's store, a photo of the model she has not replaced is a clean light frame of the same size
     (in the editor it says where to put her photo); a product card with no product of hers is hidden on her shop.
     The model's own demo (its gallery, the team's demo stores) keeps its photos. */
  var PLAIN = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="0 0 1200 1200" preserveAspectRatio="xMidYMid slice"><rect width="1200" height="1200" fill="#D9D9D3"/></svg>');
  var PLAIN_EDIT = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="0 0 1200 1200" preserveAspectRatio="xMidYMid slice"><rect width="1200" height="1200" fill="#E4E4DF"/><g transform="translate(600 560)"><circle r="54" fill="#FFFFFF" stroke="#D6D6D0" stroke-width="3"/><path d="M0 -20v40M-20 0h40" stroke="#6F6F68" stroke-width="5" stroke-linecap="round"/></g><text x="600" y="660" text-anchor="middle" font-family="Poppins, Arial, sans-serif" font-size="30" font-weight="500" fill="#6F6F68">Ajoutez votre photo</text></svg>');
  function plainOn() { return !DEMO_STORES[preview ? (viewing || slug) : slug]; }
  function plainSrc() { return inEditor ? PLAIN_EDIT : PLAIN; }
  /* A site made to measure for one client (its script names her own store, and it is none of the models): the photos of
     the page are hers, they always stay. */
  function ownSite(fiche) {
    if (pageModel || (me && me.getAttribute('data-model')) || (viewing && viewing !== slug)) return false;
    return !(isObj(fiche) && isObj(fiche.store) && fiche.store.model);
  }
  // a photo of the page that is a decoration of the model (a logo, an icon, an avatar) keeps its picture
  function plainable(img) {
    if (img.closest && img.closest('header, footer, [class*="logo"], [class*="avatar"], [class*="icon"]')) return false;
    // on a product page, the small pictures of the model's other products (MICHOU's « autres pièces »): its products,
    // never hers, are not shown on her product page, whatever their size
    if (onProductPage() && img.closest && img.closest('a[href*="produits/"]') && !img.closest('[data-jeere-product] [data-jeere-product]')) return true;
    var r = img.getBoundingClientRect ? img.getBoundingClientRect() : null;
    var w = (r && r.width) || img.naturalWidth || 0, h = (r && r.height) || img.naturalHeight || 0;
    return !(w && w < 72) && !(h && h < 72);
  }
  function setPlain(img) {
    var to = plainSrc();
    if (img.getAttribute('src') !== to) { img.removeAttribute('srcset'); img.removeAttribute('sizes'); img.setAttribute('src', to); }
    img.setAttribute('data-jeere-plain', '');
    if (!img.style.objectFit) img.style.objectFit = 'cover';
  }
  var LABELS = { best: 'Best-seller', new: 'Nouveau', promo: 'Promo' };
  function keepOrig(el) {
    if (!el.hasAttribute('data-jeere-o-text')) { el.setAttribute('data-jeere-o-text', el.textContent); el.setAttribute('data-jeere-o-display', el.style.display || ''); }
  }
  function backOrig(el) {
    if (!el.hasAttribute('data-jeere-o-text')) return;
    el.textContent = el.getAttribute('data-jeere-o-text'); el.style.display = el.getAttribute('data-jeere-o-display');
  }
  function cards() {
    $$('[data-jeere-product]').filter(outsideLines).forEach(function (c) {
      var id = c.getAttribute('data-jeere-product'), slot = c.getAttribute('data-jeere-slot-product') || id;
      var p = S.products && S.products[id], was = c.getAttribute('data-jeere-model-name') || '';
      var moved = slot !== id || !!(p && p.name && was && plainName(p.name) !== was);
      // on a product page, the words around the name in its title (« Michou … Noir délavé ») are the model's
      var nm = c.querySelector('[data-jeere-name]'), title = nm && nm.parentElement && /^H[1-3]$/.test(nm.parentElement.tagName) && nm.parentElement.children.length === 1 ? nm.parentElement : null;
      if (title) Array.prototype.forEach.call(title.childNodes, function (t) {
        if (t.nodeType !== 3) return;
        if (!t.hasOwnProperty('jeereWas')) t.jeereWas = t.nodeValue;
        t.nodeValue = moved && p ? '' : t.jeereWas;
      });
      var img = c.querySelector('img[data-jeere-photo]') || c.querySelector('img');
      if (img && !img.hasAttribute('data-jeere-model-src')) img.setAttribute('data-jeere-model-src', img.getAttribute('src') || '');
      var badges = $$('[class*="badge"], [class*="__tag"]', c).filter(function (e) { return !e.children.length; });
      var lines = $$('[class*="__cat"], [class*="__detail"], [class*="__matiere"], [class*="__meta"]', c).filter(function (e) { return !e.querySelector('[data-jeere-price], [data-jeere-name]') && !/^(DL|UL|OL|TABLE)$/.test(e.tagName); });
      var olds = $$('[class*="__promo"], s', c);
      badges.concat(lines, olds).forEach(keepOrig);
      // on her store, a case showing the model's demo product (none of hers in it): hidden on her shop, a plain
      // frame in the editor (she chooses a product for it)
      var demo = !p && plainOn() && !!S.products;
      var nm2 = c.querySelector('[data-jeere-name]'), pr2 = c.querySelector('[data-jeere-price]');
      if (demo && isCard(c) && inEditor) {
        [nm2, pr2].forEach(function (e) { if (e) keepOrig(e); });
        if (nm2) nm2.textContent = 'Case vide';
        if (pr2) pr2.textContent = 'Choisissez un produit';
      } else if (!p) [nm2, pr2].forEach(function (e) { if (e) backOrig(e); });
      // her product's own page: the model's page of this card, told which product (?p=<id>)
      $$('a[href]', c).forEach(function (a) {
        var h = a.getAttribute('href') || '';
        if (!a.hasAttribute('data-jeere-href0')) { if (!h || h.charAt(0) === '#' || /^(mailto|tel|javascript):/i.test(h)) return; a.setAttribute('data-jeere-href0', h); }
        var h0 = a.getAttribute('data-jeere-href0');
        a.setAttribute('href', p && !demo ? h0.split('?')[0] + '?p=' + encodeURIComponent(id) : h0);
      });
      if (isCard(c)) {
        if (demo && !inEditor) { if (!c.hasAttribute('data-jeere-plain-hid')) { c.setAttribute('data-jeere-plain-hid', c.style.display || ''); c.style.display = 'none'; } }
        else if (c.hasAttribute('data-jeere-plain-hid')) { c.style.display = c.getAttribute('data-jeere-plain-hid'); c.removeAttribute('data-jeere-plain-hid'); }
      }
      if (demo && img) { setPlain(img); badges.concat(lines, olds).forEach(function (e) { e.style.display = 'none'; }); return; }
      if (img && img.hasAttribute('data-jeere-plain')) img.removeAttribute('data-jeere-plain');
      if (!p || !moved) {
        badges.concat(lines, olds).forEach(backOrig);
        $$('[data-jeere-cls0]', c).forEach(function (e) { e.className = e.getAttribute('data-jeere-cls0'); e.removeAttribute('data-jeere-cls0'); });
        // the model's own product (or hers with no photo of its own): the model's photo, whatever was shown before
        img && img.removeAttribute('data-jeere-no-photo');
        if (img && p && !p.image && plainOn()) { setPlain(img); return; }
        if (img && (!p || !p.image) && img.getAttribute('data-jeere-model-src') && img.getAttribute('src') !== img.getAttribute('data-jeere-model-src')) { img.removeAttribute('srcset'); img.setAttribute('src', img.getAttribute('data-jeere-model-src')); }
        return;
      }
      var label = LABELS[p.badge] || '';
      badges.forEach(function (e) {
        if (!label) { e.style.display = 'none'; return; }
        e.textContent = label; e.style.display = e.getAttribute('data-jeere-o-display');
        e.className = e.className.replace(/(badge--)(best|new|promo)\b/, '$1' + p.badge);
      });
      if (c.hasAttribute('data-tags')) c.setAttribute('data-tags', p.badge || '');
      lines.forEach(function (e) { if (p.category) { e.textContent = p.category; e.style.display = e.getAttribute('data-jeere-o-display'); } else e.style.display = 'none'; });
      olds.forEach(function (e) { e.style.display = 'none'; });
      // the model's sale price drawn apart (MICHOU's red « now » beside its struck price): her price, with the old
      // one gone, is not shown as a sale
      var sale = olds.length ? c.querySelector('[data-jeere-price]') : null;
      if (sale && /(^|\s)(now|sale|promo|[a-z0-9-]+__(now|sale|promo))(\s|$)/.test(sale.className)) {
        if (!sale.hasAttribute('data-jeere-cls0')) sale.setAttribute('data-jeere-cls0', sale.className);
        sale.className = sale.className.replace(/(^|\s)(now|sale|promo|[a-z0-9-]+__(now|sale|promo))(?=\s|$)/g, ' ').trim();
      }
      if (img && p.image) img.removeAttribute('data-jeere-no-photo');
      if (img && !p.image) {
        var own = document.querySelector(attrSel('data-jeere-slot-product', id) + ' img[data-jeere-model-src]');
        var src = plainOn() ? plainSrc() : own && own !== img ? own.getAttribute('data-jeere-model-src') : NO_PHOTO;
        if (img.getAttribute('src') !== src) { img.removeAttribute('srcset'); img.removeAttribute('sizes'); img.setAttribute('src', src); }
        img.setAttribute('data-jeere-no-photo', src === NO_PHOTO ? '1' : '');
      }
    });
  }
  /* A product page of hers: what the page says about the model's product becomes hers. Her description in the
   * paragraph marked by markProductPage, her line breaks kept (« - Taille 18 » stays a line); her name at the end of
   * « Boutique / … ». Her product with no description: the paragraph is hidden (the model's sample text would read as
   * hers); MICHOU's « détails du produit » with it, rather than opening on nothing. The model's sample details beside
   * it (SOYEUSE « 100 % cheveux humains… », ANSE « Matière… ») go once she wrote her own; its small line above the name
   * (« Tissages · Body wave · 3 paquets ») becomes her category, or goes. Nothing is removed from the page (the editor
   * counts its elements): only words and display change. */
  function pageWords() {
    var page = pageMain();
    var pm = $$('[data-jeere-page-desc]')[0], pid = pm ? idOf(pm, 'data-jeere-desc') : page ? page.getAttribute('data-jeere-product') : '';
    var p = pid && S.products && S.products[pid];
    $$('[data-jeere-page-desc]').forEach(function (el) {
      var words = p ? p.description || '' : el.getAttribute('data-jeere-o-text') || '';
      if (el.textContent !== words) el.textContent = words;
      el.style.whiteSpace = p && /\n/.test(words) ? 'pre-line' : '';
      var box = el.parentElement && el.parentElement.tagName === 'DETAILS' ? el.parentElement : el;
      box.style.display = words.trim() ? (box === el ? el.getAttribute('data-jeere-o-display') || '' : '') : 'none';
    });
    $$('[data-jeere-page-name]').forEach(function (el) {
      var name = p && p.name ? p.name : el.getAttribute('data-jeere-o-text');
      if (el.textContent !== name) el.textContent = name;
    });
    if (!page || !p || !french(page)) return;
    var mine = p.description;
    var samples = Array.prototype.slice.call(page.querySelectorAll('ul[class*="__specs"], dl[class*="__details"], p[class*="__matiere"]'));
    var h1 = page.querySelector('h1');
    var cat = Array.prototype.slice.call(page.querySelectorAll('p[class*="__cat"]'));
    var eb = h1 && h1.previousElementSibling;
    if (eb && eb.tagName === 'P' && /eyebrow/.test(eb.className) && cat.indexOf(eb) < 0) cat.push(eb);
    // the model's sample details and its small line are never shown on her real product (they would read as hers)
    samples.forEach(function (e) { keepOrig(e); e.style.display = 'none'; });
    cat.forEach(function (e) {
      keepOrig(e);
      if (p.category) { e.textContent = p.category; e.style.display = e.getAttribute('data-jeere-o-display'); }
      else e.style.display = 'none';
    });
  }
  /* Her own photo fills its frame. Some models draw their products cut out, small in a white frame with a shadow: a real
     photo in it looks like a picture on a white card. Such a photo goes edge to edge (what she sets in the editor,
     « Photo entière », still wins: it is written on the photo itself). */
  function fillPhoto(img, p) {
    fullCss();
    if (!p || !p.image || !plainOn()) { img.removeAttribute('data-jeere-full'); return; }
    if (img.hasAttribute('data-jeere-full')) return;
    try {
      var c = window.getComputedStyle(img);
      if (img.style.objectFit !== 'contain' && c.objectFit === 'contain') img.setAttribute('data-jeere-full', c.position === 'absolute' ? 'abs' : '');
    } catch (e) { /* the model's own look */ }
  }
  /* Her photos are stored in up to three sizes (…-640.webp, …-1280.webp, …-2048.webp: the longest side): the browser takes
     the one this place needs, not the biggest (a list of products weighed tens of megabytes on a phone). */
  function light(img, wide) {
    var src = img.getAttribute('src') || '', m = /^(https:\/\/[^?#]+\/store-media\/[^?#]+-)(\d{3,4})\.webp$/.exec(src);
    if (!m || +m[2] <= 640) return;
    var w = Math.round(wide || (img.parentElement && img.parentElement.getBoundingClientRect().width) || 0);
    var set = [640, 1280, +m[2]].filter(function (n, i, a) { return n <= +m[2] && a.indexOf(n) === i; }).map(function (n) { return m[1] + n + '.webp ' + Math.round(n * 0.75) + 'w'; }).join(', ');
    img.setAttribute('sizes', (w || 360) + 'px');
    if (img.getAttribute('srcset') !== set) img.setAttribute('srcset', set);
  }
  function fullCss() {
    if (document.getElementById('jeere-full-css')) return;
    var st = document.createElement('style'); st.id = 'jeere-full-css';
    var I = 'html body img[data-jeere-photo][data-jeere-full]', G = '[data-jeere-gallery]', T = '[data-jeere-slides]', D = '[data-jeere-dots]';
    st.textContent = I + '{object-fit:cover;filter:none;padding:0}' +
      I + '[data-jeere-full="abs"]{inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0}' +
      // the photos of a product, one beside the other in the frame of the big one: slid with a finger
      G + '{position:absolute;inset:0;z-index:0}' +
      T + '{position:absolute;inset:0;display:flex;overflow-x:auto;overflow-y:hidden;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;scrollbar-width:none;-webkit-overflow-scrolling:touch}' +
      T + '::-webkit-scrollbar{display:none}' +
      'html body ' + T + ' img{position:static;flex:0 0 100%;width:100%;height:100%;min-width:0;min-height:0;max-width:none;max-height:none;margin:0;padding:0;object-fit:cover;filter:none;transform:none;scroll-snap-align:center;scroll-snap-stop:always;background:#F2F2EF}' +
      D + '{position:absolute;left:0;right:0;bottom:12px;display:flex;justify-content:center;gap:6px;pointer-events:none}' +
      D + ' i{width:6px;height:6px;border-radius:999px;background:#FFFFFF;opacity:.6;box-shadow:0 0 3px rgba(0,0,0,.4);transition:width .2s,opacity .2s}' +
      D + ' i[data-on]{width:18px;opacity:1}' +
      G + ' button{position:absolute;top:50%;display:none;align-items:center;justify-content:center;width:40px;height:40px;margin:-20px 0 0;padding:0;border:0;border-radius:999px;background:rgba(255,255,255,.92);color:#111111;box-shadow:0 1px 6px rgba(0,0,0,.14);cursor:pointer}' +
      G + ' button[disabled]{opacity:0;pointer-events:none}' +
      '@media (hover:hover) and (pointer:fine){' + G + ' button{display:flex}}' +
      // her product's name on its page: the models' big letters are made for short names
      '@media (max-width:699px){html body [data-jeere-pdp-name]{font-size:clamp(26px,7.4vw,32px);line-height:1.12;overflow-wrap:break-word}' +
      // the band of words that scrolls by: thinner on a phone, two or three words of it seen at once
      'html[data-jeere-hers] body .ruban__track{padding:8px 0;gap:20px;font-size:10px;letter-spacing:.14em}html[data-jeere-hers] body .ruban__track span::after{margin-left:20px}}' +
      // one button on her product page: « Ajouter au panier » (the models had « Commander maintenant » under it)
      'html[data-jeere-hers] body :is([data-soyeuse-buy],[data-seve-buy],[data-anse-buy]){display:none!important}';
    document.head.appendChild(st);
  }
  function galleries() {
    $$('[data-jeere-gallery]').forEach(function (g) { g.parentNode && g.parentNode.removeChild(g); });
    // the box that held the big photo and its small ones together goes back to the big photo alone
    $$('[data-jeere-gallery-box]').forEach(function (w) { while (w.firstChild) w.parentNode.insertBefore(w.firstChild, w); w.parentNode.removeChild(w); });
    // the product of a product page: the page itself (MICHOU's <main>), or the first product of a page under /produits/
    var pages = $$('main[data-jeere-product], [data-jeere-product][data-jeere-page]');
    if (!pages.length && /\/produits?\/[^/]+\/?$/.test(location.pathname)) { var first = document.querySelector('[data-jeere-product]'); if (first) pages = [first]; }
    pages.forEach(function (page) {
      var p = S.products && S.products[page.getAttribute('data-jeere-product')];
      var big = page.querySelector('img[data-jeere-photo]');
      var h1 = page.querySelector('h1');
      if (h1 && p && plainOn() && (h1.hasAttribute('data-jeere-name') || h1.querySelector('[data-jeere-name]'))) { fullCss(); h1.setAttribute('data-jeere-pdp-name', ''); }
      if (!p || !big || !p.images || p.images.length < 2) return;
      fullCss();
      var holder = big.parentElement;
      // the big photo straight among the words: a box of its own, which keeps its place
      if (holder === page || holder.querySelector('[data-jeere-name], [data-jeere-price], [data-jeere-add]')) {
        holder = document.createElement('div');
        holder.setAttribute('data-jeere-gallery-box', '');
        holder.style.minWidth = '0';
        big.parentNode.insertBefore(holder, big);
        holder.appendChild(big);
      }
      if (window.getComputedStyle(holder).position === 'static') holder.style.position = 'relative';
      var g = document.createElement('div'), track = document.createElement('div'), dots = document.createElement('div'), n = p.images.length, at = 0;
      g.setAttribute('data-jeere-gallery', '');
      g.setAttribute('role', 'group');
      g.setAttribute('aria-label', 'Photos du produit');
      // in the editor a touch must still reach the photo itself (to change it)
      if (inEditor) g.style.pointerEvents = 'none';
      track.setAttribute('data-jeere-slides', '');
      track.tabIndex = 0;
      dots.setAttribute('data-jeere-dots', '');
      dots.setAttribute('aria-hidden', 'true');
      p.images.forEach(function (src, i) {
        var im = document.createElement('img');
        im.loading = i ? 'lazy' : 'eager'; im.decoding = 'async';
        im.src = src; im.alt = (p.name ? p.name + ', photo ' : 'Photo ') + (i + 1) + ' sur ' + n;
        if (big.style.objectPosition) im.style.objectPosition = big.style.objectPosition;
        if (big.style.objectFit) im.style.objectFit = big.style.objectFit;
        light(im, holder.getBoundingClientRect().width);
        track.appendChild(im);
        dots.appendChild(document.createElement('i'));
      });
      function go(i, still) { track.scrollTo({ left: Math.max(0, Math.min(n - 1, i)) * track.clientWidth, behavior: still ? 'auto' : 'smooth' }); }
      function arrow(d) {
        var b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('aria-label', d < 0 ? 'Photo précédente' : 'Photo suivante');
        b.style[d < 0 ? 'left' : 'right'] = '12px';
        b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + (d < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7') + '"/></svg>';
        b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); go(at + d); });
        return b;
      }
      var prev = arrow(-1), next = arrow(1);
      function mark(i) {
        at = Math.max(0, Math.min(n - 1, i));
        Array.prototype.forEach.call(dots.children, function (d, k) { if (k === at) d.setAttribute('data-on', ''); else d.removeAttribute('data-on'); });
        prev.disabled = at === 0; next.disabled = at === n - 1;
      }
      track.addEventListener('scroll', function () { if (track.clientWidth) mark(Math.round(track.scrollLeft / track.clientWidth)); }, { passive: true });
      // a choice (a length, a colour) that has its own photo: the slider goes to it
      g.jeereShow = function (src) {
        if (g.jeereAt === src) return;
        g.jeereAt = src;
        var i = p.images.indexOf(src), first = track.firstChild, want = i < 0 ? src : p.images[0];
        if (first.getAttribute('src') !== want) { first.removeAttribute('srcset'); first.setAttribute('src', want); light(first, holder.getBoundingClientRect().width); }
        go(Math.max(0, i), true); mark(Math.max(0, i));
      };
      mark(0);
      g.appendChild(track); g.appendChild(dots); g.appendChild(prev); g.appendChild(next);
      holder.insertBefore(g, big.nextSibling);
    });
    pdpColumns();
  }
  // a tablet: the photos on the left, the name, the price, the choices and the buttons on the right (the models put them
  // one under the other below 900 px wide); a phone keeps them one under the other
  function pdpColumns() {
    $$('[data-jeere-pdp]').forEach(function (c) { c.removeAttribute('data-jeere-pdp'); });
    var big = document.querySelector('img[data-jeere-photo]'), act = document.querySelector('[data-jeere-add]') || document.querySelector('[data-jeere-price]');
    if (!big || !act || !(/\/produits?\/[^/]+\/?$/.test(location.pathname) || document.querySelector('main[data-jeere-product], [data-jeere-product][data-jeere-page]'))) return;
    var c = big.parentElement; while (c && !c.contains(act)) c = c.parentElement;
    if (!c || c === document.body || !/grid/.test(window.getComputedStyle(c).display)) return;
    var kids = Array.prototype.filter.call(c.children, function (k) { return window.getComputedStyle(k).display !== 'none'; });
    if (kids.length !== 2 || !kids[0].contains(big) || !kids[1].contains(act)) return;
    c.setAttribute('data-jeere-pdp', '');
    if (!document.getElementById('jeere-pdp-css')) {
      var st = document.createElement('style'); st.id = 'jeere-pdp-css';
      st.textContent = '@media (min-width:700px) and (max-width:1024px){[data-jeere-pdp]{grid-template-columns:minmax(0,1.05fr) minmax(0,1fr)!important;column-gap:clamp(24px,4vw,48px)!important;align-items:start!important}' +
        '[data-jeere-pdp]>*{grid-column:auto!important;grid-row:auto!important;order:0!important;min-width:0}}';
      document.head.appendChild(st);
    }
  }
  function render() {
    var d = cartDetail();
    $$('[data-jeere-count]').forEach(function (el) { el.textContent = String(d.count); });
    $$('[data-jeere-total]').forEach(function (el) { el.textContent = fmt(d.total); el.setAttribute('data-jeere-amount', String(d.total)); });
    $$('[data-jeere-lines]').forEach(function (box) { renderLines(box, d); });
    $$('[data-jeere-checkout]').forEach(function (el) {
      var off = !d.count;
      if (el.tagName === 'A') {
        if (off) { el.removeAttribute('href'); el.setAttribute('aria-disabled', 'true'); } else { el.setAttribute('href', d.url); el.removeAttribute('aria-disabled'); }
      } else if ('disabled' in el) el.disabled = off;
    });
  }

  /* ---------------------------------------------------------------- the variants on a product page */

  // the variant with these values, or null
  function matchVariant(p, values) {
    for (var i = 0; i < p.variants.length; i++) { var v = p.variants[i], ok = true; for (var k = 0; k < values.length; k++) if (v.values[k] !== values[k]) ok = false; if (ok) return v; }
    return null;
  }
  function pickedOf(pid, p) {
    var pick = S.pick[pid];
    if (!pick || !matchVariant(p, pick)) {
      var first = null;
      for (var i = 0; i < p.variants.length && !first; i++) if (p.variants[i].available) first = p.variants[i];
      pick = S.pick[pid] = (first || p.variants[0]).values.slice();
    }
    return pick;
  }
  function variantStyle() {
    if (document.getElementById('jeere-variants-css')) return;
    var st = document.createElement('style');
    st.id = 'jeere-variants-css';
    st.textContent = '.jeere-variants{display:grid;gap:14px;margin:18px 0;flex:1 1 100%}.jeere-opt-name{display:block;font-size:.85em;opacity:.75;margin:0 0 8px}' +
      '.jeere-opt-name b{opacity:1;font-weight:600}.jeere-opt-vals{display:flex;flex-wrap:wrap;gap:8px}' +
      '.jeere-variants button{font:inherit;font-size:.9em;color:inherit;background:transparent;border:1px solid currentColor;border-radius:999px;padding:8px 16px;cursor:pointer;opacity:.7;line-height:1.2}' +
      '.jeere-variants button[aria-pressed="true"]{opacity:1;box-shadow:inset 0 0 0 1px currentColor;font-weight:600}' +
      '.jeere-variants button[data-off]{opacity:.35;text-decoration:line-through}';
    document.head.appendChild(st);
  }
  function variantsPicker() {
    var main = pageMain();
    if (!main || !S.products) return;
    var pid = main.getAttribute('data-jeere-product') || wantedProduct(), p = pid ? S.products[pid] : null;
    var box = main.querySelector('[data-jeere-variants]');
    if (!p || !p.variants || !p.variants.length) { if (box && box.parentNode) box.parentNode.removeChild(box); return; }
    variantStyle();
    var pick = pickedOf(pid, p), v = matchVariant(p, pick);
    if (!box) {
      box = document.createElement('div');
      box.setAttribute('data-jeere-variants', '');
      box.className = 'jeere-variants';
      var addb = main.querySelector('[data-jeere-add]'), at = addb ? (addb.closest('form') || addb) : null;
      if (at && at.parentNode) at.parentNode.insertBefore(box, at); else main.appendChild(box);
      box.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('button[data-jeere-opt]') : null;
        if (!b) return;
        e.preventDefault();
        var i = parseInt(b.getAttribute('data-jeere-opt'), 10), val = b.getAttribute('data-jeere-val'), cur = S.pick[pid].slice();
        cur[i] = val;
        // that value with the others she chose, else the first variant on sale with that value
        if (!matchVariant(p, cur) || !matchVariant(p, cur).available) {
          for (var k = 0; k < p.variants.length; k++) if (p.variants[k].values[i] === val && p.variants[k].available) { cur = p.variants[k].values.slice(); break; }
        }
        S.pick[pid] = cur;
        variantsPicker();
      });
    }
    box.innerHTML = p.options.map(function (o, i) {
      return '<div class="jeere-opt" role="group" aria-label="' + escHtml(o.name) + '"><span class="jeere-opt-name">' + escHtml(o.name) + ' : <b>' + escHtml(pick[i] || '') + '</b></span><div class="jeere-opt-vals">' +
        o.values.map(function (val) {
          var any = p.variants.some(function (x) { return x.values[i] === val && x.available; });
          return '<button type="button" data-jeere-opt="' + i + '" data-jeere-val="' + escHtml(val) + '" aria-pressed="' + (pick[i] === val) + '"' + (any ? '' : ' data-off="1" aria-label="' + escHtml(val) + ' (épuisé)"') + '>' + escHtml(val) + '</button>';
        }).join('') + '</div></div>';
    }).join('');
    var key = v ? pid + '--' + v.id : '';
    $$('[data-jeere-add]').filter(outsideLines).forEach(function (b) {
      if (idOf(b, 'data-jeere-add') !== pid) return;
      if (v && v.available) {
        b.setAttribute('data-jeere-variant', key);
        if (b.getAttribute('data-jeere-off') === '1') {
          var o = originals ? originals.get(b) : null;
          b.removeAttribute('data-jeere-off');
          if (o) { b.innerHTML = o.text; if (o.label === null) b.removeAttribute('aria-label'); else b.setAttribute('aria-label', o.label); }
          if ('disabled' in b) b.disabled = o ? o.disabled : false;
          b.removeAttribute('aria-disabled');
        }
      } else {
        remember(b);
        b.removeAttribute('data-jeere-variant');
        b.setAttribute('data-jeere-off', '1');
        b.textContent = b.hasAttribute('data-jeere-soldout') ? b.getAttribute('data-jeere-soldout') : 'Épuisé';
        if ('disabled' in b) b.disabled = true;
        b.setAttribute('aria-disabled', 'true');
      }
    });
    if (v) $$('[data-jeere-price]', main).forEach(function (el) {
      if (idOf(el, 'data-jeere-price') !== pid) return;
      var t = fmt(v.price);
      if (el.textContent !== t) el.textContent = t;
      el.setAttribute('data-jeere-amount', String(v.price));
    });
    if (v && v.image) {
      var img = main.querySelector('img[data-jeere-photo]');
      if (img && img.getAttribute('src') !== v.image) { img.removeAttribute('srcset'); img.removeAttribute('sizes'); img.setAttribute('src', v.image); light(img); }
      var slider = main.querySelector('[data-jeere-gallery]');
      if (slider && slider.jeereShow) slider.jeereShow(v.image);
    }
  }

  function onClick(e) {
    var t = e.target && e.target.closest ? e.target : null;
    if (!t) return;
    var el = t.closest('[data-jeere-add],[data-jeere-inc],[data-jeere-dec],[data-jeere-remove],[data-jeere-checkout]');
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') {
      if (el && el.tagName === 'A') e.preventDefault();
      return;
    }
    if (el.hasAttribute('data-jeere-checkout')) {
      e.preventDefault();
      if (!Object.keys(S.cart).length) return;
      try { window.location.assign(checkoutUrl()); } catch (x) { window.location.href = checkoutUrl(); }
      return;
    }
    var id;
    if (el.hasAttribute('data-jeere-add')) {
      id = idOf(el, 'data-jeere-add');
      // a product with options: the variant chosen on its page, else its page to choose one
      var pv = id && S.products ? S.products[id] : null;
      if (pv && pv.variants && pv.variants.length) {
        e.preventDefault();
        var key = el.getAttribute('data-jeere-variant');
        if (!key) {
          var c0 = el.closest ? el.closest('[data-jeere-product]') : null, a0 = c0 ? c0.querySelector('a[href]') : null;
          var to = a0 ? (a0.getAttribute('data-jeere-href') || a0.href) : '';
          if (to && !inEditor) { try { window.location.assign(to); } catch (x) { window.location.href = to; } }
          return;
        }
        id = key;
      }
      if (id) {
        e.preventDefault();
        if (add(id, 1)) {
          shopTrack('AddToCart');
          if (el.hasAttribute('data-jeere-go') && !inEditor) { try { window.location.assign(checkoutUrl()); } catch (x) { window.location.href = checkoutUrl(); } }
        }
      }
      return;
    }
    if (el.hasAttribute('data-jeere-inc')) { id = idOf(el, 'data-jeere-inc'); if (id) { e.preventDefault(); add(id, 1); } return; }
    if (el.hasAttribute('data-jeere-dec')) { id = idOf(el, 'data-jeere-dec'); if (id) { e.preventDefault(); set(id, (S.cart[id] || 0) - 1); } return; }
    if (el.hasAttribute('data-jeere-remove')) { id = idOf(el, 'data-jeere-remove'); if (id) { e.preventDefault(); set(id, 0); } }
  }

  /* ---------------------------------------------------------------- the store */

  function fetchStore() {
    // her site (her address): the page came with her published store in it, so her changes are drawn at once
    var pre = window.__JEHRE_STORE__;
    if (isObj(pre) && pre.slug === slug && isObj(pre.fiche)) return Promise.resolve({ ok: true, fiche: pre.fiche });
    if (!slugOk || typeof fetch !== 'function') return Promise.resolve({ ok: false, code: 'notfound' });
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, TIMEOUT) : 0;
    var url = SB_URL + '/rest/v1/stores?slug=eq.' + encodeURIComponent(slug) + '&published=is.true&select=slug,fiche';
    return fetch(url, { headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, Accept: 'application/json' }, signal: ctl ? ctl.signal : undefined })
      .then(function (r) {
        clearTimeout(timer);
        if (!r.ok) return { ok: false, code: 'offline' };
        return r.json().then(function (rows) {
          var row = Array.isArray(rows) ? rows[0] : null;
          return row && isObj(row.fiche) ? { ok: true, fiche: row.fiche } : { ok: false, code: 'notfound' };
        });
      })
      .catch(function () { clearTimeout(timer); return { ok: false, code: 'offline' }; });
  }

  /* ---------------------------------------------------------------- her changes to the page
   * The texts and pictures of a designer model, numbered in page order (the demo band left out), changed in the
   * Jehre editor and kept in her fiche (store.site.t / store.site.i). Inside the editor, a click picks one. */
  var MODEL_NAMES = { seve: 'SÈVE', soyeuse: 'SOYEUSE', michou: 'MICHOU', anse: 'ANSE', regard: 'REGARD', vernie: 'VERNIE', minuit: 'MINUIT' };
  /* The model this page is: the model's own store (data-store is the model), else the model named by the server that
   * serves her store (data-model), else the one of her fiche (store.model). On her store data-store is HER slug. */
  var pageModel = MODEL_NAMES[slug] ? slug : (function () { var m = String((me && me.getAttribute('data-model')) || '').toLowerCase(); return MODEL_NAMES.hasOwnProperty(m) ? m : ''; })();
  function modelName(fiche) {
    if (!pageModel && isObj(fiche) && isObj(fiche.store) && typeof fiche.store.model === 'string' && MODEL_NAMES.hasOwnProperty(fiche.store.model)) pageModel = fiche.store.model;
    return MODEL_NAMES[pageModel] || '';
  }
  var TEXT_SEL = 'h1,h2,h3,h4,h5,p,li,blockquote,figcaption,dt,dd,small,a,button,span,strong,em,b,label';
  var INLINE = { B: 1, I: 1, EM: 1, STRONG: 1, BR: 1, SMALL: 1, U: 1, SPAN: 1 };
  var original = {}, editing = false, parentOrigin = '';
  // every product page of the model is one page for her changes (« /produits/ »): what she changes on « Page produit »
  // in the editor shows on the page of each of her products, whatever its address (/produits/<nom>/)
  function pagePath() {
    var p = location.pathname.replace(/^\/(?:concepts|websites)\/[a-z0-9-]+/, '').replace(/index\.html$/, '');
    p = p ? (p.charAt(p.length - 1) === '/' ? p : p + '/') : '/';
    return /^\/produits?\/[^/]+\/$/.test(p) ? '/produits/' : p;
  }
  function onProductPage() { return /\/produits?\/[^/]+\/?$/.test(location.pathname); }
  function skip(el) { return !!(el.closest && el.closest('[data-jeere-added], [data-jeere-note], [data-jeere-gallery], label.paiement, [data-pay], .concept, .concept-bar, .avis__note-exemple, script, style, noscript, [data-jeere-lines], [data-jeere-price], [data-jeere-name], [data-jeere-page-name], [data-jeere-page-desc], [data-jeere-count], [data-jeere-total], [data-jeere-services], [data-jeere-social], [data-jeere-shop-name], [data-jeere-booking], [data-jeere-appointment], .jb, [hidden]')); }
  function editTexts() {
    return $$(TEXT_SEL).filter(function (el) {
      if (skip(el)) return false;
      if (el.parentElement && el.parentElement.closest && el.parentElement.closest(TEXT_SEL) && editableText(el.parentElement.closest(TEXT_SEL))) return false;
      return editableText(el);
    });
  }
  function designClass(el) { return String(el.getAttribute('class') || '').replace(/(^|\s)jeere-hl(?=\s|$)/g, ' ').trim(); }
  function editableText(el) {
    var t = (el.textContent || '').trim();
    if (!t || t.length > 800) return false;
    // a child with a class of its own is a piece of the design (a logo's name and its line): edited apart
    // (the editor's own outline, jeere-hl, is not a class of the design: a text keeps its number while it is outlined)
    for (var i = 0; i < el.children.length; i++) if (!INLINE[el.children[i].tagName] || el.children[i].children.length || (el.children[i].tagName !== 'BR' && designClass(el.children[i]))) return false;
    return true;
  }
  function ownNodes(el) { return Array.prototype.filter.call(el.childNodes, function (n) { return n.nodeType === 3 && n.nodeValue.replace(/\s+/g, '').length > 0; }); }
  function ownWords(el) { return plain(ownNodes(el).map(function (n) { return n.nodeValue; }).join(' ')).replace(/\s+/g, ' ').trim(); }
  function ownTexts() {
    var whole = editTexts();
    return $$('h1,h2,h3,h4,h5,h6,p,a,button,li,dt,dd,blockquote,figcaption,label,small,span,strong,em').filter(function (el) {
      if (skip(el) || editableText(el) || !ownNodes(el).length) return false;
      if (ownWords(el).length < 2 || (el.textContent || '').length > 800) return false;
      if (credit(el) || (el.closest && el.closest(MARQ))) return false;
      if (isCard(el.closest('[data-jeere-product]'))) return false;
      if (el.closest && el.closest('label.paiement, [data-pay], form label')) return false;
      for (var i = 0; i < whole.length; i++) if (whole[i].contains(el)) return false;
      return true;
    });
  }
  function setOwn(el, text) {
    var ns = ownNodes(el);
    if (!el.hasAttribute('data-jeere-own')) el.setAttribute('data-jeere-own', JSON.stringify(ns.map(function (n) { return n.nodeValue; })));
    var was = []; try { was = JSON.parse(el.getAttribute('data-jeere-own')) || []; } catch (e) { was = []; }
    if (typeof text === 'string') { ns.forEach(function (n, i) { n.nodeValue = i === 0 ? text + (/\s$/.test(was[0] || '') ? ' ' : '') : ''; }); }
    else ns.forEach(function (n, i) { if (typeof was[i] === 'string') n.nodeValue = was[i]; });
  }
  /* A text with a line of its own inside (« Hauts » and, below, « t-shirts lourds et délavés » in a <small> shown as a
   * block): two texts for her. The outer one keeps its number and edits only its own words; the inner lines are
   * numbered apart (|w|), so no other text of the page changes number. */
  function stacked(el) {
    for (var i = 0; i < el.children.length; i++) {
      var c = el.children[i];
      if (c.tagName === 'BR' || !(c.textContent || '').trim()) continue;
      var d = ''; try { var cs = window.getComputedStyle(c); d = cs.display; if (cs.position === 'absolute' || cs.position === 'fixed') return true; } catch (e) { d = ''; }
      if (d && d !== 'inline' && d !== 'inline-block' && d !== 'contents' && d !== 'none') return true;
    }
    return false;
  }
  function stackedLines(whole) {
    var out = [];
    whole.forEach(function (el) {
      if (!ownNodes(el).length || !stacked(el)) return;
      for (var i = 0; i < el.children.length; i++) { var c = el.children[i]; if (c.tagName !== 'BR' && (c.textContent || '').trim()) out.push(c); }
    });
    return out;
  }
  function editVideos() { return $$('video').filter(function (el) { return !skip(el); }); }
  /* Lists (data-jeere-list on the container, data-jeere-item on each item: Pink Frame Studio's videos and its
   * timeline of services): she adds items, copies of the last one, then changes what they say and show. */
  var LIST_MAX = 12;
  function listItems(L) { return Array.prototype.filter.call(L.children, function (c) { return c.hasAttribute('data-jeere-item') && !c.hasAttribute('data-jeere-more'); }); }
  function drawLists(rr) {
    var base = pagePath(), changed = false;
    $$('[data-jeere-list]').forEach(function (L, n) {
      var had = $$('[data-jeere-more]', L);
      var want = Math.max(0, Math.min(LIST_MAX, parseInt(rr[base + '|r|' + n], 10) || 0));
      if (had.length === want) return;
      had.forEach(function (c) { c.parentNode.removeChild(c); });
      var own = listItems(L), last = own[own.length - 1];
      changed = true;
      if (!last) return;
      for (var i = 0; i < want; i++) {
        var c = last.cloneNode(true);
        c.setAttribute('data-jeere-more', n + '.' + i);
        c.removeAttribute('id');
        $$('[data-jeere-hers]', c).forEach(function (x) { x.removeAttribute('data-jeere-hers'); });
        L.appendChild(c);
      }
    });
    if (!changed) return;
    try { document.dispatchEvent(new CustomEvent('jeere:lists')); } catch (e) { /* old browser */ }
    try { window.dispatchEvent(new Event('resize')); } catch (e) { /* old browser */ }
  }
  // her video: hosted in Jehre's storage (store-videos), shown without the model's preview picture
  var VIDEO_URL = SB_URL + '/storage/v1/object/public/store-videos/';
  function applyVideo(x, url) {
    var v = x.el;
    if (!original[x.key]) original[x.key] = { src: v.getAttribute('src'), poster: v.getAttribute('poster'), preload: v.getAttribute('preload') };
    var o = original[x.key];
    if (typeof url === 'string' && url.indexOf(VIDEO_URL) === 0 && !/["'<>\s]/.test(url)) {
      if (v.getAttribute('data-jeere-v') !== url) {
        $$('source', v).forEach(function (s) { s.parentNode.removeChild(s); });
        v.removeAttribute('poster'); v.setAttribute('preload', 'metadata');
        v.setAttribute('src', url + '#t=0.1'); v.setAttribute('data-jeere-v', url);
        try { v.load(); } catch (e) { /* plays when tapped */ }
      }
      v.setAttribute('data-jeere-hers', '');
    } else if (v.hasAttribute('data-jeere-v')) {
      v.removeAttribute('data-jeere-v'); v.removeAttribute('data-jeere-hers');
      ['src', 'poster', 'preload'].forEach(function (a) { if (o[a] == null) v.removeAttribute(a); else v.setAttribute(a, o[a]); });
      try { v.load(); } catch (e) { /* plays when tapped */ }
    }
  }
  function editImgs() { return $$('img').filter(function (el) { return !skip(el) && !(el.closest && el.closest('[data-jeere-logo-img]')); }); }
  // what she can change on this page, numbered in page order: texts (t), pictures (i), the category of a
  // service card (c); and what comes from elsewhere: a product card (p), the list of her services (s)
  // a photo that is a link of the page (a campaign tile « Hauts », « Bas »…), not a product card's
  function photoLink(img) {
    var a = img.closest ? img.closest('a[href]') : null;
    return a && !a.closest('[data-jeere-product]') && !a.closest('header') ? a : null;
  }
  // « Hauts & T-shirts » → « hauts-t-shirts »: the name of a category in the page's own filters (letters and dashes)
  function catSlug(t) {
    var s = String(t || '').toLowerCase();
    try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { /* old browser */ }
    return s.replace(/[^a-z]+/g, '-').replace(/^-+|-+$/g, '');
  }
  // On a seller's own store, the shop's filters are HER categories: each card takes its product's category, the
  // filter buttons take her category names (the model's own are for its demo products).
  function applyCats(fiche) {
    if (!plainOn() && !inEditor) return;
    var prods = Array.isArray(fiche.products) ? fiche.products : [], cat = {};
    prods.forEach(function (p) { if (p && p.id) cat[p.id] = String(p.category || '').trim(); });
    var shown = [];
    $$('[data-jeere-product][data-cat]').forEach(function (c) {
      if (c.hasAttribute('data-jeere-hid')) return;
      var name = cat[c.getAttribute('data-jeere-product')] || '';
      c.setAttribute('data-cat', catSlug(name) || 'autres');
      if (name && shown.indexOf(name) === -1) shown.push(name);
    });
    // in the order of her collections (Collections, store.cats); a name not listed there comes after them
    var order = isObj(fiche.store) && Array.isArray(fiche.store.cats) ? fiche.store.cats.map(function (x) { return String(x || '').trim().toLowerCase(); }) : [];
    if (order.length) {
      var rank = function (n) { var i = order.indexOf(n.toLowerCase()); return i < 0 ? order.length : i; };
      shown = shown.map(function (n, i) { return [n, i]; }).sort(function (x, y) { return rank(x[0]) - rank(y[0]) || x[1] - y[1]; }).map(function (x) { return x[0]; });
    }
    // how many of HER products each filter shows (a model's button with a <sup> keeps its count up to date)
    var howMany = function (slug) { return $$('[data-jeere-product][data-cat]').filter(function (c) { return !c.hasAttribute('data-jeere-hid') && cat[c.getAttribute('data-jeere-product')] !== undefined && (!slug || c.getAttribute('data-cat') === slug); }).length; };
    var named = function (b, name) {
      var sp = b.querySelector('span'), su = b.querySelector('sup');
      if (sp && su) { sp.textContent = name; su.textContent = String(howMany(catSlug(name))); } else b.textContent = name.toLowerCase();
    };
    $$('[data-filter="tout"] sup').forEach(function (su) { su.textContent = String(howMany('')); });
    var pills = $$('[data-filter]').filter(function (b) { return b.getAttribute('data-filter') !== 'tout' && !b.hasAttribute('data-jeere-pill'); });
    if (!pills.length) return;
    $$('[data-jeere-pill]').forEach(function (b) { b.parentNode.removeChild(b); });
    pills.forEach(function (b, i) {
      if (i < shown.length) { b.hidden = false; b.style.display = ''; named(b, shown[i]); b.setAttribute('data-filter', catSlug(shown[i])); }
      else { b.hidden = true; b.style.display = 'none'; }
    });
    // more categories than the model has buttons: the extra ones, working the same way
    var last = pills[pills.length - 1];
    shown.slice(pills.length).forEach(function (name) {
      var b = last.cloneNode(true);
      b.hidden = false; b.style.display = ''; named(b, name); b.setAttribute('data-filter', catSlug(name)); b.setAttribute('data-jeere-pill', ''); b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', function () {
        var want = b.getAttribute('data-filter');
        $$('[data-filter]').forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
        $$('[data-jeere-product][data-cat]').forEach(function (c) { c.hidden = c.getAttribute('data-cat') !== want; });
      });
      last.parentNode.appendChild(b);
    });
  }
  function credit(el) {
    var sel = 'a[href*="kreeative.xyz"]';
    return !!((el.closest && el.closest(sel)) || (el.querySelector && el.querySelector(sel) && (el.textContent || '').length < 400));
  }
  function cardOf(el) { return el.closest ? el.closest('a[data-jeere-book]:not([data-jeere-book=""]), [data-jeere-service]') : null; }
  /* The scrolling bands of a model (« ruban »): a track of short messages that runs in a loop. */
  var MARQ = '.ruban, .marquee, [data-jeere-marquee]';
  function marquees() { return $$(MARQ).filter(function (el) { return !skip(el) && !(el.parentElement && el.parentElement.closest(MARQ)); }); }
  function bandTrack(el) { return el.querySelector('.ruban__track, .marquee__track, [data-jeere-track]') || el.firstElementChild || el; }
  function bandCount(el) {
    if (!el.hasAttribute('data-jeere-mn')) el.setAttribute('data-jeere-mn', String(editTexts().filter(function (t) { return el.contains(t); }).length));
    return parseInt(el.getAttribute('data-jeere-mn'), 10) || 0;
  }
  function bandWords(html) {
    var box = document.createElement('div'), seen = []; box.innerHTML = html;
    Array.prototype.forEach.call(box.children.length ? box.children : [box], function (c) { var t = plain(c.textContent || '').replace(/\s+/g, ' ').trim(); if (t && seen.indexOf(t) === -1) seen.push(t); });
    return seen.join(' • ');
  }
  /* Her band (store.site.m[<key>] = { text, bg, color, speed, hide }): ONE text, its messages separated by « • ».
   * It is written once and runs in a loop without a seam: the messages are repeated until they are wider than
   * the screen, that group is laid twice side by side, and the track slides by exactly one group. */
  function applyBands(all, base) {
    marquees().forEach(function (el, n) {
      var o = isObj(all[base + '|m|' + n]) ? all[base + '|m|' + n] : null, tr = bandTrack(el);
      bandCount(el);
      if (!el.hasAttribute('data-jeere-m')) el.setAttribute('data-jeere-m', JSON.stringify([tr.innerHTML, tr.style.animation || '', el.style.background || '', el.style.color || '', el.style.display || '']));
      var was = []; try { was = JSON.parse(el.getAttribute('data-jeere-m')) || []; } catch (e) { was = []; }
      var own = bandWords(was[0] || '');
      o = o || {};
      var text = typeof o.text === 'string' ? o.text.slice(0, 600).replace(/\s+/g, ' ').trim() : '';
      el.setAttribute('data-jeere-mt', text || own);
      el.style.background = hexColor(o.bg) ? o.bg : (was[2] || '');
      el.style.color = hexColor(o.color) ? o.color : (was[3] || '');
      el.style.display = o.hide === true ? 'none' : (was[4] || '');
      var speed = o.speed === 'slow' || o.speed === 'fast' ? o.speed : '';
      var state = text + '|' + speed;
      if (el.getAttribute('data-jeere-ms') === state) return;
      el.setAttribute('data-jeere-ms', state);
      if (!text && !speed) { tr.innerHTML = was[0] || ''; tr.style.animation = was[1] || ''; return; }
      var msgs = (text || own).split('•').map(function (m) { return m.trim(); }).filter(Boolean).slice(0, 20);
      if (!msgs.length) { tr.innerHTML = was[0] || ''; tr.style.animation = was[1] || ''; return; }
      var group = [], chars = 0;
      do { msgs.forEach(function (m) { group.push(m); chars += m.length + 4; }); } while (chars < 170 && group.length < 80);
      tr.innerHTML = '';
      [0, 1].forEach(function () { group.forEach(function (m) { tr.appendChild(mk('span', '', m)); }); });
      tr.style.width = 'max-content'; tr.style.whiteSpace = 'nowrap';
      if (!document.getElementById('jeere-band-css')) { var st = document.createElement('style'); st.id = 'jeere-band-css'; st.textContent = '@keyframes jeere-band{from{transform:translateX(0)}to{transform:translateX(var(--jeere-band,-50%))}}'; document.head.appendChild(st); }
      var shift = tr.children.length > group.length ? tr.children[group.length].offsetLeft - tr.children[0].offsetLeft : 0;
      tr.style.setProperty('--jeere-band', shift > 0 ? '-' + shift + 'px' : '-50%');
      var still = false; try { still = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { still = false; }
      var pace = speed === 'slow' ? 28 : speed === 'fast' ? 95 : 52;
      tr.style.animation = still ? 'none' : 'jeere-band ' + Math.max(6, Math.round((shift || 1200) / pace)) + 's linear infinite';
    });
  }
  /* The menu at the top (the page's header) and the foot of the page (its footer) are ONE thing on the whole site:
   * what she changes there (a text, a link she hides, its colour, a photo) is kept once and shows on every page. Their
   * keys do not carry the page (« *h|t|a2 », « *f|i|img0 ») and each tag is counted on its own: a page whose menu has
   * another kind of element at one place (ANSE: « Panier » is a button, « Retour à la boutique » a link) does not take
   * what she wrote for the other. What she had written on one page before (« /|t|4 ») is read as hers until she saves
   * again (old). The menu may also be a <nav> of its own next to the header (SOYEUSE): « *n|… ». A header, a footer
   * or a nav inside a section, an article or the page's main part belongs to that page. */
  function chromeOf(el) {
    var c = el && el.closest ? el.closest('header, footer, nav') : null, top = null;
    while (c) { top = c; c = c.parentElement ? c.parentElement.closest('header, footer, nav') : null; }
    if (!top || skip(top) || (top.parentElement && top.parentElement.closest('main, section, article, .strip'))) return '';
    return top.tagName === 'HEADER' ? '*h' : top.tagName === 'FOOTER' ? '*f' : '*n';
  }
  function chromeKey(el, kind, cc) {
    var r = chromeOf(el);
    if (!r) return '';
    var k = r + '|' + kind + '|' + el.tagName.toLowerCase();
    cc[k] = cc[k] || 0;
    return k + (cc[k]++);
  }
  // the key of each section of the page: « <page>|h|<n> », the header and the footer « *h|h|0 », « *f|h|0 » (every page)
  function secKeys(all, base) {
    var cc = {};
    return all.map(function (el, n) {
      var r = (el.tagName === 'HEADER' || el.tagName === 'FOOTER') ? chromeOf(el) : '';
      if (!r) return base + '|h|' + n;
      cc[r] = cc[r] || 0;
      return r + '|h|' + (cc[r]++);
    });
  }
  function keyed() {
    var base = pagePath(), out = [], nt = 0, nc = 0, seenBands = [], mc = {}, cc = {};
    // what sits in an item she added to a list (data-jeere-more="<list>.<n>") has numbers of its own, so the
    // model's texts, photos and videos keep theirs
    var moreKey = function (el, kind) {
      var more = el.closest && el.closest('[data-jeere-more]');
      if (!more) return '';
      var mk = more.getAttribute('data-jeere-more') + kind;
      mc[mk] = mc[mk] || 0;
      return base + '|r' + more.getAttribute('data-jeere-more') + '|' + kind + '|' + (mc[mk]++);
    };
    editTexts().forEach(function (el) {
      var mt = moreKey(el, 't');
      if (mt) { out.push({ el: el, kind: 't', key: mt }); return; }
      var card = cardOf(el), cat = card && /pill|cat|tag|badge/.test(String(el.className || ''));
      if (cat) { var ck = chromeKey(el, 'c', cc); out.push({ el: el, kind: 'c', key: ck || base + '|c|' + nc, old: ck ? base + '|c|' + nc : '', ref: card.getAttribute('data-jeere-book') || card.getAttribute('data-jeere-service') || '' }); nc++; }
      // « Modèle par Kreeative »: the designer's signature stays as it is (it keeps its number, so the other texts keep theirs)
      else if (credit(el)) nt++;
      // a scrolling band is ONE thing to edit: its moving pieces are not offered. They keep the numbers the model
      // gave them (counted once, as the model wrote them), so the texts after the band keep theirs whatever she writes
      else if (el.closest && el.closest(MARQ)) { var band = el.closest(MARQ); if (seenBands.indexOf(band) === -1) { seenBands.push(band); nt += bandCount(band); } }
      // what a product card says comes from the product (the dashboard), not from here; numbers kept
      else if (isCard(el.closest('[data-jeere-product]'))) nt++;
      else { var tk = chromeKey(el, 't', cc); out.push({ el: el, kind: 't', key: tk || base + '|t|' + nt, old: tk ? base + '|t|' + nt : '', own: ownNodes(el).length > 0 && stacked(el) }); nt++; }
    });
    var ni = 0, nv = 0;
    editImgs().forEach(function (el) { var mi = moreKey(el, 'i'), ik = mi ? '' : chromeKey(el, 'i', cc); out.push({ el: el, kind: 'i', key: mi || ik || base + '|i|' + ni, old: ik ? base + '|i|' + ni : '' }); if (!mi) ni++; });
    // her videos (store.site.v) and the lists she can add items to (store.site.r: how many she added)
    editVideos().forEach(function (el) { var mv = moreKey(el, 'v'), vk = mv ? '' : chromeKey(el, 'v', cc); out.push({ el: el, kind: 'v', key: mv || vk || base + '|v|' + nv, old: vk ? base + '|v|' + nv : '' }); if (!mv) nv++; });
    $$('[data-jeere-list]').forEach(function (el, n) { if (!skip(el)) out.push({ el: el, kind: 'r', key: base + '|r|' + n }); });
    // (the product of a product page is not a case: it is the product the page is opened for, chosen in Produits)
    var own = pageMain();
    $$('[data-jeere-product]').forEach(function (el) { var slot = el.getAttribute('data-jeere-slot-product') || el.getAttribute('data-jeere-product'); if (el !== own && !skip(el.parentElement || el)) out.push({ el: el, kind: 'p', key: base + '|p|' + slot, ref: slot }); });
    $$('[data-jeere-services]').forEach(function (el, n) { out.push({ el: el, kind: 's', key: base + '|s|' + n }); });
    marquees().forEach(function (el, n) { out.push({ el: el, kind: 'm', key: base + '|m|' + n }); });
    ownTexts().forEach(function (el, n) { var ok = chromeKey(el, 'o', cc); out.push({ el: el, kind: 't', key: ok || base + '|o|' + n, old: ok ? base + '|o|' + n : '', own: true }); });
    stackedLines(editTexts()).forEach(function (el, n) { var wk = chromeKey(el, 'w', cc); out.push({ el: el, kind: 't', key: wk || base + '|w|' + n, old: wk ? base + '|w|' + n : '' }); });
    return out;
  }
  // the sections of the page, in order: the header, each <section>, the footer (as in the simple editor's list)
  var SEC_SEL = 'header, footer, section, .strip';
  function sections() { return $$(SEC_SEL).filter(function (el) { return !skip(el) && !(el.parentElement && el.parentElement.closest(SEC_SEL)); }); }
  function secName(el, n, all) {
    var tag = el.tagName;
    if (tag === 'HEADER') return ['En-tête', 'header'];
    if (tag === 'FOOTER') return ['Pied de page', 'footer'];
    if (el.classList.contains('strip')) return ['Bandeau du haut', 'megaphone'];
    var firstSection = all.filter(function (x) { return x.tagName === 'SECTION'; })[0] === el;
    if (firstSection || /hero/.test(el.className)) return ['Grande bannière', 'image'];
    var h = el.querySelector('h2, h3'), lab = el.getAttribute('aria-label') || '';
    var t = ((h && h.textContent) || lab || '').replace(/\s+/g, ' ').trim();
    if (el.querySelector('[data-jeere-services]')) return [t || 'La carte', 'grid'];
    if (el.querySelector('[data-jeere-product]')) return [t || 'Produits', 'bag'];
    return [t ? (t.length > 34 ? t.slice(0, 32) + '…' : t) : 'Section ' + (n + 1), /gal/.test(el.className) ? 'image' : /avis|review/.test(el.className) ? 'star' : 'info'];
  }
  // the store this page shows: her store in the editor (sent by the editor), else the one of the page
  var viewing = '';
  function demoSec(el) {
    var who = viewing || slug;
    if (MODEL_NAMES[who]) return false;                      // the model's own store keeps its example reviews
    return !!(el.matches && (el.matches('.avis, .avis-band, .reviews, .temoignages') || el.querySelector('.avis__note-exemple, .avis__grid')));
  }
  function secHidden(v, el) { return v === 'show' ? false : typeof v === 'string' ? true : demoSec(el); }
  /* The newsletter (SOYEUSE: « La lettre », in the foot of the page) sends nothing yet: on a seller's store it is not
   * shown until she asks for it (store.site.h['*news'] = 'show'), on every page at once. The editor lists it after the
   * footer as « Newsletter », with the eye to show it and the bin to remove it. The model's own demo keeps it. */
  var NEWS_KEY = '*news', NEWS_N = 900;
  function newsBlocks() {
    var out = [];
    $$('[data-news], .foot__news, [data-jeere-news], .newsletter').forEach(function (el) {
      var box = el.tagName === 'FORM' ? (el.closest('.foot__news, [data-jeere-news], .newsletter') || el.parentElement) : el;
      if (box && out.indexOf(box) === -1 && !out.some(function (o) { return o.contains(box); })) out.push(box);
    });
    return out;
  }
  function newsDefaultOff() { return !MODEL_NAMES[viewing || slug]; }
  function newsHidden(v) { return v === 'show' ? false : typeof v === 'string' ? true : newsDefaultOff(); }
  function secOf(el, all) { for (var i = 0; i < all.length; i++) if (all[i].contains(el)) return i; return -1; }
  function role(x) {
    if (x.kind === 'i') return 'Photo';
    if (x.kind === 'c') return 'Catégorie';
    var t = x.el.tagName;
    if (/^H[1-5]$/.test(t)) return 'Titre';
    if (t === 'A' || t === 'BUTTON') return 'Bouton ou lien';
    if (t === 'LI' || t === 'DT' || t === 'DD') return 'Ligne';
    return (x.el.textContent || '').length > 70 ? 'Texte' : 'Sous-texte';
  }
  /* A model may draw its name with ornamental letters of its font (private characters: SOYEUSE's logo). The
   * editor must show plain letters: such a word that has the shape of the model's name IS the model's name;
   * elsewhere the ornamental characters are left out. What she types is always plain letters. */
  var PUA = /[\uE000-\uF8FF]/;
  function plain(t) {
    t = String(t || '');
    if (!PUA.test(t)) return t;
    var model = MODEL_NAMES[pageModel] || '';
    return t.replace(/[A-Za-zÀ-ÿ\uE000-\uF8FF]+/g, function (w) {
      if (!PUA.test(w)) return w;
      if (w.length === model.length) {
        var same = true;
        for (var i = 0; i < w.length; i++) if (!PUA.test(w.charAt(i)) && w.charAt(i).toUpperCase() !== model.charAt(i).toUpperCase()) same = false;
        if (same) return model;
      }
      return w.replace(/[\uE000-\uF8FF]/g, '');
    });
  }
  function words(el) {
    var c = el.cloneNode(true), br = c.querySelectorAll ? c.querySelectorAll('br') : [], i;
    for (i = 0; i < br.length; i++) br[i].parentNode.replaceChild(document.createTextNode(' '), br[i]);
    return plain(c.textContent || '').replace(/\s+/g, ' ').trim();
  }
  function label(x) {
    if (x.kind === 'i') return x.el.getAttribute('alt') || '';
    var t = plain(x.el.textContent || '').replace(/\s+/g, ' ').trim();
    return t.length > 90 ? t.slice(0, 88) + '…' : t;
  }
  // the editor's left panel lists all of it, before any click
  // a button as drawn now: filled (its background is not see-through) and rounded (corners of 14 px or more)
  function btnLook(el) {
    if (!el || (el.tagName !== 'A' && el.tagName !== 'BUTTON')) return { fill: false, round: false };
    var cs; try { cs = window.getComputedStyle(el); } catch (e) { return { fill: false, round: false }; }
    var m = /rgba?\(([^)]+)\)/.exec(cs.backgroundColor || ''), p = m ? m[1].split(',') : [];
    var fill = !!m && (p.length < 4 || parseFloat(p[3]) > 0.1) || (cs.backgroundImage && cs.backgroundImage !== 'none');
    return { fill: !!fill, round: (parseFloat(cs.borderTopLeftRadius) || 0) >= 14 };
  }
  /* The test of a designer's model (jehre.com/designers/test/): what this page offers, read from inside it, after the
   * test store was put in (a fiche of 16 products). Nothing is changed but the cart, emptied after its own test. */
  var TRACKERS = /googletagmanager\.com|google-analytics\.com|connect\.facebook\.net|facebook\.com\/tr|hotjar\.com|clarity\.ms|analytics\.tiktok\.com|snap\.licdn\.com|static\.ads-twitter\.com/i;
  var FAKE_CONTACT = /(\b0?7\s?00\s?00\s?00\s?00\b|\b0{2}\s?0{2}\s?0{2}\s?0{2}\b|@[\w.-]*\.example\b|\bexemple@|@exemple\.|lorem ipsum)/i;
  function audit() {
    var cardsAll = $$('[data-jeere-product]'), grids = $$('[data-catalog]');
    var shown = function (el) { if (el.hasAttribute('data-jeere-hid') || el.hidden) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    var part = function (sel) { return cardsAll.filter(function (c) { return !!c.querySelector(sel); }).length; };
    var form = document.querySelector('[data-checkout-form]');
    var fieldOk = function (n) { return !!(form && form.elements && form.elements[n]); };
    var text = (document.body && document.body.innerText) || '';
    var fake = FAKE_CONTACT.exec(text);
    var imgs = $$('img'), heavy = [];
    imgs.forEach(function (im) { if (im.naturalWidth > 2600 || im.naturalHeight > 2600) heavy.push(im.currentSrc || im.src); });
    try {
      (performance.getEntriesByType('resource') || []).forEach(function (r) {
        var size = r.encodedBodySize || r.transferSize || 0;
        if (r.initiatorType === 'img' && size > 450000 && heavy.indexOf(r.name) === -1) heavy.push(r.name);
      });
    } catch (e) { /* no timing */ }
    var items = keyed(), mainName = '';
    var want = wantedProduct();
    if (want) {
      var main = $$('main[data-jeere-product], [data-jeere-product][data-jeere-page]')[0] || (/\/produits?\/?/.test(location.pathname) ? cardsAll[0] : null);
      var nm = main ? (main.matches('[data-jeere-name]') ? main : main.querySelector('[data-jeere-name]')) : null;
      mainName = nm ? (nm.textContent || '').replace(/\s+/g, ' ').trim() : '';
    }
    return {
      version: api.version, store: slug, page: pagePath(), lang: document.documentElement.getAttribute('lang') || '',
      title: document.title || '', description: ((document.querySelector('meta[name="description"]') || {}).content || ''),
      viewport: !!document.querySelector('meta[name="viewport"]'),
      cards: cardsAll.length, cardsShown: cardsAll.filter(shown).length,
      parts: { name: part('[data-jeere-name]'), price: part('[data-jeere-price]'), photo: part('[data-jeere-photo]'), add: part('[data-jeere-add]'), link: part('a[href]') },
      catalogs: grids.length, catalogShown: grids.reduce(function (n, g) { return n + Array.prototype.filter.call(g.children, function (c) { return c.hasAttribute('data-jeere-product') && shown(c); }).length; }, 0),
      filters: $$('[data-filter]').length, cats: $$('[data-cat]').length,
      cart: { add: $$('[data-jeere-add]').length, count: $$('[data-jeere-count]').length, total: $$('[data-jeere-total]').length, lines: $$('[data-jeere-lines]').length, checkout: $$('[data-jeere-checkout], a[href*="commande"]').length },
      checkout: form ? {
        fields: ['name', 'phone', 'email', 'address', 'note'].filter(fieldOk), communes: !!form.querySelector('[data-communes]'),
        pay: $$('[data-pay]', form).map(function (el) { return el.getAttribute('data-pay'); }), submit: !!form.querySelector('[data-checkout-submit]'),
        alert: !!form.querySelector('[data-checkout-alert]'), recap: !!document.querySelector('[data-recap-total]'), merci: !!document.querySelector('[data-merci]'),
        script: !!(window.JeereCommande || $$('script[src*="jeere-commande"], script[src*="commande.js"]').length)
      } : null,
      texts: items.filter(function (x) { return x.kind === 't'; }).length, photos: items.filter(function (x) { return x.kind === 'i'; }).length, sections: sections().length,
      shopName: $$('[data-jeere-shop-name]').length, logo: $$('[data-jeere-logo], .logo__mark, a.logo, .brand').length,
      overflow: Math.max(0, (document.documentElement.scrollWidth || 0) - (window.innerWidth || 0)), width: window.innerWidth || 0,
      heavy: heavy.slice(0, 6), broken: imgs.filter(function (im) { return im.complete && !im.naturalWidth && (im.getAttribute('src') || '') !== ''; }).map(function (im) { return im.getAttribute('src'); }).slice(0, 6),
      fake: fake ? fake[0] : '', trackers: $$('script[src]').map(function (x) { return x.src; }).filter(function (u) { return TRACKERS.test(u); }),
      want: want || '', mainName: mainName
    };
  }
  // the cart, tried: one product added by its own button, the count shown, then emptied
  function auditCart() {
    S.cart = {}; changed();
    var btn = $$('[data-jeere-add]').filter(function (b) { return !b.disabled && b.getAttribute('aria-disabled') !== 'true'; })[0];
    if (!btn) return { ok: false, why: 'button' };
    try { btn.click(); } catch (e) { /* counted below */ }
    var c = cartDetail(), shown = $$('[data-jeere-count]').map(function (el) { return (el.textContent || '').trim(); });
    var out = { ok: c.count >= 1, count: c.count, shown: shown, total: c.total };
    S.cart = {}; changed();
    return out;
  }
  // the spacing of a text as the page draws it: letters (hundredths of its size), lines (% of its size), under it (px)
  function spacing(el) {
    var cs = window.getComputedStyle(el), fs = parseFloat(cs.fontSize) || 16, l = parseFloat(cs.letterSpacing), h = parseFloat(cs.lineHeight);
    return { ls: Math.round((isFinite(l) ? l : 0) / fs * 100), lh: Math.round((isFinite(h) ? h / fs : 1.2) * 100), mb: Math.round(parseFloat(cs.marginBottom) || 0) };
  }
  function sendMap() {
    if (!editing || !parentOrigin) return;
    var all = sections(), base = pagePath();
    var items = keyed().map(function (x) {
      return { key: x.key, kind: x.kind, ref: x.ref || '', auto: x.kind === 'p' && !!(x.el.closest && x.el.closest('[data-catalog]')), link: x.kind === 'i' && !!photoLink(x.el), label: x.kind === 'm' ? (x.el.getAttribute('data-jeere-mt') || '') : x.kind === 'r' ? (x.el.getAttribute('data-jeere-list') || 'Liste') : x.kind === 'v' ? '' : label(x), more: x.kind === 'r' ? listItems(x.el).length : 0, poster: x.kind === 'v' ? (x.el.getAttribute('poster') || '') : '', text: x.kind === 'm' ? (x.el.getAttribute('data-jeere-mt') || '') : x.own ? ownWords(x.el) : x.kind === 't' || x.kind === 'c' ? words(x.el) : '', role: x.kind === 'm' ? 'Bandeau défilant' : x.kind === 'v' ? 'Vidéo' : x.kind === 'r' ? 'Liste' : role(x), sec: secOf(x.el, all), src: x.kind === 'i' || x.kind === 'v' ? (x.el.getAttribute('data-jeere-v') || x.el.currentSrc || x.el.src || '') : '',
        tag: x.el.tagName.toLowerCase(), href: x.el.tagName === 'A' ? (x.el.getAttribute('data-jeere-k') || x.el.getAttribute('href') || '') : x.kind === 'i' && photoLink(x.el) ? (photoLink(x.el).getAttribute('data-jeere-href') || photoLink(x.el).getAttribute('href') || '') : '', size: x.kind === 't' || x.kind === 'c' ? Math.round(parseFloat(window.getComputedStyle(x.el).fontSize) || 0) : 0, fill: btnLook(x.el).fill, round: btnLook(x.el).round, long: x.kind === 't' && (x.el.textContent || '').length > 70, space: x.kind === 't' ? spacing(x.el) : null };
    });
    var sk = secKeys(all, base);
    var secs = all.map(function (el, n) { var nm = secName(el, n, all); return { n: n, key: sk[n], name: nm[0], icon: nm[1], fixed: el.tagName === 'HEADER' || el.tagName === 'FOOTER', demo: demoSec(el) }; });
    // the newsletter: one line of its own, after the footer, with the eye and the bin (opt), hidden until she shows it
    if (newsBlocks().length) secs.push({ n: NEWS_N, key: NEWS_KEY, name: 'Newsletter', icon: 'mail', fixed: true, opt: true, demo: newsDefaultOff() });
    try { if (editing) { markAll(); payNote(); } } catch (e) { /* marked at the next change */ }
    try { window.parent.postMessage({ jeereMap: { page: base, title: document.title, items: items, sections: secs } }, parentOrigin); } catch (e) { /* not in the editor */ }
  }
  // her logo in place of the model's name, in the header and the footer
  function applyLogo(fiche) {
    var logo = isObj(fiche.store) ? httpsImg(fiche.store.logo) || (/^data:image\//.test(str(fiche.store.logo)) ? str(fiche.store.logo) : '') : '';
    var name = isObj(fiche.store) ? str(fiche.store.name).trim() : '';
    // « Votre nom » chosen in the editor (store.brand = 'text'): her logo is kept aside, the name shows
    if (isObj(fiche.store) && fiche.store.brand === 'text') logo = '';
    // The model's name is never taken out of the page: it is only hidden, and her logo is drawn in a copy of its box
    // just before it (same classes, same link). So the texts and the pictures of the page keep their numbers, and
    // what she changed stays on the right text and the right picture, logo or not.
    $$('.logo__mark:not([data-jeere-logo-img]), a.logo:not(:has(.logo__mark)):not([data-jeere-logo-img]), .brand:not([data-jeere-logo-img]), [data-jeere-logo]:not([data-jeere-logo-img])').forEach(function (el) {
      var box = el.previousElementSibling && el.previousElementSibling.hasAttribute('data-jeere-logo-img') ? el.previousElementSibling : null;
      if (!logo) {
        if (box) box.parentNode.removeChild(box);
        if (el.hasAttribute('data-jeere-logo-was')) { el.style.display = el.getAttribute('data-jeere-logo-was'); el.removeAttribute('data-jeere-logo-was'); }
        return;
      }
      if (!box) {
        box = document.createElement(el.tagName === 'A' ? 'a' : 'span');
        box.setAttribute('data-jeere-logo-img', '');
        if (el.className) box.className = el.className;
        if (el.tagName === 'A' && el.getAttribute('href') !== null) box.setAttribute('href', el.getAttribute('href'));
        if (el.getAttribute('aria-label')) box.setAttribute('aria-label', el.getAttribute('aria-label'));
        box.appendChild(document.createElement('img'));
        el.parentNode.insertBefore(box, el);
      }
      var im = box.querySelector('img');
      if (im.getAttribute('src') !== logo) im.src = logo;
      im.alt = name;
      im.setAttribute('style', 'display:block;height:42px;width:auto;max-width:220px;object-fit:contain');
      if (!el.hasAttribute('data-jeere-logo-was')) el.setAttribute('data-jeere-logo-was', el.style.display || '');
      el.style.display = 'none';
    });
  }
  /* Her city and country in place of the model's (the same rules as the server that serves her store, so the editor
   * and her dashboard's preview show what her clients see): « Abidjan » becomes her city; the model's country after it
   * (« Yaoundé, Côte d'Ivoire ») becomes hers, read from her WhatsApp number (+237 → Cameroun), else leaves the line;
   * no city: the model's city leaves the sentences (« Sur rendez-vous · Abidjan » → « Sur rendez-vous »). Only words
   * change, never an element: every text keeps its number, and what she wrote herself is put back over it. */
  var DIAL_COUNTRY = { '225': 'Côte d’Ivoire', '221': 'Sénégal', '223': 'Mali', '226': 'Burkina Faso', '228': 'Togo', '229': 'Bénin', '227': 'Niger', '224': 'Guinée', '237': 'Cameroun', '243': 'RD Congo', '242': 'Congo', '241': 'Gabon', '212': 'Maroc', '1': 'Canada', '33': 'France', '32': 'Belgique' };
  var MODEL_CITY = 'Abidjan', MODEL_COUNTRY = 'Côte d[’\'&#39;]Ivoire', shownCity = '', shownCountry = '';
  var LET = 'A-Za-zÀ-ÖØ-öø-ÿ';
  function reEsc(t) { return String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function escHtml(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  // html: the string is HTML (the model's texts kept for the editor, put back with innerHTML): her city and country go
  // in escaped, never as markup. Replacements are functions, so « $& » or « $1 » in a city stay plain letters.
  function placeWords(s, from, city, country, html) {
    var put = html ? escHtml : function (t) { return t; };
    // the city shown before (or the model's) becomes the one asked now
    from.forEach(function (w) {
      if (!w || w === city) return;
      var up = city.toLocaleUpperCase('fr');
      s = s.replace(new RegExp('(^|[^' + LET + '-])' + reEsc(html ? escHtml(w) : w) + '(?![' + LET + '])', 'g'), function (_a, b) { return b + put(city); })
        .replace(new RegExp('(^|[^' + LET + '-])' + reEsc(html ? escHtml(w.toLocaleUpperCase('fr')) : w.toLocaleUpperCase('fr')) + '(?![' + LET + '])', 'g'), function (_a, b) { return b + put(up); });
    });
    if (city !== MODEL_CITY) {
      var was = [MODEL_COUNTRY]; if (shownCountry) was.push(reEsc(html ? escHtml(shownCountry) : shownCountry));
      s = s.replace(new RegExp('(' + reEsc(put(city)) + ')\\s*,\\s*(?:' + was.join('|') + ')', 'g'), function (_a, c) { return c + (country ? ', ' + put(country) : ''); });
    }
    return s;
  }
  function placeGone(s) {
    return s.replace(new RegExp('([' + LET + '.!?)»])\\s*(?:·|—|,)\\s*(?:' + MODEL_CITY + '|' + MODEL_CITY.toUpperCase() + ')(?![' + LET + '])', 'g'), '$1').replace(new RegExp('\\s+à ' + MODEL_CITY + '(?![' + LET + '])', 'g'), '');
  }
  // the model's words saying its orders are tests (ANSE's footer and checkout), as the server that serves her store
  // takes them out: the same on her draft in the editor (words only, never an element)
  function demoWords(t) {
    return t.replace(/(Boutique|Site|Studio) de démonstration par\s*$/, 'Modèle par ')
      .replace(/\s*—\s*commandes? test,? aucun (?:sac|produit|article) n['’]est expédié\.?(?:\s*Photos utilisées à titre d['’]illustration uniquement\.)?/gi, '.')
      .replace(/\s*Commandes? test[\s\u00a0]*:\s*aucun (?:sac|produit|article) n['’]est expédié\./gi, '');
  }
  function place(fiche) {
    var st = isObj(fiche.store) ? fiche.store : {};
    var city = (str(st.city).split(',')[0] || '').trim().slice(0, 40);
    var dial = str(st.whatsapp).replace(/\D/g, ''), code = '';
    for (var c in DIAL_COUNTRY) if (DIAL_COUNTRY.hasOwnProperty(c) && dial.indexOf(c) === 0 && c.length > code.length) code = c;
    var country = code ? DIAL_COUNTRY[code] : '';
    if (country === 'Côte d’Ivoire') country = '';
    var target = city || MODEL_CITY, from = [MODEL_CITY];
    if (shownCity && shownCity !== target) from.push(shownCity);
    var fix = function (s, html) { s = demoWords(placeWords(s, from, target, city && city !== MODEL_CITY ? country : '', html)); return city ? s : placeGone(s); };
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), node;
    while ((node = w.nextNode())) {
      // her own words (written in the editor) are hers: never changed
      if (node.parentElement && node.parentElement.closest('script, style, [data-jeere-hers]')) continue;
      var v = fix(node.nodeValue); if (v !== node.nodeValue) node.nodeValue = v;
    }
    document.title = fix(document.title);
    // the model's own texts kept for the editor (put back when she empties hers) say her city too
    for (var k in original) if (original.hasOwnProperty(k) && typeof original[k] === 'string') original[k] = fix(original[k], true);
    $$('[data-jeere-own]').forEach(function (el) { try { el.setAttribute('data-jeere-own', JSON.stringify((JSON.parse(el.getAttribute('data-jeere-own')) || []).map(function (v) { return typeof v === 'string' ? fix(v) : v; }))); } catch (e) { /* kept */ } });
    shownCity = city && city !== MODEL_CITY ? city : '';
    shownCountry = city && city !== MODEL_CITY ? country : '';
  }
  /* Her legal page. The model's page (main.legal) speaks of a fictive demo shop: on her store it is replaced by her
   * own page: her shop and how to reach her, her returns policy (store.returns, written in Paramètres), her data. The
   * model's texts are hidden, not removed (every text keeps its number for the editor). Her policy is plain text: a
   * line starting with « • » or « - » is a list item, a short line without final punctuation is a heading. */
  function legal(fiche) {
    var main = document.querySelector('main.legal');
    if (!main) return;
    var s = isObj(fiche.store) ? fiche.store : {};
    var name = str(s.name).trim() || 'La boutique', city = str(s.city).trim(), wa = str(s.whatsapp).replace(/[^\d+]/g, '');
    var returns = str(s.returns).replace(/\r/g, '').trim();
    var old = main.querySelector('[data-jeere-legal]');
    if (old) old.parentNode.removeChild(old);
    var h1 = main.querySelector('h1'), h2 = main.querySelector('h2'), p0 = main.querySelector('p:not(.legal__date)'), ul0 = main.querySelector('ul');
    var box = document.createElement('div');
    box.setAttribute('data-jeere-legal', '');
    var add = function (tag, text, like) {
      var n = document.createElement(tag);
      if (like && like.className) n.className = like.className;
      n.textContent = text; box.appendChild(n); return n;
    };
    add('h1', 'Mentions légales et retours', h1);
    add('h2', 'La boutique', h2);
    add('p', name + (city ? ' · ' + city : '') + (wa ? ' · WhatsApp ' + (wa.charAt(0) === '+' ? wa : '+' + wa) : '') + '.', p0);
    add('p', 'Site de vente en ligne créé avec Jehre (jehre.com), qui l’héberge. Les produits sont vendus par la boutique.', p0);
    if (returns) {
      add('h2', 'Retours et remboursement', h2).id = 'retours';
      var list = null;
      returns.split('\n').forEach(function (line) {
        var t = line.trim();
        if (!t) { list = null; return; }
        if (/^[•\-–]\s*/.test(t)) {
          if (!list) { list = document.createElement('ul'); if (ul0 && ul0.className) list.className = ul0.className; box.appendChild(list); }
          var li = document.createElement('li'); li.textContent = t.replace(/^[•\-–]\s*/, ''); list.appendChild(li); return;
        }
        list = null;
        if (t.length <= 70 && !/[.:;!?…»)]$/.test(t)) { var h = add('h3', t, null); h.style.margin = '1.4em 0 .4em'; h.style.fontSize = '1.05em'; return; }
        add('p', t, p0);
      });
    }
    add('h2', 'Vos données', h2);
    add('p', 'Votre panier est gardé dans votre navigateur, sans cookie publicitaire. Les informations de votre commande (nom, téléphone, adresse) servent seulement à la préparer et à la livrer.', p0);
    Array.prototype.forEach.call(main.children, function (n) { if (n !== box) n.style.display = 'none'; });
    main.appendChild(box);
    // a model whose page sits close to the edge of a small phone (MICHOU: 14 px): her text keeps 16 px at least
    if (!document.getElementById('jeere-legal-css')) {
      var css = document.createElement('style'); css.id = 'jeere-legal-css';
      css.textContent = '@media (max-width:420px){[data-jeere-legal]{padding-inline:4px}}';
      document.head.appendChild(css);
    }
    if (location.hash === '#retours' && returns) { var r = document.getElementById('retours'); if (r) r.scrollIntoView(); }
  }
  function brand(fiche) {
    var name = isObj(fiche.store) ? str(fiche.store.name).trim() : '', model = modelName(fiche);
    brandName = name && model ? name : '';
    // a designer's model (the kit): her shop's name goes where the model wrote [data-jeere-shop-name]
    if (name) $$('[data-jeere-shop-name]').forEach(function (el) { if (el.textContent !== name) el.textContent = name; });
    if (model && plainOn()) { try { place(fiche); } catch (e) { /* the model's city stays */ } }
    // the model's note to the sellers who use it (« À lire avant d'utiliser ce modèle », on its legal page) is not for
    // her clients: hidden on her store (hidden, not removed: every text keeps its number)
    if (model && plainOn()) $$('.legal__alerte').forEach(function (n) { n.style.display = 'none'; });
    if (model && plainOn() && !inEditor) { try { legal(fiche); } catch (e) { /* the model's page stays */ } }
    if (!name || !model) return;
    $$('.concept, .concept-bar').forEach(function (n) { n.remove(); });
    var re = new RegExp('(^|[^\\wÀ-ÿ])' + model + '(?![\\wÀ-ÿ])', 'g');
    // « Michou » as the model writes its name in a title (the server that serves her store changes it too)
    var title = model.charAt(0) + model.slice(1).toLowerCase(), reT = new RegExp('(^|[^\\wÀ-ÿ/._-])' + title + '(?![\\wÀ-ÿ/._-])', 'g');
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), node;
    while ((node = w.nextNode())) {
      // the name drawn in ornamental letters (a logo) is the model's name too: it becomes her store's name
      if (name !== model && PUA.test(node.nodeValue) && plain(node.nodeValue).indexOf(model) !== -1) node.nodeValue = plain(node.nodeValue);
      if (node.nodeValue.indexOf(model) !== -1) node.nodeValue = node.nodeValue.replace(re, '$1' + name);
      if (name !== title && node.nodeValue.indexOf(title) !== -1 && !(node.parentElement && node.parentElement.closest('[data-jeere-hers], script, style'))) node.nodeValue = node.nodeValue.replace(reT, '$1' + name);
      // her name where the model's logo was: fitted to the screen on a phone (fitWords), whatever its length
      if (node.nodeValue.indexOf(name) !== -1 && node.parentElement && !node.parentElement.closest('title, script, style')) node.parentElement.setAttribute('data-jeere-brand', '');
    }
    if (document.title.indexOf(model) !== -1) document.title = document.title.replace(re, '$1' + name);
    // a logo that writes the model's name in small letters (SÈVE: « sève »)
    $$('.logo, .brand, .logo__mark').forEach(function (el) {
      if (el.children.length || (el.textContent || '').trim().toLowerCase() !== model.toLowerCase()) return;
      el.textContent = name; el.setAttribute('data-jeere-brand', '');
    });
  }
  /* Her order of the sections of a page (store.site.o[<page>] = their numbers, in the order she wants). The page
   * itself is not moved: the order is drawn with CSS, so every text and picture keeps its number and her changes
   * stay on the right ones. The header and the footer never move. A list that does not match the page (a model
   * that changed since) is ignored: the model's own order shows. */
  function orderSections(want) {
    var all = sections(), mov = [], i;
    for (i = 0; i < all.length; i++) if (all[i].tagName !== 'HEADER' && all[i].tagName !== 'FOOTER') mov.push(i);
    var P = mov.length ? all[mov[0]].parentElement : null;
    if (!P) return;
    mov = mov.filter(function (n) { return all[n].parentElement === P; });
    var kids = Array.prototype.slice.call(P.children);
    var num = function (a, b) { return a - b; };
    var ok = !!want && want.length === mov.length && want.slice().sort(num).join() === mov.slice().sort(num).join() && want.join() !== mov.join();
    if (!ok) {
      if (P.hasAttribute('data-jeere-order')) {
        P.style.display = P.getAttribute('data-jeere-order'); P.style.flexDirection = '';
        P.removeAttribute('data-jeere-order');
        kids.forEach(function (k) { k.style.order = ''; });
      }
      return;
    }
    if (!P.hasAttribute('data-jeere-order')) P.setAttribute('data-jeere-order', P.style.display || '');
    P.style.display = 'flex'; P.style.flexDirection = 'column';
    var slots = mov.map(function (n) { return kids.indexOf(all[n]); });
    kids.forEach(function (k, idx) { k.style.order = String(idx); });
    want.forEach(function (n, pos) { all[n].style.order = String(slots[pos]); });
  }
  /* Her look for a section (store.site.s[<page>|h|<n>] = { pt, pb, align, bg, line, radius }): the space above and
   * under it, the alignment of its texts, its background, a thin line on top, the corners of its pictures. Written
   * as inline styles over the model's own, which come back as soon as she removes a value. Only safe values pass
   * (numbers within bounds, three alignments, a #hex colour): nothing she types can reach the page as code. */
  function styleSections(all, base) {
    var num = function (v, max) { return typeof v === 'number' && isFinite(v) && v >= 0 && v <= max ? Math.round(v) : null; };
    var secs = sections(), sk = secKeys(secs, base);
    secs.forEach(function (el, n) {
      var o = isObj(all[sk[n]]) ? all[sk[n]] : null;
      if (!o && !el.hasAttribute('data-jeere-look')) return;
      if (!el.hasAttribute('data-jeere-look')) el.setAttribute('data-jeere-look', JSON.stringify([el.style.paddingTop, el.style.paddingBottom, el.style.textAlign, el.style.backgroundColor, el.style.borderTop]));
      var was = []; try { was = JSON.parse(el.getAttribute('data-jeere-look')) || []; } catch (e) { was = []; }
      o = o || {};
      var pt = num(o.pt, 400), pb = num(o.pb, 400), rad = num(o.radius, 200);
      el.style.paddingTop = pt === null ? (was[0] || '') : pt + 'px';
      el.style.paddingBottom = pb === null ? (was[1] || '') : pb + 'px';
      el.style.textAlign = o.align === 'left' || o.align === 'center' || o.align === 'right' ? o.align : (was[2] || '');
      el.style.backgroundColor = typeof o.bg === 'string' && /^#[0-9a-fA-F]{6}$/.test(o.bg) ? o.bg : (was[3] || '');
      el.style.borderTop = o.line === true ? '1px solid rgba(17, 17, 17, .14)' : (was[4] || '');
      var imgs = el.querySelectorAll('img'), i;
      for (i = 0; i < imgs.length; i++) {
        if (rad === null) { if (imgs[i].hasAttribute('data-jeere-radius')) { imgs[i].style.borderRadius = imgs[i].getAttribute('data-jeere-radius'); imgs[i].removeAttribute('data-jeere-radius'); } }
        else { if (!imgs[i].hasAttribute('data-jeere-radius')) imgs[i].setAttribute('data-jeere-radius', imgs[i].style.borderRadius || ''); imgs[i].style.borderRadius = rad + 'px'; }
      }
    });
  }
  /* Her look for ONE text (store.site.x[<key>] = { size, color, bold, align, font, hide, ls, lh, mb }), the framing of ONE
   * picture (store.site.f[<key>] = { fit, x, y, hide }) and where ONE link goes (store.site.k[<key>]). Inline
   * styles over the model's own, which come back when she removes a value. Only safe values pass: bounded
   * numbers, a #hex colour, names from short lists, an https / mailto / tel address. */
  var FONTS = { serif: 'Georgia, "Times New Roman", serif', sans: 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif', mono: 'ui-monospace, Menlo, Consolas, monospace' };
  function kept(el, attr, props) {
    if (!el.hasAttribute(attr)) el.setAttribute(attr, JSON.stringify(props.map(function (k) { return el.style[k] || ''; })));
    try { return JSON.parse(el.getAttribute(attr)) || []; } catch (e) { return []; }
  }
  function hexColor(v) { return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v); }
  // hidden means gone, in the editor as on the live site (the editor lists what is hidden, to bring it back)
  function hideEl(el, off, opacity, display) { el.style.opacity = opacity; el.style.display = off ? 'none' : display; }
  /* A text often sits in a small row with a mark beside it (a ticked box, a bullet, an icon): hidden, the whole
   * row goes, not the words alone. The row is the closest box that holds nothing else to read and no picture. */
  function rowOf(el) {
    var norm = function (n) { return (n.textContent || '').replace(/\s+/g, ' ').trim(); };
    var t = norm(el), cur = el;
    for (var i = 0; i < 3; i++) {
      var p = cur.parentElement;
      if (!p || p === document.body || /^(SECTION|HEADER|FOOTER|MAIN|NAV|UL|OL|FORM)$/.test(p.tagName)) break;
      if (norm(p) !== t || p.querySelector('img, video, iframe, input, select, textarea')) break;
      cur = p;
      if (p.tagName === 'LI') break;
    }
    return cur;
  }
  function lookText(el, o) {
    if (!isObj(o) && !el.hasAttribute('data-jeere-x')) return;
    var was = kept(el, 'data-jeere-x', ['fontSize', 'color', 'fontWeight', 'textAlign', 'fontFamily', 'opacity', 'display', 'borderRadius', 'background', 'border', 'padding', 'letterSpacing', 'lineHeight', 'marginBottom']);
    o = isObj(o) ? o : {};
    var size = typeof o.size === 'number' && isFinite(o.size) && o.size >= 8 && o.size <= 320 ? Math.round(o.size) : null;
    el.style.fontSize = size === null ? was[0] : size + 'px';
    // made smaller to fit a phone before: her new size is the one fitWords starts from (not the one it had)
    if (el.hasAttribute('data-jeere-fs0')) el.setAttribute('data-jeere-fs0', el.style.fontSize);
    // her colour goes over the colours of her Branding (which the page takes over the model's, « prioritaire »)
    if (hexColor(o.color)) el.style.setProperty('color', o.color, 'important'); else el.style.setProperty('color', was[1] || '', '');
    // the space between her letters (hundredths of the size), between her lines (% of the size), under the text (px)
    var num = function (v, lo, hi) { return typeof v === 'number' && isFinite(v) && v >= lo && v <= hi ? Math.round(v) : null; };
    var ls = num(o.ls, -10, 50), lh = num(o.lh, 70, 300), mb = num(o.mb, 0, 200);
    el.style.letterSpacing = ls === null ? (was[11] || '') : (ls / 100) + 'em';
    el.style.lineHeight = lh === null ? (was[12] || '') : String(lh / 100);
    el.style.marginBottom = mb === null ? (was[13] || '') : mb + 'px';
    el.style.fontWeight = o.bold === true ? '700' : was[2];
    el.style.textAlign = o.align === 'left' || o.align === 'center' || o.align === 'right' ? o.align : was[3];
    el.style.fontFamily = typeof o.font === 'string' && FONTS.hasOwnProperty(o.font) ? FONTS[o.font] : was[4];
    hideEl(el, o.hide === true, was[5], was[6]);
    var row = rowOf(el);
    if (row !== el) {
      if (o.hide === true) { if (!row.hasAttribute('data-jeere-row')) row.setAttribute('data-jeere-row', row.style.display || ''); row.style.display = 'none'; }
      else if (row.hasAttribute('data-jeere-row')) { row.style.display = row.getAttribute('data-jeere-row'); row.removeAttribute('data-jeere-row'); }
    }
    recenter(row.parentElement);
    if (el.tagName === 'A' || el.tagName === 'BUTTON') {
      var bare = false; try { bare = parseFloat(window.getComputedStyle(el).paddingLeft) < 6; } catch (e) { bare = false; }
      var fill = hexColor(o.fill) ? o.fill : '#111111', dark = parseInt(fill.slice(1, 3), 16) * 0.299 + parseInt(fill.slice(3, 5), 16) * 0.587 + parseInt(fill.slice(5, 7), 16) * 0.114 < 150;
      if (o.btn === 'fill' || o.btn === 'outline' || typeof o.round === 'boolean' || hexColor(o.fill) || hexColor(o.color)) el.setAttribute('data-jeere-btnx', ''); else el.removeAttribute('data-jeere-btnx');
      el.style.borderRadius = o.round === true ? '999px' : o.round === false ? '0px' : was[7];
      el.style.background = o.btn === 'fill' ? fill : o.btn === 'outline' ? 'transparent' : was[8];
      el.style.border = o.btn === 'fill' ? '1.5px solid ' + fill : o.btn === 'outline' ? '1.5px solid currentColor' : was[9];
      if (o.btn === 'fill' && !hexColor(o.color)) el.style.color = dark ? '#FFFFFF' : '#111111';
      el.style.padding = (o.btn === 'fill' || o.btn === 'outline') && (bare || el.getAttribute('data-jeere-pad')) ? '12px 22px' : was[10];
      if ((o.btn === 'fill' || o.btn === 'outline') && bare) el.setAttribute('data-jeere-pad', '1');
    }
  }
  // the font chosen for the whole site (store.site.g.font) applies to every text that has none of its own
  function withFont(o, font) {
    if (!font || (isObj(o) && typeof o.font === 'string')) return o;
    var out = { font: font }, k;
    if (isObj(o)) for (k in o) if (Object.prototype.hasOwnProperty.call(o, k)) out[k] = o[k];
    return out;
  }
  function frameImg(el, o) {
    if (!isObj(o) && !el.hasAttribute('data-jeere-f')) return;
    var was = kept(el, 'data-jeere-f', ['objectFit', 'objectPosition', 'opacity', 'display']);
    o = isObj(o) ? o : {};
    var pc = function (v) { return typeof v === 'number' && isFinite(v) && v >= 0 && v <= 100 ? Math.round(v) : null; };
    var x = pc(o.x), y = pc(o.y);
    el.style.objectFit = o.fit === 'cover' || o.fit === 'contain' ? o.fit : was[0];
    el.style.objectPosition = x === null && y === null ? was[1] : (x === null ? 50 : x) + '% ' + (y === null ? 50 : y) + '%';
    hideEl(el, o.hide === true, was[2], was[3]);
    // a photo that is the face of a tile in a row of tiles (a category: its photo and its name): « Supprimer » takes the
    // whole tile away, and the others close the gap (a shop with fewer categories than the model)
    var tile = tileOf(el);
    if (tile !== el) {
      if (o.hide === true) { if (!tile.hasAttribute('data-jeere-tile')) tile.setAttribute('data-jeere-tile', tile.style.display || ''); tile.style.display = 'none'; }
      else if (tile.hasAttribute('data-jeere-tile')) { tile.style.display = tile.getAttribute('data-jeere-tile'); tile.removeAttribute('data-jeere-tile'); }
    }
  }
  /* A row of links (a menu) from which she took one away: the rest sits in the middle, not against the left edge with
   * a hole on the right. Auto margins centre it only while there is room (a menu wider than the screen still scrolls). */
  function recenter(bar) {
    if (!bar || !bar.children || bar.children.length < 2) return;
    var kids = [].slice.call(bar.children);
    if (!kids.every(function (k) { return k.tagName === 'A' || k.tagName === 'LI'; })) return;
    kids.forEach(function (k) { if (k.hasAttribute('data-jeere-mx')) { var m = k.getAttribute('data-jeere-mx').split('|'); k.style.marginLeft = m[0]; k.style.marginRight = m[1] || ''; k.removeAttribute('data-jeere-mx'); } });
    var gone = kids.some(function (k) { return k.style.display === 'none' && (k.hasAttribute('data-jeere-row') || k.hasAttribute('data-jeere-x') || k.hasAttribute('data-jeere-t')); });
    if (!gone) return;
    // a row only: a list going down (the links of a footer, one under the other) keeps its own alignment
    try {
      var bs = window.getComputedStyle(bar);
      var row = /flex/.test(bs.display) ? !/column/.test(bs.flexDirection) : /grid/.test(bs.display) ? (/column/.test(bs.gridAutoFlow) || bs.gridTemplateColumns.split(' ').length > 1) : false;
      if (!row) return;
    } catch (e) { return; }
    var shown = kids.filter(function (k) { try { return window.getComputedStyle(k).display !== 'none'; } catch (e) { return k.style.display !== 'none'; } });
    if (!shown.length) return;
    [shown[0], shown[shown.length - 1]].forEach(function (k, i) {
      if (!k.hasAttribute('data-jeere-mx')) k.setAttribute('data-jeere-mx', k.style.marginLeft + '|' + k.style.marginRight);
      if (i === 0) k.style.marginLeft = 'auto'; else k.style.marginRight = 'auto';
    });
    if (shown.length === 1) shown[0].style.marginRight = 'auto';
  }
  /* A cut-out picture on a round (SOYEUSE's categories: an object without background over a pink circle). Her own
   * photo with a background would show as a box over the circle: it fills the circle instead, cropped round. A photo
   * without a background (a PNG cut out) stays as the model shows it. */
  var roundSeen = {};   // picture address → true (has a background) / false (cut out), once read
  function roundIfOpaque(el, hers) {
    var ring = el.parentElement;
    if (!ring || !/(^|\s)cat__rond(\s|$)/.test(ring.className || '')) return;
    var src = el.getAttribute('src') || '';
    // the grey « add your photo » square of a category without a photo: round like the others
    if (el.hasAttribute('data-jeere-plain') || /^data:image\/svg/.test(src)) { hers = true; roundSeen[src] = true; }
    var undo = function () { if (el.hasAttribute('data-jeere-round')) { el.setAttribute('style', el.getAttribute('data-jeere-round')); el.removeAttribute('data-jeere-round'); } };
    var apply = function (opaque) {
      if ((el.getAttribute('src') || '') !== src) return;
      if (!opaque) { undo(); return; }
      if (!el.hasAttribute('data-jeere-round')) el.setAttribute('data-jeere-round', el.getAttribute('style') || '');
      el.style.left = '0'; el.style.bottom = '0'; el.style.top = '0'; el.style.width = '100%'; el.style.height = '100%';
      el.style.transform = 'none'; el.style.objectFit = el.style.objectFit || 'cover'; el.style.borderRadius = '50%'; el.style.filter = 'none';
    };
    if (!hers) { undo(); return; }
    if (roundSeen.hasOwnProperty(src)) { apply(roundSeen[src]); return; }
    var probe = new Image();
    probe.crossOrigin = 'anonymous';
    // unreadable (no CORS): almost every photo has a background, so it is rounded
    probe.onerror = function () { roundSeen[src] = true; apply(true); };
    probe.onload = function () {
      var opaque = true;
      try {
        var c = document.createElement('canvas'), w = 24, h = 24;
        c.width = w; c.height = h;
        var g = c.getContext('2d');
        g.drawImage(probe, 0, 0, w, h);
        var d = g.getImageData(0, 0, w, h).data;
        // the four corners and the middle of three edges: a cut-out has see-through edges
        var pts = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1], [w >> 1, 0], [0, h >> 1], [w - 1, h >> 1]], clear = 0;
        pts.forEach(function (p) { if (d[(p[1] * w + p[0]) * 4 + 3] < 200) clear++; });
        opaque = clear < 3;
      } catch (e) { opaque = true; }
      roundSeen[src] = opaque;
      apply(opaque);
    };
    probe.src = src + (src.indexOf('?') < 0 ? '?' : '&') + 'jr=1';
  }
  /* The tile of a photo: the closest box that holds this photo, no other picture, a short name at most, and that sits
   * among at least two boxes like it (same tag and class). Else the photo itself. */
  function tileOf(el) {
    var cur = el;
    for (var i = 0; i < 3; i++) {
      var p = cur.parentElement;
      if (!p || p === document.body || /^(SECTION|HEADER|FOOTER|MAIN|NAV|UL|OL|FORM|BODY)$/.test(p.tagName)) break;
      if (p.querySelectorAll('img, video, iframe').length > 1 || p.querySelector('input, select, textarea, button')) break;
      if ((p.textContent || '').replace(/\s+/g, ' ').trim().length > 60) break;
      var par = p.parentElement, same = 0;
      var cls = p.classList && p.classList[0];   // the first class only: « reveal is-in » comes and goes as she scrolls
      if (par && cls) for (var k = 0; k < par.children.length; k++) { var c = par.children[k]; if (c.tagName === p.tagName && c.classList && c.classList[0] === cls) same++; }
      if (same >= 2) return p;
      cur = p;
    }
    return el;
  }
  // her products' categories (from the fiche shown), to find a product that has no card on this page
  var prodCat = {};
  function shopHref() {
    var a = $$('a[href]').filter(function (x) { var h = x.getAttribute('data-jeere-href') || x.getAttribute('data-jeere-k') || x.getAttribute('href') || ''; return /(^|\/)(boutique|shop|catalogue)\/?(#|$)/.test(h); })[0];
    return a ? (a.getAttribute('data-jeere-href') || a.getAttribute('data-jeere-k') || a.getAttribute('href')).replace(/#.*$/, '') : siteBase() + 'boutique/';
  }
  /** a product of hers: the page of its card on this page; otherwise the shop, on its category (her products listed) */
  function productHref(id) {
    var pa = document.querySelector(attrSel('data-jeere-product', id) + ' a[href]:not([href^="#"])');
    if (pa) return pa.getAttribute('href');
    var c = prodCat[id];
    return shopHref() + (c ? '#' + catSlug(c) : '');
  }
  function siteBase() { var m = /^\/(?:concepts|websites)\/[a-z0-9-]+\//.exec(location.pathname); return m ? m[0] : '/'; }
  /* Where a link goes: « page:<path>[#part] » (a page of this site), « p:<id> » (one of her products), or an
   * https / mailto / tel address. Anything else gives '' (the model's own link stays). */
  function resolveLink(to) {
    if (typeof to !== 'string') return '';
    if (/^(https:\/\/[^\s"'<>]{3,500}|mailto:[^\s"'<>]{3,200}|tel:\+?[0-9 ]{4,20})$/.test(to)) return to;
    if (/^page:[a-z0-9\-\/]{0,80}(#[a-z0-9\-]{1,80})?$/.test(to)) return siteBase() + to.slice(5);
    if (/^p:[A-Za-z0-9_\-]{1,64}$/.test(to)) return productHref(to.slice(2));
    return '';
  }
  function linkTo(el, to) {
    if (el.tagName !== 'A') return;
    var href = resolveLink(to);
    if (!href && !el.hasAttribute('data-jeere-k')) return;
    if (!el.hasAttribute('data-jeere-k')) el.setAttribute('data-jeere-k', el.getAttribute('href') || '');
    el.setAttribute('href', href || el.getAttribute('data-jeere-k'));
  }
  /* The sections SHE adds to a page (store.site.a[<page>] = [{ id, type, after, title, body, img, cta, href,
   * items }]): a text, a text beside a picture, a banner, her products, reviews, questions. Drawn here with plain
   * elements (never her text as code), placed after the model's section number `after`, in the model's own
   * fonts. They are not the model's: they take no number, so every text of the model keeps its own. */
  var addedKey = '';
  function mk(tag, style, text) { var e = document.createElement(tag); if (style) e.setAttribute('style', style); if (text !== undefined && text !== null) e.textContent = String(text); return e; }
  function buildAdded(a) {
    var t = str(a.type), title = str(a.title).slice(0, 200), body = str(a.body).slice(0, 1200), img = httpsImg(a.img), items = Array.isArray(a.items) ? a.items.slice(0, 8) : [];
    var sec = mk('section', 'box-sizing:border-box;width:100%;padding:72px 24px');
    var wrap = mk('div', 'box-sizing:border-box;max-width:1080px;margin:0 auto');
    sec.appendChild(wrap);
    var h = function (center) { return title ? mk('h2', 'margin:0 0 16px;' + (center ? 'text-align:center' : ''), title) : null; };
    var put = function (parent, node) { if (node) parent.appendChild(node); };
    if (t === 'text') {
      wrap.style.maxWidth = '720px'; wrap.style.textAlign = 'center';
      put(wrap, h(true)); if (body) wrap.appendChild(mk('p', 'margin:0;white-space:pre-line;line-height:1.6', body));
    } else if (t === 'image') {
      var grid = mk('div', 'display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:40px;align-items:center');
      var pic = mk('div', 'aspect-ratio:4/3;border-radius:14px;overflow:hidden;background:rgba(17,17,17,.06)');
      if (img) { var im = mk('img', 'display:block;width:100%;height:100%;object-fit:cover'); im.src = img; im.alt = ''; pic.appendChild(im); }
      var side = mk('div', ''); put(side, h(false)); if (body) side.appendChild(mk('p', 'margin:0;white-space:pre-line;line-height:1.6', body));
      grid.appendChild(pic); grid.appendChild(side); wrap.appendChild(grid);
    } else if (t === 'banner') {
      var box = mk('div', 'position:relative;display:grid;place-items:center;min-height:380px;padding:48px 24px;box-sizing:border-box;border-radius:18px;overflow:hidden;background:#111111;color:#FFFFFF;text-align:center');
      if (img) { var bg = mk('img', 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.72'); bg.src = img; bg.alt = ''; box.appendChild(bg); }
      var on = mk('div', 'position:relative;max-width:640px');
      if (title) on.appendChild(mk('h2', 'margin:0 0 12px;color:#FFFFFF', title));
      if (body) on.appendChild(mk('p', 'margin:0 0 20px;white-space:pre-line;line-height:1.6;color:#FFFFFF', body));
      if (str(a.cta)) { var b = mk('a', 'display:inline-block;padding:12px 24px;border-radius:999px;background:#FFFFFF;color:#111111;text-decoration:none;font-weight:600', str(a.cta).slice(0, 60)); b.setAttribute('href', resolveLink(a.href) || '#'); on.appendChild(b); }
      box.appendChild(on); wrap.appendChild(box);
    } else if (t === 'products') {
      put(wrap, h(false));
      var pg = mk('div', 'display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:20px');
      list().slice(0, 8).forEach(function (p) {
        if (!p) return;
        var c = mk('div', ''), ph = mk('div', 'aspect-ratio:1;border-radius:12px;overflow:hidden;background:rgba(17,17,17,.06);margin-bottom:10px'); ph.setAttribute('data-jeere-ph', '');
        var src = httpsImg(p.image); if (src) { var pi = mk('img', 'display:block;width:100%;height:100%;object-fit:cover'); pi.src = src; pi.alt = ''; pi.loading = 'lazy'; ph.appendChild(pi); }
        c.appendChild(ph); c.appendChild(mk('div', 'font-weight:600;line-height:1.3', p.name)); c.appendChild(mk('div', 'opacity:.7;margin-top:2px', fmt(p.price)));
        if (str(p.id)) {   // her buyer orders it in one tap: into the cart, then the checkout
          var go = mk('button', 'margin-top:10px;padding:9px 18px;border:0;border-radius:999px;background:#111111;color:#FFFFFF;cursor:pointer;font:inherit;font-weight:600', 'Commander');
          go.type = 'button'; go.setAttribute('data-jeere-add', str(p.id)); go.setAttribute('data-jeere-go', '');
          c.appendChild(go);
        }
        pg.appendChild(c);
      });
      wrap.appendChild(pg);
    } else if (t === 'reviews') {
      put(wrap, h(true));
      var rg = mk('div', 'display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:16px');
      items.forEach(function (it) {
        if (!isObj(it) || !str(it.b)) return;
        var card = mk('blockquote', 'margin:0;padding:22px;border-radius:14px;border:1px solid rgba(17,17,17,.12);box-sizing:border-box');
        card.appendChild(mk('p', 'margin:0 0 12px;white-space:pre-line;line-height:1.55', str(it.b).slice(0, 400)));
        if (str(it.a)) card.appendChild(mk('b', '', str(it.a).slice(0, 60)));
        rg.appendChild(card);
      });
      wrap.appendChild(rg);
    } else if (t === 'faq') {
      wrap.style.maxWidth = '760px'; put(wrap, h(false));
      items.forEach(function (it) {
        if (!isObj(it) || !str(it.a)) return;
        var d = mk('details', 'padding:16px 0;border-top:1px solid rgba(17,17,17,.14)');
        d.appendChild(mk('summary', 'cursor:pointer;font-weight:600', str(it.a).slice(0, 160)));
        d.appendChild(mk('p', 'margin:10px 0 0;white-space:pre-line;line-height:1.6', str(it.b).slice(0, 800)));
        wrap.appendChild(d);
      });
    } else return null;
    return sec;
  }
  function drawAdded(listA, fiche) {
    var key = JSON.stringify(listA || null) + '|' + JSON.stringify(Array.isArray(fiche.products) ? fiche.products : null) + '|' + cur;
    if (key === addedKey) return;
    addedKey = key;
    var keepSel = selEl && selEl.getAttribute ? selEl.getAttribute('data-jeere-added') : null;
    $$('[data-jeere-added]').forEach(function (n) { n.parentNode.removeChild(n); });
    if (!Array.isArray(listA)) return;
    var all = sections(), tail = {};
    var lastBody = null; all.forEach(function (el) { if (el.tagName !== 'FOOTER') lastBody = el; });
    listA.slice(0, 12).forEach(function (a) {
      if (!isObj(a) || !/^[a-z0-9]{4,16}$/.test(str(a.id))) return;
      var n = typeof a.after === 'number' && all[a.after] && all[a.after].tagName !== 'FOOTER' ? a.after : -1;
      var anchor = tail[n] || (n >= 0 ? all[n] : lastBody);
      var node = null; try { node = buildAdded(a); } catch (e) { node = null; }
      if (!anchor || !anchor.parentNode || !node) return;
      node.setAttribute('data-jeere-added', a.id);
      anchor.parentNode.insertBefore(node, anchor.nextSibling);
      // a dark page (MINUIT): her « Commander » buttons and the boxes of her pictures in light, never dark on dark
      try {
        var ink = rgbOf(window.getComputedStyle(node).color);
        if (ink && lum(ink) > 0.5) {
          Array.prototype.forEach.call(node.querySelectorAll('[data-jeere-go]'), function (b) { b.style.background = '#FFFFFF'; b.style.color = '#111111'; });
          Array.prototype.forEach.call(node.querySelectorAll('[data-jeere-ph]'), function (d) { d.style.background = 'rgba(255,255,255,.08)'; });
        }
      } catch (e) { /* the drawn colours stay */ }
      tail[n] = node;
      if (keepSel === a.id) selEl = node;
    });
  }
  /* What she is working on stays framed in blue, with four small handles, until she picks something else. The
   * frame is drawn over the page (it takes no room and catches no touch) and follows the page as it changes. */
  var selEl = null, selBox = null;
  function opaque(n) {
    var cs; try { cs = window.getComputedStyle(n); } catch (e) { return false; }
    if (cs.backgroundImage && cs.backgroundImage !== 'none') return true;
    var m = /rgba?\(([^)]+)\)/.exec(cs.backgroundColor || ''); if (!m) return false;
    var p = m[1].split(','); return p.length < 4 || parseFloat(p[3]) > 0.5;
  }
  // where the words of a text are, without the line of its own inside it (that one is chosen apart)
  function ownRect(el) {
    var L = Infinity, T = Infinity, R = -Infinity, B = -Infinity;
    ownNodes(el).forEach(function (n) {
      var rg = document.createRange(); rg.selectNodeContents(n);
      Array.prototype.forEach.call(rg.getClientRects(), function (q) { if (q.width < 1 || q.height < 1) return; L = Math.min(L, q.left); T = Math.min(T, q.top); R = Math.max(R, q.right); B = Math.max(B, q.bottom); });
    });
    return R > L && B > T ? { left: L, top: T, right: R, bottom: B, width: R - L, height: B - T } : null;
  }
  function drawSel() {
    if (!selBox) return;
    if (!selEl || !document.documentElement.contains(selEl)) { selBox.style.display = 'none'; return; }
    var r0 = (selEl.hasAttribute('data-jeere-ownpick') && ownRect(selEl)) || selEl.getBoundingClientRect(), r = { left: r0.left, right: r0.right, top: r0.top, bottom: r0.bottom };
    // what one SEES of it: a picture bigger than the box that crops it is framed where it is cropped
    for (var par = selEl.parentElement; par && par !== document.body && par !== document.documentElement; par = par.parentElement) {
      var ov = ''; try { ov = window.getComputedStyle(par).overflow; } catch (e) { ov = ''; }
      if (ov && ov !== 'visible') { var q = par.getBoundingClientRect(); r.left = Math.max(r.left, q.left); r.right = Math.min(r.right, q.right); r.top = Math.max(r.top, q.top); r.bottom = Math.min(r.bottom, q.bottom); }
    }
    // a header fixed on top of the page covers what passes under it: the frame stops below it
    $$('header, nav, .nav, .topbar').forEach(function (h) {
      if (h.contains(selEl) || selEl.contains(h)) return;
      var pos = ''; try { pos = window.getComputedStyle(h).position; } catch (e) { pos = ''; }
      if (pos !== 'fixed' && pos !== 'sticky') return;
      if (!opaque(h) && !(h.firstElementChild && opaque(h.firstElementChild))) return;   // a see-through header hides nothing
      var hb = h.getBoundingClientRect();
      if (hb.top <= 1 && hb.bottom > r.top && hb.bottom < r.bottom) r.top = hb.bottom;
    });
    // the screen itself: what has been scrolled away is not framed
    r.top = Math.max(r.top, 0); r.bottom = Math.min(r.bottom, window.innerHeight || document.documentElement.clientHeight);
    r.width = r.right - r.left; r.height = r.bottom - r.top;
    var whole = Math.max(1, r0.width * r0.height);
    // mostly out of view (a card scrolled away in a carousel): no frame left alone on the edge
    if (r.width <= 0 || r.height <= 0 || (r.width * r.height) / whole < 0.35) { selBox.style.display = 'none'; return; }
    selBox.style.display = 'block';
    // the frame follows the element exactly (its own rounded corners too) and never leaves the page on the sides
    var full = document.documentElement.clientWidth || window.innerWidth;
    var left = Math.max(1, r.left), right = Math.min(full - 1, r.right);
    selBox.style.left = Math.round(left + window.pageXOffset) + 'px';
    selBox.style.top = Math.round(r.top + window.pageYOffset) + 'px';
    selBox.style.width = Math.max(0, Math.round(right - left)) + 'px';
    selBox.style.height = Math.round(r.height) + 'px';
    var rad = ''; try { rad = window.getComputedStyle(selEl).borderRadius; } catch (e) { rad = ''; }
    selBox.style.borderRadius = rad && rad !== '0px' ? rad : '3px';
  }
  function select(el) {
    selEl = el || null;
    if (!selBox) {
      selBox = document.createElement('div');
      selBox.setAttribute('data-jeere-sel', '');
      selBox.setAttribute('style', 'position:absolute;z-index:2147480000;box-sizing:border-box;border:1.5px solid #3657FF;border-radius:4px;pointer-events:none;display:none');
      [['left', 'top'], ['right', 'top'], ['left', 'bottom'], ['right', 'bottom']].forEach(function (c) {
        var h = document.createElement('i');
        h.setAttribute('style', 'position:absolute;width:6px;height:6px;box-sizing:border-box;border:1.5px solid #3657FF;border-radius:2px;background:#fff;' + c[0] + ':-3.5px;' + c[1] + ':-3.5px');
        selBox.appendChild(h);
      });
      document.body.appendChild(selBox);
      window.addEventListener('resize', drawSel);
      var queued = 0;
      document.addEventListener('scroll', function () { if (!queued) queued = requestAnimationFrame(function () { queued = 0; drawSel(); }); }, true);
      window.addEventListener('load', drawSel);
      setInterval(drawSel, 400);      // pictures that arrive, a section that opens: the frame stays on its element
    }
    drawSel();
  }
  /* The 33 fonts she may give her whole site in Branding (store.site.b.headFont / textFont), the same list as the
   * dashboard's (app-react/src/lib/fonts.ts): [Google Fonts name, fallback kind, weights, reads well in paragraphs].
   * Only these ids are used: nothing she saves can reach the page as a font address or as CSS. */
  var FONT_CAT = {'playfair':['Playfair','serif','400;500;600;700;800;900',0],'cormorant-garamond':['Cormorant Garamond','serif','300;400;500;600;700',0],'eb-garamond':['EB Garamond','serif','400;500;600;700;800',0],'bodoni-moda':['Bodoni Moda','serif','400;500;600;700;800;900',0],'dm-serif-display':['DM Serif Display','serif','400',0],'libre-baskerville':['Libre Baskerville','serif','400;500;600;700',1],'lora':['Lora','serif','400;500;600;700',1],'fraunces':['Fraunces','serif','300;400;500;600;700;800;900',1],'marcellus':['Marcellus','serif','400',0],'inter':['Inter','sans-serif','300;400;500;600;700;800;900',1],'montserrat':['Montserrat','sans-serif','300;400;500;600;700;800;900',1],'poppins':['Poppins','sans-serif','300;400;500;600;700;800;900',1],'dm-sans':['DM Sans','sans-serif','300;400;500;600;700;800;900',1],'manrope':['Manrope','sans-serif','300;400;500;600;700;800',1],'space-grotesk':['Space Grotesk','sans-serif','300;400;500;600;700',1],'fira-sans':['Fira Sans','sans-serif','300;400;500;600;700;800;900',1],'onest':['Onest','sans-serif','300;400;500;600;700;800;900',1],'nunito':['Nunito','sans-serif','300;400;500;600;700;800;900',1],'quicksand':['Quicksand','sans-serif','300;400;500;600;700',1],'comfortaa':['Comfortaa','sans-serif','300;400;500;600;700',0],'baloo-2':['Baloo 2','sans-serif','400;500;600;700;800',0],'fredoka':['Fredoka','sans-serif','300;400;500;600;700',0],'unbounded':['Unbounded','sans-serif','300;400;500;600;700;800;900',0],'anton':['Anton','sans-serif','400',0],'bebas-neue':['Bebas Neue','sans-serif','400',0],'archivo-black':['Archivo Black','sans-serif','400',0],'oswald':['Oswald','sans-serif','300;400;500;600;700',0],'bricolage-grotesque':['Bricolage Grotesque','sans-serif','300;400;500;600;700;800',1],'pacifico':['Pacifico','cursive','400',0],'dancing-script':['Dancing Script','cursive','400;500;600;700',0],'caveat':['Caveat','cursive','400;500;600;700',0],'great-vibes':['Great Vibes','cursive','400',0],'amatic-sc':['Amatic SC','cursive','400;700',0]};
  /* Four fonts: titles (h1, h2, her name), sub-titles (h3–h6 and the small words over a title), the texts of the
   * interface (menu, links, buttons, fields) and the paragraphs (only fonts that read well at 15 px). */
  function brandFonts(b) {
    var pickF = function (k, para) { var id = isObj(b) && typeof b[k] === 'string' && FONT_CAT.hasOwnProperty(b[k]) ? b[k] : ''; return id && (!para || FONT_CAT[id][3]) ? FONT_CAT[id] : null; };
    var head = pickF('headFont'), sub = pickF('subFont'), text = pickF('textFont'), para = pickF('paraFont', true);
    var link = document.getElementById('jeere-brand-fonts');
    var fams = [head, sub, text, para].filter(Boolean).filter(function (f, i, l) { return l.indexOf(f) === i; });
    if (!fams.length) { if (link) link.parentNode.removeChild(link); return ''; }
    var url = 'https://fonts.googleapis.com/css2?' + fams.map(function (f) { return 'family=' + f[0].replace(/ /g, '+') + ':wght@' + f[2]; }).join('&') + '&display=swap';
    if (!link) { link = document.createElement('link'); link.id = 'jeere-brand-fonts'; link.rel = 'stylesheet'; document.head.appendChild(link); }
    if (link.getAttribute('href') !== url) link.setAttribute('href', url);
    var stack = function (f) { return "'" + f[0] + "', " + f[1]; };
    var css = '';
    // the most general first, the titles last (a title's own words keep the title's font); a name drawn in the
    // model's ornamental letters (.logo__mark) keeps its own
    if (para) css += 'body,p,li,dd,dt,blockquote,figcaption,td,th,small{font-family:' + stack(para) + '!important}';
    if (text) css += 'a,button,input,select,textarea,label,nav,nav *,.btn,.pill,.button,[class*="btn--"]{font-family:' + stack(text) + '!important}';
    if (sub) css += 'h3,h4,h5,h6,h3 *,h4 *,h5 *,h6 *,[class*="eyebrow"],[class*="kicker"],[class*="overline"],[class*="surtitle"]{font-family:' + stack(sub) + '!important}';
    if (head) css += 'h1,h2,h1 *,h2 *,a.logo:not(:has(.logo__mark)),.brand{font-family:' + stack(head) + '!important}';
    return css;
  }
  function applyBrand(b) {
    var st = document.getElementById('jeere-brand');
    brandLine = null;
    if (!isObj(b) || !Object.keys(b).length) { brandBg = null; if (st) st.parentNode.removeChild(st); brandFonts(null); return; }
    if (!st) { st = document.createElement('style'); st.id = 'jeere-brand'; document.head.appendChild(st); }
    var c = function (v) { return hexColor(v) ? v : ''; }, css = '';
    var BTN = '.btn,.pill,.button,[class*="btn--"],[data-jeere-add],[data-jeere-checkout],[data-jeere-book],button[type="submit"]';
    // her metal (a model with a metallic effect, MINUIT): the model's shine (--champ) made from her colour, everywhere
    if (c(b.metal)) {
      var mn = parseInt(b.metal.slice(1), 16), mc = [(mn >> 16) & 255, (mn >> 8) & 255, mn & 255];
      var mix = function (to, t) { return '#' + mc.map(function (v) { var x = Math.round(v + (to - v) * t).toString(16); return x.length < 2 ? '0' + x : x; }).join(''); };
      css += ':root{--champ:linear-gradient(90deg, ' + mix(0, 0.28) + ', ' + mix(255, 0.62) + ' 50%, ' + mix(0, 0.28) + ')!important}';
    }
    if (c(b.bg)) css += 'html,body{background:' + b.bg + '!important}';
    brandBg = c(b.bg) && !c(b.text) ? [parseInt(b.bg.slice(1, 3), 16), parseInt(b.bg.slice(3, 5), 16), parseInt(b.bg.slice(5, 7), 16)] : null;
    if (c(b.text)) css += 'body,h1,h2,h3,h4,h5,h6{color:' + b.text + '!important}';
    if (c(b.muted)) css += 'p,small,figcaption,li,dd{color:' + b.muted + '!important}';
    if (c(b.accent)) css += 'a:not(' + BTN + '){color:' + b.accent + '!important}::selection{background:' + b.accent + ';color:#fff}';
    var rad = b.shape === 'square' ? '0px' : b.shape === 'round' ? '10px' : b.shape === 'pill' ? '9999px' : '';
    var rule = '';
    if (rad) rule += 'border-radius:' + rad + '!important;';
    if (b.btnStyle === 'outline') {
      // an outlined button is drawn in her buttons' colour, on her background: the same colour as her background
      // (her dark red for both) would leave no word and no outline to see. Then her buttons' text colour, if it
      // reads on her background, else white or near black, whichever reads (her colours stay as she chose them).
      var line = c(b.btnBg);
      if (line && c(b.bg)) {
        var hx = function (v) { return [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16)]; }, under = hx(b.bg);
        if (contrast(hx(line), under) < 2.6) line = c(b.btnText) && contrast(hx(b.btnText), under) >= 2.6 ? b.btnText : contrast([255, 255, 255], under) >= contrast([17, 17, 17], under) ? '#FFFFFF' : '#111111';
      }
      rule += 'background:transparent!important;border:1.5px solid ' + (line || 'currentColor') + '!important;color:' + (line || 'inherit') + '!important;';
      brandLine = line ? [parseInt(line.slice(1, 3), 16), parseInt(line.slice(3, 5), 16), parseInt(line.slice(5, 7), 16)] : null;
    }
    else { if (c(b.btnBg)) rule += 'background:' + b.btnBg + '!important;border-color:' + b.btnBg + '!important;'; if (c(b.btnText)) rule += 'color:' + b.btnText + '!important;'; }
    // a card that opens a booking or a product (a photo in it) is not a button: it keeps the model's own look
    // (a button she drew herself keeps her look; one she only gave a size of text keeps the brand's)
    if (rule) css += BTN.split(',').map(function (x) { return x + ':not([data-jeere-btnx]):not(:has(img))'; }).join(',') + '{' + rule + '}';
    var lh = typeof b.logoH === 'number' && b.logoH >= 16 && b.logoH <= 120 ? Math.round(b.logoH) : 0;
    if (lh) css += '.logo__mark img,.brand img,a.logo img{height:' + lh + 'px!important}';
    try { css += brandFonts(b); } catch (e) { /* the model's own fonts stay */ }
    st.textContent = css;
  }
  /* Her colours for the model's own (« Couleurs du modèle », store.site.b.pal: the model's colour → hers): the model's
   * style sheets are read again with each colour she changed replaced by hers, wherever it is used (backgrounds,
   * lines, words), and its shades (a paler pink, a lighter line) take her colour's hue too, keeping their own
   * lightness. A key « --paper » / « --bg » is the model's page background: only that one setting changes (its white
   * is also the words of its buttons, which stay as they are). */
  var palKey = '', palText = {}, palOn = false;
  function colOf(v) {
    var m = /^#([0-9a-f]{3,8})$/i.exec(v), x;
    if (m) {
      x = m[1];
      if (x.length === 3 || x.length === 4) x = x.split('').map(function (c) { return c + c; }).join('');
      if (x.length !== 6 && x.length !== 8) return null;
      return [parseInt(x.slice(0, 2), 16), parseInt(x.slice(2, 4), 16), parseInt(x.slice(4, 6), 16), x.length === 8 ? parseInt(x.slice(6, 8), 16) / 255 : 1];
    }
    m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(v);
    if (!m) return null;
    var a = m[4] == null ? 1 : /%$/.test(m[4]) ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return [+m[1], +m[2], +m[3], a];
  }
  function toHsl(c) {
    var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0, d = mx - mn;
    if (d) {
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h *= 60;
    }
    return [h, s, l];
  }
  function fromHsl(h, s, l) {
    h = ((h % 360) + 360) % 360;
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    var f = function (t) { t = ((t % 360) + 360) % 360 / 360; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; };
    return [f(h + 120), f(h), f(h - 120)].map(function (v) { return Math.round(v * 255); });
  }
  function colStr(c, a) {
    if (a < 1) return 'rgba(' + c[0] + ', ' + c[1] + ', ' + c[2] + ', ' + Math.round(a * 1000) / 1000 + ')';
    return '#' + c.slice(0, 3).map(function (v) { var x = Math.max(0, Math.min(255, v)).toString(16); return x.length < 2 ? '0' + x : x; }).join('');
  }
  var chroma = function (c) { return Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]); };
  // one colour of the model's sheet: hers if it is one she changed, or a shade of it; else as it is
  function palColor(v, pal) {
    var c = colOf(v);
    if (!c) return v;
    for (var i = 0; i < pal.length; i++) {
      var f = pal[i][0];
      if (Math.abs(c[0] - f[0]) <= 2 && Math.abs(c[1] - f[1]) <= 2 && Math.abs(c[2] - f[2]) <= 2) return pal[i][1] ? colStr(pal[i][1], c[3]) : v;
    }
    if (chroma(c) < 10) return v;                     // a white, a grey, a black: only her exact colour changes it
    var hc = toHsl(c), best = null, bd = 1e9;
    pal.forEach(function (e) {
      if (chroma(e[0]) < 20) return;
      var hf = toHsl(e[0]), dh = Math.abs(hc[0] - hf[0]); dh = Math.min(dh, 360 - dh);
      if (dh > 40) return;
      var d = dh / 40 + Math.abs(hc[2] - hf[2]) * 3;
      if (d < bd) { bd = d; best = e; }
    });
    if (!best || !best[1]) return v;                  // nearest to a colour she kept: kept
    var hf = toHsl(best[0]), ht = toHsl(best[1]);
    var s = chroma(best[1]) < 10 ? 0 : Math.max(0, Math.min(1, hc[1] * (hf[1] ? ht[1] / hf[1] : 1)));
    return colStr(fromHsl(hc[0] + ht[0] - hf[0], s, hc[2]), c[3]);
  }
  function palSheet(text, href, pal, vars) {
    // the sheet's own addresses (its fonts, its pictures) stay right once it is written in the page
    text = text.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, function (m, q, u) {
      if (/^(data:|[a-z]+:|\/\/|#)/i.test(u)) return m;
      try { return 'url(' + q + new URL(u, href).href + q + ')'; } catch (e) { return m; }
    });
    // only in the settings of a rule (between its braces), never in its selector (#id)
    return text.replace(/\{([^{}]*)\}/g, function (m, body) {
      body = body.replace(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g, function (v) { return palColor(v, pal); });
      // her page background last: it is hers as she chose it
      return '{' + body.replace(/(--[\w-]+)(\s*:\s*)([^;}]+)/g, function (d, name, sep) { return vars.hasOwnProperty(name) ? name + sep + vars[name] : d; }) + '}';
    });
  }
  function applyPalette(b) {
    var raw = isObj(b) && isObj(b.pal) ? b.pal : {}, pal = [], vars = {};
    Object.keys(raw).forEach(function (k) {
      if (!hexColor(raw[k])) return;
      if (/^--(paper|bg)$/.test(k)) { vars[k] = raw[k]; return; }
      // a colour she kept is written as itself: a shade goes with the nearest of the model's colours, changed or not
      if (hexColor(k)) pal.push([colOf(k), k.toLowerCase() === raw[k].toLowerCase() ? null : colOf(raw[k])]);
    });
    var key = JSON.stringify([pal, vars]);
    if (key === palKey) return;
    palKey = key;
    var on = pal.some(function (e) { return e[1]; }) || Object.keys(vars).length > 0;
    var links = $$('link[rel~="stylesheet"]').filter(function (l) { return l.href && !/fonts\.googleapis|\/connect\//.test(l.href) && /\.css$/i.test(l.href.split(/[?#]/)[0]); });
    links.forEach(function (l) {
      var href = l.href, nx = l.nextElementSibling, st = nx && nx.getAttribute && nx.getAttribute('data-jeere-pal') === href ? nx : null;
      if (!on) { if (st) st.textContent = ''; l.disabled = false; return; }
      var put = function (text) {
        if (palKey !== key) return;
        if (!st) { st = document.createElement('style'); st.setAttribute('data-jeere-pal', href); l.parentNode.insertBefore(st, l.nextSibling); }
        st.textContent = palSheet(text, href, pal, vars);
        l.disabled = true;
        palOn = true;
        setTimeout(fitAll, 0);
      };
      if (palText.hasOwnProperty(href)) put(palText[href]);
      else fetch(href, { credentials: 'omit' }).then(function (r) { return r.ok ? r.text() : Promise.reject(r.status); }).then(function (t) { palText[href] = t; put(t); }).catch(function () { /* the model's colours stay */ });
    });
    if (!on && palOn) { palOn = false; setTimeout(fitAll, 0); }
  }
  // A line made of pieces side by side (« Cils | Ongles | Sourcils »), in a row that never goes to the next line: with
  // her own, longer words, the pieces squeeze and break each in its own way on a phone. They go to the next line whole,
  // still centred as the model draws them.
  function wrapStacked() {
    editTexts().forEach(function (el) {
      if (!ownNodes(el).length || !stacked(el)) return;
      var cs = window.getComputedStyle(el);
      if (!/flex/.test(cs.display) || cs.flexWrap !== 'nowrap') return;
      el.style.flexWrap = 'wrap';
      if (!el.style.rowGap) el.style.rowGap = '6px';
    });
  }
  // A word of hers too wide for the screen (her name in a big title, on a phone) would widen the whole page and push
  // it off centre: that text is made just small enough for its longest word to fit. Only when it does not fit.
  var fitted = [];
  var EDGE = 16, brandName = '';
  // the width of the screen: on a phone, a text wider than it makes the page wider (innerWidth then grows with it)
  function screenWidth() {
    var w = window.innerWidth || document.documentElement.clientWidth || 0, vp = document.querySelector('meta[name="viewport"]');
    if (vp && /device-width/.test(vp.getAttribute('content') || '') && window.screen && screen.width > 0 && window.top === window.self) w = Math.min(w, screen.width);
    return w;
  }   // on a phone, nothing she wrote comes closer than this to the edge of the screen
  function fitWords() {
    $$('[data-jeere-ws0]').forEach(function (el) { el.style.whiteSpace = el.getAttribute('data-jeere-ws0'); el.style.overflowWrap = ''; el.removeAttribute('data-jeere-ws0'); });
    fitted.forEach(function (el) { if (!el.hasAttribute('data-jeere-fs0')) return; el.style.fontSize = el.getAttribute('data-jeere-fs0'); el.removeAttribute('data-jeere-fs0'); if (el.hasAttribute('data-jeere-ws0')) { el.style.whiteSpace = el.getAttribute('data-jeere-ws0'); el.style.overflowWrap = ''; el.removeAttribute('data-jeere-ws0'); } });
    fitted = [];
    var vw = screenWidth();
    if (!vw) return;
    // her texts, and her name where the model's logo was (the header, the big name of the banner, the footer)
    var all = editTexts();
    $$('[data-jeere-brand]').forEach(function (el) { if (all.indexOf(el) === -1 && !skip(el)) all.push(el); });
    all.forEach(function (el) {
      var cs = window.getComputedStyle(el), fs = parseFloat(cs.fontSize) || 0;
      if (fs < 20 || cs.display === 'none' || (el.closest && el.closest(MARQ))) return;
      // her name as an inline logo (SÈVE's footer): measured, and fitted, as a box of its own
      var disp0 = null;
      if (cs.display === 'inline') { if (!el.hasAttribute('data-jeere-brand')) return; disp0 = el.style.display; el.style.display = 'inline-block'; }
      var pad = EDGE, par = el.parentElement;
      if (par) { var pc = window.getComputedStyle(par); pad = Math.max(EDGE, parseFloat(pc.paddingLeft) || 0, parseFloat(pc.paddingRight) || 0); }
      var room = vw - 2 * pad, prev = el.style.width;
      // and never more than the boxes it sits in leave (a footer with its own margins; a box of a grid may have grown
      // to hold the long name, the one around it has not)
      for (var up = el.parentElement, d = 0; up && up !== document.body && d < 6; up = up.parentElement, d++) {
        var us = window.getComputedStyle(up);
        if (/^inline/.test(us.display) || us.display === 'contents' || /auto|scroll/.test(us.overflowX)) continue;
        var inner = up.clientWidth - (parseFloat(us.paddingLeft) || 0) - (parseFloat(us.paddingRight) || 0);
        if (inner > 40) room = Math.min(room, inner);
      }
      // her name alone where the model's one-word logo was: kept on one line, as the logo, while it stays at least
      // half the logo's size (a very long name goes to the next line instead)
      // (not in the header's row: there it shares the line with the menu or a button, and may take two lines)
      var whole = brandName && el.hasAttribute('data-jeere-brand') && !(el.closest && el.closest('header, nav, .nav, .head')) && (el.textContent || '').replace(/\s+/g, ' ').trim() === brandName;
      if (whole) {
        var ws = el.style.whiteSpace; el.style.whiteSpace = 'nowrap'; el.style.width = 'max-content';
        var one = el.getBoundingClientRect().width; el.style.width = prev;
        if (one > 0 && Math.min(room, vw) / one >= 0.5) { if (!el.hasAttribute('data-jeere-ws0')) el.setAttribute('data-jeere-ws0', ws || ''); }
        else el.style.whiteSpace = ws;
      }
      el.style.width = 'min-content';
      var need = el.getBoundingClientRect().width; el.style.width = prev;
      if (need <= room + 0.5) { if (disp0 !== null) el.style.display = disp0; return; }
      el.setAttribute('data-jeere-fs0', el.style.fontSize || '');
      fitted.push(el);
      // measured again after each try: spacing between the letters set in pixels does not shrink with the letters
      for (var k = 0, to = fs; k < 4 && need > room + 0.5; k++) {
        to = to * room / need * 0.98;
        // never smaller than a readable size: then the word goes to the next line instead of out of the screen
        if (to < 18) { to = 18; if (!el.hasAttribute('data-jeere-ws0')) el.setAttribute('data-jeere-ws0', el.style.whiteSpace || ''); el.style.whiteSpace = 'normal'; el.style.overflowWrap = 'anywhere'; el.style.fontSize = '18px'; break; }
        el.style.fontSize = to.toFixed(2) + 'px';
        el.style.width = 'min-content'; need = el.getBoundingClientRect().width; el.style.width = prev;
      }
    });
  }
  // her name in a row of the header (a logo beside a button) may still make the page wider than the phone, or touch
  // the menu beside it (MICHOU: « SHOP » on its left, « Panier » on its right): made smaller, step by step, until the
  // page fits and 12 px at least separate it from its neighbours (never under 18 px; in the header's row, as a last
  // resort, 14 px). Her name elsewhere (MICHOU's big footer logo in a grid, on a computer) too, while the page is
  // too wide because of it.
  function rowGap(el) {
    var row = el.closest && el.closest('header, .head, .nav, nav');
    var a = el.getBoundingClientRect(), gap = Infinity;
    if (!row || !a.width) return gap;
    var lk = el.closest('a, .logo');
    Array.prototype.forEach.call(row.querySelectorAll('a, button, span, li'), function (x) {
      if (x.contains(el) || el.contains(x) || (lk && lk.contains(x)) || (x.closest && x.closest('[aria-hidden="true"]')) || !ownNodes(x).length) return;
      var cs = window.getComputedStyle(x);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      var rg = document.createRange(); rg.selectNodeContents(x); var b = rg.getBoundingClientRect();
      if (!b.width || b.bottom <= a.top + 2 || b.top >= a.bottom - 2) return;   // not on the same line
      var g = b.left >= a.right - 1 ? b.left - a.right : b.right <= a.left + 1 ? a.left - b.right : -1;
      if (g < gap) gap = g;
    });
    return gap;
  }
  function fitRow() {
    var vw = screenWidth(), d = document.documentElement;
    if (!vw) return;
    $$('[data-jeere-brand]').forEach(function (el) {
      if (window.getComputedStyle(el).display === 'none') return;
      var head = !!(el.closest && el.closest('header, nav, .nav, .head'));
      var wide = function () { return d.scrollWidth > vw + 1; }, near = function () { return head && rowGap(el) < AIR_NEXT - 0.5; };
      for (var k = 0; k < 24 && (wide() || near()); k++) {
        var fs = parseFloat(window.getComputedStyle(el).fontSize) || 0, floor = head && fs <= 18.5 ? 14 : 18;
        if (fs <= floor) break;
        var was = d.scrollWidth, before = el.style.fontSize, fresh = !el.hasAttribute('data-jeere-fs0');
        if (fresh) el.setAttribute('data-jeere-fs0', el.style.fontSize || '');
        el.style.fontSize = Math.max(floor, fs * 0.92).toFixed(2) + 'px';
        // not this name that makes the page too wide (and it touches nothing): left as it was
        if (!near() && wide() && d.scrollWidth >= was) { el.style.fontSize = before; if (fresh) el.removeAttribute('data-jeere-fs0'); break; }
        if (fresh) fitted.push(el);
      }
    });
  }
  /* Her name where the model's logo was, with a short line under it (« HAIR · YAOUNDÉ »): the model's logo is drawn
   * in its own letters, packed tight (SOYEUSE: line-height .82 and a negative margin); her name in plain letters
   * would touch that line, and the line the menu under the header. At least 8 px between the bottom of her letters and
   * the top of the line's letters, and 12 px between the line and what follows (the menu). A line the model lays over
   * the name on purpose (VERNIE's « Nail studio » in script, with a negative margin) or beside it stays as it is. */
  var AIR_NAME = 8, AIR_NEXT = 12, inkPen = null;
  function inkOf(el) {
    // where the letters themselves stand (not their line box): the baseline of the first and of the last line, and
    // the height of these letters above and under it in the element's own font
    var cs = window.getComputedStyle(el), words = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!words) return null;
    if (cs.textTransform === 'uppercase') words = words.toLocaleUpperCase('fr'); else if (cs.textTransform === 'lowercase') words = words.toLocaleLowerCase('fr');
    if (!inkPen) inkPen = document.createElement('canvas').getContext('2d');
    inkPen.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
    var m = inkPen.measureText(words), fs = parseFloat(cs.fontSize) || 0;
    var up = m.actualBoundingBoxAscent > 0 ? m.actualBoundingBoxAscent : 0.75 * fs, down = m.actualBoundingBoxDescent > 0 ? m.actualBoundingBoxDescent : 0;
    var st = 'display:inline-block;width:0;height:0;vertical-align:baseline;margin:0;padding:0;border:0';
    var last = document.createElement('span'), first = document.createElement('span');
    last.setAttribute('style', st); first.setAttribute('style', st);
    el.appendChild(last); el.insertBefore(first, el.firstChild);
    var base = last.getBoundingClientRect().bottom, base1 = first.getBoundingClientRect().bottom;
    el.removeChild(last); el.removeChild(first);
    var rg = document.createRange(); rg.selectNodeContents(el); var b = rg.getBoundingClientRect();
    return { top: base1 - up, bottom: base + down, left: b.left, right: b.right, fs: fs };
  }
  function airBrand() {
    $$('[data-jeere-air]').forEach(function (el) { var w = el.getAttribute('data-jeere-air').split('|'); el.style.marginTop = w[0]; el.style.paddingBottom = w[1]; el.removeAttribute('data-jeere-air'); });
    if (!brandName) return;
    var keep = function (el) { if (!el.hasAttribute('data-jeere-air')) el.setAttribute('data-jeere-air', el.style.marginTop + '|' + el.style.paddingBottom); };
    var vis = function (el) { var c = window.getComputedStyle(el), r = el.getBoundingClientRect(); return c.display !== 'none' && c.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
    $$('[data-jeere-brand]').forEach(function (el) {
      if (!vis(el) || (el.textContent || '').replace(/\s+/g, ' ').trim() !== brandName) return;
      var line = el.nextElementSibling;
      while (line && !vis(line)) line = line.nextElementSibling;
      if (!line || line.children.length || !(line.textContent || '').trim() || (line.textContent || '').length > 60) return;
      var ls = window.getComputedStyle(line);
      if (ls.position === 'absolute' || ls.position === 'fixed' || (parseFloat(ls.marginTop) || 0) < -0.5 || /^inline/.test(ls.display) && ls.display !== 'inline-block' && ls.display !== 'inline-flex') return;
      var a = inkOf(el), b = inkOf(line);
      if (!a || !b || b.left >= a.right - 1 || b.right <= a.left + 1 || b.bottom <= a.bottom) return;   // beside it, not under it
      // at least 8 px, and more under a big name (a third of a letter of it is still a small gap to the eye)
      var gap = b.top - a.bottom, want = Math.max(AIR_NAME, Math.round(a.fs * 0.3));
      if (gap < want - 0.5) { keep(line); line.style.marginTop = ((parseFloat(ls.marginTop) || 0) + want - gap).toFixed(1) + 'px'; b = inkOf(line); }
      // what follows the line: the next box after the one the name and the line sit in (the menu under the header)
      for (var box = line, d = 0; box && box !== document.body && d < 5; box = box.parentElement, d++) {
        var nx = box.nextElementSibling;
        while (nx && !vis(nx)) nx = nx.nextElementSibling;
        if (!nx) continue;
        var nr = nx.getBoundingClientRect();
        if (nr.top < b.top) break;                 // beside it, not under it
        var room = nr.top - b.bottom;
        if (room < AIR_NEXT - 0.5) { var hold = box === line ? line : box; keep(hold); hold.style.paddingBottom = ((parseFloat(window.getComputedStyle(hold).paddingBottom) || 0) + AIR_NEXT - room).toFixed(1) + 'px'; }
        break;
      }
    });
  }
  /* A button drawn with a frame or a colour (hers or the model's): its words never touch its outline. At least
   * 10 px (or about one letter) on each side, more on a pill, and some room above and below; the letters spaced out
   * by the model add their space after the last letter, so the left side gets it too. Her size of text changes the
   * words, the room stays. */
  var BTN_ALL = '.btn,.pill,.button,[class*="btn--"],[data-jeere-add],[data-jeere-checkout],[data-jeere-book],button,a[data-jeere-pad]';
  function padButtons() {
    $$(BTN_ALL).forEach(function (el) {
      if (skip(el) || el.querySelector('img, svg, video, picture') || !(el.textContent || '').trim()) return;
      var cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      var framed = (parseFloat(cs.borderLeftWidth) || 0) > 0 && cs.borderLeftStyle !== 'none';
      var filled = !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor) || (cs.backgroundImage && cs.backgroundImage !== 'none');
      if (!framed && !filled) return;
      var r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var fs = parseFloat(cs.fontSize) || 12, ls = Math.max(0, parseFloat(cs.letterSpacing) || 0);
      var rad = parseFloat(cs.borderTopLeftRadius) || 0, pill = rad >= r.height / 2 - 1;
      var side = Math.round(Math.max(10, fs * (pill ? 1.2 : 1)));
      var pl = parseFloat(cs.paddingLeft) || 0, pr = parseFloat(cs.paddingRight) || 0;
      if (pl < side + ls - 0.5) el.style.paddingLeft = (side + ls) + 'px';
      if (pr < side - 0.5) el.style.paddingRight = side + 'px';
      // room above and below the words: a button with no height of its own grows, one with a fixed height keeps it
      var lh = parseFloat(cs.lineHeight) || fs * 1.2, up = Math.round(Math.max(6, fs * 0.6));
      var pt = parseFloat(cs.paddingTop) || 0, pb = parseFloat(cs.paddingBottom) || 0;
      if (r.height - lh < 2 * up - 0.5) {
        if (pt < up) el.style.paddingTop = up + 'px';
        if (pb < up) el.style.paddingBottom = up + 'px';
        if (cs.height !== 'auto' && parseFloat(cs.height) < lh + 2 * up) el.style.height = 'auto';
      }
      if (cs.whiteSpace === 'nowrap' && el.scrollWidth > el.clientWidth + 1) el.style.whiteSpace = 'normal';
    });
  }
  /* A row that scrolls sideways (the menu of a model on a phone): its last word can be scrolled clear of the edge
   * and of what sits after it, and the row fades out where it is cut instead of a word cut in two. */
  function scrollRows() {
    $$('header *, nav, nav *').forEach(function (el) {
      var cs = window.getComputedStyle(el);
      if (!/auto|scroll/.test(cs.overflowX) || el.scrollWidth <= el.clientWidth + 1) {
        if (el.hasAttribute('data-jeere-row-pad')) { el.style.paddingRight = el.getAttribute('data-jeere-row-pad'); el.style.webkitMaskImage = el.style.maskImage = ''; el.removeAttribute('data-jeere-row-pad'); }
        return;
      }
      if (!el.hasAttribute('data-jeere-row-pad')) el.setAttribute('data-jeere-row-pad', el.style.paddingRight || '');
      if ((parseFloat(cs.paddingRight) || 0) < EDGE) el.style.paddingRight = EDGE + 'px';
      el.style.webkitMaskImage = el.style.maskImage = 'linear-gradient(90deg, #000 calc(100% - 28px), transparent)';
    });
  }
  /* Her background (store.site.b.bg) under a text the model drew in a colour made for its own background: a text
   * that cannot be read on hers (« Par » of « Par catégorie », dark on her dark red) takes white or near black,
   * whichever reads. A colour she gave that text herself is never changed. */
  function rgbOf(v) { var m = /rgba?\(([^)]+)\)/.exec(v || ''); if (!m) return null; var p = m[1].split(',').map(parseFloat); return p.length > 3 && p[3] < 0.5 ? null : p.slice(0, 3); }
  function lum(c) { var f = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); }
  function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  var brandBg = null;
  var READ_SEL = TEXT_SEL + ',h6,summary,dl,td,th,legend,time,i,u,s,del,ins,mark,div';
  var READ_SKIP = '[data-jeere-added], [data-jeere-note], .concept, .concept-bar, script, style, noscript, svg, [hidden]';
  function readable() {
    // read and changed with no transition (a model's button fades its colour: read halfway, it would be neither the
    // model's nor the one given, and a text once made readable would go back to unreadable)
    var still = document.createElement('style');
    still.textContent = '*,*::before,*::after{transition:none!important}';
    document.head.appendChild(still);
    try { readOn(); } finally { still.parentNode.removeChild(still); }
  }
  function readOn() {
    $$('[data-jeere-cf]').forEach(function (el) { el.style.color = el.getAttribute('data-jeere-cf'); el.removeAttribute('data-jeere-cf'); });
    if (!brandBg && !palOn) return;
    // every word of the page: the model's texts and also what Jehre writes in them (a product's name and price, the
    // booking list, the cart's count…); not her own added sections nor the demo band
    $$(READ_SEL).forEach(function (el) {
      if (!ownNodes(el).length || (el.closest && el.closest(READ_SKIP))) return;
      if (el.hasAttribute('data-jeere-x') && el.style.color) return;          // her own colour
      var cs = window.getComputedStyle(el), fg = rgbOf(cs.color);
      if (!fg || cs.display === 'none') return;
      var n = el, bg = null;
      while (n && n !== document.documentElement) {
        var ns = window.getComputedStyle(n);
        if (ns.backgroundImage && ns.backgroundImage !== 'none') return;     // on a picture: as the model drew it
        bg = rgbOf(ns.backgroundColor);
        if (bg) break;
        n = n.parentElement;
      }
      if (!bg) bg = rgbOf(window.getComputedStyle(document.body).backgroundColor);
      // as the rule for reading asks: 3:1 for big words (24 px, or 18,7 px in bold), 4,5:1 for the others
      var fs = parseFloat(cs.fontSize) || 16, big = fs >= 24 || (fs >= 18.6 && (parseInt(cs.fontWeight, 10) || 400) >= 700);
      // words the model fades (opacity) are read as they are seen: mixed with what is under them
      var op = 1;
      for (var o = el; o && o !== document.documentElement; o = o.parentElement) op *= parseFloat(window.getComputedStyle(o).opacity) || 1;
      var seen = function (c) { return [0, 1, 2].map(function (i) { return c[i] * op + bg[i] * (1 - op); }); };
      // on her background: as the rule for reading asks; elsewhere, with her colours for the model's: words that
      // can no longer be read at all (dark on what she made dark)
      var mine = brandBg && bg && bg.join() === brandBg.join();
      if (!bg || (!mine && !palOn) || contrast(seen(fg), bg) >= (mine ? (big ? 3 : 4.5) : 2)) return;
      el.setAttribute('data-jeere-cf', el.style.color || '');
      el.style.color = contrast([255, 255, 255], bg) >= contrast([17, 17, 17], bg) ? '#FFFFFF' : '#111111';
    });
  }
  /* Her outlined buttons are drawn in one colour chosen against HER background; a button that sits on a box the model
   * colours itself (a white banner, a dark footer, the cart's panel) may then vanish (white words and outline on a
   * white banner). Such a button takes white or near black, whichever reads on what is really under it. */
  var brandLine = null;
  function lineButtons() {
    $$('[data-jeere-bl]').forEach(function (el) { el.style.removeProperty('color'); el.style.removeProperty('border-color'); el.removeAttribute('data-jeere-bl'); });
    if (!brandLine) return;
    $$('.btn,.pill,.button,[class*="btn--"],[data-jeere-add],[data-jeere-checkout],[data-jeere-book],button[type="submit"]').forEach(function (el) {
      if (el.hasAttribute('data-jeere-btnx') || el.querySelector('img') || (el.closest && el.closest(READ_SKIP))) return;
      var bg = null;
      for (var n = el.parentElement; n && n !== document.documentElement; n = n.parentElement) {
        var ns = window.getComputedStyle(n);
        if (ns.backgroundImage && ns.backgroundImage !== 'none') return;     // on a picture: as drawn
        bg = rgbOf(ns.backgroundColor);
        if (bg) break;
      }
      if (!bg) bg = rgbOf(window.getComputedStyle(document.body).backgroundColor) || [255, 255, 255];
      if (contrast(brandLine, bg) >= 3) return;
      var c = contrast([255, 255, 255], bg) >= contrast([17, 17, 17], bg) ? '#FFFFFF' : '#111111';
      el.setAttribute('data-jeere-bl', '');
      el.style.setProperty('color', c, 'important'); el.style.setProperty('border-color', c, 'important');
    });
  }
  function fitAll() {
    try { readable(); } catch (e) { /* the model's colours */ }
    try { lineButtons(); } catch (e) { /* the model's buttons */ }
    try { padButtons(); } catch (e) { /* the model's buttons */ }
    try { scrollRows(); } catch (e) { /* the model's rows */ }
    try { fitWords(); fitRow(); } catch (e) { /* as it is */ }
    try { airBrand(); } catch (e) { /* as the model draws it */ }
  }
  // her texts are measured in the site's own fonts, once they are there
  try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { setTimeout(fitAll, 0); }); } catch (e) { /* measured at once */ }
  window.addEventListener('load', function () { setTimeout(fitAll, 0); });
  var fitTimer = 0;
  window.addEventListener('resize', function () { clearTimeout(fitTimer); fitTimer = setTimeout(fitAll, 150); });
  function applySite(fiche) {
    try { setTimeout(function () { wrapStacked(); fitAll(); }, 0); } catch (e) { /* the model's own line */ }
    prodCat = {};
    (Array.isArray(fiche.products) ? fiche.products : []).forEach(function (p) { if (isObj(p) && typeof p.id === 'string' && typeof p.category === 'string' && p.category.trim()) prodCat[p.id] = p.category.trim(); });
    var site = isObj(fiche.store) && isObj(fiche.store.site) ? fiche.store.site : {};
    var cp = function (o) { return isObj(o) ? Object.assign({}, o) : {}; };
    var t = cp(site.t), im = cp(site.i), cc = cp(site.c), ll = cp(site.l);
    try { applyBrand(site.b); } catch (e) { /* the model's own look stays */ }
    try { applyPalette(site.b); } catch (e) { /* the model's own colours stay */ }
    var xx = cp(site.x), ff = cp(site.f), kk = cp(site.k);
    var gfont = isObj(site.g) && typeof site.g.font === 'string' && FONTS.hasOwnProperty(site.g.font) ? site.g.font : '';
    try { drawAdded(isObj(site.a) ? site.a[pagePath()] : null, fiche); } catch (e) { /* the page keeps the model's sections */ }
    try { drawLists(isObj(site.r) ? site.r : {}); } catch (e) { /* the lists keep the model's items */ }
    var vv = cp(site.v);
    // the menu and the foot of the page: what she wrote there on this page before they were one thing (old key), read
    // as hers while nothing is written for the whole site
    var adopt = function (x) {
      if (!x.old) return;
      [t, im, cc, xx, ff, kk, vv].forEach(function (m) { if (m[x.key] === undefined && m[x.old] !== undefined) m[x.key] = m[x.old]; });
      if (x.kind === 'i') { var nl = x.key.replace('|i|', '|l|'), ol = x.old.replace('|i|', '|l|'); if (ll[nl] === undefined && ll[ol] !== undefined) ll[nl] = ll[ol]; }
    };
    try { applyCats(fiche); } catch (e) { /* the model's filters stay */ }
    try { applyLogo(fiche); } catch (e) { /* the model's name stays */ }
    // the sections she hides (in the editor they stay, greyed, so she can bring them back)
    var hh = isObj(site.h) ? site.h : {}, base0 = pagePath();
    try { orderSections(isObj(site.o) && Array.isArray(site.o[base0]) ? site.o[base0] : null); } catch (e) { /* the model's own order stays */ }
    try { styleSections(isObj(site.s) ? site.s : {}, base0); } catch (e) { /* the model's own look stays */ }
    try { keyed(); applyBands(isObj(site.m) ? site.m : {}, base0); } catch (e) { /* the model's own band stays */ }
    var secs0 = sections(), sk0 = secKeys(secs0, base0);
    secs0.forEach(function (el, n) {
      var off = secHidden(hh[sk0[n]], el);
      el.style.opacity = ''; el.style.display = off ? 'none' : '';
    });
    var newsOff = newsHidden(hh[NEWS_KEY]);
    newsBlocks().forEach(function (el) { el.style.display = newsOff ? 'none' : ''; });
    keyed().forEach(function (x) {
      if (x.kind === 'p' || x.kind === 's' || x.kind === 'm' || x.kind === 'r') return;
      try { adopt(x); } catch (e) { /* only what she wrote for the whole site */ }
      if (x.kind === 'v') { try { applyVideo(x, vv[x.key]); } catch (e) { /* the model's video stays */ } return; }
      if (x.kind === 'c') {
        if (!original[x.key]) original[x.key] = x.el.innerHTML;
        if (typeof cc[x.key] === 'string') { x.el.textContent = cc[x.key]; x.el.setAttribute('data-jeere-hers', ''); } else { x.el.removeAttribute('data-jeere-hers'); if (preview) x.el.innerHTML = original[x.key]; }
        try { lookText(x.el, withFont(xx[x.key], gfont)); } catch (e) { /* the model's own look stays */ }
        return;
      }
      if (x.own) { setOwn(x.el, typeof t[x.key] === 'string' ? t[x.key] : null); try { lookText(x.el, withFont(xx[x.key], gfont)); linkTo(x.el, kk[x.key]); } catch (e) { /* the model's own look stays */ } return; }
      if (!original[x.key]) original[x.key] = x.kind === 't' ? x.el.innerHTML : { src: x.el.getAttribute('src'), srcset: x.el.getAttribute('srcset') };
      if (x.kind === 't') {
        if (typeof t[x.key] === 'string') { x.el.textContent = t[x.key]; x.el.setAttribute('data-jeere-hers', ''); }
        else { x.el.removeAttribute('data-jeere-hers'); if (preview) x.el.innerHTML = original[x.key]; }
        try { lookText(x.el, withFont(xx[x.key], gfont)); linkTo(x.el, kk[x.key]); } catch (e) { /* the model's own look stays */ }
      } else {
        var lk = photoLink(x.el), to = typeof ll[x.key.replace('|i|', '|l|')] === 'string' ? ll[x.key.replace('|i|', '|l|')] : '';
        if (lk) {
          if (!lk.hasAttribute('data-jeere-href')) lk.setAttribute('data-jeere-href', lk.getAttribute('href'));
          var was = lk.getAttribute('data-jeere-href'), href = was;
          if (to.indexOf('c:') === 0) href = was.replace(/#.*$/, '') + '#' + catSlug(to.slice(2));
          else if (to.indexOf('p:') === 0) href = productHref(to.slice(2));
          lk.setAttribute('href', href);
        }
        var v = typeof im[x.key] === 'string' ? im[x.key] : '';
        var inCard = x.el.hasAttribute('data-jeere-photo') && x.el.closest && x.el.closest('[data-jeere-product]');
        if (v) { x.el.removeAttribute('srcset'); x.el.src = v; x.el.removeAttribute('data-jeere-plain'); }
        else if (!inCard && plainOn() && !ownSite(fiche) && plainable(x.el)) setPlain(x.el);
        // a product's photo comes from her product (render): the model's own picture is not put back over it
        else if (preview && original[x.key].src && !(x.el.hasAttribute('data-jeere-photo') && x.el.closest && x.el.closest('[data-jeere-product]'))) { x.el.src = original[x.key].src; if (original[x.key].srcset) x.el.setAttribute('srcset', original[x.key].srcset); }
        try { frameImg(x.el, ff[x.key]); } catch (e) { /* the model's own framing stays */ }
        try { roundIfOpaque(x.el, !!v || /\/storage\/v1\/object\/public\//.test(x.el.currentSrc || x.el.src || '')); } catch (e) { /* the model's own shape stays */ }
      }
    });
  }
  function payNote() {
    var first = document.querySelector('label.paiement, [data-pay]');
    if (!editing || !first || document.querySelector('[data-jeere-note]')) return;
    var box = mk('div', 'display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 12px;padding:12px 14px;border-radius:12px;background:#FFFFFF;box-shadow:0 0 0 1px rgba(17,17,17,.12);color:#555;font:400 13px/1.4 Poppins,system-ui,sans-serif;text-align:left;letter-spacing:0;text-transform:none');
    box.setAttribute('data-jeere-note', '');
    box.appendChild(mk('span', '', 'Ces modes de paiement viennent de vos réglages : ils se changent dans Paiements, pas ici.'));
    var go = mk('button', 'flex:none;height:32px;padding:0 12px;border:0;border-radius:8px;background:#111;color:#fff;font:500 12px/1 Poppins,system-ui,sans-serif;cursor:pointer', 'Paiements');
    go.type = 'button';
    go.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); try { window.parent.postMessage({ jeereGo: 'paiements' }, parentOrigin || '*'); } catch (err) { /* not in the editor */ } }, true);
    box.appendChild(go);
    first.parentNode.insertBefore(box, first);
  }
  function markAll() { keyed().forEach(function (x) { if (x.kind !== 'r') x.el.setAttribute('data-jeere-pickable', x.kind); if (x.own) x.el.setAttribute('data-jeere-ownpick', ''); }); }
  function pickOn() {
    drawSel();
    if (editing) return;
    editing = true;
    var st = document.createElement('style');
    st.textContent = '[data-jeere-pickable]{cursor:pointer!important}.jeere-hl{outline:1.5px solid #3657FF!important;outline-offset:-1.5px!important}';
    document.head.appendChild(st);
    var mark = markAll;
    mark();
    // what is under the pointer, even under a decorative layer (a gradient, a title over a photo)
    var under = function (e) {
      var el = e.target && e.target.closest ? e.target.closest('[data-jeere-pickable]') : null;
      var card = el && el.tagName === 'IMG' && el.closest ? el.closest('[data-jeere-product]') : null;
      if (card && card.hasAttribute('data-jeere-pickable')) return card;
      if (!el && e.target && e.target.closest) { card = e.target.closest('[data-jeere-product]'); if (card && card.hasAttribute('data-jeere-pickable')) return card; }
      if (el) return el;
      var all = document.elementsFromPoint ? document.elementsFromPoint(e.clientX, e.clientY) : [];
      for (var i = 0; i < all.length; i++) { var c = all[i].closest ? all[i].closest('[data-jeere-pickable]') : null; if (c) return c; }
      return null;
    };
    var hl = null, hov = null;
    document.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;          // a finger does not hover: only what is chosen is framed
      var el = under(e);
      if (el === hl) return;
      if (hl) hl.classList.remove('jeere-hl');
      hl = el;
      var box = hl && hl.hasAttribute('data-jeere-ownpick') ? ownRect(hl) : null;
      if (!hov) { hov = document.createElement('div'); hov.setAttribute('data-jeere-hov', ''); hov.setAttribute('style', 'position:absolute;z-index:2147479999;box-sizing:border-box;border:1.5px solid #3657FF;pointer-events:none;display:none'); document.body.appendChild(hov); }
      hov.style.display = box ? 'block' : 'none';
      if (box) { hov.style.left = Math.round(box.left + window.pageXOffset) + 'px'; hov.style.top = Math.round(box.top + window.pageYOffset) + 'px'; hov.style.width = Math.round(box.width) + 'px'; hov.style.height = Math.round(box.height) + 'px'; }
      else if (hl) hl.classList.add('jeere-hl');
    }, true);
    var hovOff = function () { if (hov) hov.style.display = 'none'; };
    document.addEventListener('scroll', hovOff, true);
    document.addEventListener('click', function (e) {
      hovOff();
      var mine = e.target && e.target.closest ? e.target.closest('[data-jeere-added]') : null;
      if (mine) {
        e.preventDefault(); e.stopPropagation(); select(mine);
        try { window.parent.postMessage({ jeereAdded: mine.getAttribute('data-jeere-added') }, parentOrigin || '*'); } catch (err) { /* not in the editor */ }
        return;
      }
      var el = under(e);
      if (!el) {
        var a = e.target && e.target.closest ? e.target.closest('a') : null; if (a) e.preventDefault();
        select(null);
        try { window.parent.postMessage({ jeereNone: true }, parentOrigin || '*'); } catch (err) { /* not in the editor */ }
        return;
      }
      e.preventDefault(); e.stopPropagation();
      var x = keyed().filter(function (k) { return k.el === el; })[0];
      if (!x) return;
      select(x.el);
      var big = x.el.getBoundingClientRect();
      try {
        window.parent.postMessage({ jeerePick: { key: x.key, kind: x.kind, ref: x.ref || '', sec: secOf(x.el, sections()), value: x.kind === 'i' ? (x.el.currentSrc || x.el.src) : x.kind === 'v' ? (x.el.getAttribute('data-jeere-v') || x.el.currentSrc || x.el.src) : x.own ? ownWords(x.el) : plain(x.el.textContent || '').trim(),
          tag: x.el.tagName.toLowerCase(), long: x.kind === 't' && ((x.el.textContent || '').length > 70 || big.height > 60) } }, parentOrigin || '*');
      } catch (err) { /* not in the editor */ }
    }, true);
  }

  var resolveReady;
  var ready = new Promise(function (res) { resolveReady = res; });

  function list() {
    if (S.products) return Object.keys(S.products).map(function (id) { return product(id); });
    return $$('[data-jeere-product]').map(function (c) { return fromPage(c.getAttribute('data-jeere-product')); }).filter(Boolean);
  }

  // her site waits, hidden, until her texts and photos are in it (never the model's for a moment); at most 1,5 s
  function reveal() { try { document.documentElement.classList.remove('jeere-wait'); } catch (e) { /* shown anyway */ } }
  /* The e-mail is required to order (the confirmation goes there; `orders` refuses an order without it). The checkouts of
   * the models say « facultatif », and each shop keeps the copy of the model she bought: it is asked from here, for all. */
  var MAIL_ASK = 'Écrivez votre e-mail.';
  function mailRequired() {
    var form = document.querySelector('[data-checkout-form]'), f = form && form.elements ? form.elements.email : null;
    if (!f || !f.addEventListener) return;
    f.required = true;
    var css = document.createElement('style');
    css.textContent = '[data-checkout-form] label[for="' + (f.id || 'c-email') + '"] .opt{display:none!important}';
    document.head.appendChild(css);
    $$('.champ__aide', form).forEach(function (p) {
      if (/^Avec un e-mail, vous recevez le récapitulatif/.test((p.textContent || '').trim())) p.textContent = 'La confirmation part à cet e-mail.';
    });
    var msg = form.querySelector('[data-err="email"]'), own = '';
    var val = function (n) { var el = form.elements[n]; return el && typeof el.value === 'string' ? el.value.trim() : null; };
    var bad = function () { return !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(val('email') || ''); };
    var mark = function () {
      f.setAttribute('aria-invalid', 'true');
      if (!msg) return;
      if (msg.textContent !== MAIL_ASK) own = msg.textContent;
      msg.textContent = val('email') ? own : MAIL_ASK;
      msg.classList.add('is-on');
    };
    f.addEventListener('input', function () { if (msg && own) msg.textContent = own; });
    // on the document, while the event goes down: always before the model's own check
    document.addEventListener('submit', function (e) {
      if (e.target !== form || !cartDetail().count || !bad()) return;
      var zone = form.querySelector('[data-communes]');
      var more = val('name') === '' || (val('phone') !== null && val('phone').replace(/\D/g, '').length < 8) || val('address') === '' || (zone && !zone.value);
      if (more) { setTimeout(mark, 0); return; } // the model stops the order itself and shows the other fields
      e.preventDefault();
      e.stopImmediatePropagation();
      mark();
      f.focus();
    }, true);
  }

  function init() {
    try { markProductPage(); } catch (e) { /* the page as the model wrote it */ }
    try { mailRequired(); } catch (e) { /* the server asks for it anyway */ }
    // Shown inside Jehre (the model viewer, the editor): the demo band « Boutique de démonstration » is not shown.
    // The page keeps it for whoever reads its source and its legal page; a direct visit is sent to Jehre anyway.
    if (window.top !== window.self) {
      try { var hide = document.createElement('style'); hide.textContent = '.concept,.concept-bar,.avis__note-exemple{display:none!important}' +
        // no scroll bar inside Jehre's frames (the page still scrolls with the wheel or the finger)
        'html,body,*{scrollbar-width:none!important}html::-webkit-scrollbar,body::-webkit-scrollbar,*::-webkit-scrollbar{display:none!important;width:0!important;height:0!important}'; document.head.appendChild(hide); } catch (e) { /* the band stays */ }
      try { var tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), tn; while ((tn = tw.nextNode())) if (/[Bb]outique de démonstration par/.test(tn.nodeValue)) tn.nodeValue = tn.nodeValue.replace(/[Bb]outique de démonstration par/g, 'Modèle par'); } catch (e) { /* the words stay */ }
    }
    // SOYEUSE on a phone: the big photo of the banner first, her words and the button under it
    try {
      if (document.querySelector('.hero > .hero__img') && !document.getElementById('jeere-hero-css')) {
        var hc = document.createElement('style'); hc.id = 'jeere-hero-css';
        hc.textContent = '@media (max-width:900px){.hero>.hero__img{order:-1}.hero{padding-bottom:44px}}';
        document.head.appendChild(hc);
      }
    } catch (e) { /* the model's order */ }
    // Her address opened by the editor or « Aperçu » (?apercu=<token>&edition=1): a link to another page of her site
    // keeps these words, so the next page is still the editor's (her draft on it), even when her store is not online yet
    try {
      var ed = new URLSearchParams(location.search);
      if (window.top !== window.self && ed.get('edition') === '1' && ed.get('apercu')) {
        var keep = ['apercu', 'edition', 'modele'];
        document.addEventListener('click', function (ev) {
          var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
          if (!a || a.target === '_blank') return;
          var to; try { to = new URL(a.getAttribute('href'), location.href); } catch (er) { return; }
          if (to.origin !== location.origin || to.searchParams.get('apercu')) return;
          keep.forEach(function (k) { if (ed.get(k)) to.searchParams.set(k, ed.get(k)); });
          a.setAttribute('href', to.pathname + to.search + to.hash);
        }, true);
      }
    } catch (e) { /* a link leaves the preview: her published site */ }
    loadCart();
    document.addEventListener('click', onClick);
    // Another tab of the same site changed the cart
    window.addEventListener('storage', function (e) { if (e.key === KEY) { loadCart(); prune(); render(); emit('jeere:cart', cartDetail()); } });
    render();
    // Inside the Jehre editor (« éditeur simple »): the site is its preview. The editor sends the fiche being
    // edited, not yet published; it replaces the published one on this page only, for her alone.
    if (window.parent !== window) {
      window.addEventListener('message', function (e) {
        // Jehre's editor answers at jehre.com, www.jehre.com and admin.jehre.com (Atlas, when the team edits a seller's site)
        if (!/^https:\/\/((www\.|admin\.)?jehre\.com|jeere\.kreeative\.xyz|jehre-app\.vercel\.app)$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(e.origin)) return;
        // the panel asks to show one: scrolled into view, outlined a moment
        if (isObj(e.data) && typeof e.data.jeereSection === 'number') {
          var se = e.data.jeereSection === NEWS_N ? newsBlocks()[0] : sections()[e.data.jeereSection];
          if (se) { try { se.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (er) { se.scrollIntoView(); } se.classList.add('jeere-hl'); setTimeout(function () { se.classList.remove('jeere-hl'); }, 1400); }
          return;
        }
        if (isObj(e.data) && typeof e.data.jeereSelect === 'string') {
          var want = e.data.jeereSelect, hit = null;
          if (want) {
            var one = keyed().filter(function (k) { return k.key === want; })[0];
            if (one) hit = one.el;
            else if (want.indexOf('a:') === 0) hit = document.querySelector(attrSel('data-jeere-added', want.slice(2)));
            else if (want === NEWS_KEY) hit = newsBlocks()[0] || null;
            else { var all1 = sections(), sk1 = secKeys(all1, pagePath()); all1.forEach(function (el, n) { if (sk1[n] === want) hit = el; }); }
          }
          if (hit && hit !== selEl && e.data.show) { try { hit.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (er) { hit.scrollIntoView(); } }
          select(hit);
          return;
        }
        // the model's sheet (jehre.json), read here on the model's own address (no permission needed from its host)
        if (isObj(e.data) && typeof e.data.jeereManifest === 'number') {
          var src = e.source, org = e.origin, n1 = e.data.jeereManifest, mu = null;
          try { mu = new URL(String(e.data.url || ''), location.href); } catch (er) { mu = null; }
          var answer = function (o) { try { src.postMessage(Object.assign({ jeereManifest: n1 }, o), org); } catch (er) { /* the test page went away */ } };
          if (!mu || mu.origin !== location.origin || !/\/jehre\.json$/.test(mu.pathname)) { answer({ error: 'adresse' }); return; }
          fetch(mu.href, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.text(); })
            .then(function (t) { var j = null; try { j = JSON.parse(t); } catch (er) { answer({ error: 'json' }); return; } answer({ manifest: j }); })
            .catch(function (er) { answer({ error: 'absent', detail: String(er && er.message || er) }); });
          return;
        }
        if (isObj(e.data) && typeof e.data.jeereAudit === 'number') {
          var rep1 = null; try { rep1 = e.data.cart ? auditCart() : audit(); } catch (er) { rep1 = { error: String(er && er.message || er) }; }
          try { e.source.postMessage({ jeereAudit: e.data.jeereAudit, report: rep1 }, e.origin); } catch (er) { /* the test page went away */ }
          return;
        }
        if (isObj(e.data) && typeof e.data.jeereFocus === 'string') {
          var f = keyed().filter(function (k) { return k.key === e.data.jeereFocus; })[0];
          if (f) { try { f.el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (er) { f.el.scrollIntoView(); } f.el.classList.add('jeere-hl'); setTimeout(function () { f.el.classList.remove('jeere-hl'); }, 1600); }
          return;
        }
        if (!isObj(e.data) || e.data.jeerePreview !== slug || !isObj(e.data.fiche)) return;
        preview = true;
        if (typeof e.data.store === 'string' && /^[a-z0-9-]{2,40}$/.test(e.data.store)) viewing = e.data.store;
        parentOrigin = e.origin;
        // the editor (edit), or « Aperçu »: her draft exactly as her clients will see it (empty cases hidden, no frames)
        inEditor = e.data.edit !== false;
        try { S.products = readFiche(e.data.fiche); S.status = 'ready'; remapSlots(e.data.fiche); drawSocial(e.data.fiche); if (prune()) saveCart(); bind(); render(); } catch (err) { /* the page keeps what it had */ }
        try { brand(e.data.fiche); applySite(e.data.fiche); if (e.data.edit) pickOn(); sendMap(); drawSel(); } catch (err) { /* the page keeps what it had */ }
        emit('jeere:update', { status: S.status, products: list() });
      });
      try { window.parent.postMessage({ jeereConnect: 'ready', store: slug }, '*'); } catch (e) { /* not framed by the editor */ }
    }
    fetchStore().then(function (r) {
      if (preview) r = { ok: false, code: S.status }; // the editor's fiche stays
      // « En direct » in her dashboard: one signal per page opened, never from the editor's preview (/api/visit)
      if (r.ok && window.parent === window) {
        try {
          var vu = STORE_ORIGIN + '/api/visit', vd = JSON.stringify({ slug: slug, path: location.pathname });
          var ping = function () { if (!(navigator.sendBeacon && navigator.sendBeacon(vu, vd))) fetch(vu, { method: 'POST', body: vd, keepalive: true, mode: 'no-cors' }).catch(function () {}); };
          ping();
          setInterval(function () { if (!document.hidden) { try { ping(); } catch (e) { /* next minute */ } } }, 60000);
        } catch (e) { /* a visit that is not counted never breaks the site */ }
      }
      if (r.ok) {
        try { S.products = readFiche(r.fiche); S.status = 'ready'; remapSlots(r.fiche); } catch (e) { S.products = null; S.status = 'offline'; }
        try { drawSocial(r.fiche); } catch (e) { /* the page keeps its own */ }
        try { shopExtras(r.fiche); } catch (e) { /* the page keeps its own */ }
        try { brand(r.fiche); } catch (e) { /* the model's name stays */ }
        try { applySite(r.fiche); } catch (e) { /* the page keeps its own */ }
      } else S.status = r.code;
      try {
        if (prune()) saveCart();
        bind();
        render();
      } catch (e) { /* the page keeps what it had */ }
      var info = { status: S.status, products: list() };
      emit('jeere:ready', info);
      emit('jeere:cart', cartDetail());
      resolveReady(info);
      reveal();
    });
  }

  api = window.JeereConnect = {
    version: '1',
    store: slug,
    ready: ready,
    formatPrice: null,
    price: function (n) { return fmt(n); },
    status: function () { return S.status; },
    products: list,
    product: function (id) { var p = product(String(id || '')); return p ? { id: p.id, name: p.name, price: p.price, description: p.description, image: p.image, available: sellable(p.id) } : null; },
    cart: cartDetail,
    add: add,
    set: set,
    clear: function () { S.cart = {}; changed(); },
    checkoutUrl: checkoutUrl,
    refresh: function () { try { bind(); render(); } catch (e) { /* never break the site */ } }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
