import { describe, expect, it } from "vitest";
import {
  IMAGE_ACCEPT,
  validateImageFile,
} from "@/lib/image-upload";

describe("image upload validation", () => {
  it("accepts jpg MIME values supported by the upload API", () => {
    const file = new File(["image bytes"], "photo.jpg", {
      type: "image/jpg",
    });

    expect(IMAGE_ACCEPT).toContain("image/jpg");
    expect(validateImageFile(file)).toBeNull();
  });
});
