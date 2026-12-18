// Gateway sign-in card export: a self-contained SVG with the pharmacy
// identity, the QR code, and the sign-in link. Pure string building so it
// can be unit-tested; the Gateway component supplies the data (and inlines
// the authenticated pharmacy image as a data URL).

export const GATEWAY_CARD_W = 640;
export const GATEWAY_CARD_H = 860;

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Split the sign-in URL into short monospace lines that fit the card. */
export function wrapGatewayLink(url: string, maxChars = 46): string[] {
  const lines: string[] = [];
  let rest = url;
  while (rest.length > maxChars) {
    let cut = rest.lastIndexOf("/", maxChars);
    if (cut <= 8) cut = maxChars;
    lines.push(rest.slice(0, cut + 1));
    rest = rest.slice(cut + 1);
  }
  if (rest) lines.push(rest);
  return lines.slice(0, 3);
}

export function buildGatewayCardSvg(input: {
  pharmacyName: string;
  locationLine: string;
  loginUrl: string;
  qrSvg: string;
  imageDataUrl: string | null;
}): string {
  const { pharmacyName, locationLine, loginUrl, qrSvg, imageDataUrl } = input;
  const W = GATEWAY_CARD_W;
  const H = GATEWAY_CARD_H;
  const qrSize = 340;
  const qrX = (W - qrSize) / 2;
  const qrY = 268;
  const linkLines = wrapGatewayLink(loginUrl);
  const linkBoxH = linkLines.length * 28 + 44;
  const linkBoxY = 700;

  // Scale the QR SVG into the card without assuming it has a viewBox.
  const dims = qrSvg.match(
    /^<svg\b[^>]*\bwidth="([\d.]+)"[^>]*\bheight="([\d.]+)"/,
  );
  const qrW = dims ? Number(dims[1]) : qrSize;
  const qrH = dims ? Number(dims[2]) : qrSize;
  const qrScale = Math.min(qrSize / qrW, qrSize / qrH);

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
  );
  parts.push(`<rect width="${W}" height="${H}" rx="32" fill="#ffffff"/>`);
  parts.push(
    `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="31" fill="none" stroke="#d7e2e8" stroke-width="2"/>`,
  );
  if (imageDataUrl) {
    parts.push(
      `<defs><clipPath id="logoClip"><rect x="${W / 2 - 44}" y="48" width="88" height="88" rx="22"/></clipPath></defs>`,
    );
    parts.push(
      `<image href="${imageDataUrl}" x="${W / 2 - 44}" y="48" width="88" height="88" preserveAspectRatio="xMidYMid slice" clip-path="url(#logoClip)"/>`,
    );
  }
  parts.push(
    `<text x="${W / 2}" y="176" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="30" font-weight="bold" fill="#10262E">${escapeXml(pharmacyName)}</text>`,
  );
  if (locationLine) {
    parts.push(
      `<text x="${W / 2}" y="208" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="17" fill="#64748b">${escapeXml(locationLine)}</text>`,
    );
  }
  parts.push(
    `<line x1="48" y1="238" x2="${W - 48}" y2="238" stroke="#d7e2e8" stroke-width="1.5"/>`,
  );
  parts.push(`<g transform="translate(${qrX},${qrY}) scale(${qrScale})">${qrSvg}</g>`);
  parts.push(
    `<text x="${W / 2}" y="${qrY + qrSize + 44}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="19" font-weight="bold" fill="#10262E">Scan to sign in</text>`,
  );
  parts.push(
    `<rect x="48" y="${linkBoxY}" width="${W - 96}" height="${linkBoxH}" rx="16" fill="#f1f6f9" stroke="#d7e2e8"/>`,
  );
  parts.push(
    `<text x="${W / 2}" y="${linkBoxY + 26}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="12" font-weight="bold" letter-spacing="2" fill="#64748b">SIGN-IN LINK</text>`,
  );
  linkLines.forEach((line, idx) => {
    parts.push(
      `<text x="${W / 2}" y="${linkBoxY + 54 + idx * 28}" text-anchor="middle" font-family="'Courier New', monospace" font-size="17" fill="#10262E">${escapeXml(line)}</text>`,
    );
  });
  parts.push(
    `<text x="${W / 2}" y="${H - 26}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="13" font-weight="bold" letter-spacing="4" fill="#94a3b8">PHARMGO</text>`,
  );
  parts.push(`</svg>`);
  return parts.join("\n");
}
