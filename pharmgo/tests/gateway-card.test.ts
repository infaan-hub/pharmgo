import { describe, expect, it } from "vitest";
import {
  GATEWAY_CARD_H,
  GATEWAY_CARD_W,
  buildGatewayCardSvg,
  escapeXml,
  wrapGatewayLink,
} from "@/lib/gateway-card";

const QR = '<svg xmlns="http://www.w3.org/2000/svg" width="210" height="210"><rect width="210" height="210" fill="#fff"/><path d="M0 0h30v30H0z"/></svg>';

describe("gateway sign-in card SVG", () => {
  it("includes the pharmacy identity, QR, and sign-in link", () => {
    const loginUrl = "http://localhost:3000/login/1";
    const card = buildGatewayCardSvg({
      pharmacyName: "PharmGo Pharmacy",
      locationLine: "Stone Town, Zanzibar · +255700000001",
      loginUrl,
      qrSvg: QR,
      imageDataUrl: "data:image/png;base64,AAAA",
    });
    expect(card.width).toBe(GATEWAY_CARD_W);
    expect(card.height).toBeGreaterThan(400);
    expect(
      card.svg.startsWith(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${GATEWAY_CARD_W}" height="${card.height}"`,
      ),
    ).toBe(true);
    expect(card.svg.endsWith("</svg>")).toBe(true);
    expect(card.svg).toContain("PharmGo Pharmacy");
    expect(card.svg).toContain("Stone Town, Zanzibar");
    expect(card.svg).toContain("SIGN-IN LINK");
    expect(card.svg).toContain(loginUrl);
    expect(card.svg).toContain('<image href="data:image/png;base64,AAAA"');
    // The QR is wrapped in a scaling group, not pasted at its native size.
    expect(card.svg).toMatch(/<g transform="translate\([^)]+\) scale\([\d.]+\)"><svg/);
  });

  it("omits the image element and location line when absent", () => {
    const card = buildGatewayCardSvg({
      pharmacyName: "Taveta pharmacy",
      locationLine: "",
      loginUrl: "http://localhost:3000/login/2",
      qrSvg: QR,
      imageDataUrl: null,
    });
    expect(card.svg).not.toContain("<image");
    expect(card.svg).toContain("Taveta pharmacy");
  });

  it("escapes XML entities in the pharmacy name", () => {
    const card = buildGatewayCardSvg({
      pharmacyName: "Ali & Sons <Pharmacy>",
      locationLine: "",
      loginUrl: "http://localhost:3000/login/3",
      qrSvg: QR,
      imageDataUrl: null,
    });
    expect(card.svg).toContain("Ali &amp; Sons &lt;Pharmacy&gt;");
    expect(card.svg).not.toContain("Ali & Sons");
  });

  it("keeps a standard card size regardless of link length", () => {
    const shortUrl = "http://localhost:3000/login/3";
    const longUrl = `http://localhost:3000/login/1234567890/${"x".repeat(200)}`;
    const base = {
      pharmacyName: "Pharmacy",
      locationLine: "",
      qrSvg: QR,
      imageDataUrl: null,
    };
    const shortCard = buildGatewayCardSvg({ ...base, loginUrl: shortUrl });
    const longCard = buildGatewayCardSvg({ ...base, loginUrl: longUrl });
    expect(shortCard.width).toBe(GATEWAY_CARD_W);
    expect(shortCard.height).toBe(GATEWAY_CARD_H);
    expect(longCard.width).toBe(GATEWAY_CARD_W);
    expect(longCard.height).toBe(GATEWAY_CARD_H);
  });

  it("wraps long sign-in links onto several lines", () => {
    const url = `http://localhost:3000/login/1234567890/${"x".repeat(80)}`;
    const lines = wrapGatewayLink(url);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.length).toBeLessThanOrEqual(4);
    expect(lines.join("")).toBe(url);
  });

  it("escapes quotes and angle brackets", () => {
    expect(escapeXml(`a "b" <c> & d`)).toBe("a &quot;b&quot; &lt;c&gt; &amp; d");
  });
});
