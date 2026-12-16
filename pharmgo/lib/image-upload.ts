// Client-side image upload hints: reject impossible files before the
// request so the reason is shown immediately (the API enforces the same
// rules).

export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const IMAGE_ACCEPT =
  "image/png,image/jpeg,image/webp,image/gif";

const ALLOWED = new Set(IMAGE_ACCEPT.split(","));

/** Human-readable problem with the selected file, or null when it is fine. */
export function validateImageFile(file: File): string | null {
  if (!ALLOWED.has(file.type)) {
    return `Unsupported format "${file.type || "unknown"}". Use PNG, JPEG, WEBP or GIF.`;
  }
  if (file.size === 0) {
    return "The selected image file is empty.";
  }
  if (file.size > IMAGE_MAX_BYTES) {
    return `Image is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is 5 MB.`;
  }
  return null;
}
