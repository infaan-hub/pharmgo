// Server-side image normalization: auto-orient, downscale oversized
// uploads, and re-encode with sharp when it makes stored bytes smaller.
//
// Best-effort by design: animated GIFs, tiny payloads, invalid images, or a
// runtime without sharp all fall back to the original upload unchanged, so
// uploads never fail because optimization could not help.

export const IMAGE_OPTIMIZE_MIN_BYTES = 16 * 1024;
export const DEFAULT_IMAGE_MAX_DIMENSION = 1600;
export const PRESCRIPTION_IMAGE_MAX_DIMENSION = 2000;

const OPTIMIZABLE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export interface OptimizeImageInput {
  data: Uint8Array;
  contentType: string;
}

export interface OptimizeImageOptions {
  /** Longest edge in pixels; smaller images are never enlarged. */
  maxDimension?: number;
  /** Payloads below this size are stored as-is. */
  minBytes?: number;
}

export interface OptimizedImage {
  data: Uint8Array<ArrayBuffer>;
  optimized: boolean;
}

function arrayBufferView(data: Uint8Array): Uint8Array<ArrayBuffer> {
  if (data.buffer instanceof ArrayBuffer) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return copy;
}

export async function optimizeImageBytes(
  input: OptimizeImageInput,
  options: OptimizeImageOptions = {},
): Promise<OptimizedImage> {
  const original = input.data;
  const contentType =
    input.contentType === "image/jpg" ? "image/jpeg" : input.contentType;
  const minBytes = Math.max(0, options.minBytes ?? IMAGE_OPTIMIZE_MIN_BYTES);
  const maxDimension = Math.max(
    1,
    options.maxDimension ?? DEFAULT_IMAGE_MAX_DIMENSION,
  );

  if (!OPTIMIZABLE_TYPES.has(contentType) || original.byteLength < minBytes) {
    return { data: arrayBufferView(original), optimized: false };
  }

  try {
    const sharp = (await import("sharp")).default;
    let pipeline = sharp(Buffer.from(original), {
      failOn: "error",
      limitInputPixels: 40_000_000,
    })
      .rotate()
      .resize({
        width: maxDimension,
        height: maxDimension,
        fit: "inside",
        withoutEnlargement: true,
      });

    if (contentType === "image/jpeg") {
      pipeline = pipeline.jpeg({ quality: 82, mozjpeg: true });
    } else if (contentType === "image/png") {
      pipeline = pipeline.png({
        compressionLevel: 9,
        adaptiveFiltering: true,
        effort: 5,
      });
    } else {
      pipeline = pipeline.webp({ quality: 82, effort: 4 });
    }

    const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
    if (
      !info.width ||
      !info.height ||
      data.byteLength === 0 ||
      data.byteLength >= original.byteLength
    ) {
      return { data: arrayBufferView(original), optimized: false };
    }

    return { data: new Uint8Array(data), optimized: true };
  } catch {
    return { data: arrayBufferView(original), optimized: false };
  }
}
