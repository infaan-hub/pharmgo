import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  lockMedicine: vi.fn(),
  saleItemFindMany: vi.fn(),
  saleDeleteMany: vi.fn(),
  medicineDelete: vi.fn(),
  transaction: vi.fn(),
  requireProductManager: vi.fn(),
  requireAccessibleMedicine: vi.fn(),
  recordAuditLog: vi.fn(),
}));

vi.mock("@/lib/auth/request", () => ({
  requireExplorer: vi.fn(),
  requireProductManager: mocks.requireProductManager,
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    saleItem: { findMany: mocks.saleItemFindMany },
    sale: { deleteMany: mocks.saleDeleteMany },
    medicine: { delete: mocks.medicineDelete },
    $transaction: mocks.transaction,
  },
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
  getMedicine: vi.fn(),
  medicineDTO: vi.fn(),
  requireAccessibleMedicine: mocks.requireAccessibleMedicine,
}));

vi.mock("@/services/barcode.service", () => ({
  ensureUnsoldUnitBarcodes: vi.fn(),
}));

import { DELETE } from "@/app/api/medicines/[id]/route";

const medicineId = 7n;
const tx = {
  $queryRaw: mocks.lockMedicine,
  saleItem: { findMany: mocks.saleItemFindMany },
  sale: { deleteMany: mocks.saleDeleteMany },
  medicine: { delete: mocks.medicineDelete },
};

function makeRequest() {
  return new NextRequest("https://example.test/api/medicines/7", {
    method: "DELETE",
  });
}

describe("DELETE /api/medicines/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireProductManager.mockResolvedValue({
      ok: true,
      user: {
        id: 2n,
        role: "manager",
        fullName: "Manager",
        username: "manager",
      },
    });
    mocks.requireAccessibleMedicine.mockResolvedValue({
      id: medicineId,
      name: "Test medicine",
    });
    mocks.lockMedicine.mockResolvedValue([{ id: medicineId }]);
    mocks.saleItemFindMany.mockResolvedValue([]);
    mocks.saleDeleteMany.mockResolvedValue({ count: 0 });
    mocks.medicineDelete.mockResolvedValue({});
    mocks.transaction.mockImplementation(
      async (callback: (client: typeof tx) => Promise<unknown>) =>
        callback(tx),
    );
    mocks.recordAuditLog.mockResolvedValue(undefined);
  });

  it("permanently deletes a manager's unsold medicine", async () => {
    const response = await DELETE(makeRequest(), {
      params: Promise.resolve({ id: "7" }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      detail: "Medicine and related sales permanently deleted.",
    });
    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.lockMedicine).toHaveBeenCalledOnce();
    expect(mocks.saleDeleteMany).not.toHaveBeenCalled();
    expect(mocks.medicineDelete).toHaveBeenCalledWith({
      where: { id: medicineId },
    });
    expect(mocks.recordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "MEDICINE_DELETED",
        entityId: "7",
        summary: expect.stringContaining("permanently deleted"),
      }),
    );
  });

  it("deletes all full sale transactions that include the medicine", async () => {
    mocks.saleItemFindMany.mockResolvedValue([
      { saleId: 91n },
      { saleId: 91n },
      { saleId: 92n },
    ]);

    const response = await DELETE(makeRequest(), {
      params: Promise.resolve({ id: "7" }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      detail: "Medicine and related sales permanently deleted.",
    });
    expect(mocks.saleDeleteMany).toHaveBeenCalledWith({
      where: { id: { in: [91n, 92n] } },
    });
    expect(mocks.medicineDelete).toHaveBeenCalledOnce();
    expect(mocks.recordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: { deletedSaleIds: ["91", "92"] },
      }),
    );
  });
});
