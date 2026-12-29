'use client';

import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { A4, frDate, money, type Block, type Layout, type Line, type Profile, type Quote } from '@/lib/crea';
import styles from './QuoteDoc.module.css';

/* A quote drawn on its A4 page, block by block, as she placed them in « Mise en page ». The same drawing in her
   dashboard, in the editor and on her client's page. The table of services grows with its lines: what is below it
   on the page moves down by as much (the page grows too). Sizes are the page's (794 × 1123 px), `scale` fits it. */

export type DocQuote = Pick<Quote, 'number' | 'title' | 'lines' | 'discount' | 'currency' | 'deposit_percent' | 'delay' | 'revisions' | 'terms' | 'valid_until' | 'subtotal' | 'total' | 'deposit'> & {
  client: Quote['client']; created_at?: string; signer_name?: string | null; signature?: string | null; signed_at?: string | null;
};
export type DocProfile = Pick<Profile, 'name' | 'job' | 'logo' | 'email' | 'phone' | 'address' | 'terms'>;

const ROW = 38, HEAD = 40;
/** the totals as the base computes them (for a draft not saved yet) */
export function totalsOf(lines: Line[], discount: number, depositPercent: number) {
  const subtotal = lines.reduce((n, l) => n + Math.round(Math.max(0, Number(l.qty) || 0) * Math.max(0, Number(l.price) || 0)), 0);
  const total = Math.max(0, subtotal - Math.min(discount || 0, subtotal));
  return { subtotal, total, deposit: Math.round(total * (depositPercent || 0) / 100) };
}

/** where each block really is: the table pushes down what is under it */
export function placed(layout: Layout, lineCount: number): { blocks: (Block & { top: number; height: number })[]; height: number } {
  const lines = layout.blocks.find((b) => b.kind === 'lines');
  const need = lines ? HEAD + Math.max(1, lineCount) * ROW + 8 : 0;
  const grow = lines ? Math.max(0, need - lines.h) : 0;
  const below = lines ? lines.y + lines.h - 4 : Infinity;
  const blocks = layout.blocks.map((b) => {
    const isLines = b === lines;
    const top = !isLines && b.y >= below ? b.y + grow : b.y;
    return { ...b, top, height: isLines ? b.h + grow : b.h };
  });
  const height = Math.max(A4.h, ...blocks.map((b) => b.top + b.height + 48));
  return { blocks, height };
}

export function QuoteDoc({ layout, quote, profile, scale = 1, overlay, className }: {
  layout: Layout; quote: DocQuote; profile: DocProfile; scale?: number;
  /** drawn over each block (the editor's selection) */
  overlay?: (b: Block & { top: number; height: number }) => ReactNode;
  className?: string;
}) {
  const { blocks, height } = useMemo(() => placed(layout, quote.lines.length), [layout, quote.lines.length]);
  const fontHref = layout.font === 'Poppins' ? '' : `https://fonts.googleapis.com/css2?family=${encodeURIComponent(layout.font)}:wght@400;500;600;700&display=swap`;
  const page: CSSProperties = { width: A4.w, height, transform: `scale(${scale})`, fontFamily: `'${layout.font}', Poppins, Arial, sans-serif`, color: layout.ink };
  return (
    <div className={[styles.wrap, className ?? ''].join(' ')} style={{ width: A4.w * scale, height: height * scale }}>
      {fontHref ? <link rel="stylesheet" href={fontHref} /> : null}
      <div className={styles.page} style={page} data-quote-page="">
        {blocks.map((b) => (
          <div key={b.id} className={styles.block} data-block={b.kind} data-id={b.id}
            style={{ left: b.x, top: b.top, width: b.w, height: b.height, fontSize: b.size, fontWeight: b.weight, textAlign: b.align, color: b.color, background: b.kind === 'shape' ? b.bg ?? layout.accent : b.bg, borderRadius: b.radius }}>
            <BlockBody b={b} layout={layout} quote={quote} profile={profile} />
            {overlay ? overlay(b) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function BlockBody({ b, layout, quote, profile }: { b: Block; layout: Layout; quote: DocQuote; profile: DocProfile }) {
  const cur = quote.currency, accent = layout.accent;
  switch (b.kind) {
    case 'logo':
      return profile.logo
        // eslint-disable-next-line @next/next/no-img-element
        ? <img className={styles.logo} src={profile.logo} alt={profile.name || 'Logo'} style={{ objectPosition: b.align === 'right' ? 'right center' : b.align === 'center' ? 'center' : 'left center' }} />
        : <div className={styles.logoWord} style={{ color: b.color ?? accent }}>{profile.name || 'Votre nom'}</div>;
    case 'title':
      return (
        <div className={styles.title}>
          <div style={{ color: b.color ?? accent }}>{b.text || 'Devis'} n° {quote.number || '—'}</div>
          {quote.title ? <div className={styles.sub}>{quote.title}</div> : null}
        </div>
      );
    case 'from':
      return (
        <div className={styles.lines}>
          <p className={styles.label}>De</p>
          <p className={styles.strong}>{profile.name || 'Votre nom'}</p>
          {profile.job ? <p>{profile.job}</p> : null}
          {profile.email ? <p>{profile.email}</p> : null}
          {profile.phone ? <p>{profile.phone}</p> : null}
          {profile.address ? <p>{profile.address}</p> : null}
        </div>
      );
    case 'client': {
      const c = quote.client ?? {};
      return (
        <div className={styles.lines}>
          <p className={styles.label}>Pour</p>
          <p className={styles.strong}>{c.name || 'Votre client'}</p>
          {c.company ? <p>{c.company}</p> : null}
          {c.email ? <p>{c.email}</p> : null}
          {c.whatsapp ? <p>{c.whatsapp}</p> : null}
        </div>
      );
    }
    case 'meta': {
      const cells: [string, string][] = [['Date', frDate(quote.created_at ?? new Date().toISOString())]];
      if (quote.valid_until) cells.push(['Valable jusqu’au', frDate(quote.valid_until)]);
      if (quote.delay) cells.push(['Délai', quote.delay]);
      if (quote.revisions !== null && quote.revisions !== undefined) cells.push(['Retouches', quote.revisions === 0 ? 'Aucune' : String(quote.revisions)]);
      return <div className={styles.meta}>{cells.map(([k, v]) => <div key={k}><p className={styles.label}>{k}</p><p className={styles.strong}>{v}</p></div>)}</div>;
    }
    case 'lines':
      return (
        <table className={styles.table}>
          <thead><tr style={{ borderBottomColor: accent }}><th>Prestation</th><th>Qté</th><th>Prix</th><th>Total</th></tr></thead>
          <tbody>
            {quote.lines.length ? quote.lines.map((l, i) => (
              <tr key={i}><td><span className={styles.strong}>{l.label || 'Prestation'}</span>{l.detail ? <span className={styles.detail}>{l.detail}</span> : null}</td>
                <td>{l.qty}</td><td>{money(l.price, cur)}</td><td>{money(Math.round(l.qty * l.price), cur)}</td></tr>
            )) : <tr><td className={styles.empty} colSpan={4}>Ajoutez vos prestations.</td></tr>}
          </tbody>
        </table>
      );
    case 'totals': {
      const rest = quote.total - quote.deposit;
      return (
        <div className={styles.totals}>
          <p><span>Sous-total</span><span>{money(quote.subtotal, cur)}</span></p>
          {quote.discount > 0 ? <p><span>Remise</span><span>−{money(Math.min(quote.discount, quote.subtotal), cur)}</span></p> : null}
          <p className={styles.total} style={{ borderTopColor: accent }}><span>Total</span><span style={{ color: b.color ?? accent }}>{money(quote.total, cur)}</span></p>
          {quote.deposit_percent > 0 ? <p><span>Acompte {quote.deposit_percent} %</span><span>{money(quote.deposit, cur)}</span></p> : null}
          {quote.deposit_percent > 0 && quote.deposit_percent < 100 ? <p className={styles.muted}><span>Reste à la livraison</span><span>{money(rest, cur)}</span></p> : null}
        </div>
      );
    }
    case 'terms': {
      const t = quote.terms || profile.terms;
      return t ? <div className={styles.lines}><p className={styles.label}>Conditions</p><p className={styles.pre}>{t}</p></div> : null;
    }
    case 'signature':
      return (
        <div className={styles.sign}>
          <p className={styles.label}>Bon pour accord</p>
          <div className={styles.signBox}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {quote.signature ? <img src={quote.signature} alt={`Signature de ${quote.signer_name ?? 'votre client'}`} /> : null}
          </div>
          <p className={styles.muted}>{quote.signer_name ? `${quote.signer_name}${quote.signed_at ? ` · ${frDate(quote.signed_at)}` : ''}` : 'Nom, date et signature du client'}</p>
        </div>
      );
    case 'text':
      return <p className={styles.pre}>{b.text ?? ''}</p>;
    case 'image':
      // eslint-disable-next-line @next/next/no-img-element
      return b.src ? <img className={styles.image} src={b.src} alt="" style={{ borderRadius: b.radius }} /> : <div className={styles.imageEmpty}>Image</div>;
    case 'shape':
      return null;
  }
}
