import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createImageETag } from "@/lib/image-cache";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  update: vi.fn(),
  requireProductManager: vi.fn(),
  requireExplorerForMedia: vi.fn(),
  requireAccessibleMedicine: vi.fn(),
  recordAuditLog: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    medicine: {
      findUnique: mocks.findUnique,
      update: mocks.update,
    },
  },
}));

vi.mock("@/lib/auth/request", () => ({
  requireProductManager: mocks.requireProductManager,
  requireExplorerForMedia: mocks.requireExplorerForMedia,
}));

vi.mock("@/lib/audit", () => ({
  recordAuditLog: mocks.recordAuditLog,
}));

vi.mock("@/lib/rls", () => ({
  withRls: (handler: unknown) => handler,
}));

vi.mock("@/services/catalog", () => ({
  CatalogError: class CatalogError extends Error {
    status = 404;
  },
  medicineDTO: () => ({ id: "7", image_available: true }),
  requireAccessibleMedicine: mocks.requireAccessibleMedicine,
}));

import {
  GET,
  POST,
} from "@/app/api/medicines/[id]/image/route";

const medicineId = 7n;
const updatedAt = new Date("2026-12-16T12:00:00.000Z");
const imageBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

describe("medicine image API workflow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireProductManager.mockResolvedValue({
      ok: true,
      user: { id: 2n, fullName: "Manager", username: "manager" },
    });
    mocks.requireExplorerForMedia.mockResolvedValue({
      ok: true,
      user: { id: 2n, role: "manager" },
    });
    mocks.requireAccessibleMedicine.mockResolvedValue({
      id: medicineId,
      updatedAt,
      imageName: "photo.png",
      imageContentType: "image/png",
    });
    mocks.update.mockResolvedValue({ id: medicineId, name: "Test medicine" });
    mocks.findUnique.mockResolvedValue({ imageData: imageBytes });
    mocks.recordAuditLog.mockResolvedValue(undefined);
  });

  it("stores multipart image bytes and metadata through Prisma", async () => {
    const form = new FormData();
    form.append("file", new File([imageBytes], "photo.png", { type: "image/png" }));

    const response = await POST(
      new NextRequest("https://example.test/api/medicines/7/image", {
        method: "POST",
        body: form,
      }),
      { params: Promise.resolve({ id: "7" }) },
    );

    expect(response.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: medicineId },
        data: expect.objectContaining({
          imageData: imageBytes,
          imageName: "photo.png",
          imageContentType: "image/png",
        }),
      }),
    );
    expect(mocks.recordAuditLog).toHaveBeenCalledOnce();
  });

  it("serves the stored bytes and skips byte loading for a matching ETag", async () => {
    const firstResponse = await GET(
      new NextRequest("https://example.test/api/medicines/7/image"),
      { params: Promise.resolve({ id: "7" }) },
    );

    expect(firstResponse.status).toBe(200);
    expect(firstResponse.headers.get("Content-Type")).toBe("image/png");
    expect(
      Array.from(new Uint8Array(await firstResponse.arrayBuffer())),
    ).toEqual(Array.from(imageBytes));
    expect(mocks.findUnique).toHaveBeenCalledOnce();

    mocks.findUnique.mockClear();
    const etag = createImageETag("7", updatedAt, "image/png");
    const cachedResponse = await GET(
      new NextRequest("https://example.test/api/medicines/7/image", {
        headers: { "If-None-Match": etag },
      }),
      { params: Promise.resolve({ id: "7" }) },
    );

    expect(cachedResponse.status).toBe(304);
    expect(mocks.findUnique).not.toHaveBeenCalled();
  });
});
