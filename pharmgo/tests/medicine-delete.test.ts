import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  saleItemCount: vi.fn(),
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
    saleItem: { count: mocks.saleItemCount },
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
  saleItem: { count: mocks.saleItemCount },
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
    mocks.saleItemCount.mockResolvedValue(0);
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
      detail: "Medicine permanently deleted.",
    });
    expect(mocks.transaction).toHaveBeenCalledOnce();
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

  it("preserves medicines referenced by sales and returns a conflict", async () => {
    mocks.saleItemCount.mockResolvedValue(1);

    const response = await DELETE(makeRequest(), {
      params: Promise.resolve({ id: "7" }),
    });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      detail:
        "This medicine has sales history and cannot be permanently deleted.",
    });
    expect(mocks.medicineDelete).not.toHaveBeenCalled();
    expect(mocks.recordAuditLog).not.toHaveBeenCalled();
  });
});
