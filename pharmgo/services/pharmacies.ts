import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { startOfZonedDay } from "@/lib/timezone";
import {
  parsePharmacyId,
  pharmacySeatCounts,
  pharmacySeatCountsBulk,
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
  if (rows.length === 0) return [];
  const seats = await pharmacySeatCountsBulk(rows.map((row) => row.id));
  return rows.map((row) =>
    serializePharmacy(row, seats.get(row.id.toString()) ?? { managers: 0, dispensers: 0 }),
  );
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
  // A brand-new pharmacy cannot have staff assigned yet.
  return serializePharmacy(row, { managers: 0, dispensers: 0 });
}

export async function updatePharmacy(
  id: bigint,
  input: PharmacyInput,
): Promise<PharmacyDTO> {
  const data = pharmacyData(input, false) as Parameters<
    typeof prisma.pharmacy.update
  >[0]["data"];
  let row;
  try {
    row = await prisma.pharmacy.update({ where: { id }, data });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      throw new PharmacyError("Pharmacy not found.", 404);
    }
    throw error;
  }
  return serializePharmacy(row, await pharmacySeatCounts(row.id));
}

export async function deletePharmacy(id: bigint): Promise<void> {
  // Dependent rows (users, medicines, categories, prescriptions,
  // notifications, sale items referencing those medicines, ...) are
  // removed by the database cascade rules defined in the Prisma schema.
  try {
    await prisma.pharmacy.delete({ where: { id } });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      throw new PharmacyError("Pharmacy not found.", 404);
    }
    throw error;
  }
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

type SalesTodayAggregate = {
  pharmacy_id: bigint;
  sales_today: number;
  revenue_today: string | number | Prisma.Decimal;
};

type MovementsAggregate = {
  pharmacy_id: bigint;
  movements_in: number;
  movements_out: number;
};

export async function pharmaciesSummary(): Promise<PharmacySummaryRow[]> {
  const rows = await prisma.pharmacy.findMany({ orderBy: { name: "asc" } });
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const todayStart = startOfZonedDay(new Date());

  // Fixed number of grouped queries regardless of pharmacy count (was
  // 5 sequential queries + 2 seat counts per pharmacy).
  const [seatCounts, medicineAggs, salesToday, movements] = await Promise.all([
    pharmacySeatCountsBulk(ids),
    prisma.medicine.groupBy({
      by: ["pharmacyId"],
      where: { pharmacyId: { in: ids }, isActive: true },
      _count: { _all: true },
      _sum: { quantity: true },
    }),
    prisma.$queryRaw<SalesTodayAggregate[]>`
      SELECT u.pharmacy_id,
             COUNT(*)::int AS sales_today,
             COALESCE(
               SUM(s.final_amount) FILTER (WHERE s.payment_confirmed),
               0
             )::text AS revenue_today
      FROM pharmgo_sale s
      JOIN pharmgo_user u ON u.id = s.user_id
      WHERE s.created_at >= ${todayStart}
        AND s.status <> 'cancelled'
      GROUP BY u.pharmacy_id
    `,
    prisma.$queryRaw<MovementsAggregate[]>`
      SELECT m.pharmacy_id,
             COUNT(*) FILTER (
               WHERE sm.movement_type IN ('IN', 'ADJUSTMENT_IN', 'COUNT')
                 AND sm.quantity > 0
             )::int AS movements_in,
             COUNT(*) FILTER (
               WHERE sm.movement_type IN ('OUT', 'ADJUSTMENT_OUT', 'DAMAGED', 'LOST', 'EXPIRED')
             )::int AS movements_out
      FROM pharmgo_stockmovement sm
      JOIN pharmgo_medicine m ON m.id = sm.medicine_id
      WHERE m.pharmacy_id IS NOT NULL
      GROUP BY m.pharmacy_id
    `,
  ]);

  const medicineById = new Map(
    medicineAggs.map((row) => [
      row.pharmacyId?.toString() ?? "",
      row,
    ]),
  );
  const salesById = new Map(
    salesToday.map((row) => [row.pharmacy_id.toString(), row]),
  );
  const movementsById = new Map(
    movements.map((row) => [row.pharmacy_id.toString(), row]),
  );

  return rows.map((row) => {
    const key = row.id.toString();
    const meds = medicineById.get(key);
    const sales = salesById.get(key);
    const movement = movementsById.get(key);
    return {
      pharmacy: serializePharmacy(
        row,
        seatCounts.get(key) ?? { managers: 0, dispensers: 0 },
      ),
      medicines: meds?._count._all ?? 0,
      units_in_stock: meds?._sum.quantity ?? 0,
      sales_today: sales?.sales_today ?? 0,
      revenue_today: Number(sales?.revenue_today ?? 0),
      movements_in: movement?.movements_in ?? 0,
      movements_out: movement?.movements_out ?? 0,
    };
  });
}

export { parsePharmacyId };
