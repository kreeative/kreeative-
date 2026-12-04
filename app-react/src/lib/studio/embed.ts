/* Jehre Studio — the embeds (« Insérer › Médias »): what she pastes (a YouTube link, an address…) becomes the address
   of an <iframe>, only on https and only on the known hosts below. Anything else gives nothing (no iframe at all).
   YouTube is always played from youtube-nocookie.com; « Intégration » takes only an address of IFRAME_HOSTS (a form,
   a calendar, a design, a sound), never a script; every iframe is lazy, and those of « Intégration » sandboxed. */

import type { EmbedKind } from './doc';

const url = (v: string): URL | null => {
  const s = v.trim();
  if (!/^https?:\/\//i.test(s) && !/^(www\.|m\.)?[a-z0-9-]+\.[a-z.]+\//i.test(s)) return null;
  try { const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); return u; } catch { return null; }
};
const host = (u: URL) => u.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');

/** The iframe's address for what she pasted, or null. */
export function embedSrc(kind: EmbedKind, input: string | undefined): string | null {
  const v = (input ?? '').trim();
  if (!v || v.length > 2000) return null;
  if (kind === 'maps') {
    const u = url(v);
    if (!u) return v.length <= 200 && !/[<>"]/.test(v) ? `https://www.google.com/maps?q=${encodeURIComponent(v)}&output=embed` : null;
    if (u.protocol !== 'https:' || !/^(google\.[a-z.]+|maps\.google\.[a-z.]+)$/.test(host(u))) return null;
    if (u.pathname.startsWith('/maps/embed')) return `https://www.google.com${u.pathname}${u.search}`;
    const q = u.searchParams.get('q');
    return q ? `https://www.google.com/maps?q=${encodeURIComponent(q)}&output=embed` : null;
  }
  const u = url(v);
  if (!u || u.protocol !== 'https:') return null;
  const h = host(u), path = u.pathname;
  if (kind === 'youtube') {
    let id = '';
    if (h === 'youtu.be') id = path.slice(1).split('/')[0] ?? '';
    else if (h === 'youtube.com' || h === 'youtube-nocookie.com') id = u.searchParams.get('v') ?? (/^\/(?:embed|shorts|live)\/([^/?#]+)/.exec(path)?.[1] ?? '');
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
  }
  if (kind === 'vimeo') {
    const id = h === 'vimeo.com' ? /^\/(?:video\/)?(\d{5,12})(?:\/|$)/.exec(path)?.[1] : h === 'player.vimeo.com' ? /^\/video\/(\d{5,12})/.exec(path)?.[1] : undefined;
    return id ? `https://player.vimeo.com/video/${id}` : null;
  }
  if (kind === 'instagram') {
    const m = h === 'instagram.com' ? /^\/(p|reel|tv)\/([A-Za-z0-9_-]{5,40})(?:\/|$)/.exec(path) : null;
    return m ? `https://www.instagram.com/${m[1] === 'tv' ? 'p' : m[1]}/${m[2]}/embed` : null;
  }
  if (kind === 'tiktok') {
    const m = h === 'tiktok.com' ? /^\/(?:@[A-Za-z0-9._]{2,24}\/video|embed(?:\/v2)?)\/(\d{8,25})(?:\/|$)/.exec(path) : null;
    return m ? `https://www.tiktok.com/embed/v2/${m[1]}` : null;
  }
  if (kind === 'calendly') {
    // calendly.com/<her name>[/<an event>]: her booking page, inline
    const m = h === 'calendly.com' ? /^\/([A-Za-z0-9_-]{2,60})(?:\/([A-Za-z0-9_-]{1,80}))?\/?$/.exec(path) : null;
    return m ? `https://calendly.com/${m[1]}${m[2] ? '/' + m[2] : ''}?embed_type=Inline&hide_gdpr_banner=1` : null;
  }
  if (kind === 'iframe') {
    if (!IFRAME_HOSTS.includes(h) || /["'<>\s\\]/.test(u.href) || u.username || u.password || u.port) return null;
    return u.href;
  }
  if (kind === 'spotify') {
    const m = h === 'open.spotify.com' ? /^\/(?:intl-[a-z-]+\/)?(?:embed\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]{10,40})(?:\/|$)/.exec(path) : null;
    return m ? `https://open.spotify.com/embed/${m[1]}/${m[2]}` : null;
  }
  return null;
}

/** « Intégration »: the only hosts an iframe may show (forms, calendars, designs, sounds, maps, videos) */
export const IFRAME_HOSTS = [
  'youtube-nocookie.com', 'player.vimeo.com', 'open.spotify.com', 'calendly.com', 'docs.google.com', 'calendar.google.com', 'google.com', 'forms.gle',
  'tally.so', 'form.typeform.com', 'airtable.com', 'canva.com', 'w.soundcloud.com', 'widget.deezer.com', 'embed.music.apple.com', 'padlet.com',
];
/** the iframes of « Intégration »: what they may do (no navigation of the page, no downloads) */
export const IFRAME_SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox';

/** A YouTube video's picture (the canvas shows it in place of the player). */
export function youtubeThumb(src: string | null): string | null {
  const id = src ? /youtube-nocookie\.com\/embed\/([A-Za-z0-9_-]{11})$/.exec(src)?.[1] : undefined;
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
}

export const EMBED_HINT: Record<EmbedKind, string> = {
  youtube: 'Lien d’une vidéo YouTube',
  vimeo: 'Lien d’une vidéo Vimeo',
  maps: 'Adresse, ou lien d’intégration Google Maps',
  instagram: 'Lien d’une publication Instagram',
  tiktok: 'Lien d’une vidéo TikTok',
  spotify: 'Lien Spotify (titre, album, playlist)',
  calendly: 'Lien de votre page Calendly',
  iframe: 'Adresse d’une page à intégrer',
};
