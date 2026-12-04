import { sitemapResponse } from '@/lib/storeServer';

/* https://jehre.com/b/sitemap.xml: every published store, its pages and its products (lib/storeServer sitemapResponse). */
export const dynamic = 'force-dynamic';

export function GET() {
  return sitemapResponse();
}
