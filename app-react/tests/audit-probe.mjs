// What the models' audit measures on a page, in the page itself (models-audit.test.mjs). Every check is a number
// read on the screen, never a look: the words' own box (not their element's), the colours as drawn, the screen's edge.
// probe() returns the problems found, each with a signature (the kind and the element's place by its classes) so a
// page of her store can be compared with the model's own page: what the model draws itself is told apart from what
// her store (her name, her colours, her products) brings.
export function probe(o) {
  const vw = document.documentElement.clientWidth || innerWidth;
  const out = [];
  const add = (kind, el, text, detail) => out.push({ kind, sig: kind + ' ' + sigOf(el), text: String(text || '').replace(/\s+/g, ' ').trim().slice(0, 80), detail });
  function sigOf(el) {
    if (!el || !el.tagName) return '';
    const parts = [];
    for (let n = el, d = 0; n && n !== document.body && d < 6; n = n.parentElement, d++) {
      const cls = typeof n.className === 'string' ? n.className.trim().split(/\s+/).filter((c) => c && !/^jeere|^is-|active|open/.test(c)).slice(0, 2).join('.') : '';
      parts.unshift(n.tagName.toLowerCase() + (cls ? '.' + cls : ''));
    }
    return parts.join('>');
  }
  const cs = (el) => getComputedStyle(el);
  const visible = (el) => {
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const c = cs(n);
      if (c.display === 'none' || c.visibility === 'hidden' || parseFloat(c.opacity) < 0.05) return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0.5 && r.height > 0.5;
  };
  const ownText = (el) => [...el.childNodes].filter((n) => n.nodeType === 3 && n.nodeValue.trim()).map((n) => n.nodeValue).join(' ').trim();
  const words = (el) => { const rg = document.createRange(); rg.selectNodeContents(el); return rg.getBoundingClientRect(); };
  const rgb = (v) => { const m = /rgba?\(([^)]+)\)/.exec(v || ''); if (!m) return null; const p = m[1].split(',').map(parseFloat); return { c: p.slice(0, 3), a: p.length > 3 ? p[3] : 1 }; };
  const L = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const mix = (top, a, under) => top.map((v, i) => v * a + under[i] * (1 - a));
  // the colour under an element: the first background drawn by it or a box around it; null on a picture or a
  // gradient (not measured: it depends on the photo), or when a picture lies under the words (a banner's text)
  function under(el) {
    const layers = [];
    for (let n = el; n; n = n.parentElement) {
      const c = cs(n);
      if (c.backgroundImage && c.backgroundImage !== 'none') return null;
      if (n !== el && n !== document.documentElement && n !== document.body && [...n.children].some((k) => /^(IMG|VIDEO|PICTURE|CANVAS)$/.test(k.tagName) && /absolute|fixed/.test(cs(k).position) && visible(k))) return null;
      const b = rgb(c.backgroundColor);
      if (b && b.a > 0.02) { layers.push(b); if (b.a >= 0.98) break; }
    }
    let base = [255, 255, 255];
    for (let i = layers.length - 1; i >= 0; i--) base = mix(layers[i].c, layers[i].a, base);
    return base;
  }
  function opacityOf(el) { let a = 1; for (let n = el; n && n !== document.documentElement; n = n.parentElement) a *= parseFloat(cs(n).opacity) || 1; return a; }
  const MOVING = '[class*="marquee"],[class*="ruban"],[class*="ticker"],[class*="track"],[data-jeere-track]';
  const scrolled = (el) => { for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) { const c = cs(n); if (/auto|scroll/.test(c.overflowX) && n.scrollWidth > n.clientWidth + 1) return true; } return false; };
  const clippedBy = (el) => { for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) { const c = cs(n); if (/hidden|clip/.test(c.overflowX)) return n; } return null; };

  /* 1. the model's name, its city and country, its sample words */
  const text = document.body.innerText;
  if (o.modelName) {
    const n = o.modelName, t = n.charAt(0) + n.slice(1).toLowerCase();
    const inName = (o.name || '').toUpperCase().includes(n);
    if (!inName) {
      for (const w of [n, t]) {
        const re = new RegExp('(^|[^\\p{L}])' + w + '(?![\\p{L}])', 'u');
        const leaf = [...document.body.querySelectorAll('*')].find((el) => visible(el) && re.test(ownText(el)));
        if (leaf) add('nom-modele', leaf, ownText(leaf));
      }
      if (/[-]/.test(text)) add('nom-modele', document.body, 'lettres ornées du modèle');
      const logo = [...document.querySelectorAll('.logo, .brand, .logo__mark')].find((el) => visible(el) && el.textContent.trim().toLowerCase() === n.toLowerCase());
      if (logo) add('nom-modele', logo, logo.textContent);
      if (new RegExp('(^|[^\\p{L}])' + n + '(?![\\p{L}])', 'u').test(document.title)) add('nom-modele', document.head, 'titre de l’onglet : ' + document.title);
    }
  }
  if (o.city && o.city !== 'Abidjan') {
    const re = /Abidjan|ABIDJAN|C[ôo]te d.Ivoire|CÔTE D.IVOIRE/;
    for (const el of document.body.querySelectorAll('*')) { const t = ownText(el); if (t && re.test(t) && visible(el) && !el.closest('select, option')) add('ville-modele', el, t); }
    if (re.test(document.title)) add('ville-modele', document.head, 'titre de l’onglet : ' + document.title);
  }
  for (const s of o.samples || []) if (s && text.includes(s)) add('exemple-produit', document.body, s);
  // the model's demo words that say the shop is not real (its legal page, a sample address): listed, the owner decides
  for (const el of document.body.querySelectorAll('p, li, span, small, strong')) {
    const t = ownText(el);
    if (t && /fictif|fictive|commandes test|sont des essais|de démonstration|adresse d.exemple|d.utiliser ce modèle/i.test(t) && visible(el)) add('texte-demo', el, t);
  }

  /* the words of the page, one by one */
  const leaves = [...document.body.querySelectorAll('*')].filter((el) => !/^(SCRIPT|STYLE|NOSCRIPT|OPTION|SELECT|TEXTAREA|svg|path)$/i.test(el.tagName) && ownText(el) && visible(el));
  for (const el of leaves) {
    const r = words(el), c = cs(el), t = ownText(el);
    // a title kept for screen readers only (1 px, clipped), a drawer out of the screen (the closed cart)
    if (r.width <= 2 || r.height <= 2 || r.right <= 0 || r.left >= vw || /rect\(/.test(c.clip) || /inset\(50%\)/.test(c.clipPath)) continue;
    const moving = el.closest(MOVING) || el.closest('[aria-hidden="true"]');
    /* 2. against the screen's edge, cut, wider than the screen */
    if (!moving && !scrolled(el) && !/fixed|sticky/.test(c.position)) {
      const clip = clippedBy(el);
      const cr = clip ? clip.getBoundingClientRect() : null;
      const inside = !cr || (r.left >= cr.left - 1 && r.right <= cr.right + 1);
      if (!inside && clip.getBoundingClientRect().width < vw - 1) add('coupe', el, t, { left: Math.round(r.left), right: Math.round(r.right), box: [Math.round(cr.left), Math.round(cr.right)] });
      else if (r.right > 0 && r.left < vw && (r.left < 15.5 || vw - r.right < 15.5)) add('bord', el, t, { left: Math.round(r.left), right: Math.round(vw - r.right) });
    }
    if (c.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) add('coupe', el, t, { ellipsis: true });
    /* 5. the words on what is under them */
    const fg = rgb(c.color), bg = under(el);
    if (fg && bg && !(c.webkitTextFillColor && /rgba\(0, 0, 0, 0\)/.test(c.webkitTextFillColor))) {
      const a = fg.a * opacityOf(el), col = mix(fg.c, a, bg), k = ratio(col, bg), fs = parseFloat(c.fontSize), bold = parseInt(c.fontWeight, 10) >= 700;
      const big = fs >= 24 || (fs >= 18.6 && bold), need = big ? 3 : 4.5;
      if (k < need - 0.05) add('contraste', el, t, { ratio: +k.toFixed(2), need, fs });
    }
  }
  if (document.documentElement.scrollWidth > vw + 1) {
    const wide = leaves.concat([...document.querySelectorAll('img, div, section')]).filter((el) => !el.closest(MOVING) && !scrolled(el) && !clippedBy(el)).find((el) => el.getBoundingClientRect().right > vw + 1);
    add('large', wide || document.body, wide ? (ownText(wide) || wide.tagName) : '', { sw: document.documentElement.scrollWidth, vw });
  }

  /* 3. her name and the line under it, the menu under them */
  const ink = (el) => {
    const c = cs(el), w = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!w) return null;
    const pen = document.createElement('canvas').getContext('2d');
    pen.font = c.fontStyle + ' ' + c.fontWeight + ' ' + c.fontSize + ' ' + c.fontFamily;
    const m = pen.measureText(c.textTransform === 'uppercase' ? w.toUpperCase() : w), fs = parseFloat(c.fontSize);
    const st = 'display:inline-block;width:0;height:0;vertical-align:baseline;margin:0;padding:0;border:0';
    const a = document.createElement('span'), b = document.createElement('span'); a.setAttribute('style', st); b.setAttribute('style', st);
    el.insertBefore(a, el.firstChild); el.appendChild(b);
    const top = a.getBoundingClientRect().bottom - (m.actualBoundingBoxAscent || 0.75 * fs), bottom = b.getBoundingClientRect().bottom + (m.actualBoundingBoxDescent || 0);
    a.remove(); b.remove();
    const r = words(el);
    return { top, bottom, left: r.left, right: r.right };
  };
  if (o.name) {
    const named = [...document.querySelectorAll('[data-jeere-brand]')].filter((el) => visible(el) && el.textContent.replace(/\s+/g, ' ').trim() === o.name);
    for (const el of named) {
      // beside it in the header's row: the menu or a button never touches her name (12 px at least)
      if (el.closest('header, nav, .head, .nav')) {
        const a = words(el), row = el.closest('header, .head, .nav, nav'), logo = el.closest('a, .logo');
        for (const x of row.querySelectorAll('a, button, span, li')) {
          // the logo's own line (VERNIE lays « Nail studio » over the name on purpose) is part of the logo
          if (x.contains(el) || el.contains(x) || (logo && logo.contains(x)) || !visible(x) || !ownText(x) || x.closest('[aria-hidden="true"]')) continue;
          const b = words(x);
          if (b.bottom <= a.top + 2 || b.top >= a.bottom - 2) continue;                 // not on the same line
          const gap = b.left >= a.right - 1 ? b.left - a.right : b.right <= a.left + 1 ? a.left - b.right : -1;
          if (gap < 11.5) add('nom-colle', el, o.name + ' / ' + ownText(x), { cote: +gap.toFixed(1) });
        }
      }
      let line = el.nextElementSibling; while (line && !visible(line)) line = line.nextElementSibling;
      if (!line || line.children.length || !line.textContent.trim() || line.textContent.length > 60) continue;
      const lc = cs(line); if (/absolute|fixed/.test(lc.position) || parseFloat(lc.marginTop) < -0.5) continue;
      const a = ink(el), b = ink(line);
      if (!a || !b || b.left >= a.right - 1 || b.right <= a.left + 1 || b.bottom <= a.bottom) continue;
      if (b.top - a.bottom < 7.5) add('nom-colle', el, o.name + ' / ' + line.textContent, { gap: +(b.top - a.bottom).toFixed(1) });
      for (let box = line, d = 0; box && box !== document.body && d < 5; box = box.parentElement, d++) {
        let nx = box.nextElementSibling; while (nx && !visible(nx)) nx = nx.nextElementSibling;
        if (!nx) continue;
        const nr = nx.getBoundingClientRect(); if (nr.top < b.top) break;
        const first = [...nx.querySelectorAll('*')].concat(nx).filter((x) => ownText(x) && visible(x)).map((x) => words(x).top).sort((p, q) => p - q)[0];
        const gap = (first ?? nr.top) - b.bottom;
        if (gap < 11.5) add('nom-colle', line, line.textContent + ' / menu', { gap: +gap.toFixed(1) });
        break;
      }
    }
  }

  /* 4. the buttons: room around their words, never invisible */
  const BTN = '.btn,.pill,.button,[class*="btn--"],[data-jeere-add],[data-jeere-checkout],[data-jeere-book],button,a[data-jeere-pad],input[type="submit"]';
  for (const el of document.querySelectorAll(BTN)) {
    // (Jehre's booking module is drawn by its own sheet, the same on every model: tested apart)
    if (!visible(el) || el.querySelector('img, svg, video, picture') || !el.textContent.trim() || el.closest('[aria-hidden="true"], .jb')) continue;
    const c = cs(el), framed = parseFloat(c.borderLeftWidth) > 0 && c.borderLeftStyle !== 'none' && (rgb(c.borderLeftColor) || { a: 0 }).a > 0.05;
    const fill = rgb(c.backgroundColor), filled = !!fill && fill.a > 0.05;
    if (!framed && !filled) continue;
    const b = el.getBoundingClientRect(), w = words(el), t = el.textContent.trim();
    const room = { l: w.left - b.left, r: b.right - w.right, t: w.top - b.top, b: b.bottom - w.bottom };
    if (room.l < 9.5 || room.r < 9.5 || room.t < 4.5 || room.b < 4.5) add('bouton-air', el, t, Object.fromEntries(Object.entries(room).map(([k, v]) => [k, Math.round(v)])));
    const page = under(el.parentElement || el);
    if (!page) continue;
    const inside = filled ? mix(fill.c, fill.a, page) : page, fg = rgb(c.color);
    const wordsK = fg ? ratio(mix(fg.c, fg.a, inside), inside) : 21;
    const edgeK = framed ? ratio(rgb(c.borderLeftColor).c, page) : filled ? ratio(inside, page) : 1;
    if (wordsK < 1.5 && edgeK < 1.5) add('bouton-invisible', el, t, { mots: +wordsK.toFixed(2), contour: +edgeK.toFixed(2) });
    else if (wordsK < 3) add('contraste', el, t, { ratio: +wordsK.toFixed(2), need: 3, bouton: true });
  }

  /* 8. pictures that did not come */
  for (const im of document.images) if (im.complete && im.getAttribute('src') && im.naturalWidth === 0 && visible(im)) add('image-cassee', im, im.currentSrc || im.src);
  return { issues: out, title: document.title, vw };
}
