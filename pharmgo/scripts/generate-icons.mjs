/**
 * Generate static app icons (PNG) with zero dependencies.
 *
 * Produces:
 *   - app/apple-icon.png   180x180  full-bleed (iOS applies its own rounded mask)
 *   - public/icon-192.png  192x192  rounded + transparent corners, maskable
 *   - public/icon-512.png  512x512  rounded + transparent corners, maskable
 *
 * Design mirrors app/icon.svg: primary (#4caf50) tile with a white health "plus".
 * Maskable icons keep the mark inside the center safe zone.
 *
 * Run: npm run icons
 */
import { deflateSync, inflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const BG = [0x4c, 0xaf, 0x50]; // --color-primary (marketplace green)
const MARK = [0xff, 0xff, 0xff];

/* ------------------------------- PNG encoding ------------------------------ */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([length, typeBuf, data, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: truecolor RGBA
  ihdr[10] = 0; // deflate
  ihdr[11] = 0; // adaptive filtering
  ihdr[12] = 0; // no interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter type 0 (None) per scanline
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Structural self-check: dimensions, chunk CRCs, and IDAT raw length. */
function assertValidPng(png, expected) {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i += 1) {
    if (png[i] !== signature[i]) throw new Error("invalid PNG signature");
  }
  let offset = 8;
  const idat = [];
  let dims = { width: 0, height: 0 };
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.toString("ascii", offset + 4, offset + 8);
    const data = png.subarray(offset + 8, offset + 8 + length);
    const crcStored = png.readUInt32BE(offset + 8 + length);
    if (crc32(Buffer.concat([Buffer.from(type, "ascii"), data])) !== crcStored) {
      throw new Error(`CRC mismatch in ${type}`);
    }
    if (type === "IHDR") {
      dims = { width: data.readUInt32BE(0), height: data.readUInt32BE(4) };
      if (data[9] !== 6) throw new Error("expected RGBA color type");
    } else if (type === "IDAT") {
      idat.push(data);
    }
    offset += 12 + length;
  }
  if (dims.width !== expected || dims.height !== expected) {
    throw new Error(`bad size ${dims.width}x${dims.height}`);
  }
  const raw = inflateSync(Buffer.concat(idat));
  if (raw.length !== (expected * 4 + 1) * expected) {
    throw new Error("bad IDAT length");
  }
}

/* ------------------------------- Rasterizer -------------------------------- */

function makeTile(size, { rounded, radiusRatio }) {
  const rgba = Buffer.alloc(size * size * 4, 0);
  const r = Math.round(size * radiusRatio);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const arm = size * 0.3; // half-length of the plus
  const thickness = size * 0.14;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;
      let inside = true;
      if (rounded) {
        const qx = Math.max(r - x, 0, x - (size - 1 - r));
        const qy = Math.max(r - y, 0, y - (size - 1 - r));
        inside = qx * qx + qy * qy <= r * r;
      }
      if (!inside) continue; // transparent corner

      const dx = Math.abs(x - cx);
      const dy = Math.abs(y - cy);
      const isMark =
        (dx <= thickness / 2 && dy <= arm) || (dy <= thickness / 2 && dx <= arm);
      const color = isMark ? MARK : BG;
      rgba[i] = color[0];
      rgba[i + 1] = color[1];
      rgba[i + 2] = color[2];
      rgba[i + 3] = 255;
    }
  }
  return rgba;
}

/* --------------------------------- Main ------------------------------------ */

const targets = [
  { file: join(ROOT, "app", "apple-icon.png"), size: 180, rounded: false },
  { file: join(ROOT, "public", "apple-touch-icon.png"), size: 180, rounded: false },
  { file: join(ROOT, "public", "favicon-16x16.png"), size: 16, rounded: true },
  { file: join(ROOT, "public", "favicon-32x32.png"), size: 32, rounded: true },
  { file: join(ROOT, "public", "icon-192.png"), size: 192, rounded: true },
  { file: join(ROOT, "public", "icon-512.png"), size: 512, rounded: true },
  { file: join(ROOT, "public", "icon-maskable-512.png"), size: 512, rounded: false },
];

for (const target of targets) {
  const rgba = makeTile(target.size, { rounded: target.rounded, radiusRatio: 0.22 });
  const png = encodePng(target.size, target.size, rgba);
  assertValidPng(png, target.size);
  mkdirSync(dirname(target.file), { recursive: true });
  writeFileSync(target.file, png);
  console.log(
    `wrote ${target.file.replace(ROOT, ".")} (${target.size}x${target.size}, ${png.length} bytes)`,
  );
}

console.log("icons: done");
