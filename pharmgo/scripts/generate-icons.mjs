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
const ICON_SOURCE = join(ROOT, "Pharm_platform_App icon_.jpeg");
const LOGO_SOURCE = join(ROOT, "pharm_platform_logo.jpeg");
const CIRCLE_SIZE = 512;
const CIRCLE_LOGO_FILE = join(PUBLIC, "pharm-platform-logo-circle.png");
// Mark bounding box inside the trimmed logo (mark above the wordmark).
const LOGO_MARK = { left: 153, top: 1, width: 352, height: 342 };
// The mark is drawn zoomed out inside the circle so it reads clearly.
const CIRCLE_MARK_SIZE = 300;
// Mark bounding box inside the app icon source, and how much of the icon
// canvas the mark should fill once normalized (it is tiny in the source).
const APP_MARK = { left: 416, top: 398, width: 426, height: 407 };
const APP_MARK_RATIO = 0.64;

const ICON_FILES = [
  { file: join(ROOT, "app", "apple-icon.png"), size: 180, style: "opaque", scale: 1 },
  { file: join(PUBLIC, "apple-touch-icon.png"), size: 180, style: "opaque", scale: 1 },
  { file: join(PUBLIC, "favicon-16x16.png"), size: 16, style: "circle" },
  { file: join(PUBLIC, "favicon-32x32.png"), size: 32, style: "circle" },
  { file: join(PUBLIC, "icon-192.png"), size: 192, style: "opaque", scale: 1 },
  { file: join(PUBLIC, "icon-512.png"), size: 512, style: "opaque", scale: 1 },
  {
    file: join(PUBLIC, "icon-maskable-512.png"),
    size: 512,
    style: "opaque",
    scale: 0.8,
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
      `<stop offset="1" stop-color="#52D14E"/>` +
      `</linearGradient></defs>` +
      `<circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="#FFFFFF" ` +
      `stroke="url(#ring)" stroke-width="${stroke}"/>` +
      `</svg>`,
  );
}

/** Build the circular Pharm Platform mark used everywhere in the UI. */
async function buildCircleLogo() {
  // The logo's mark, zoomed out inside the circle so it fits with margin.
  const resized = await sharp(LOGO_SOURCE)
    .trim({ background: { r: 255, g: 255, b: 255 }, threshold: 20 })
    .extract(LOGO_MARK)
    .resize(CIRCLE_MARK_SIZE, CIRCLE_MARK_SIZE, {
      fit: "contain",
      background: { r: 255, g: 255, b: 255, alpha: 0 },
    })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  // The JPEG has no transparency: knock its near-white background out so
  // the mark blends into the white circle.
  const px = resized.data;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i] > 235 && px[i + 1] > 235 && px[i + 2] > 235) px[i + 3] = 0;
  }
  const mark = await sharp(px, {
    raw: { width: resized.info.width, height: resized.info.height, channels: 4 },
  })
    .png()
    .toBuffer();
  const offset = Math.round((CIRCLE_SIZE - CIRCLE_MARK_SIZE) / 2);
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
      { input: mark, left: offset, top: offset },
    ])
    .png()
    .toBuffer();
}

/** The app-icon JPEG's own background color (sampled from its corner). */
async function sourceBackground() {
  const { data } = await sharp(ICON_SOURCE)
    .extract({ left: 0, top: 0, width: 8, height: 8 })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { r: data[0], g: data[1], b: data[2] };
}

/** The app-icon mark normalized to a readable size on a square canvas. */
async function buildAppIcon(size, ratio = APP_MARK_RATIO) {
  const bg = await sourceBackground();
  const inner = Math.round(size * ratio);
  const mark = await sharp(ICON_SOURCE)
    .extract(APP_MARK)
    .resize(inner, inner, {
      fit: "contain",
      background: { ...bg, alpha: 1 },
    })
    .png()
    .toBuffer();
  const inset = Math.floor((size - inner) / 2);
  return sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { ...bg, alpha: 1 },
    },
  })
    .composite([{ input: mark, left: inset, top: inset }])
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
  for (const { file, size, style, scale = 1 } of ICON_FILES) {
    const image =
      style === "circle"
        ? await sharp(circleLogo)
            .resize(size, size, { fit: "contain" })
            .png()
            .toBuffer()
        : // The app icon itself, normalized; scale leaves a maskable safe zone.
          await buildAppIcon(size, APP_MARK_RATIO * scale);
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
