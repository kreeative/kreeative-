import { NextResponse, type NextRequest } from 'next/server';

/* Atlas, Jehre's admin space, at its own address: admin.jehre.com.
   - On the host admin.jehre.com, the root « / » IS Atlas (the page /atlas/ answered without changing the address);
     /atlas/… there goes back to the root. The login page (/compte/), the app's files and the rest stay as they are,
     so she logs in once on this address (the session is kept per address) and stays logged in.
   - Elsewhere (jehre.com/atlas/), Atlas moves to https://admin.jehre.com/ ONLY once the variable ATLAS_ORIGIN is set
     on the project (e.g. ATLAS_ORIGIN=https://admin.jehre.com), that is once the domain answers: until then nothing
     changes for anyone.
   The hosts are a list (ATLAS_HOSTS, comma-separated), admin.jehre.com by default. */
const HOSTS = (process.env.ATLAS_HOSTS ?? 'admin.jehre.com').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
const ORIGIN = (process.env.ATLAS_ORIGIN ?? '').replace(/\/+$/, '');
/* Jehre Créa at its own address: on crea.jehre.com the root « / » IS the creatives' space (the page /crea/, the
   address unchanged); its pages (/crea/…), her clients' quotes (/devis/<token>/) and the login page stay as they are. */
const CREA_HOSTS = (process.env.CREA_HOSTS ?? 'crea.jehre.com').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);

export function proxy(request: NextRequest) {
  const host = (request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '').split(',')[0]!.trim().toLowerCase().replace(/:\d+$/, '');
  const { pathname, search } = request.nextUrl;
  if (CREA_HOSTS.includes(host)) return pathname === '/' ? NextResponse.rewrite(new URL(`/crea/${search}`, request.url)) : NextResponse.next();
  if (HOSTS.includes(host)) {
    if (pathname === '/') return NextResponse.rewrite(new URL(`/atlas/${search}`, request.url));
    // back to the root of the host she asked (behind Vercel, the server's own URL may differ)
    if (/^\/atlas(\/|$)/.test(pathname)) {
      const asked = (request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '').split(',')[0]!.trim();
      const proto = (request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol.replace(':', '')).split(',')[0]!.trim();
      return NextResponse.redirect(`${proto}://${asked}/${search}`, 308);
    }
    return NextResponse.next();
  }
  if (ORIGIN && /^\/atlas(\/|$)/.test(pathname)) return NextResponse.redirect(`${ORIGIN}/${search}`, 308);
  return NextResponse.next();
}

// only the addresses it decides on: the root and /atlas/… (never the app's files)
export const config = { matcher: ['/', '/atlas', '/atlas/:path*'] };
