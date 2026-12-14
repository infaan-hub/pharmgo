import { prisma } from "@/lib/db";
import { startOfZonedDay } from "@/lib/timezone";
import {
  parsePharmacyId,
  pharmacySeatCounts,
  serializePharmacy,
  type PharmacyDTO,
} from "@/services/pharmacy.service";

export class PharmacyError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
    this.name = "PharmacyError";
  }
}

export interface PharmacyInput {
  name?: string;
  location?: string;
  phone?: string;
  licenceNumber?: string;
  licenceExpiryDate?: string | null;
  subscriptionStartAt?: string | null;
  subscriptionEndAt?: string | null;
  subscriptionBonusDays?: number;
}

function parseDate(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

function pharmacyData(input: PharmacyInput, creating: boolean) {
  const data: Record<string, unknown> = {};
  if (creating || input.name !== undefined) {
    if (!input.name?.trim()) throw new PharmacyError("Pharmacy name is required.");
    data.name = input.name.trim();
  }
  if (input.location !== undefined) data.location = input.location.trim();
  if (input.phone !== undefined) data.phone = input.phone.trim();
  if (input.licenceNumber !== undefined)
    data.licenceNumber = input.licenceNumber.trim();
  const licenceExpiry = parseDate(input.licenceExpiryDate);
  if (licenceExpiry !== undefined) data.licenceExpiryDate = licenceExpiry;
  const start = parseDate(input.subscriptionStartAt);
  if (start !== undefined) data.subscriptionStartAt = start;
  const end = parseDate(input.subscriptionEndAt);
  if (end !== undefined) data.subscriptionEndAt = end;
  if (input.subscriptionBonusDays !== undefined) {
    const bonus = Number(input.subscriptionBonusDays);
    if (!Number.isInteger(bonus) || bonus < 0 || bonus > 3650) {
      throw new PharmacyError("Bonus days must be a whole number between 0 and 3650.");
    }
    data.subscriptionBonusDays = bonus;
  }
  return data;
}

export async function listPharmacies(): Promise<PharmacyDTO[]> {
  const rows = await prisma.pharmacy.findMany({
    orderBy: { name: "asc" },
  });
  const out: PharmacyDTO[] = [];
  for (const row of rows) {
    out.push(serializePharmacy(row, await pharmacySeatCounts(row.id)));
  }
  return out;
}

export async function getPharmacy(id: bigint): Promise<PharmacyDTO> {
  const row = await prisma.pharmacy.findUnique({ where: { id } });
  if (!row) throw new PharmacyError("Pharmacy not found.", 404);
  return serializePharmacy(row, await pharmacySeatCounts(row.id));
}

export async function createPharmacy(input: PharmacyInput): Promise<PharmacyDTO> {
  const data = pharmacyData(input, true) as Parameters<
    typeof prisma.pharmacy.create
  >[0]["data"];
  const row = await prisma.pharmacy.create({ data });
  return serializePharmacy(row, await pharmacySeatCounts(row.id));
}

export async function updatePharmacy(
  id: bigint,
  input: PharmacyInput,
): Promise<PharmacyDTO> {
  const existing = await prisma.pharmacy.findUnique({ where: { id } });
  if (!existing) throw new PharmacyError("Pharmacy not found.", 404);
  const data = pharmacyData(input, false) as Parameters<
    typeof prisma.pharmacy.update
  >[0]["data"];
  const row = await prisma.pharmacy.update({ where: { id }, data });
  return serializePharmacy(row, await pharmacySeatCounts(row.id));
}

export async function deletePharmacy(id: bigint): Promise<void> {
  const existing = await prisma.pharmacy.findUnique({ where: { id } });
  if (!existing) throw new PharmacyError("Pharmacy not found.", 404);
  const [medicines, staff] = await Promise.all([
    prisma.medicine.count({ where: { pharmacyId: id } }),
    prisma.user.count({ where: { pharmacyId: id, isActive: true } }),
  ]);
  if (medicines > 0) {
    throw new PharmacyError(
      `Pharmacy has ${medicines} medicine(s). Remove them before deleting the pharmacy.`,
      400,
    );
  }
  if (staff > 0) {
    throw new PharmacyError(
      "Pharmacy still has active staff accounts. Reassign or disable them first.",
      400,
    );
  }
  await prisma.pharmacy.delete({ where: { id } });
}

export interface PharmacySummaryRow {
  pharmacy: PharmacyDTO;
  medicines: number;
  units_in_stock: number;
  sales_today: number;
  revenue_today: number;
  movements_in: number;
  movements_out: number;
}

export async function pharmaciesSummary(): Promise<PharmacySummaryRow[]> {
  const rows = await prisma.pharmacy.findMany({ orderBy: { name: "asc" } });
  const todayStart = startOfZonedDay(new Date());
  const out: PharmacySummaryRow[] = [];
  for (const row of rows) {
    const [medicineAgg, salesToday, revenueAgg, movementsIn, movementsOut] = await Promise.all([
      prisma.medicine.aggregate({
        where: { pharmacyId: row.id, isActive: true },
        _count: { _all: true },
        _sum: { quantity: true },
      }),
      prisma.sale.count({
        where: {
          createdAt: { gte: todayStart },
          status: { not: "cancelled" },
          user: { pharmacyId: row.id },
        },
      }),
      prisma.sale.aggregate({
        where: {
          createdAt: { gte: todayStart },
          status: { not: "cancelled" },
          OR: [
            { payment: { is: { status: "confirmed" } } },
            { payment: { is: null }, paymentConfirmed: true },
          ],
          user: { pharmacyId: row.id },
        },
        _sum: { finalAmount: true },
      }),
      prisma.stockMovement.count({
        where: {
          medicine: { pharmacyId: row.id },
          movementType: { in: ["IN", "ADJUSTMENT_IN", "COUNT"] },
          quantity: { gt: 0 },
        },
      }),
      prisma.stockMovement.count({
        where: {
          medicine: { pharmacyId: row.id },
          movementType: { in: ["OUT", "ADJUSTMENT_OUT", "DAMAGED", "LOST", "EXPIRED"] },
        },
      }),
    ]);
    out.push({
      pharmacy: serializePharmacy(row, await pharmacySeatCounts(row.id)),
      medicines: medicineAgg._count._all,
      units_in_stock: medicineAgg._sum.quantity ?? 0,
      sales_today: salesToday,
      revenue_today: Number(revenueAgg._sum.finalAmount ?? 0),
      movements_in: movementsIn,
      movements_out: movementsOut,
    });
  }
  return out;
}

export { parsePharmacyId };
