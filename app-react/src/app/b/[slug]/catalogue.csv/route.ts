import { catalogueResponse } from '@/lib/storeServer';

/* https://jehre.com/b/<slug>/catalogue.csv: her products as a data feed for Meta (lib/storeServer catalogueResponse). */
export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return catalogueResponse(String(slug || '').toLowerCase());
}
