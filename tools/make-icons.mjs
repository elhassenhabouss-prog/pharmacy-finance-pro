// Rasterize the app mark to PNG without any dependency (supersampled coverage + zlib).
// Usage: node tools/make-icons.mjs
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const GREEN = hex('#102B25');
const IVORY = hex('#F5F3ED');
const SOFT = hex('#C4E5B5');

// Shapes in a 64-unit space.
function shapes(maskable) {
  if (maskable) {
    return { radius: 0, bars: [[22, 27.5, 42, 3.6 / 2], [22, 36.5, 42, 3.6 / 2]], dot: [42, 36.5, 3.6] };
  }
  return { radius: 16, bars: [[18, 26, 46, 2.5], [18, 38, 46, 2.5]], dot: [46, 38, 5] };
}

function inRoundRect(x, y, r) {
  if (r === 0) return x >= 0 && y >= 0 && x <= 64 && y <= 64;
  const cx = Math.min(Math.max(x, r), 64 - r);
  const cy = Math.min(Math.max(y, r), 64 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}
function inCapsule(x, y, [x1, yy, x2, hw]) {
  const px = Math.min(Math.max(x, x1), x2);
  return (x - px) ** 2 + (y - yy) ** 2 <= hw * hw;
}

function render(size, maskable) {
  const S = 4; // supersampling
  const sh = shapes(maskable);
  const px = Buffer.alloc(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sj = 0; sj < S; sj++) {
        for (let si = 0; si < S; si++) {
          const x = ((i + (si + 0.5) / S) / size) * 64;
          const y = ((j + (sj + 0.5) / S) / size) * 64;
          if (!inRoundRect(x, y, sh.radius)) continue;
          let c = GREEN;
          if (sh.bars.some((bar) => inCapsule(x, y, bar))) c = IVORY;
          const [dx, dy, dr] = sh.dot;
          if ((x - dx) ** 2 + (y - dy) ** 2 <= dr * dr) c = SOFT;
          r += c[0]; g += c[1]; b += c[2]; a += 255;
        }
      }
      const n = S * S;
      const o = (j * size + i) * 4;
      const cov = a / 255;
      px[o] = cov ? Math.round(r / cov) : 0;
      px[o + 1] = cov ? Math.round(g / cov) : 0;
      px[o + 2] = cov ? Math.round(b / cov) : 0;
      px[o + 3] = Math.round(a / n);
    }
  }
  return encodePNG(size, size, px);
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePNG(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = new URL('../icons/', import.meta.url);
writeFileSync(new URL('icon-192.png', out), render(192, false));
writeFileSync(new URL('icon-512.png', out), render(512, false));
writeFileSync(new URL('maskable-512.png', out), render(512, true));
console.log('icons written');
