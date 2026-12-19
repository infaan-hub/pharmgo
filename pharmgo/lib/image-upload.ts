// Client-side image upload hints: reject impossible files before the
// request so the reason is shown immediately (the API enforces the same
// rules). Large photos are downsized/compressed in the browser when canvas
// re-encoding works; otherwise the validated original is uploaded and the
// server optimizer trims it.

export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const IMAGE_UPLOAD_TARGET_BYTES = 700 * 1024;
const IMAGE_UPLOAD_MAX_DIMENSION = 2000;
export const IMAGE_ACCEPT =
  "image/png,image/jpeg,image/jpg,image/webp,image/gif";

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

function buildCompressedFile(file: File, blob: Blob): File {
  const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
  const extension =
    blob.type === "image/jpeg"
      ? "jpg"
      : blob.type.split("/")[1] || "webp";
  return new File([blob], `${baseName}.${extension}`, {
    type: blob.type,
    lastModified: file.lastModified,
  });
}

export async function appendImageFile(
  form: FormData,
  file: File,
): Promise<void> {
  const problem = validateImageFile(file);
  if (problem) throw new Error(problem);

  // Keep GIFs untouched so animation survives; small files are already fast.
  if (file.size <= IMAGE_UPLOAD_TARGET_BYTES || file.type === "image/gif") {
    form.append("file", file);
    return;
  }

  try {
    const bitmap = await createImageBitmap(file);
    try {
      const canvas = document.createElement("canvas");
      const scale = Math.min(
        1,
        IMAGE_UPLOAD_MAX_DIMENSION / Math.max(bitmap.width, bitmap.height),
      );
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Could not prepare this image for upload.");

      for (const reduction of [1, 0.8, 0.65, 0.5, 0.4]) {
        canvas.width = Math.max(
          1,
          Math.round(bitmap.width * scale * reduction),
        );
        canvas.height = Math.max(
          1,
          Math.round(bitmap.height * scale * reduction),
        );
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

        for (const quality of [0.86, 0.74, 0.62]) {
          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, "image/webp", quality),
          );
          if (
            blob &&
            blob.size > 0 &&
            blob.size < file.size &&
            blob.size <= IMAGE_UPLOAD_TARGET_BYTES
          ) {
            form.append("file", buildCompressedFile(file, blob));
            return;
          }
        }
      }
    } finally {
      bitmap.close();
    }
  } catch {
    // Canvas/image decoding unavailable — the server optimizer handles the
    // original (still within the 5 MB limit validated above).
  }

  form.append("file", file);
}
