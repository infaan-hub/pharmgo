// Gateway sign-in card export: a self-contained SVG laid out like the
// on-screen Gateway card (pharmacy image, name, address/phone, QR, sign-in
// link). The card is a standard fixed size and the three blocks are spread
// with equal gaps, so every export looks the same. Pure string building so
// it can be unit-tested; the Gateway component rasterizes it to a JPG.

export const GATEWAY_CARD_W = 720;
export const GATEWAY_CARD_H = 920;

const PAD = 48;
const MIN_GAP = 28;
const IMAGE_SIZE = 128;
const QR_SIZE = 352;
const NAME_SIZE = 30;
const ADDRESS_SIZE = 19;
const LABEL_SIZE = 17;
const LINK_SIZE = 19;

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Split the sign-in URL into short monospace lines that fit the card. */
export function wrapGatewayLink(url: string, maxChars = 54): string[] {
  const lines: string[] = [];
  let rest = url;
  while (rest.length > maxChars) {
    let cut = rest.lastIndexOf("/", maxChars);
    if (cut <= 8) cut = maxChars;
    lines.push(rest.slice(0, cut + 1));
    rest = rest.slice(cut + 1);
  }
  if (rest) lines.push(rest);
  return lines.slice(0, 4);
}

export interface GatewayCardSvg {
  svg: string;
  width: number;
  height: number;
}

export function buildGatewayCardSvg(input: {
  pharmacyName: string;
  locationLine: string;
  loginUrl: string;
  qrSvg: string;
  imageDataUrl: string | null;
}): GatewayCardSvg {
  const { pharmacyName, locationLine, loginUrl, qrSvg, imageDataUrl } = input;
  const W = GATEWAY_CARD_W;
  const H = GATEWAY_CARD_H;
  const cx = W / 2;
  const linkLines = wrapGatewayLink(loginUrl);

  // Scale the QR SVG into the card without assuming it has a viewBox.
  const dims = qrSvg.match(
    /^<svg\b[^>]*\bwidth="([\d.]+)"[^>]*\bheight="([\d.]+)"/,
  );
  const qrW = dims ? Number(dims[1]) : QR_SIZE;
  const qrH = dims ? Number(dims[2]) : QR_SIZE;
  const qrScale = Math.min(QR_SIZE / qrW, QR_SIZE / qrH);

  // ---- Measure the three blocks so the gaps can be equalized ------------
  const headerH =
    (imageDataUrl ? IMAGE_SIZE + 24 : 0) +
    NAME_SIZE +
    (locationLine ? 8 + ADDRESS_SIZE : 0);
  const footerH = LABEL_SIZE + 12 + linkLines.length * 27;
  const contentH = headerH + QR_SIZE + footerH;
  const gap = Math.max(MIN_GAP, (H - PAD * 2 - contentH) / 2);

  const parts: string[] = [];
  let y = PAD;

  // ---- Header: image, name, address --------------------------------------
  if (imageDataUrl) {
    parts.push(
      `<defs><clipPath id="logoClip"><rect x="${cx - IMAGE_SIZE / 2}" y="${y}" width="${IMAGE_SIZE}" height="${IMAGE_SIZE}" rx="32"/></clipPath></defs>`,
    );
    parts.push(
      `<image href="${imageDataUrl}" x="${cx - IMAGE_SIZE / 2}" y="${y}" width="${IMAGE_SIZE}" height="${IMAGE_SIZE}" preserveAspectRatio="xMidYMid slice" clip-path="url(#logoClip)"/>`,
    );
    y += IMAGE_SIZE + 24;
  }
  parts.push(
    `<text x="${cx}" y="${y + NAME_SIZE}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="${NAME_SIZE}" font-weight="bold" fill="#10262E">${escapeXml(pharmacyName)}</text>`,
  );
  y += NAME_SIZE;
  if (locationLine) {
    y += 8;
    parts.push(
      `<text x="${cx}" y="${y + ADDRESS_SIZE}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="${ADDRESS_SIZE}" fill="#64748b">${escapeXml(locationLine)}</text>`,
    );
    y += ADDRESS_SIZE;
  }

  // ---- QR code ----------------------------------------------------------
  y += gap;
  parts.push(
    `<g transform="translate(${(W - QR_SIZE) / 2},${y}) scale(${qrScale})">${qrSvg}</g>`,
  );
  y += QR_SIZE;

  // ---- Sign-in link -----------------------------------------------------
  y += gap;
  parts.push(
    `<text x="${cx}" y="${y + LABEL_SIZE}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="${LABEL_SIZE}" font-weight="bold" letter-spacing="2" fill="#64748b">SIGN-IN LINK</text>`,
  );
  y += LABEL_SIZE + 12;
  linkLines.forEach((line, idx) => {
    parts.push(
      `<text x="${cx}" y="${y + LINK_SIZE + idx * 27}" text-anchor="middle" font-family="'Courier New', monospace" font-size="${LINK_SIZE}" fill="#10262E">${escapeXml(line)}</text>`,
    );
  });

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
    `<rect width="${W}" height="${H}" rx="36" fill="#ffffff"/>`,
    `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="35" fill="none" stroke="#d7e2e8" stroke-width="2"/>`,
    ...parts,
    `</svg>`,
  ].join("\n");
  return { svg, width: W, height: H };
}
