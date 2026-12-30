'use client';

/** A picture she chose, made a JPEG (a PNG keeps its transparency) no wider than `max` px: light to send, opens
 *  everywhere. null when the browser cannot open it. */
export async function toJpeg(file: File, max = 1600): Promise<{ blob: Blob; ext: string; w: number; h: number } | null> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d'); if (!ctx) return null;
    ctx.drawImage(bmp, 0, 0, w, h);
    const png = file.type === 'image/png';
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, png ? 'image/png' : 'image/jpeg', 0.88));
    return blob ? { blob, ext: png ? 'png' : 'jpg', w, h } : null;
  } catch { return null; }
}

/** The same, as a data URL (the capture of a transfer sent to the `crea-devis` function). */
export async function toDataUrl(file: File, max = 1600): Promise<string | null> {
  const r = await toJpeg(file, max);
  if (!r) return null;
  return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = () => res(null); fr.readAsDataURL(r.blob); });
}
