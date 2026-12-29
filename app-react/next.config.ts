import type { NextConfig } from 'next';

// Jehre's new front end. The pages keep the addresses of the current site (/compte/, later /admin/, /b/<boutique>/),
// with the final slash, so a page can replace its old version without a single link changing.
/** Where the current (hand-written) site answers besides jehre.com. */
const LEGACY = process.env.LEGACY_ORIGIN ?? 'https://jeere.kreeative.xyz';

const config: NextConfig = {
  trailingSlash: true,
  skipTrailingSlashRedirect: true,      // an address of the current site is passed on as it was asked
  reactStrictMode: true,
  poweredByHeader: false,
  // the pages and scripts of the frozen models (lib/frozenModels) go with the server code that reads them
  outputFileTracingIncludes: { '/vitrine/**': ['./public/modeles/**/*.html', './public/modeles/**/*.js'] },
  // Every address this app does not own yet (the home page, a public store /b/<boutique>/ with its cart and its
  // payment, the store engine's files in /creer/, the legal pages…) is answered by the current site, as it is.
  // A page moves here by being written here: its address then stops falling back. Nothing changes for visitors.
  async rewrites() {
    return {
      beforeFiles: [], afterFiles: [],
      fallback: [
        // a file keeps its name; a page keeps its final slash (the current site redirects /b to /b/, so asking
        // it for a page without the slash would loop)
        { source: '/:path(.*\\.[A-Za-z0-9]{1,8})', destination: `${LEGACY}/:path` },
        { source: '/api/:path*', destination: `${LEGACY}/api/:path*` },
        { source: '/', destination: `${LEGACY}/` },
        { source: '/:path*', destination: `${LEGACY}/:path*/` },
      ],
    };
  },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()' },
      ],
    },
    // the frozen models: named by their content, so kept for good; read by the stores' own addresses (the fonts too)
    {
      source: '/modeles/:model/:hash([0-9a-f]{12})/:path*',
      headers: [
        { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        { key: 'Access-Control-Allow-Origin', value: '*' },
        { key: 'X-Robots-Tag', value: 'noindex' },
      ],
    },
    // her dashboard, Atlas, her account, her referrals and the Studio are never shown inside another site (a hidden frame
    // that steals her clicks); Jehre's own pages may. Her store's pages stay free: the editor shows them in a frame.
    ...['/admin/:path*', '/atlas/:path*', '/compte/:path*', '/parrain/:path*', '/studio/:path*', '/crea/:path*'].map((source) => ({
      source,
      headers: [{ key: 'Content-Security-Policy', value: "frame-ancestors 'self' https://jehre.com https://www.jehre.com https://admin.jehre.com" }],
    }))];
  },
};

export default config;
