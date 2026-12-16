import { createHash } from "node:crypto";

export const PRIVATE_IMAGE_CACHE_CONTROL =
  "private, no-cache";
export const PUBLIC_IMAGE_CACHE_CONTROL =
  "public, max-age=3600, stale-while-revalidate=86400";
export const SENSITIVE_IMAGE_CACHE_CONTROL = PRIVATE_IMAGE_CACHE_CONTROL;

export function createImageETag(
  id: string,
  updatedAt: Date,
  contentType: string,
): string {
  const version = `${id}:${updatedAt.toISOString()}:${contentType}`;
  const digest = createHash("sha256").update(version).digest("hex");
  return `"${digest}"`;
}

export function imageNotModifiedResponse(
  request: Request,
  etag: string,
  cacheControl: string,
): Response | null {
  const ifNoneMatch = request.headers.get("if-none-match");
  if (!ifNoneMatch) return null;

  const matches = ifNoneMatch.split(",").some((value) => {
    const candidate = value.trim().replace(/^W\/\s*/i, "");
    return candidate === "*" || candidate === etag;
  });
  if (!matches) return null;

  return new Response(null, {
    status: 304,
    headers: {
      ETag: etag,
      "Cache-Control": cacheControl,
    },
  });
}
