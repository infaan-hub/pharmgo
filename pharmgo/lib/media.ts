/** Uploaded-image handling: validate type/size, keep bytes in Postgres. */

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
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

export async function parseUploadedImageFile(
  value: FormDataEntryValue | null,
  field = "file",
): Promise<UploadedImage> {
  if (!(value instanceof File)) {
    throw new MediaError(`Missing "${field}" file in the upload.`);
  }
  if (value.size === 0) {
    throw new MediaError("The selected image file is empty.");
  }
  if (!ALLOWED_IMAGE_TYPES.has(value.type)) {
    throw new MediaError("Only PNG, JPEG, WEBP, or GIF images are supported.");
  }
  if (value.size > MAX_IMAGE_BYTES) {
    throw new MediaError("Image is larger than 4 MB.");
  }
  return {
    data: new Uint8Array(await value.arrayBuffer()),
    name: value.name.slice(0, 255),
    contentType: value.type,
  };
}

/** Parse a multipart/form-data request carrying one image file field. */
export async function parseUploadedImage(
  request: Request,
  field = "file",
): Promise<UploadedImage> {
  const form = await request.formData().catch(() => null);
  if (!form) {
    throw new MediaError("Expected a multipart form upload.");
  }
  return parseUploadedImageFile(form.get(field), field);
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
    const data = new Uint8Array(new ArrayBuffer(bytes.length));
    data.set(bytes);
    if (data.length === 0 || data.length > MAX_IMAGE_BYTES) return null;
    return { data, name: "image", contentType };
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
  return new Response(Buffer.from(data), {
    headers: {
      "Content-Type": contentType || "application/octet-stream",
      "Cache-Control": cacheControl,
    },
  });
}
