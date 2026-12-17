/**
 * Generate app icons, the circular Pharm Platform logo badge, and the
 * cropped Pharm Platform wordmark from the source JPEGs in the project root.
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
const CREAM = { r: 252, g: 251, b: 246 };
const CIRCLE_SIZE = 512;
const CIRCLE_LOGO_FILE = join(PUBLIC, "pharm-platform-logo-circle.png");

const ICON_FILES = [
  { file: join(ROOT, "app", "apple-icon.png"), size: 180, style: "opaque" },
  { file: join(PUBLIC, "apple-touch-icon.png"), size: 180, style: "opaque" },
  { file: join(PUBLIC, "favicon-16x16.png"), size: 16, style: "circle" },
  { file: join(PUBLIC, "favicon-32x32.png"), size: 32, style: "circle" },
  { file: join(PUBLIC, "icon-192.png"), size: 192, style: "circle" },
  { file: join(PUBLIC, "icon-512.png"), size: 512, style: "circle" },
  {
    file: join(PUBLIC, "icon-maskable-512.png"),
    size: 512,
    style: "opaque",
    scale: 0.76,
  },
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

function circleBadgeSvg(size) {
  const radius = Math.round(size * 0.484);
  const stroke = Math.max(2, Math.round(size * 0.0234));
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">` +
      `<defs><linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">` +
      `<stop offset="0" stop-color="#12DDE8"/>` +
      `<stop offset="1" stop-color="#0B63F6"/>` +
      `</linearGradient></defs>` +
      `<circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="#FCFBF6" ` +
      `stroke="url(#ring)" stroke-width="${stroke}"/>` +
      `</svg>`,
  );
}

/** Build the circular Pharm Platform mark used everywhere in the UI. */
async function buildCircleLogo() {
  const ribbon = await sharp(ICON_SOURCE)
    .extract({ left: 221, top: 196, width: 860, height: 860 })
    .resize(330, 330, { fit: "cover" })
    .png()
    .toBuffer();
  return sharp({
    create: {
      width: CIRCLE_SIZE,
      height: CIRCLE_SIZE,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      { input: circleBadgeSvg(CIRCLE_SIZE) },
      { input: ribbon, left: 91, top: 91 },
    ])
    .png()
    .toBuffer();
}

async function generateIcons(circleLogo) {
  const source = sharp(ICON_SOURCE);
  const metadata = await source.metadata();
  if (metadata.width !== metadata.height) {
    throw new Error("App icon source must be square.");
  }

  const icoImages = [];
  for (const { file, size, style, scale = 0.92 } of ICON_FILES) {
    let image;
    if (style === "circle") {
      image = await sharp(circleLogo)
        .resize(size, size, { fit: "contain" })
        .png()
        .toBuffer();
    } else {
      const badgeSize = Math.round(size * scale);
      const inset = Math.floor((size - badgeSize) / 2);
      const badge = await sharp(circleLogo)
        .resize(badgeSize, badgeSize, { fit: "contain" })
        .png()
        .toBuffer();
      image = await sharp({
        create: {
          width: size,
          height: size,
          channels: 4,
          background: { ...CREAM, alpha: 1 },
        },
      })
        .composite([{ input: badge, left: inset, top: inset }])
        .png()
        .toBuffer();
    }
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
  const circleLogo = await buildCircleLogo();
  writeFileSync(CIRCLE_LOGO_FILE, circleLogo);
  console.log(`wrote ${CIRCLE_LOGO_FILE.replace(ROOT, ".")} (${CIRCLE_SIZE}x${CIRCLE_SIZE})`);
  await generateIcons(circleLogo);
  await generateWordmark();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
