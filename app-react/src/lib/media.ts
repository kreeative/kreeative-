import { supabase } from './supabase';

/* A seller's photo → Supabase Storage, the same way as the current site (creer/media.js): shrunk in the browser to
   up to three widths (640, 1280, 2048 px, never above the original; WebP, or JPEG where the browser cannot write it) and written under HER folder of the public
   bucket:   store-media/<her user id>/<sha-256 of the largest, 20 hex>-<width>.webp
   The storage rules let her write only there. The fiche keeps the URL of the largest width. */

const BUCKET = 'store-media';
const WIDTHS = [640, 1280, 2048];
const QUALITY = 0.82;
export const MAX_FILE = 15 * 1024 * 1024;

export type UploadError = 'type' | 'size' | 'read' | 'upload';
export type UploadResult = { ok: true; url: string } | { ok: false; error: UploadError };
export const UPLOAD_ERROR: Record<UploadError, string> = {
  type: 'Choisissez une image (JPEG, PNG ou WebP).',
  size: 'Cette image est trop lourde (15 Mo au plus).',
  read: 'Cette image n’a pas pu être lue. Essayez-en une autre.',
  upload: 'La photo n’a pas pu être envoyée. Vérifiez votre connexion, puis réessayez.',
};

function load(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('read')); };
    img.src = url;
  });
}
function toWebp(img: HTMLImageElement, width: number): Promise<Blob> {
  const side = Math.max(img.naturalWidth, img.naturalHeight), k = Math.min(1, width / side);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  const as = (type: string) => new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('read'))), type, QUALITY));
  // Safari (every iPhone) cannot write WebP and hands back a PNG, ten times heavier: a photo then goes as a JPEG; a
  // picture with transparent parts (a logo) stays a PNG
  return as('image/webp').then((b) => (b.type === 'image/webp' || seeThrough(c) ? b : as('image/jpeg')));
}
function seeThrough(c: HTMLCanvasElement): boolean {
  const s = document.createElement('canvas'); s.width = s.height = 64;
  const x = s.getContext('2d')!; x.drawImage(c, 0, 0, 64, 64);
  const d = x.getImageData(0, 0, 64, 64).data;
  for (let i = 3; i < d.length; i += 4) if (d[i]! < 250) return true;
  return false;
}
async function hash20(blob: Blob): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 20);
}

/* A video for a Studio page (mp4 or webm, 50 MB at most), as it is, in the same bucket and the same folder:
   store-media/<her user id>/<sha-256 of the file, 20 hex>.<mp4|webm> */
export const MAX_VIDEO = 50 * 1024 * 1024;
export const VIDEO_ERROR: Record<UploadError, string> = {
  type: 'Choisissez une vidéo MP4 ou WebM.',
  size: 'Cette vidéo est trop lourde (50 Mo au plus).',
  read: 'Cette vidéo n’a pas pu être lue. Essayez-en une autre.',
  upload: 'La vidéo n’a pas pu être envoyée. Vérifiez votre connexion, puis réessayez.',
};
export async function uploadVideo(file: File, userId: string): Promise<UploadResult> {
  const ext = file.type === 'video/mp4' ? 'mp4' : file.type === 'video/webm' ? 'webm' : '';
  if (!ext) return { ok: false, error: 'type' };
  if (file.size > MAX_VIDEO) return { ok: false, error: 'size' };
  if (!userId) return { ok: false, error: 'upload' };
  try {
    const name = await hash20(file);
    const store = supabase().storage.from(BUCKET);
    const path = `${userId}/${name}.${ext}`;
    const { error } = await store.upload(path, file, { upsert: true, contentType: file.type, cacheControl: '31536000' });
    if (error) return { ok: false, error: 'upload' };
    return { ok: true, url: store.getPublicUrl(path).data.publicUrl };
  } catch { return { ok: false, error: 'upload' }; }
}

export async function uploadPhoto(file: File, userId: string): Promise<UploadResult> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return { ok: false, error: 'type' };
  if (file.size > MAX_FILE) return { ok: false, error: 'size' };
  let img: HTMLImageElement;
  try { img = await load(file); } catch { return { ok: false, error: 'read' }; }
  const side = Math.max(img.naturalWidth, img.naturalHeight);
  const top = Math.min(side, WIDTHS[WIDTHS.length - 1]!);
  const widths = [...WIDTHS.filter((w) => w < side), ...(WIDTHS.includes(top) && top < side ? [] : [top])];
  try {
    const blobs = await Promise.all(widths.map(async (w) => ({ w, b: await toWebp(img, w) })));
    const name = await hash20(blobs[blobs.length - 1]!.b);
    const store = supabase().storage.from(BUCKET);
    for (const { w, b } of blobs) {
      const { error } = await store.upload(`${userId}/${name}-${w}.webp`, b, { upsert: true, contentType: b.type || 'image/webp', cacheControl: '31536000' });
      if (error) return { ok: false, error: 'upload' };
    }
    return { ok: true, url: store.getPublicUrl(`${userId}/${name}-${widths[widths.length - 1]}.webp`).data.publicUrl };
  } catch { return { ok: false, error: 'upload' }; }
}

/* A file for a Studio link (« Lien › Fichier »: a PDF, 20 MB at most), as it is, in the same bucket and folder:
   store-media/<her user id>/<sha-256 of the file, 20 hex>.pdf */
export const MAX_DOC = 20 * 1024 * 1024;
export const FILE_ERROR: Record<UploadError, string> = {
  type: 'Choisissez un fichier PDF.',
  size: 'Ce fichier est trop lourd (20 Mo au plus).',
  read: 'Ce fichier n’a pas pu être lu.',
  upload: 'Le fichier n’a pas pu être envoyé. Vérifiez votre connexion, puis réessayez.',
};
export async function uploadFile(file: File, userId: string): Promise<UploadResult> {
  if (file.type !== 'application/pdf') return { ok: false, error: 'type' };
  if (file.size > MAX_DOC) return { ok: false, error: 'size' };
  if (!userId) return { ok: false, error: 'upload' };
  try {
    const name = await hash20(file);
    const store = supabase().storage.from(BUCKET);
    const path = `${userId}/${name}.pdf`;
    const { error } = await store.upload(path, file, { upsert: true, contentType: 'application/pdf', cacheControl: '31536000' });
    if (error) return { ok: false, error: 'upload' };
    return { ok: true, url: store.getPublicUrl(path).data.publicUrl };
  } catch { return { ok: false, error: 'upload' }; }
}
