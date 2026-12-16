import { describe, expect, it } from "vitest";
import {
  MAX_IMAGE_BYTES,
  MediaError,
  parseUploadedImageFile,
} from "@/lib/media";

describe("parseUploadedImageFile", () => {
  it("reads supported image bytes and preserves file metadata", async () => {
    const file = new File([new Uint8Array([1, 2, 3])], "scan.png", {
      type: "image/png",
    });

    await expect(parseUploadedImageFile(file)).resolves.toEqual({
      data: new Uint8Array([1, 2, 3]),
      name: "scan.png",
      contentType: "image/png",
    });
  });

  it("rejects unsupported image types", async () => {
    const file = new File(["not an image"], "scan.pdf", {
      type: "application/pdf",
    });

    await expect(parseUploadedImageFile(file)).rejects.toThrow(
      "Only PNG, JPEG, WEBP, or GIF images are supported.",
    );
  });

  it("rejects images that exceed the upload limit", async () => {
    const file = new File(
      [new Uint8Array(MAX_IMAGE_BYTES + 1)],
      "large.png",
      { type: "image/png" },
    );

    await expect(parseUploadedImageFile(file)).rejects.toBeInstanceOf(
      MediaError,
    );
  });
});
