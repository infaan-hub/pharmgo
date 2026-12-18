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
    const svg = buildGatewayCardSvg({
      pharmacyName: "PharmGo Pharmacy",
      locationLine: "Stone Town, Zanzibar · +255700000001",
      loginUrl,
      qrSvg: QR,
      imageDataUrl: "data:image/png;base64,AAAA",
    });
    expect(svg.startsWith(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${GATEWAY_CARD_W}" height="${GATEWAY_CARD_H}"`,
    )).toBe(true);
    expect(svg.endsWith("</svg>")).toBe(true);
    expect(svg).toContain("PharmGo Pharmacy");
    expect(svg).toContain("Stone Town, Zanzibar");
    expect(svg).toContain("SIGN-IN LINK");
    expect(svg).toContain(loginUrl);
    expect(svg).toContain("<image href=\"data:image/png;base64,AAAA\"");
    // The QR is wrapped in a scaling group, not pasted at its native size.
    expect(svg).toMatch(/<g transform="translate\([^)]+\) scale\([\d.]+\)"><svg/);
  });

  it("omits the image element and location line when absent", () => {
    const svg = buildGatewayCardSvg({
      pharmacyName: "Taveta pharmacy",
      locationLine: "",
      loginUrl: "http://localhost:3000/login/2",
      qrSvg: QR,
      imageDataUrl: null,
    });
    expect(svg).not.toContain("<image");
    expect(svg).toContain("Taveta pharmacy");
  });

  it("escapes XML entities in the pharmacy name", () => {
    const svg = buildGatewayCardSvg({
      pharmacyName: "Ali & Sons <Pharmacy>",
      locationLine: "",
      loginUrl: "http://localhost:3000/login/3",
      qrSvg: QR,
      imageDataUrl: null,
    });
    expect(svg).toContain("Ali &amp; Sons &lt;Pharmacy&gt;");
    expect(svg).not.toContain("Ali & Sons");
  });

  it("wraps long sign-in links onto several lines", () => {
    const url = `http://localhost:3000/login/1234567890/${"x".repeat(80)}`;
    const lines = wrapGatewayLink(url);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.length).toBeLessThanOrEqual(3);
    expect(lines.join("")).toBe(url);
  });

  it("escapes quotes and angle brackets", () => {
    expect(escapeXml(`a "b" <c> & d`)).toBe("a &quot;b&quot; &lt;c&gt; &amp; d");
  });
});
