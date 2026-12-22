// Measures taken in the page itself (getBoundingClientRect, getComputedStyle): the layout checks of the suite.

/** The page and its main column: widths, side scroll, and the useful width of what the page shows. */
export const layout = (page) => page.evaluate(() => {
  const doc = document.documentElement, main = document.querySelector('main');
  const side = document.querySelector('aside');
  const ms = main ? getComputedStyle(main) : null;
  const inner = main ? main.clientWidth - parseFloat(ms.paddingLeft) - parseFloat(ms.paddingRight) : 0;
  // what the page really draws (texts, pictures, fields, cards…), its header excepted: from its leftmost to its
  // rightmost point. A page squeezed in a narrow column inside a full-width wrapper is caught here.
  const box = main?.firstElementChild ?? null;
  let lo = Infinity, hi = -Infinity;
  const paints = (n, c) => /^(IMG|SVG|INPUT|TEXTAREA|SELECT|BUTTON|VIDEO|CANVAS|IFRAME)$/i.test(n.tagName)
    || (c.backgroundColor !== 'rgba(0, 0, 0, 0)' && c.backgroundColor !== 'transparent') || c.backgroundImage !== 'none'
    || c.boxShadow !== 'none' || ['Top', 'Right', 'Bottom', 'Left'].some((k) => parseFloat(c[`border${k}Width`]) > 0 && c[`border${k}Style`] !== 'none');
  if (box) {
    const head = [...box.children].find((n) => n.querySelector('h1'));
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (head && head.contains(n)) continue;
      let r;
      if (n.nodeType === 3) { if (!n.textContent.trim()) continue; const g = document.createRange(); g.selectNodeContents(n); r = g.getBoundingClientRect(); }
      else { const c = getComputedStyle(n); if (c.visibility === 'hidden' || c.position === 'fixed' || !paints(n, c)) continue; r = n.getBoundingClientRect(); }
      if (r.width <= 0 || r.height <= 0) continue;
      lo = Math.min(lo, r.left); hi = Math.max(hi, r.right);
    }
  }
  return {
    viewport: window.innerWidth,
    scrollWidth: doc.scrollWidth, clientWidth: doc.clientWidth,
    side: side && getComputedStyle(side).display !== 'none' ? Math.round(side.getBoundingClientRect().right) : 0,
    main: main ? Math.round(main.getBoundingClientRect().width) : 0,
    inner: Math.round(inner),
    used: hi > lo ? Math.round(hi - lo) : 0,
  };
});

/** The item of the side menu for the page she is on: its colour, and where it sits in the plate that holds it. */
export const activeItem = (page) => page.evaluate(() => {
  const a = [...document.querySelectorAll('aside nav[aria-label="Tableau de bord"] a[aria-current="page"]')].find((n) => n.getClientRects().length > 0);
  if (!a) return null;
  const c = getComputedStyle(a), r = a.getBoundingClientRect();
  // the nearest box that cuts what overflows it (the plate, or the column)
  let clip = a.parentElement;
  while (clip && clip !== document.body) {
    const s = getComputedStyle(clip);
    if (/(hidden|auto|scroll|clip)/.test(s.overflowX + s.overflow)) break;
    clip = clip.parentElement;
  }
  const k = clip.getBoundingClientRect(), kc = getComputedStyle(clip);
  // how far the soft halo (box-shadow) reaches sideways: offset + blur + spread of the widest outer shadow
  const halo = Math.max(0, ...c.boxShadow.split(/,(?![^(]*\))/).filter((s) => s.trim() && !/inset/.test(s)).map((s) => {
    const n = (s.replace(/rgba?\([^)]*\)/, '').match(/-?[\d.]+px/g) ?? []).map(parseFloat);
    return Math.abs(n[0] ?? 0) + (n[2] ?? 0) + (n[3] ?? 0);
  }));
  return {
    label: a.textContent.trim(),
    background: c.backgroundColor, backgroundImage: c.backgroundImage, color: c.color,
    left: Math.round(r.left - (k.left + parseFloat(kc.borderLeftWidth))),
    right: Math.round(k.right - parseFloat(kc.borderRightWidth) - r.right),
    top: Math.round(r.top - (k.top + parseFloat(kc.borderTopWidth))),
    bottom: Math.round(k.bottom - parseFloat(kc.borderBottomWidth) - r.bottom),
    clipTag: clip.tagName.toLowerCase(), halo: Math.round(halo),
  };
});

/** "rgb(0, 0, 0)" / "#000" / an opaque near-black: a plain black block */
export const isSolidBlack = (css) => {
  const m = /rgba?\(([^)]+)\)/.exec(css ?? '');
  if (!m) return /^#0{3}(0{3})?$/i.test(css ?? '');
  const [r, g, b, a = 1] = m[1].split(',').map((x) => parseFloat(x));
  return a >= 0.9 && r <= 24 && g <= 24 && b <= 24;
};

/**
 * Focus a field and count the rings drawn around it: its own outline, its own focus shadow,
 * and a ring that appears on the boxes around it (:focus-within). One ring is clean; two is a doubled outline.
 */
export async function focusRings(locator) {
  const before = await locator.evaluate((el) => {
    const look = (n) => { const c = getComputedStyle(n); return [c.outlineStyle, c.outlineWidth, c.boxShadow, c.borderColor].join('|'); };
    return [el, el.parentElement, el.parentElement?.parentElement].filter(Boolean).map(look);
  });
  await locator.focus();
  await locator.page().waitForTimeout(250);            // the transition of the ring
  return locator.evaluate((el, before) => {
    const rings = [];
    const chain = [el, el.parentElement, el.parentElement?.parentElement].filter(Boolean);
    chain.forEach((n, i) => {
      const c = getComputedStyle(n);
      const outline = c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0;
      const now = [c.outlineStyle, c.outlineWidth, c.boxShadow, c.borderColor].join('|');
      if (i === 0) {
        if (outline) rings.push('outline sur le champ');
        if (c.boxShadow !== 'none' && now !== before[0]) rings.push('ombre de focus sur le champ');
      } else if (now !== before[i] && (outline || c.boxShadow !== 'none')) rings.push(`anneau sur le parent ${i} (${n.tagName.toLowerCase()})`);
    });
    return { focused: document.activeElement === el, rings };
  }, before);
}
