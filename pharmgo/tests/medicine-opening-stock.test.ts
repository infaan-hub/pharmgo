import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  createMedicine: vi.fn(),
  createMovement: vi.fn(),
  createBarcodes: vi.fn(),
  transaction: vi.fn(),
  requireProductManager: vi.fn(),
  recordAuditLog: vi.fn(),
  notifyManagersStockAdded: vi.fn(),
  isPharmacyStaffRole: vi.fn(),
  generateUnitBarcodes: vi.fn(),
  medicineDTO: vi.fn(),
}));

vi.mock("@/lib/auth/request", () => ({
  requireExplorer: vi.fn(),
  requireProductManager: mocks.requireProductManager,
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    medicine: { findUnique: mocks.findUnique },
    $transaction: mocks.transaction,
  },
}));

vi.mock("@/lib/audit", () => ({
  recordAuditLog: mocks.recordAuditLog,
}));

vi.mock("@/lib/notifications", () => ({
  notifyManagersStockAdded: mocks.notifyManagersStockAdded,
}));

vi.mock("@/lib/pharmacy-access", () => ({
  isPharmacyStaffRole: mocks.isPharmacyStaffRole,
  resolvePharmacyScope: vi.fn(),
}));

vi.mock("@/services/catalog", () => ({
  CatalogError: class CatalogError extends Error {
    status = 400;
  },
  listMedicines: vi.fn(),
  medicineDTO: mocks.medicineDTO,
}));

vi.mock("@/services/barcode.service", () => ({
  generateUnitBarcodes: mocks.generateUnitBarcodes,
}));

vi.mock("@/services/pharmacy.service", () => ({
  parsePharmacyId: vi.fn(),
}));

vi.mock("@/lib/rls", () => ({
  withRls: (handler: unknown) => handler,
}));

import { POST } from "@/app/api/medicines/route";

const tx = {
  medicine: { create: mocks.createMedicine },
  stockMovement: { create: mocks.createMovement },
  medicineBarcode: { createMany: mocks.createBarcodes },
};

describe("opening stock for non-piece medicine units", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    let sequence = 900000000001;
    mocks.requireProductManager.mockResolvedValue({
      ok: true,
      user: {
        id: 2n,
        role: "manager",
        pharmacyId: 3n,
        fullName: "Manager",
        username: "manager",
      },
    });
    mocks.isPharmacyStaffRole.mockReturnValue(true);
    mocks.findUnique.mockResolvedValue(null);
    mocks.generateUnitBarcodes.mockImplementation(async (count: number) =>
      Array.from({ length: count }, () => String(sequence++)),
    );
    mocks.createMedicine.mockImplementation(async ({ data }) => ({
      id: 44n,
      name: data.name,
      unitOfMeasure: data.unitOfMeasure,
      pharmacyId: data.pharmacyId,
      pharmacy: { name: "Main" },
    }));
    mocks.createMovement.mockResolvedValue({});
    mocks.createBarcodes.mockResolvedValue({ count: 2 });
    mocks.transaction.mockImplementation(
      async (callback: (client: typeof tx) => Promise<unknown>) =>
        callback(tx),
    );
    mocks.notifyManagersStockAdded.mockResolvedValue(undefined);
    mocks.recordAuditLog.mockResolvedValue(undefined);
    mocks.medicineDTO.mockReturnValue({ id: "44", quantity: 2 });
  });

  it.each(["strip", "bottle", "ml", "box", "pack"])(
    "creates one unit barcode and opening movement per %s unit",
    async (unit) => {
      const expiryDate = "2035-01-01T00:00:00.000Z";
      const response = await POST(
        new NextRequest("https://example.test/api/medicines", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "Test medicine",
            unit_of_measure: unit,
            price: 250,
            cost_price: 150,
            quantity: 2,
            batch_no: "BATCH-02",
            expiry_date: expiryDate,
          }),
        }),
      );

      expect(response.status).toBe(201);
      expect(mocks.createMovement).toHaveBeenCalledWith({
        data: expect.objectContaining({
          medicineId: 44n,
          performedById: 2n,
          quantity: 2,
          movementType: "IN",
        }),
      });
      expect(mocks.createBarcodes).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            medicineId: 44n,
            unitId: unit,
            quantityMultiplier: expect.anything(),
            batchNo: "BATCH-02",
            expiryDate: new Date(expiryDate),
          }),
        ]),
      });
      expect(mocks.createBarcodes.mock.calls[0]?.[0].data).toHaveLength(2);
      expect(mocks.generateUnitBarcodes).toHaveBeenNthCalledWith(2, 2, tx);
      const created = mocks.createMedicine.mock.calls[0]?.[0].data;
      expect(Number(created.price)).toBe(250);
      expect(Number(created.costPrice)).toBe(150);
    },
  );

  it.each(["each", "tablet", "capsule"])(
    "keeps per-unit selling price and splits package cost for packaged %s stock",
    async (unit) => {
      const expiryDate = "2035-01-01T00:00:00.000Z";
      const response = await POST(
        new NextRequest("https://example.test/api/medicines", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "Packaged units",
            unit_of_measure: unit,
            total_packages: 2,
            package_size: 10,
            price_per_piece: 200,
            price: 2000,
            package_price: 2000,
            cost_price: 1400,
            batch_no: "PACK-01",
            expiry_date: expiryDate,
          }),
        }),
      );

      expect(response.status).toBe(201);
      const created = mocks.createMedicine.mock.calls[0]?.[0].data;
      expect(created.quantity).toBe(20);
      expect(created.unitOfMeasure).toBe(unit);
      expect(Number(created.price)).toBe(200);
      expect(Number(created.costPrice)).toBe(140);
      expect(created.packageSize).toBe(10);
      expect(Number(created.packagePrice)).toBe(2000);
      expect(Number(created.packageCost)).toBe(1400);
    },
  );

  it("converts strip packages to strips with per-strip and per-package pricing", async () => {
    const expiryDate = "2035-01-01T00:00:00.000Z";
    const response = await POST(
      new NextRequest("https://example.test/api/medicines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Packaged strips",
          unit_of_measure: "strip",
          total_packages: 3,
          package_size: 10,
          price_per_piece: 1500,
          price: 15000,
          cost_price: 10000,
          batch_no: "STRIP-01",
          expiry_date: expiryDate,
        }),
      }),
    );

    expect(response.status).toBe(201);
    const created = mocks.createMedicine.mock.calls[0]?.[0].data;
    expect(created.quantity).toBe(30);
    expect(created.unitOfMeasure).toBe("strip");
    expect(Number(created.price)).toBe(1500);
    expect(Number(created.costPrice)).toBe(1000);
    expect(created.packageSize).toBe(10);
    expect(Number(created.packagePrice)).toBe(15000);
    expect(Number(created.packageCost)).toBe(10000);

    expect(mocks.createMovement).toHaveBeenCalledWith({
      data: expect.objectContaining({
        medicineId: 44n,
        quantity: 30,
        movementType: "IN",
      }),
    });
    expect(mocks.generateUnitBarcodes).toHaveBeenNthCalledWith(2, 30, tx);
    const barcodes = mocks.createBarcodes.mock.calls[0]?.[0].data;
    expect(barcodes).toHaveLength(30);
    expect(barcodes[0]).toEqual(
      expect.objectContaining({
        medicineId: 44n,
        unitId: "strip",
        batchNo: "STRIP-01",
        expiryDate: new Date(expiryDate),
      }),
    );
  });

  it("requires strips per package for packaged strip stock", async () => {
    const response = await POST(
      new NextRequest("https://example.test/api/medicines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Packaged strips",
          unit_of_measure: "strip",
          total_packages: 2,
          package_size: 0,
          price_per_piece: 1500,
          price: 15000,
          batch_no: "STRIP-01",
          expiry_date: "2035-01-01T00:00:00.000Z",
        }),
      }),
    );

    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.generateUnitBarcodes).not.toHaveBeenCalled();
  });

  it("rejects opening stock above the generation limit", async () => {
    const response = await POST(
      new NextRequest("https://example.test/api/medicines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Test medicine",
          unit_of_measure: "bottle",
          price: 250,
          quantity: 500001,
        }),
      }),
    );

    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.generateUnitBarcodes).not.toHaveBeenCalled();
  });
});
