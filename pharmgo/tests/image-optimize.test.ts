import { describe, expect, it } from "vitest";
import {
  DEFAULT_IMAGE_MAX_DIMENSION,
  optimizeImageBytes,
  PRESCRIPTION_IMAGE_MAX_DIMENSION,
} from "@/lib/image-optimize";

async function sharpInstance() {
  const mod = await import("sharp");
  return mod.default;
}

function solidCreate(width: number, height: number) {
  return {
    create: {
      width,
      height,
      channels: 3 as const,
      background: { r: 120, g: 140, b: 160 },
    },
  };
}

describe("optimizeImageBytes", () => {
  it("leaves tiny payloads unchanged", async () => {
    const tiny = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const result = await optimizeImageBytes({
      data: tiny,
      contentType: "image/png",
    });
    expect(result.optimized).toBe(false);
    expect(Array.from(result.data)).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });

  it("leaves GIF payloads unchanged (animation)", async () => {
    const sharp = await sharpInstance();
    const gif = await sharp(solidCreate(64, 64))
      .gif()
      .toBuffer();
    const result = await optimizeImageBytes({
      data: new Uint8Array(gif),
      contentType: "image/gif",
    });
    expect(result.optimized).toBe(false);
    expect(Array.from(result.data)).toEqual(Array.from(gif));
  });

  it("re-encodes a large JPEG smaller and keeps the content type", async () => {
    const sharp = await sharpInstance();
    const width = 800;
    const height = 600;
    const pixels = Buffer.alloc(width * height * 3);
    for (let i = 0; i < pixels.length; i += 3) {
      pixels[i] = (i * 7) % 256;
      pixels[i + 1] = (i * 13) % 256;
      pixels[i + 2] = (i * 29) % 256;
    }
    const source = await sharp(pixels, { raw: { width, height, channels: 3 } })
      .jpeg({ quality: 100 })
      .toBuffer();
    expect(source.byteLength).toBeGreaterThan(16 * 1024);

    const result = await optimizeImageBytes({
      data: new Uint8Array(source),
      contentType: "image/jpeg",
    });
    expect(result.optimized).toBe(true);
    expect(result.data.byteLength).toBeLessThan(source.byteLength);
    // The re-encoded payload is still JPEG.
    const meta = await sharp(result.data).metadata();
    expect(meta.format).toBe("jpeg");
  });

  it("downscales oversized images inside maxDimension", async () => {
    const sharp = await sharpInstance();
    const source = await sharp(solidCreate(2400, 1200))
      .jpeg({ quality: 95 })
      .toBuffer();

    const result = await optimizeImageBytes(
      { data: new Uint8Array(source), contentType: "image/jpeg" },
      { maxDimension: DEFAULT_IMAGE_MAX_DIMENSION },
    );
    expect(result.optimized).toBe(true);
    const meta = await sharp(result.data).metadata();
    expect(meta.width!).toBeLessThanOrEqual(DEFAULT_IMAGE_MAX_DIMENSION);
    expect(meta.height!).toBeLessThanOrEqual(DEFAULT_IMAGE_MAX_DIMENSION);
  });

  it("supports the prescription dimension override", () => {
    expect(PRESCRIPTION_IMAGE_MAX_DIMENSION).toBe(2000);
  });
});
