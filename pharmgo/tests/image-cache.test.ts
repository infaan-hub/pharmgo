import { describe, expect, it } from "vitest";
import {
  createImageETag,
  imageNotModifiedResponse,
} from "@/lib/image-cache";

describe("image cache validators", () => {
  const updatedAt = new Date("2025-01-02T03:04:05.000Z");
  const etag = createImageETag("42", updatedAt, "image/jpeg");

  it("creates a stable validator that changes with image metadata", () => {
    expect(createImageETag("42", updatedAt, "image/jpeg")).toBe(etag);
    expect(createImageETag("42", updatedAt, "image/png")).not.toBe(etag);
    expect(
      createImageETag("42", new Date(updatedAt.getTime() + 1), "image/jpeg"),
    ).not.toBe(etag);
  });

  it("returns 304 for matching, weak, and wildcard validators", () => {
    for (const header of [etag, `W/${etag}`, `"other", ${etag}`, "*"]) {
      const response = imageNotModifiedResponse(
        new Request("https://example.test/image", {
          headers: { "If-None-Match": header },
        }),
        etag,
        "private, no-cache",
      );
      expect(response?.status).toBe(304);
      expect(response?.headers.get("ETag")).toBe(etag);
    }
  });

  it("does not return 304 for a different validator", () => {
    const response = imageNotModifiedResponse(
      new Request("https://example.test/image", {
        headers: { "If-None-Match": '"different"' },
      }),
      etag,
      "private, no-cache",
    );
    expect(response).toBeNull();
  });
});
