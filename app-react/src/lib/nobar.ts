import type { CSSProperties } from 'react';

/* No scroll bar in a site shown in a frame, even a site of another address (we cannot style its page).
   The browser's bar width is measured once (0 where bars float: Mac, phones) and set as --sbw on the page; a frame
   marked data-nobar is then that much wider than its box, so its bar falls outside and is cut (globals.css). The site
   keeps the width it is shown at (390 px for a phone: its page is 390 px wide, the bar is beside it).
   A model site that hides its own bar (Jehre's connector says « ready ») is shown at its exact width again
   (data-bar="none"), so nothing of it is cut. */
export const NOBAR_SCRIPT = `(function(){var r=document.documentElement;function m(){try{var f=document.createElement('iframe');f.setAttribute('aria-hidden','true');f.tabIndex=-1;f.style.cssText='position:absolute;left:-9999px;top:0;width:200px;height:200px;border:0;visibility:hidden';(document.body||r).appendChild(f);var d=f.contentDocument,b=d.createElement('div');b.style.cssText='width:100px;height:100px;overflow:scroll';(d.body||d.documentElement).appendChild(b);var w=Math.max(0,b.offsetWidth-b.clientWidth);f.remove();r.style.setProperty('--sbw',w+'px');}catch(e){}}m();var t=0;addEventListener('resize',function(){cancelAnimationFrame(t);t=requestAnimationFrame(m);});addEventListener('message',function(e){var d=e.data;if(!d||typeof d!=='object'||d.jeereConnect!=='ready')return;var l=document.querySelectorAll('iframe[data-nobar]');for(var i=0;i<l.length;i++)if(l[i].contentWindow===e.source)l[i].setAttribute('data-bar','none');});})();`;

/** For a frame drawn at a set width (a phone of 390 px, scaled): the width its site is shown at, without its bar. */
export const nobarWidth = (px: number): CSSProperties => ({ '--nobar-w': `${px}px` } as CSSProperties);
