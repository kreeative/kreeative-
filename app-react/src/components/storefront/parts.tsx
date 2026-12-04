import type { CSSProperties, ReactNode } from 'react';
import { ICONS, artInner, srcsetOf, tileStyle, type IconName, type Model, type Product } from '@/lib/storefront';

/* The small pieces of the store's markup, the same elements and classes as the current site's render.js. */

export function Ico({ name, cls }: { name: IconName; cls?: string }) {
  return <svg className={'jst-ico' + (cls ? ' ' + cls : '')} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: ICONS[name] }} />;
}

/** « 14 500 FCFA », or « Prix à venir » */
export function Price({ m, n, cls }: { m: Model; n: number | null; cls?: string }) {
  if (typeof n !== 'number') return <span className={'jst-price is-empty' + (cls ? ' ' + cls : '')}>Prix à venir</span>;
  return <span className={'jst-price' + (cls ? ' ' + cls : '')}><span className="jst-price-n">{m.money.amount(n)}</span>{' '}<span className="jst-price-c">{m.money.short}</span></span>;
}

/** A product's picture: her photo, else its example photo, else the illustration on a tile of its colour. */
export function Media({ m, p, cls, extra }: { m: Model; p: Product; cls?: string; extra?: ReactNode }) {
  const set = p.image ? srcsetOf(p.image) : '';
  return (
    <div className={'jst-tile' + (p.image ? ' has-photo' : '') + (cls ? ' ' + cls : '')} style={tileStyle(p.color, m.vivid) as CSSProperties}>
      {p.image
        ? <img src={p.image} srcSet={set || undefined} sizes={set ? '(min-width: 768px) 30vw, 50vw' : undefined} alt={p.alt || p.name || (p.photo ? p.photo.alt : '')}
            data-demo-photo={p.photo?.id || undefined} style={p.photo?.focus ? { objectPosition: p.photo.focus } : undefined} loading="lazy" decoding="async" />
        : <svg className="jst-art" viewBox="0 0 200 250" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: artInner(p.art, p.color) }} />}
      {extra}
    </div>
  );
}

export const pname = (p: Product): ReactNode => (p.name ? p.name : <span className="jst-muted-inline">Produit sans nom</span>);

interface BtnProps { label: string; size?: string; block?: boolean; icon?: IconName; arrow?: boolean; cls?: string; onClick?: () => void }
/** The store's button (render.js btn). */
export function Btn({ label, size, block, icon, arrow, cls, onClick }: BtnProps) {
  const className = 'jst-btn' + (size ? ' jst-btn--' + size : '') + (block ? ' jst-btn--block' : '') + (cls ? ' ' + cls : '');
  const inner = <>{icon && <Ico name={icon} />}<span className="jst-btn-label">{label || 'Découvrir'}</span>{arrow && <Ico name="arrow" cls="jst-btn-arrow" />}</>;
  return <button type="button" className={className} onClick={onClick}>{inner}</button>;
}

export function Stepper({ n, label, size, onDelta }: { n: number; label: string; size?: string; onDelta: (d: number) => void }) {
  return (
    <div className={'jst-stepper' + (size ? ' jst-stepper--' + size : '')} role="group" aria-label={label}>
      <button type="button" className="jst-step" aria-label="Diminuer la quantité" disabled={n <= 1} onClick={() => onDelta(-1)}><Ico name="minus" /></button>
      <span className="jst-step-n" aria-live="polite">{n}</span>
      <button type="button" className="jst-step" aria-label="Augmenter la quantité" disabled={n >= 20} onClick={() => onDelta(1)}><Ico name="plus" /></button>
    </div>
  );
}

export function PayChips({ m }: { m: Model }) {
  return m.payments.length
    ? <ul className="jst-chips">{m.payments.map((p) => <li key={p.key} className="jst-chip">{p.label}</li>)}</ul>
    : <p className="jst-footer-muted">Aucun moyen de paiement activé pour l’instant.</p>;
}

/** The Jehre cloud (a simplified trace of the hand-drawn mark), for « Propulsé par Jehre » and the page's states. */
export const CLOUD_PATH = 'M159 439C124 431 112 426 80 402C67 393 54 386 51 387C44 388 24 363 21 349C19 342 17 338 15 338C13 338 0 279 0 269C0 268 2 267 5 268C9 270 11 266 13 257C16 241 49 204 68 195C77 191 81 187 81 180C82 158 83 153 100 131C117 108 144 90 163 90C169 90 174 84 182 67C212 4 276 -15 332 22C345 30 351 31 375 32C413 32 423 39 435 72C438 81 439 82 452 78C492 67 526 96 525 140C525 163 525 163 542 168C616 188 617 343 543 407C509 435 443 447 411 430C400 425 397 425 373 431C346 438 290 434 280 424C274 418 267 419 255 428C232 445 202 448 159 439ZM339 392C358 388 362 382 354 365C346 348 350 340 369 339C377 338 386 337 388 336C396 333 410 347 418 363C426 381 436 385 459 378C539 357 583 280 542 235C530 222 518 219 523 230C524 233 523 237 521 240C519 244 518 243 518 235C518 230 516 225 514 225C512 225 510 230 510 236C510 246 505 251 495 251C493 251 487 247 481 241C475 235 468 231 466 232C463 232 461 230 461 227C461 224 458 221 454 221C447 221 440 206 444 199C446 197 445 195 443 195C441 195 439 193 439 191C439 189 441 188 445 189C450 191 465 184 465 179C465 174 444 176 439 181C434 185 434 185 438 179C441 175 450 172 462 172C492 170 499 134 472 124C457 119 441 119 444 124C446 126 445 128 443 128C434 128 427 140 430 152C432 166 429 181 424 178C422 177 421 174 422 171C424 167 423 165 420 165C418 165 416 168 416 171C416 174 413 178 409 181C405 183 401 189 401 193C401 200 400 200 396 195C394 191 390 189 387 190C385 191 382 189 382 186C382 183 380 180 376 180C370 180 370 180 376 175C380 172 382 167 382 164C382 154 372 157 368 168C366 175 364 176 364 171C364 168 368 160 374 155C384 145 392 129 396 110C399 100 381 82 370 83C357 85 354 104 364 115C372 124 369 128 361 119C355 113 355 121 360 131C366 142 346 155 341 145C339 142 335 139 332 139C329 139 326 137 326 134C326 130 326 130 323 134C317 145 304 119 304 94C304 66 300 58 283 55C237 48 205 86 223 129C230 146 230 161 223 164C221 165 217 169 216 173C210 196 191 185 175 149C170 137 167 136 151 146C133 157 129 195 145 201C153 203 171 236 165 236C163 236 161 235 161 232C161 230 159 229 157 229C155 229 154 232 155 236C159 247 149 256 135 255C95 252 96 252 87 270C59 324 110 379 188 379C220 379 221 378 218 372C215 366 215 364 221 362C226 360 229 355 231 344C238 302 281 310 281 354C281 376 292 390 309 391C314 392 317 393 316 395C315 397 316 398 320 396C323 395 332 393 339 392ZM416 368C416 367 413 361 409 354C401 342 398 350 405 364C409 371 416 374 416 368ZM556 318C562 306 566 293 565 288C564 281 563 283 559 296C556 306 550 318 545 325C535 338 534 343 541 340C544 339 550 329 556 318ZM253 292C244 283 241 246 247 227C264 178 305 213 292 265C284 298 268 309 253 292ZM347 288C326 263 338 199 363 199C385 199 398 234 388 271C380 302 364 308 347 288Z';
export function Cloud({ cls }: { cls: string }) {
  return <svg className={cls} viewBox="0 0 600 446" aria-hidden="true" focusable="false" fill="currentColor"><path fillRule="evenodd" d={CLOUD_PATH} /></svg>;
}
export function WaIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20l1.4-4.2A8 8 0 1 1 8.3 18.7z" /></svg>;
}
