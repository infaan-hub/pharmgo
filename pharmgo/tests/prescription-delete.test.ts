import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { json } from "@/lib/http";

const mocks = vi.hoisted(() => ({
  requireManager: vi.fn(),
  rxFindUnique: vi.fn(),
  rxDeleteMany: vi.fn(),
  recordAuditLog: vi.fn(),
}));

vi.mock("@/lib/auth/request", () => ({
  requireManager: mocks.requireManager,
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    prescription: {
      findUnique: mocks.rxFindUnique,
      deleteMany: mocks.rxDeleteMany,
    },
  },
}));

vi.mock("@/lib/audit", () => ({
  recordAuditLog: mocks.recordAuditLog,
}));

vi.mock("@/lib/notifications", () => ({
  createNotification: vi.fn(),
}));

vi.mock("@/lib/rls", () => ({
  withRls: (handler: unknown) => handler,
}));

import { DELETE } from "@/app/api/prescriptions/[id]/route";

const managerUser = {
  id: 2n,
  username: "manager1",
  fullName: "Manager One",
  role: "manager",
  isActive: true,
  pharmacyId: 1n,
};
const adminUser = {
  id: 1n,
  username: "admin",
  fullName: "Admin",
  role: "admin",
  isActive: true,
  pharmacyId: null,
};

function makeRequest() {
  return new NextRequest("https://example.test/api/prescriptions/5", {
    method: "DELETE",
  });
}

function callDelete() {
  return DELETE(makeRequest(), {
    params: Promise.resolve({ id: "5" }),
  });
}

function allowManager(user: unknown) {
  mocks.requireManager.mockResolvedValue({ ok: true, user });
}

const defaultRow = {
  id: 5n,
  userId: 3n,
  pharmacyId: 1n,
  patientName: "Jane",
};

describe("DELETE /api/prescriptions/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rxFindUnique.mockResolvedValue(defaultRow);
    mocks.rxDeleteMany.mockResolvedValue({ count: 1 });
    mocks.recordAuditLog.mockResolvedValue(undefined);
  });

  it("lets an admin delete a prescription from another pharmacy", async () => {
    allowManager(adminUser);
    const response = await callDelete();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      detail: "Prescription permanently deleted.",
    });
    expect(mocks.rxDeleteMany).toHaveBeenCalledWith({ where: { id: 5n } });
    expect(mocks.recordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "PRESCRIPTION_DELETED",
        entityId: "5",
      }),
    );
  });

  it("lets a manager of the prescription's pharmacy delete it", async () => {
    allowManager(managerUser);
    const response = await callDelete();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      detail: "Prescription permanently deleted.",
    });
    expect(mocks.rxDeleteMany).toHaveBeenCalledWith({ where: { id: 5n } });
  });

  it("rejects a manager for a prescription in another pharmacy", async () => {
    const otherRow = { id: 5n, userId: 3n, pharmacyId: 7n, patientName: "Jane" };
    mocks.requireManager.mockResolvedValue({ ok: true, user: managerUser });
    mocks.rxFindUnique.mockResolvedValue(otherRow);
    const response = await callDelete();
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      detail: "Prescription not found.",
    });
    expect(mocks.rxDeleteMany).not.toHaveBeenCalled();
  });

  it("treats an already-deleted prescription as deleted (idempotent)", async () => {
    allowManager(managerUser);
    mocks.rxFindUnique.mockResolvedValue(null);
    const response = await callDelete();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      detail: "Prescription already deleted.",
    });
    expect(mocks.rxDeleteMany).not.toHaveBeenCalled();
  });

  it("denies a dispenser via the route guard", async () => {
    const denied = json({ detail: "Forbidden" }, { status: 403 });
    mocks.requireManager.mockResolvedValue({ ok: false, response: denied });
    const response = await callDelete();
    expect(response.status).toBe(403);
  });
});
