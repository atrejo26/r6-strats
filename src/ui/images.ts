// Making pictures small enough to keep: a slide's screenshot is redrawn at most 1600 pixels wide
// as a JPEG (or kept as it is when the browser can't redraw it and it's small enough already).
// Also turns a kept picture back into an address an <img> can show.
import { keepable, type StoredImage } from '../model/assets';

const MAX_SIDE = 1600;

export async function shrinkImage(img: StoredImage): Promise<StoredImage | null> {
  try {
    if (typeof OffscreenCanvas === 'undefined') throw new Error('no OffscreenCanvas');
    const bitmap = await createImageBitmap(new Blob([img.bytes as BlobPart], { type: img.type }));
    const k = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k)));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
    const out = { type: 'image/jpeg', bytes: new Uint8Array(await blob.arrayBuffer()) };
    return keepable(out) ? out : null;
  } catch {
    return keepable(img) ? img : null;
  }
}

/** An address for a kept picture; revoke it when the picture leaves the page. */
export function imageUrlOf(img: StoredImage): string {
  return URL.createObjectURL(new Blob([img.bytes as BlobPart], { type: img.type }));
}
