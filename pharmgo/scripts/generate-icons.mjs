/**
 * Generate app icons and the cropped Pharm Platform wordmark from the
 * source JPEGs in the project root.
 *
 * Run: npm run icons
 */
import sharp from "sharp";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PUBLIC = join(ROOT, "public");
const ICON_SOURCE = join(ROOT, "Pharm_platform_App icon.jpeg");
const LOGO_SOURCE = join(ROOT, "pharm-platform-logo.jpeg");
const ICON_FILES = [
  { file: join(ROOT, "app", "apple-icon.png"), size: 180 },
  { file: join(PUBLIC, "apple-touch-icon.png"), size: 180 },
  { file: join(PUBLIC, "favicon-16x16.png"), size: 16 },
  { file: join(PUBLIC, "favicon-32x32.png"), size: 32 },
  { file: join(PUBLIC, "icon-192.png"), size: 192 },
  { file: join(PUBLIC, "icon-512.png"), size: 512 },
  { file: join(PUBLIC, "icon-maskable-512.png"), size: 512, maskable: true },
];

function encodeIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);

  const entries = [];
  let offset = header.length + images.length * 16;
  for (const { size, data } of images) {
    const entry = Buffer.alloc(16);
    entry[0] = size === 256 ? 0 : size;
    entry[1] = size === 256 ? 0 : size;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += data.length;
  }
  return Buffer.concat([header, ...entries, ...images.map(({ data }) => data)]);
}

async function generateIcons() {
  const source = sharp(ICON_SOURCE);
  const metadata = await source.metadata();
  if (metadata.width !== metadata.height) {
    throw new Error("App icon source must be square.");
  }

  const icoImages = [];
  for (const { file, size, maskable } of ICON_FILES) {
    let imageSource = source.clone();
    if (maskable) {
      const safeSize = Math.round(size * 0.82);
      const padding = Math.floor((size - safeSize) / 2);
      imageSource = imageSource
        .resize(safeSize, safeSize, {
          fit: "contain",
          background: { r: 252, g: 251, b: 246 },
        })
        .extend({
          top: padding,
          bottom: size - safeSize - padding,
          left: padding,
          right: size - safeSize - padding,
          background: { r: 252, g: 251, b: 246 },
        });
    } else {
      imageSource = imageSource.resize(size, size, { fit: "cover" });
    }
    const image = await imageSource.png().toBuffer();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, image);
    if (size === 16 || size === 32) icoImages.push({ size, data: image });
    console.log(`wrote ${file.replace(ROOT, ".")} (${size}x${size})`);
  }

  const ico = encodeIco(icoImages);
  writeFileSync(join(PUBLIC, "favicon.ico"), ico);
  console.log("wrote ./public/favicon.ico");
}

async function generateWordmark() {
  const logo = await sharp(LOGO_SOURCE)
    .trim({ background: { r: 251, g: 251, b: 243 }, threshold: 12 })
    .png()
    .toBuffer();
  writeFileSync(join(PUBLIC, "pharm-platform-logo.png"), logo);
  console.log("wrote ./public/pharm-platform-logo.png");
}

async function main() {
  await generateIcons();
  await generateWordmark();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
