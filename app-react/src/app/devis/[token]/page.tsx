import type { Metadata } from 'next';
import { QuotePublic } from './QuotePublic';

// A creative's quote, opened by her client with its link: seen, signed and paid here, without an account. Never indexed.
export const metadata: Metadata = { title: 'Votre devis', robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <QuotePublic token={token} />;
}
