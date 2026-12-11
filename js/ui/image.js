// On-device logo processing: decode, scale down (never up), keep the aspect ratio,
// trim nothing, and re-encode to the smallest suitable format. No network involved.

import { isLogoDataURL, LOGO_MAX_CHARS } from '../core/backup.js';

export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const EXT = /\.(png|jpe?g|webp)$/i;

export class LogoError extends Error {
  constructor(code) { super(code); this.code = code; }
}

async function decode(file) {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(file); } catch { /* fall through to <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function hasTransparency(ctx, w, h) {
  const { data } = ctx.getImageData(0, 0, w, h);
  for (let i = 3; i < data.length; i += 4 * 3) if (data[i] < 250) return true;
  return false;
}

function encode(canvas, transparent) {
  const out = [];
  const webp = canvas.toDataURL('image/webp', 0.88);
  if (webp.startsWith('data:image/webp')) out.push(webp); // browsers without a WebP encoder return PNG
  out.push(transparent ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.9));
  return out.sort((a, b) => a.length - b.length)[0];
}

/**
 * Turn a picked file into a compact logo data URL.
 * The longest side is at most `max` px (sharp at 2–3× the 36 px tile and in 2× PDF pages).
 * @returns {Promise<{ dataURL: string, width: number, height: number, bytes: number }>}
 */
export async function compressLogo(file, { max = 256 } = {}) {
  if (!file) throw new LogoError('none');
  const okType = LOGO_TYPES.includes(file.type) || (!file.type && EXT.test(file.name || ''));
  if (!okType) throw new LogoError('type');
  let src;
  try { src = await decode(file); } catch { throw new LogoError('decode'); }
  const sw = src.width, sh = src.height;
  if (!sw || !sh) throw new LogoError('decode');

  for (const limit of [max, 192, 128, 96]) {
    const scale = Math.min(1, limit / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * scale));
    const h = Math.max(1, Math.round(sh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, w, h);
    const dataURL = encode(canvas, hasTransparency(ctx, w, h));
    if (dataURL.length <= LOGO_MAX_CHARS && isLogoDataURL(dataURL)) {
      src.close?.();
      return { dataURL, width: w, height: h, bytes: Math.round((dataURL.length - dataURL.indexOf(',') - 1) * 0.75) };
    }
  }
  src.close?.();
  throw new LogoError('size');
}
