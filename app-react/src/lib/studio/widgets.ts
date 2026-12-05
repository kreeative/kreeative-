/* Jehre Studio — the interactive blocks (version 6, doc.ts › Widget): what render.ts needs to draw them as clean HTML
   and CSS, plus ONE tiny known script (WIDGET_JS) on a published page that has a form, tabs, a carousel or a counter.
   An accordion needs no script (<details> / <summary>, `name` for one open at a time). Content is never hidden without
   the script: the panels of tabs and the controls of a carousel only change once it has put `wjs` on <html>.

   Forms. The fields are drawn here from the widget's `fields`; what a visitor sends goes to the base
   (studio_form_submit, migration 20261206120000_jeere_studio_forms.sql: size limits, a rate limit per hashed address,
   the honeypot checked again), with the site's id. « Ouvrir WhatsApp » opens wa.me with her number and the answers.
   « Recevoir par e-mail » asks the function studio-forms to write to the store's address, only when FORM_MAIL is on
   (off until the owner says so). No other address is ever called. */

import type { FieldKind, FormField, SocialKind, Widget, WidgetKind } from './doc';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* ------------------------------------------------------------------ where a form goes */
const BASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://aezchxfvzfoqlvzchqyk.supabase.co';
export const FORM_KEY = process.env.NEXT_PUBLIC_SUPABASE_KEY ?? 'sb_publishable_w0gqMepSQZn-DWRboBOR1w_rh6-jg_w';
export const FORM_RPC = `${BASE_URL}/rest/v1/rpc/studio_form_submit`;
export const FORM_NOTIFY = `${BASE_URL}/functions/v1/studio-forms`;
/** « Recevoir par e-mail »: the e-mails are written only once the owner turns this on (and deploys studio-forms) */
export const FORM_MAIL = false;
/** a file sent with a form: 1 Mo at most, a picture or a PDF */
export const FILE_MAX = 1048576;
export const FILE_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';

/* ------------------------------------------------------------------ fields */
export const FIELD_LABEL: Record<FieldKind, string> = {
  text: 'Texte', email: 'E-mail', tel: 'Téléphone', textarea: 'Zone de texte', select: 'Liste', checkbox: 'Cases', radio: 'Choix', date: 'Date', file: 'Fichier',
};
export const FIELD_KINDS = Object.keys(FIELD_LABEL) as FieldKind[];
const FIELD_DEFAULT: Record<FieldKind, Partial<FormField>> = {
  text: { label: 'Nom', placeholder: 'Votre nom' }, email: { label: 'E-mail', placeholder: 'vous@exemple.com' }, tel: { label: 'Téléphone', placeholder: '+225 07 00 00 00 00' },
  textarea: { label: 'Message', placeholder: 'Votre message' }, select: { label: 'Sujet', options: ['Une commande', 'Une question', 'Autre'] },
  checkbox: { label: 'Vos envies', options: ['Option 1', 'Option 2'] }, radio: { label: 'Votre choix', options: ['Oui', 'Non'] }, date: { label: 'Date' }, file: { label: 'Fichier' },
};
const FID = /^[a-z0-9]{1,12}$/;
/** a new field of this kind (an id not taken in `fields`) */
export function makeField(kind: FieldKind, fields: FormField[] = [], over: Partial<FormField> = {}): FormField {
  let i = fields.length + 1;
  while (fields.some((f) => f.id === `f${i}`)) i++;
  return { id: `f${i}`, kind, label: FIELD_DEFAULT[kind].label ?? FIELD_LABEL[kind], ...FIELD_DEFAULT[kind], ...over } as FormField;
}
/** the fields that can be drawn (an unknown kind, a broken id, an empty label are left out) */
export function cleanFields(list: unknown): FormField[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  return (list as FormField[]).filter((f) => f && typeof f === 'object' && FID.test(f.id) && !seen.has(f.id) && (seen.add(f.id), true) && FIELD_KINDS.includes(f.kind) && typeof f.label === 'string').slice(0, 30)
    .map((f) => ({ ...f, label: f.label.slice(0, 80), placeholder: typeof f.placeholder === 'string' ? f.placeholder.slice(0, 120) : undefined, options: Array.isArray(f.options) ? f.options.filter((o) => typeof o === 'string' && o.trim()).map((o) => o.slice(0, 80)).slice(0, 20) : undefined }));
}
const AUTO: Partial<Record<FieldKind, string>> = { email: 'email', tel: 'tel' };
/** One field (its label linked, its error line, `required`); `editor`: inert, so a click selects the form. */
export function fieldHtml(f: FormField, form: string, editor: boolean): string {
  const id = `f${form}-${f.id}`, e = `${id}-e`;
  const req = f.required ? ' required' : '';
  const star = f.required ? '<span aria-hidden="true"> *</span>' : '';
  const ph = f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : '';
  const wrap = (inner: string, group = false) => `<${group ? 'fieldset' : 'div'} class="wf-f" data-field data-label="${esc(f.label)}" data-e="${e}"${f.required ? ' data-req' : ''}${editor ? ' inert' : ''}>${inner}<p class="wf-e" id="${e}"></p></${group ? 'fieldset' : 'div'}>`;
  const label = `<label for="${id}">${esc(f.label)}${star}</label>`;
  const desc = ` aria-describedby="${e}"`;
  const opts = (f.options ?? []).filter(Boolean);
  switch (f.kind) {
    case 'textarea': return wrap(`${label}<textarea id="${id}" name="${f.id}" rows="4" maxlength="5000"${ph}${req}${desc}></textarea>`);
    case 'select': return wrap(`${label}<select id="${id}" name="${f.id}"${req}${desc}><option value="">${esc(f.placeholder || 'Choisir')}</option>${opts.map((o) => `<option>${esc(o)}</option>`).join('')}</select>`);
    case 'checkbox': case 'radio': return wrap(`<legend>${esc(f.label)}${star}</legend>${opts.map((o, i) => `<label class="wf-c"><input type="${f.kind}" name="${f.id}" value="${esc(o)}"${f.kind === 'radio' && f.required && !i ? ' required' : ''}${desc}>${esc(o)}</label>`).join('')}`, true);
    case 'file': return wrap(`${label}<input id="${id}" name="${f.id}" type="file" accept="${FILE_ACCEPT}"${req}${desc}>`);
    default: return wrap(`${label}<input id="${id}" name="${f.id}" type="${f.kind}"${f.kind === 'text' ? ' maxlength="200"' : ''}${AUTO[f.kind] ? ` autocomplete="${AUTO[f.kind]}"` : ''}${ph}${req}${desc}>`);
  }
}

/* ------------------------------------------------------------------ her networks (« Réseaux sociaux ») */
export const SOCIAL_KINDS: SocialKind[] = ['instagram', 'tiktok', 'whatsapp', 'facebook', 'snapchat', 'youtube', 'x'];
export const SOCIAL_LABEL: Record<SocialKind, string> = { instagram: 'Instagram', tiktok: 'TikTok', whatsapp: 'WhatsApp', facebook: 'Facebook', snapchat: 'Snapchat', youtube: 'YouTube', x: 'X' };
/** line icons (24 × 24, the stroke of the Iconly set) */
export const SOCIAL_SVG: Record<SocialKind, string> = {
  instagram: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r=".6" fill="currentColor"/>',
  tiktok: '<path d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5"/><path d="M14 4c.4 2.6 2.2 4.4 5 4.6"/>',
  whatsapp: '<path d="M4.5 19.5l1.2-3.6A8 8 0 1 1 8.6 18.6z"/><path d="M9.2 8.6c0 3 2.3 5.9 5.6 6.4l1-1.3-1.8-.9-.8.8c-1-.4-2-1.4-2.4-2.4l.8-.8-.9-1.8-1.3 1z"/>',
  facebook: '<path d="M14.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.6 1.6-1.6h1.6V4.3a21 21 0 0 0-2.4-.1c-2.4 0-4 1.4-4 4.1v2.2H8.6v3h2.7V21"/>',
  snapchat: '<path d="M12 3.5c2.9 0 4.7 2.1 4.7 4.8v2.2l1.8-.6.5 1.2-2.2 1c.6 1.6 1.8 2.7 3.4 3.2l-.3 1.1-2 .3-.4 1.5-2.1-.3c-.9 1-2 1.6-3.4 1.6s-2.5-.6-3.4-1.6l-2.1.3-.4-1.5-2-.3-.3-1.1c1.6-.5 2.8-1.6 3.4-3.2l-2.2-1 .5-1.2 1.8.6V8.3c0-2.7 1.8-4.8 4.7-4.8z"/>',
  youtube: '<rect x="2.8" y="5.5" width="18.4" height="13" rx="4"/><path d="M10.2 9.4v5.2l4.4-2.6z"/>',
  x: '<path d="M4.5 4.5l15 15M19.5 4.5l-15 15"/>',
};
const HANDLE: Record<SocialKind, RegExp> = {
  instagram: /^[A-Za-z0-9._]{1,30}$/, tiktok: /^[A-Za-z0-9._]{2,24}$/, whatsapp: /^$/, facebook: /^[A-Za-z0-9.-]{2,80}$/, snapchat: /^[A-Za-z0-9._-]{3,15}$/, youtube: /^[A-Za-z0-9._-]{3,30}$/, x: /^[A-Za-z0-9_]{1,15}$/,
};
const HOSTS: Record<SocialKind, string[]> = {
  instagram: ['instagram.com'], tiktok: ['tiktok.com'], whatsapp: ['wa.me', 'api.whatsapp.com'], facebook: ['facebook.com', 'fb.com'], snapchat: ['snapchat.com'], youtube: ['youtube.com', 'youtu.be'], x: ['x.com', 'twitter.com'],
};
/** What she typed (a handle, a number, an address) → the address of her page, made safe; '' when not recognised. */
export function socialUrl(kind: SocialKind, input: string | undefined): string {
  const v = (input ?? '').trim();
  if (!v || v.length > 300) return '';
  if (kind === 'whatsapp') {
    const n = v.replace(/^https?:\/\/(wa\.me|api\.whatsapp\.com\/send\?phone=)\/?/i, '').replace(/[^\d+]/g, '').replace(/^\+/, '');
    return /^\d{8,15}$/.test(n) ? `https://wa.me/${n}` : '';
  }
  if (/^https?:\/\//i.test(v) || /^(www\.)?[a-z0-9-]+\.[a-z]{2,}\//i.test(v)) {
    try {
      const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
      const h = u.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');
      if (!HOSTS[kind].includes(h) || /["'<>\s\\]/.test(u.pathname + u.search)) return '';
      return `https://${u.hostname.toLowerCase()}${u.pathname}${u.search}`;
    } catch { return ''; }
  }
  const h = v.replace(/^@/, '');
  if (!HANDLE[kind].test(h)) return '';
  return { instagram: `https://www.instagram.com/${h}/`, tiktok: `https://www.tiktok.com/@${h}`, whatsapp: '', facebook: `https://www.facebook.com/${h}`, snapchat: `https://www.snapchat.com/add/${h}`, youtube: `https://www.youtube.com/@${h}`, x: `https://x.com/${h}` }[kind];
}
export function socialIcon(kind: SocialKind): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${SOCIAL_SVG[kind] ?? ''}</svg>`;
}

/* ------------------------------------------------------------------ counters */
const group = (n: number): string => String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
export const counterText = (w: Widget): string => `${w.prefix ?? ''}${(Number(w.to) || 0) < 0 ? '-' : ''}${group(Number(w.to) || 0)}${w.suffix ?? ''}`;

/* ------------------------------------------------------------------ the CSS of the blocks a page has */
const CHEVRON = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23777' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E\")";
const CSS: Record<WidgetKind, string> = {
  form: '.wf-f{display:grid;gap:6px;min-width:0;margin:0;padding:0;border:0}.wf-f>label,.wf-f>legend{padding:0;font-size:.875em;font-weight:500}.wf-f>legend{margin-bottom:6px}'
    + '[data-wf] input:not([type=checkbox]):not([type=radio]):not([type=file]),[data-wf] select,[data-wf] textarea{display:block;width:100%;min-height:46px;margin:0;padding:11px 14px;font:inherit;font-size:max(16px,1em);line-height:1.4;color:inherit;background:transparent;border:1px solid color-mix(in srgb,currentColor 22%,transparent);border-radius:10px;outline:0;transition:border-color .2s}'
    + `[data-wf] textarea{min-height:120px;resize:vertical}[data-wf] select{appearance:none;-webkit-appearance:none;padding-right:38px;background-image:${CHEVRON};background-repeat:no-repeat;background-position:right 14px center}`
    + '[data-wf] input:focus-visible,[data-wf] select:focus-visible,[data-wf] textarea:focus-visible{border-color:currentColor}[data-wf] [type=file]{font:inherit;font-size:.875em}'
    + '[data-wf] ::placeholder{color:inherit;opacity:.45}.wf-c{display:flex;align-items:center;gap:10px;font-size:.9375em;cursor:pointer}.wf-c input{width:18px;height:18px;margin:0;accent-color:currentColor}'
    + '[data-wf] [aria-invalid=true]:is(input,select,textarea){border-color:#C62828}.wf-e{margin:0;font-size:.8125em;color:#C62828}.wf-e:empty{display:none}'
    + '.wf-hp{position:absolute!important;left:-9999px!important;width:1px;height:1px;overflow:hidden;opacity:0}.wf-msg{margin:0;font-weight:500}.wf-msg:empty{display:none}.wf-msg[data-k=err]{color:#C62828}'
    + '.wf-done [data-fields],.wf-done [type=submit],.wf-done [data-submit]{display:none!important}[data-wf] [aria-busy=true]{opacity:.6;pointer-events:none}',
  tabs: '[data-tab]{cursor:pointer;transition:opacity .2s,box-shadow .2s}[data-tab]:not([data-on]){opacity:.5}[data-tab][data-on]{box-shadow:inset 0 0 0 1.5px currentColor}[data-tab]:focus-visible{outline:2px solid currentColor;outline-offset:2px}'
    + '.wjs [data-panel]:not([data-on]){display:none!important}@media (prefers-reduced-motion:no-preference){.wjs [data-panel][data-on]{animation:w-in .3s ease both}}@keyframes w-in{from{opacity:0;transform:translateY(4px)}}',
  accordion: '[data-wa] summary{display:flex;align-items:center;justify-content:space-between;gap:16px;cursor:pointer;list-style:none}[data-wa] summary::-webkit-details-marker{display:none}'
    + '[data-q]::after{content:"";flex:none;width:8px;height:8px;margin-right:4px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:translateY(-2px) rotate(45deg);transition:transform .25s ease}'
    + '[data-wa] details[open]>summary::after,[data-item][data-open]>[data-q]::after{transform:translateY(2px) rotate(225deg)}[data-wa] summary:focus-visible{outline:2px solid currentColor;outline-offset:4px}'
    + '[data-q]{display:flex!important;align-items:center;justify-content:space-between;gap:16px}@media (prefers-reduced-motion:no-preference){[data-wa] details[open]>[data-answer]{animation:w-in .3s ease both}}@keyframes w-in{from{opacity:0;transform:translateY(4px)}}',
  carousel: '[data-track]{overflow-x:auto;overflow-y:hidden;scroll-snap-type:x mandatory;scrollbar-width:none;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch}[data-track]::-webkit-scrollbar{display:none}'
    + '[data-track]>[data-slide]{flex:0 0 100%;max-width:100%;min-width:0;scroll-snap-align:start}[data-track]:focus-visible{outline:2px solid currentColor;outline-offset:4px}'
    + '@media (prefers-reduced-motion:no-preference){[data-track]{scroll-behavior:smooth}}[data-prev],[data-next]{cursor:pointer}[data-prev]:focus-visible,[data-next]:focus-visible{outline:2px solid currentColor;outline-offset:2px}'
    + '[data-dots] button,[data-dots] span{box-sizing:content-box;width:8px;height:8px;padding:6px;border-radius:999px;background:currentColor;background-clip:content-box;opacity:.3;transition:opacity .2s,width .25s}'
    + '[data-dots] [aria-current=true]{width:20px;opacity:1}html:not(.wjs) [data-wc] [data-prev],html:not(.wjs) [data-wc] [data-next],html:not(.wjs) [data-wc] [data-dots]{visibility:hidden}',
  counter: '[data-count]{font-variant-numeric:tabular-nums}',
  links: '.wl{display:inline-grid;place-items:center;flex:none;width:40px;height:40px;border-radius:50%;border:1px solid currentColor;color:inherit;opacity:.85;transition:opacity .2s}.wl:hover{opacity:1}.wl svg{width:19px;height:19px}.wl[data-off]{opacity:.3}',
  langs: '.wlg{color:inherit;text-decoration:none;opacity:.6;transition:opacity .2s}.wlg:hover,.wlg[aria-current=page]{opacity:1}.wlg[aria-current=page]{font-weight:600}',
};
/** the CSS of the interactive blocks a page has (before the nodes' own rules) */
export function widgetCss(kinds: Set<WidgetKind>): string {
  return (['form', 'tabs', 'accordion', 'carousel', 'counter', 'links', 'langs'] as WidgetKind[]).filter((k) => kinds.has(k)).map((k) => CSS[k]).join('');
}

/* ------------------------------------------------------------------ the one script (published pages only) */
/** tabs (click, ← → Début Fin), carousels (arrows, dots, ← →, swipe, autoplay paused on hover / focus, never with
 *  reduced motion), counters (once in view, never with reduced motion), forms (checked here and again by the base) */
export const WIDGET_JS = `(function(){var d=document,h=d.documentElement;h.classList.add('wjs');
var R=!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches),API=${JSON.stringify(FORM_RPC)},KEY=${JSON.stringify(FORM_KEY)},NOTE=${JSON.stringify(FORM_NOTIFY)};
function all(s,r){return [].slice.call((r||d).querySelectorAll(s))}
function fmt(v){return String(Math.round(Math.abs(v))).replace(/\\B(?=(\\d{3})+(?!\\d))/g,'\\u202f')}
function init(){
all('[data-wt]').forEach(function(w){var tabs=all('[data-tab]',w).filter(function(t){return t.closest('[data-wt]')===w});
function sel(i,f){tabs.forEach(function(t,k){var o=k===i,p=d.getElementById(t.getAttribute('aria-controls'));t.setAttribute('aria-selected',o?'true':'false');t.tabIndex=o?0:-1;o?t.setAttribute('data-on',''):t.removeAttribute('data-on');if(p){o?p.setAttribute('data-on',''):p.removeAttribute('data-on')}});if(f)tabs[i].focus()}
tabs.forEach(function(t,k){t.addEventListener('click',function(){sel(k)});t.addEventListener('keydown',function(e){var n=tabs.length,j=e.key==='ArrowRight'?(k+1)%n:e.key==='ArrowLeft'?(k-1+n)%n:e.key==='Home'?0:e.key==='End'?n-1:-1;if(j>=0){e.preventDefault();sel(j,true)}})})});
all('[data-wc]').forEach(function(w){var tr=w.querySelector('[data-track]');if(!tr)return;var sl=all('[data-slide]',tr).filter(function(x){return x.parentNode===tr});if(!sl.length)return;
var dots=all('[data-dots] button',w);
function step(){return sl.length>1?Math.max(1,sl[1].offsetLeft-sl[0].offsetLeft):Math.max(1,tr.clientWidth)}
function pages(){return Math.max(1,sl.length-Math.round(tr.clientWidth/step())+1)}
function cur(){return Math.min(pages()-1,Math.round(tr.scrollLeft/step()))}
function go(i){var n=pages();i=(i%n+n)%n;tr.scrollTo({left:sl[i].offsetLeft-sl[0].offsetLeft,behavior:R?'auto':'smooth'})}
function mark(){var c=cur(),n=pages();dots.forEach(function(b,k){b.setAttribute('aria-current',k===c?'true':'false');b.hidden=k>=n})}
var p=w.querySelector('[data-prev]'),x=w.querySelector('[data-next]');
p&&p.addEventListener('click',function(){go(cur()-1)});x&&x.addEventListener('click',function(){go(cur()+1)});
dots.forEach(function(b,k){b.addEventListener('click',function(){go(k)})});
tr.addEventListener('keydown',function(e){if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();go(cur()+(e.key==='ArrowRight'?1:-1))}});
var t=0;tr.addEventListener('scroll',function(){clearTimeout(t);t=setTimeout(mark,60)},{passive:true});addEventListener('resize',mark);mark();
var a=+w.getAttribute('data-auto')||0,hold=0;
if(a>0&&!R){w.addEventListener('pointerenter',function(){hold|=1});w.addEventListener('pointerleave',function(){hold&=2});w.addEventListener('focusin',function(){hold|=2});w.addEventListener('focusout',function(){hold&=1});
setInterval(function(){if(!hold&&!d.hidden)go(cur()+1)},a*1000)}});
var cs=all('[data-count]');
function count(el){var a=+el.getAttribute('data-from')||0,b=+el.getAttribute('data-count')||0,du=+el.getAttribute('data-dur')||1600,pre=el.getAttribute('data-pre')||'',suf=el.getAttribute('data-suf')||'',t0=0;
function f(t){if(!t0)t0=t;var k=Math.min(1,(t-t0)/du),v=a+(b-a)*(1-Math.pow(1-k,3));el.textContent=pre+(v<0?'-':'')+fmt(v)+suf;if(k<1)requestAnimationFrame(f)}requestAnimationFrame(f)}
if(cs.length&&!R&&'IntersectionObserver' in window){var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){io.unobserve(e.target);count(e.target)}})},{threshold:.4});
cs.forEach(function(c){var a=+c.getAttribute('data-from')||0;c.textContent=(c.getAttribute('data-pre')||'')+(a<0?'-':'')+fmt(a)+(c.getAttribute('data-suf')||'');io.observe(c)})}
all('form[data-wf]').forEach(function(f){var msg=f.querySelector('.wf-msg'),btn=f.querySelector('[type=submit]');
function say(ok){btn&&btn.removeAttribute('aria-busy');if(msg){msg.setAttribute('data-k',ok?'ok':'err');msg.textContent=f.getAttribute(ok?'data-ok':'data-err')||''}if(ok){f.classList.add('wf-done');f.reset()}}
function err(w,t){var e=d.getElementById(w.getAttribute('data-e'));if(e)e.textContent=t;all('input,select,textarea',w).concat([w]).forEach(function(x){t?x.setAttribute('aria-invalid','true'):x.removeAttribute('aria-invalid')})}
f.addEventListener('submit',function(ev){ev.preventDefault();if(btn&&btn.getAttribute('aria-busy'))return;
var bad=null,data={},files=[];
all('[data-field]',f).forEach(function(w){var k=w.getAttribute('data-label')||'',ins=all('input,select,textarea',w),i0=ins[0],v='',m='';if(!i0)return;var ty=i0.type;
if(ty==='checkbox'||ty==='radio')v=ins.filter(function(i){return i.checked}).map(function(i){return i.value}).join(', ');
else if(ty==='file'){var fl=i0.files&&i0.files[0];if(fl){if(fl.size>${FILE_MAX})m='Fichier trop lourd (1 Mo au plus).';else files.push({k:k,f:fl});v=fl.name}}
else v=String(i0.value||'').trim();
if(!m&&w.hasAttribute('data-req')&&!v)m='À remplir.';else if(!m&&v&&ty==='email'&&!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/.test(v))m='E-mail invalide.';else if(!m&&v&&ty==='tel'&&!/^\\+?[\\d\\s().-]{6,20}$/.test(v))m='Numéro invalide.';
err(w,m);if(m&&!bad)bad=i0;if(v){while(data[k]!==undefined)k+=' ';data[k]=v.slice(0,5000)}});
if(bad){bad.focus();return}
var hp=f.querySelector('.wf-hp');if(hp&&hp.value){say(true);return}
var wa=f.getAttribute('data-wa');
if(wa){var l=[f.getAttribute('data-wa-text')||''];for(var k in data)l.push(k.trim()+' : '+data[k]);window.open(wa+'?text='+encodeURIComponent(l.filter(Boolean).join('\\n')),'_blank','noopener')}
btn&&btn.setAttribute('aria-busy','true');
Promise.all(files.map(function(x){return new Promise(function(ok){var r=new FileReader();r.onload=function(){ok({label:x.k,name:x.f.name.slice(0,120),type:x.f.type,data:String(r.result)})};r.onerror=function(){ok(null)};r.readAsDataURL(x.f)})}))
.then(function(fl){return fetch(API,{method:'POST',headers:{'content-type':'application/json',apikey:KEY,authorization:'Bearer '+KEY},body:JSON.stringify({p_site:f.getAttribute('data-site')||null,p_form:f.getAttribute('data-wf'),p_name:f.getAttribute('data-name')||'',p_page:f.getAttribute('data-page')||location.pathname,p_data:data,p_files:fl.filter(Boolean),p_hp:''})})})
.then(function(r){return r.json()}).then(function(j){if(!j||!j.ok)throw 0;if(f.hasAttribute('data-mail'))fetch(NOTE,{method:'POST',headers:{'content-type':'application/json',apikey:KEY},body:JSON.stringify({action:'notify',entry:j.id})}).catch(function(){});say(true)})
.catch(function(){say(!!wa)})})});
}
d.readyState==='loading'?d.addEventListener('DOMContentLoaded',init):init()})();`;

/* ------------------------------------------------------------------ the entries (« Entrées ») */
export interface FormEntry { id: string; form: string; name: string; page: string; data: Record<string, string>; files: { label: string; name: string; type: string; data?: string }[]; createdAt: string }
/** « Exporter » : one line per entry, a column per question (Excel reads the « ; » and the accents) */
export function entriesCsv(list: FormEntry[]): string {
  const keys: string[] = [];
  list.forEach((e) => Object.keys(e.data ?? {}).forEach((k) => { if (!keys.includes(k)) keys.push(k); }));
  const cell = (v: unknown) => { const s = String(v ?? '').replace(/\r?\n/g, ' '); return /[";]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""')}"` : s; };
  const rows = [['Date', 'Formulaire', 'Page', ...keys.map((k) => k.trim()), 'Fichiers'], ...list.map((e) => [
    new Date(e.createdAt).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }), e.name || 'Formulaire', e.page,
    ...keys.map((k) => e.data?.[k] ?? ''), (e.files ?? []).map((f) => f.name).join(', '),
  ])];
  return '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n');
}
/** the first words of an entry (the list): its e-mail or name, else its first answer */
export function entryTitle(e: FormEntry): string {
  const d = e.data ?? {};
  const k = Object.keys(d);
  const pick = k.find((x) => /nom|name/i.test(x)) ?? k.find((x) => /mail/i.test(x)) ?? k[0];
  return pick ? d[pick]!.slice(0, 80) : 'Entrée';
}
