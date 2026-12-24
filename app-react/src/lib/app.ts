/* Jehre in its own app (Android, then iPhone: ../../../mobile/). The app shows this same dashboard and this same editor;
   it says so in its user agent (« JehreApp/1 »), so a page knows where it is.
   Nothing is sold in the app: plans, models, options and domain names are bought on the website. The stores refuse an
   app that sells them another way, or that says where to buy them: here they are simply not shown. */

export const APP_UA = /\bJehreApp\//;
/** Is this page open inside the app? (false on the server: use it once the page is loaded) */
export const isApp = (): boolean => typeof navigator !== 'undefined' && APP_UA.test(navigator.userAgent);
/** The answer of every payment when it is asked from the app: a second lock, behind the buttons that are not shown. */
export const NOT_IN_APP = 'Pas disponible dans l’application.';

/* Run before the page, in the app only (nothing on the website):
   - <html data-app>: what the style sheets hide there;
   - navigator.share: the phone's own share window (a page inside an app has none);
   - a file made by the page (orders in CSV, a form's file): the app saves it in the phone's downloads. */
export const APP_SCRIPT = `(function(){if(!/\\bJehreApp\\//.test(navigator.userAgent))return;document.documentElement.setAttribute('data-app','');
function ask(p,m,o){var c=window.Capacitor;return c&&c.nativePromise?c.nativePromise(p,m,o):Promise.reject(new Error('no app'));}
if(!navigator.share){try{Object.defineProperty(navigator,'share',{configurable:true,value:function(d){d=d||{};return ask('Share','share',{title:d.title||'',text:d.text||'',url:d.url||'',dialogTitle:d.title||''}).then(function(){});}});}catch(e){}}
function own(a){return a&&a.hasAttribute&&a.hasAttribute('download')&&/^(blob|data):/.test(a.href);}
function save(a){var n=a.getAttribute('download')||'jehre';fetch(a.href).then(function(r){return r.blob();}).then(function(b){return new Promise(function(ok,no){var f=new FileReader();f.onload=function(){ok([String(f.result).replace(/^[^,]*,/,''),b.type]);};f.onerror=no;f.readAsDataURL(b);});}).then(function(x){return ask('JehreFiles','save',{name:n,data:x[0],type:x[1]||'application/octet-stream'});}).catch(function(){});}
var click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(own(this)){save(this);return;}return click.call(this);};
document.addEventListener('click',function(e){var a=e.target&&e.target.closest&&e.target.closest('a[download]');if(own(a)){e.preventDefault();save(a);}},true);})();`;
