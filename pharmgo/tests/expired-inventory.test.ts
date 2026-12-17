import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  medicineCount: vi.fn(),
  medicineFindMany: vi.fn(),
  barcodeCount: vi.fn(),
  barcodeFindMany: vi.fn(),
  requireProductManager: vi.fn(),
  resolvePharmacyScope: vi.fn(),
  medicineScopeWhere: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    medicine: {
      count: mocks.medicineCount,
      findMany: mocks.medicineFindMany,
    },
    medicineBarcode: {
      count: mocks.barcodeCount,
      findMany: mocks.barcodeFindMany,
    },
  },
}));

vi.mock("@/lib/auth/request", () => ({
  requireProductManager: mocks.requireProductManager,
}));

vi.mock("@/lib/pharmacy-access", () => ({
  resolvePharmacyScope: mocks.resolvePharmacyScope,
  medicineScopeWhere: mocks.medicineScopeWhere,
  canAccessMedicine: vi.fn(),
  canManageCategory: vi.fn(),
  categoryListWhere: vi.fn(),
  isPharmacyStaffRole: vi.fn(),
}));

vi.mock("@/lib/rls", () => ({
  withRls: (handler: unknown) => handler,
}));

import { GET as getExpiredBarcodes } from "@/app/api/barcodes/expired/route";
import { listMedicines } from "@/services/catalog";

describe("expired inventory queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.medicineCount.mockResolvedValue(0);
    mocks.medicineFindMany.mockResolvedValue([]);
    mocks.barcodeCount.mockResolvedValue(1);
    mocks.barcodeFindMany.mockResolvedValue([
      {
        id: "label-1",
        barcode: "900000000001",
        unitId: "tablet",
        batchNo: "BATCH-1",
        expiryDate: new Date("2025-01-01T00:00:00.000Z"),
        createdAt: new Date("2024-01-01T00:00:00.000Z"),
        medicine: {
          id: 8n,
          name: "Example medicine",
          barcode: "MED-001",
          pharmacyId: 7n,
          pharmacy: { name: "Main branch" },
        },
      },
    ]);
    mocks.requireProductManager.mockResolvedValue({
      ok: true,
      user: {
        id: 2n,
        username: "manager",
        email: "manager@example.test",
        fullName: "Manager",
        phone: "",
        address: null,
        role: "manager",
        isActive: true,
        pharmacyId: 7n,
      },
    });
    mocks.resolvePharmacyScope.mockReturnValue({
      type: "pharmacy",
      pharmacyId: 7n,
    });
    mocks.medicineScopeWhere.mockReturnValue({ pharmacyId: 7n });
  });

  it("filters medicine lists to expired dates while retaining pagination", async () => {
    mocks.medicineCount.mockResolvedValue(120);
    const result = await listMedicines(
      {
        id: 2n,
        username: "manager",
        email: "manager@example.test",
        fullName: "Manager",
        phone: "",
        address: null,
        role: "manager",
        isActive: true,
        pharmacyId: 7n,
      },
      {
        expired: true,
        includeInactive: true,
        page: "2",
        page_size: "50",
        ordering: "expiry_date",
      },
      "https://example.test",
    );

    expect(mocks.medicineCount).toHaveBeenCalledWith({
      where: expect.objectContaining({
        pharmacyId: 7n,
        expiryDate: { lte: expect.any(Date) },
      }),
    });
    expect(mocks.medicineFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          pharmacyId: 7n,
          expiryDate: { lte: expect.any(Date) },
        }),
        orderBy: [{ expiryDate: "asc" }],
        skip: 50,
        take: 50,
      }),
    );
    expect(result.next).toContain("expired=true");
    expect(result.next).toContain("include_inactive=true");
  });

  it("lists only unsold expired single-unit labels in the caller's pharmacy", async () => {
    const response = await getExpiredBarcodes(
      new NextRequest(
        "https://example.test/api/barcodes/expired?page=1&page_size=20",
      ),
    );

    expect(response.status).toBe(200);
    expect(mocks.barcodeFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          soldAt: null,
          isPrimary: false,
          quantityMultiplier: 1,
          expiryDate: { lte: expect.any(Date) },
          medicine: { pharmacyId: 7n },
        }),
        skip: 0,
        take: 20,
      }),
    );
    await expect(response.json()).resolves.toMatchObject({
      count: 1,
      results: [
        {
          barcode: "900000000001",
          medicine_name: "Example medicine",
          batch_no: "BATCH-1",
          pharmacy_name: "Main branch",
        },
      ],
    });
  });
});
