/** Uploaded-image handling: validate type/size, keep bytes in Postgres. */

import {
  optimizeImageBytes,
  type OptimizeImageOptions,
} from "@/lib/image-optimize";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
]);

export interface UploadedImage {
  data: Uint8Array<ArrayBuffer>;
  name: string;
  contentType: string;
}

export class MediaError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
    this.name = "MediaError";
  }
}

/** Parse a multipart/form-data request carrying one image file field. */
export async function parseUploadedImage(
  request: Request,
  field = "file",
  options?: OptimizeImageOptions,
): Promise<UploadedImage> {
  const form = await request.formData().catch(() => null);
  if (!form) {
    throw new MediaError("Expected a multipart form upload.");
  }
  return parseUploadedImageFile(form.get(field), field, options);
}

export async function parseUploadedImageFile(
  value: FormDataEntryValue | null,
  field = "file",
  options?: OptimizeImageOptions,
): Promise<UploadedImage> {
  if (!(value instanceof File)) {
    throw new MediaError(`Missing "${field}" file in the upload.`);
  }
  const file = value;
  if (file.size === 0) {
    throw new MediaError("The selected image file is empty.");
  }
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new MediaError("Only PNG, JPEG, WEBP, or GIF images are supported.");
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new MediaError("Image is larger than 5 MB.");
  }
  const data = new Uint8Array(await file.arrayBuffer());
  const contentType = file.type === "image/jpg" ? "image/jpeg" : file.type;
  return optimizeUploadedImage(
    {
      data,
      name:
        file.name.replace(/[\\/\u0000-\u001f\u007f]/g, "_").slice(0, 255) ||
        "image",
      contentType,
    },
    options,
  );
}

/** Re-encode an already-decoded upload when optimization makes it smaller. */
export async function optimizeUploadedImage(
  image: UploadedImage,
  options?: OptimizeImageOptions,
): Promise<UploadedImage> {
  const result = await optimizeImageBytes(
    { data: image.data, contentType: image.contentType },
    options,
  );
  if (!result.optimized) return image;
  return { ...image, data: result.data };
}

/** Decode a base64 data-URL (or raw base64) image payload, when valid. */
export function decodeBase64Image(value: unknown): UploadedImage | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s.exec(
    value.trim(),
  );
  const contentType = match?.[1] ?? "image/png";
  const base64 = match?.[2] ?? value.trim();
  if (!ALLOWED_IMAGE_TYPES.has(contentType)) return null;
  try {
    const bytes = Buffer.from(base64, "base64");
    if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return null;
    const data = new Uint8Array(bytes);
    const normalizedContentType =
      contentType === "image/jpg" ? "image/jpeg" : contentType;
    return {
      data,
      name: "image",
      contentType: normalizedContentType,
    };
  } catch {
    return null;
  }
}

export function imageResponse(
  data: Uint8Array | Buffer | null,
  contentType: string | null | undefined,
  cacheControl = "private, max-age=3600",
): Response {
  if (!data) return new Response("Not found.", { status: 404 });
  const body = Buffer.from(data);
  return new Response(body, {
    headers: {
      "Content-Type": contentType || "application/octet-stream",
      "Content-Length": String(body.byteLength),
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
