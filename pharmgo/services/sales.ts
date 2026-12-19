import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import { generateReceipt } from "@/lib/receipt";
import { sendOrderEmail } from "@/lib/mail";
import { isEmailValid, text as cleanText } from "@/lib/validation-helpers";
import {
  canAccessMedicine,
  canAccessSale,
  isPharmacyStaffRole,
  saleScopeWhere,
} from "@/lib/pharmacy-access";
import type { CurrentUser } from "@/lib/auth/request";
import { parsePagination, pageEnvelope } from "@/lib/pagination";
import {
  isLargeDiscount,
  notifyPharmacyUsers,
  notifyStockLevelCrossing,
} from "@/lib/notifications";
import { LARGE_DISCOUNT_MIN_AMOUNT } from "@/lib/constants";
import {
  BarcodeSaleError,
  markSaleBarcodesSold,
  markScannedBarcodesSold,
  releaseSaleBarcodes,
  resolveScannedBarcodes,
  type ResolvedScannedBarcode,
} from "@/services/barcode-sale.service";

const VALID_METHODS = new Set(["cash", "mobile_money", "card", "bank_transfer"]);

export class CheckoutError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
    this.name = "CheckoutError";
  }
}

export { BarcodeSaleError };

/**
 * Fields required by saleDTO. Reused by list/detail/replay/return queries so
 * every sale path loads the same minimal shape in one query.
 */
const saleSelect = {
  id: true,
  customerFullName: true,
  customerEmail: true,
  customerPhone: true,
  customerAddress: true,
  paymentMethod: true,
  paymentConfirmed: true,
  controlNumber: true,
  totalAmount: true,
  discount: true,
  finalAmount: true,
  status: true,
  prescriptionId: true,
  createdAt: true,
  user: { select: { fullName: true, username: true, pharmacyId: true } },
  items: {
    select: {
      id: true,
      medicineId: true,
      quantity: true,
      price: true,
      total: true,
      medicine: {
        select: {
          name: true,
          barcode: true,
          pharmacyId: true,
          unitOfMeasure: true,
          packageSize: true,
        },
      },
    },
    orderBy: { id: "asc" as const },
  },
} satisfies Prisma.SaleSelect;

function saleDTO(sale: {
  id: bigint;
  customerFullName: string;
  customerEmail: string;
  customerPhone: string;
  customerAddress: string;
  paymentMethod: string;
  paymentConfirmed: boolean;
  controlNumber: string | null;
  totalAmount: Prisma.Decimal;
  discount: Prisma.Decimal;
  finalAmount: Prisma.Decimal;
  status: string;
  prescriptionId: bigint | null;
  createdAt: Date;
  user?: { fullName: string; username: string; pharmacyId: bigint | null } | null;
  items?: Array<{
    id: bigint;
    medicineId: bigint;
    quantity: number;
    price: Prisma.Decimal;
    total: Prisma.Decimal;
    medicine?: {
      name: string;
      barcode: string;
      pharmacyId: bigint | null;
      unitOfMeasure?: string | null;
      packageSize?: number | null;
    } | null;
  }>;
}) {
  return {
    id: sale.id.toString(),
    customer_full_name: sale.customerFullName.trim() || "Walk-in Customer",
    customer_email: sale.customerEmail,
    customer_phone: sale.customerPhone,
    customer_address: sale.customerAddress,
    payment_method: sale.paymentMethod,
    payment_confirmed: sale.paymentConfirmed,
    payment_status: sale.paymentConfirmed ? "confirmed" : null,
    control_number: sale.controlNumber ?? null,
    pharmacy_id:
      sale.user?.pharmacyId?.toString() ??
      sale.items?.find((i) => i.medicine?.pharmacyId)?.medicine?.pharmacyId?.toString() ??
      null,
    cashier_name: sale.user
      ? sale.user.fullName || sale.user.username
      : null,
    subtotal: String(sale.totalAmount),
    discount: String(sale.discount),
    grand_total: String(sale.finalAmount),
    status: sale.status,
    prescription_id: sale.prescriptionId?.toString() ?? null,
    created_at: sale.createdAt.toISOString(),
    items: (sale.items ?? []).map((i) => ({
      id: i.id.toString(),
      medicine_id: i.medicineId.toString(),
      medicine_name: i.medicine?.name ?? null,
      barcode: i.medicine?.barcode ?? null,
      quantity: i.quantity,
      price: String(i.price),
      total: String(i.total),
      unit_of_measure: i.medicine?.unitOfMeasure ?? null,
      package_size: i.medicine?.packageSize ?? null,
    })),
  };
}

export async function listSales(
  user: CurrentUser,
  query: {
    page?: string;
    page_size?: string;
    pharmacy_id?: string;
    status?: string;
    search?: string;
  },
  origin: string,
) {
  const pagination = parsePagination(query);
  const requested =
    query.pharmacy_id && /^\d+$/.test(query.pharmacy_id)
      ? BigInt(query.pharmacy_id)
      : null;
  const scope = saleScopeWhere(user, requested);
  const filters: Prisma.SaleWhereInput[] = [scope];
  if (query.status) filters.push({ status: query.status });
  const term = query.search?.trim();
  if (term) {
    const or: Prisma.SaleWhereInput[] = [
      { customerFullName: { contains: term, mode: "insensitive" } },
      { customerPhone: { contains: term, mode: "insensitive" } },
      { controlNumber: { contains: term, mode: "insensitive" } },
    ];
    if (/^\d+$/.test(term)) {
      try {
        or.push({ id: BigInt(term) });
      } catch {
        // ignore
      }
    }
    filters.push({ OR: or });
  }
  const where: Prisma.SaleWhereInput =
    filters.length > 1 ? { AND: filters } : (filters[0] ?? {});
  const [count, rows] = await Promise.all([
    prisma.sale.count({ where }),
    prisma.sale.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: pagination.skip,
      take: pagination.pageSize,
      select: saleSelect,
    }),
  ]);
  return pageEnvelope(
    rows.map(saleDTO),
    count,
    pagination,
    origin,
    "/api/sales",
  );
}

async function loadAccessibleSale(user: CurrentUser, saleId: bigint) {
  const sale = await prisma.sale.findUnique({
    where: { id: saleId },
    select: saleSelect,
  });
  if (!sale) throw new CheckoutError("Sale not found.", 404);
  if (
    !canAccessSale(user, {
      userPharmacyId: sale.user?.pharmacyId ?? null,
      itemPharmacyIds: sale.items.map((i) => i.medicine?.pharmacyId ?? null),
    })
  ) {
    throw new CheckoutError("Sale not found.", 404);
  }
  return sale;
}

export async function getSaleDetail(user: CurrentUser, saleId: bigint) {
  const sale = await loadAccessibleSale(user, saleId);
  return saleDTO(sale);
}

/** Sale detail + thermal receipt built from one access-checked row load. */
export async function getSaleDetailWithReceipt(
  user: CurrentUser,
  saleId: bigint,
) {
  const sale = await loadAccessibleSale(user, saleId);
  const receipt = sale.controlNumber
    ? generateReceipt({
        saleId: sale.id.toString(),
        controlNumber: sale.controlNumber,
        customerFullName: sale.customerFullName,
        customerEmail: sale.customerEmail,
        items: sale.items.map((i) => ({
          productId: i.medicineId.toString(),
          productName: i.medicine.name,
          price: Number(i.price),
          quantity: i.quantity,
          lineTotal: Number(i.total),
          unitOfMeasure: i.medicine.unitOfMeasure,
          packageSize: i.medicine.packageSize,
        })),
        subtotal: Number(sale.totalAmount),
        discount: Number(sale.discount),
        grandTotal: Number(sale.finalAmount),
        paymentMethod: sale.paymentMethod,
        paymentStatus: "confirmed",
        createdAt: sale.createdAt,
      })
    : null;
  return { sale: saleDTO(sale), receipt };
}

export interface CheckoutBodyItem {
  medicineId: string;
  quantity: number;
}

export interface CheckoutBodyBarcode {
  barcode: string;
  /** Units to take for this scan (set-quantity flow); defaults to the
   *  label's own multiplier. */
  quantity?: number;
}

export interface CheckoutInput {
  items?: CheckoutBodyItem[];
  barcodes?: Array<string | CheckoutBodyBarcode>;
  idempotencyKey?: string | null;
  customerFullName?: string;
  customerEmail?: string;
  customerPhone?: string;
  customerAddress?: string;
  paymentMethod?: string;
  discount?: number;
  prescriptionId?: string | null;
}

/**
 * Atomic POS checkout: idempotent replay → resolve scans/cart →
 * prescription gate for Rx items → server repricing → conditional stock
 * decrement + sale/items/movements/barcode stamps in one
 * transaction → audit + notifications + receipt email after commit.
 */
export async function checkoutSale(user: CurrentUser, input: CheckoutInput) {
  const idempotencyKey = input.idempotencyKey?.trim().slice(0, 80) || null;

  // Idempotent replay: return the stored receipt without re-charging.
  if (idempotencyKey) {
    const existing = await prisma.sale
      .findUnique({
        where: { idempotencyKey },
        select: saleSelect,
      })
      .catch(() => null);
    if (existing && existing.controlNumber) {
      const accessible = canAccessSale(user, {
        userPharmacyId: existing.user?.pharmacyId ?? null,
        itemPharmacyIds: existing.items.map((i) => i.medicine.pharmacyId),
      });
      if (accessible) {
        const receipt = generateReceipt({
          saleId: existing.id.toString(),
          controlNumber: existing.controlNumber,
          customerFullName: existing.customerFullName,
          customerEmail: existing.customerEmail,
          items: existing.items.map((i) => ({
            productId: i.medicineId.toString(),
            productName: i.medicine.name,
            price: Number(i.price),
            quantity: i.quantity,
            lineTotal: Number(i.total),
            unitOfMeasure: i.medicine.unitOfMeasure,
            packageSize: i.medicine.packageSize,
          })),
          subtotal: Number(existing.totalAmount),
          discount: Number(existing.discount),
          grandTotal: Number(existing.finalAmount),
          paymentMethod: existing.paymentMethod,
          paymentStatus: "confirmed",
          createdAt: existing.createdAt,
        });
        return {
          idempotentReplay: true,
          // Preserve the historical replay payload shape: no cashier object,
          // so pharmacy_id continues to derive from the sale items.
          sale: saleDTO({ ...existing, user: null }),
          receipt,
        };
      }
    }
  }

  const barcodes = (input.barcodes ?? [])
    .map((v) => {
      if (typeof v === "string") return { barcode: v.trim() };
      const quantity = Number(v.quantity);
      return {
        barcode: typeof v.barcode === "string" ? v.barcode.trim() : "",
        quantity:
          Number.isFinite(quantity) && quantity > 0 ? quantity : undefined,
      };
    })
    .filter((v) => Boolean(v.barcode))
    .slice(0, 500);
  const items = input.items ?? [];
  if (barcodes.length === 0 && items.length === 0) {
    throw new CheckoutError("At least one item or scanned barcode is required.");
  }

  const customerEmail = cleanText(input.customerEmail) ?? "";
  if (customerEmail && !isEmailValid(customerEmail)) {
    throw new CheckoutError("Enter a valid customer email address or leave it blank.");
  }
  const customerFullName = cleanText(input.customerFullName) ?? "Walk-in Customer";
  const customerPhone = cleanText(input.customerPhone) ?? "";
  const customerAddress = cleanText(input.customerAddress) ?? "";
  const rawMethod = (input.paymentMethod ?? "cash").trim().toLowerCase();
  const paymentMethod = VALID_METHODS.has(rawMethod) ? rawMethod : "cash";

  const rawDiscount = input.discount ?? 0;
  if (!Number.isFinite(rawDiscount) || rawDiscount < 0) {
    throw new CheckoutError("Discount must be 0 or greater.");
  }
  const requestedDiscount = new Prisma.Decimal(rawDiscount.toFixed(2));
  const prescriptionId =
    input.prescriptionId && /^\d+$/.test(input.prescriptionId)
      ? BigInt(input.prescriptionId)
      : null;

  const sale = await prisma.$transaction(async (tx) => {
    const requestedQuantities = new Map<string, number>();
    const lines: Array<{
      medicineId: bigint;
      medicineName: string;
      quantity: number;
      price: Prisma.Decimal;
      total: Prisma.Decimal;
      unitOfMeasure: string | null;
      packageSize: number | null;
    }> = [];
    let scannedLines: ResolvedScannedBarcode[] = [];

    if (barcodes.length > 0) {
      scannedLines = await resolveScannedBarcodes(tx, barcodes);
      for (const scan of scannedLines) {
        if (!scan.isActive) {
          throw new CheckoutError(
            `Medicine "${scan.medicineName}" is not active.`,
            404,
          );
        }
        if (!scan.recordId || scan.isPrimary || !scan.isUnitLabel) {
          throw new BarcodeSaleError(
            `Barcode ${scan.barcode} is not an available single-unit label. Scan a per-unit stock label; package and catalogue barcodes cannot be sold at POS.`,
            "invalid",
          );
        }
        if (!Number.isInteger(scan.quantityMultiplier) || scan.quantityMultiplier <= 0) {
          throw new CheckoutError(
            `Barcode ${scan.barcode} uses a fractional pack size that POS cannot sell.`,
            400,
          );
        }
        const pid = scan.medicineId.toString();
        requestedQuantities.set(
          pid,
          (requestedQuantities.get(pid) ?? 0) + scan.quantityMultiplier,
        );
        lines.push({
          medicineId: scan.medicineId,
          medicineName: scan.medicineName,
          quantity: scan.quantityMultiplier,
          price: scan.unitPrice,
          total: scan.unitPrice.times(scan.quantityMultiplier),
          unitOfMeasure: null,
          packageSize: null,
        });
      }
    } else {
      for (const item of items) {
        if (!item?.medicineId || !/^\d+$/.test(String(item.medicineId))) {
          throw new CheckoutError("Invalid medicine ID in cart.", 400);
        }
        const quantity = Number(item.quantity);
        if (!Number.isInteger(quantity) || quantity <= 0) {
          throw new CheckoutError(
            `Invalid quantity for medicine ${item.medicineId}.`,
            400,
          );
        }
        const pid = String(item.medicineId);
        requestedQuantities.set(pid, (requestedQuantities.get(pid) ?? 0) + quantity);
      }
    }

    const uniqueIds = Array.from(requestedQuantities.keys()).map((id) => BigInt(id));
    const medicines = await tx.medicine.findMany({
      where: { id: { in: uniqueIds }, isActive: true },
      select: {
        id: true,
        name: true,
        barcode: true,
        quantity: true,
        price: true,
        pharmacyId: true,
        requiresPrescription: true,
        unitOfMeasure: true,
        packageSize: true,
      },
    });

    for (const line of lines) {
      const medicine = medicines.find((m) => m.id === line.medicineId);
      line.unitOfMeasure = medicine?.unitOfMeasure ?? null;
      line.packageSize = medicine?.packageSize ?? null;
    }

    for (const [pidStr, qty] of requestedQuantities.entries()) {
      const medicine = medicines.find((p) => p.id === BigInt(pidStr));
      if (!medicine) {
        throw new CheckoutError(`Medicine not found: ${pidStr}`, 404);
      }
      if (
        isPharmacyStaffRole(user.role) &&
        !canAccessMedicine(user, medicine.pharmacyId)
      ) {
        throw new CheckoutError(
          `"${medicine.name}" belongs to another pharmacy and cannot be sold here.`,
          403,
        );
      }
      if (medicine.quantity < qty) {
        throw new CheckoutError(
          `Insufficient stock for "${medicine.name}". Available: ${medicine.quantity}, requested: ${qty}.`,
          409,
        );
      }
    }

    // Prescription gate: every Rx medicine needs an approved prescription
    // referencing this sale, linked to that medicine.
    const rxMedicines = medicines.filter(
      (m) => m.requiresPrescription && requestedQuantities.has(m.id.toString()),
    );
    let verifiedPrescriptionId: bigint | null = null;
    if (rxMedicines.length > 0) {
      if (!prescriptionId) {
        throw new CheckoutError(
          `"${rxMedicines[0]!.name}" requires an approved prescription.`,
          400,
        );
      }
      const prescription = await tx.prescription.findUnique({
        where: { id: prescriptionId },
        include: { linkedMedicines: { select: { id: true } } },
      });
      if (!prescription || prescription.status !== "approved") {
        throw new CheckoutError(
          "The referenced prescription is not approved.",
          400,
        );
      }
      const linkedIds = new Set(
        prescription.linkedMedicines.map((m) => m.id.toString()),
      );
      for (const medicine of rxMedicines) {
        if (!linkedIds.has(medicine.id.toString())) {
          throw new CheckoutError(
            `"${medicine.name}" requires an approved prescription linked to it.`,
            400,
          );
        }
      }
      verifiedPrescriptionId = prescription.id;
    }

    if (barcodes.length === 0) {
      for (const item of items) {
        const pid = BigInt(item.medicineId);
        const medicine = medicines.find((p) => p.id === pid)!;
        const quantity = Number(item.quantity);
        const price = new Prisma.Decimal(medicine.price);
        lines.push({
          medicineId: medicine.id,
          medicineName: medicine.name,
          quantity,
          price,
          total: price.times(quantity),
          unitOfMeasure: medicine.unitOfMeasure,
          packageSize: medicine.packageSize,
        });
      }
    }

    // Atomic conditional stock decrement per medicine in one statement. If
    // any medicine lacks sufficient stock the transaction rolls back every
    // decrement and reports the first short line in cart order.
    const decrementValues = Array.from(requestedQuantities.entries()).map(
      ([pidStr, qty]) => Prisma.sql`(${BigInt(pidStr)}::bigint, ${qty}::int)`,
    );
    if (decrementValues.length > 0) {
      const decremented = await tx.$queryRaw<Array<{ id: bigint }>>`
        UPDATE pharmgo_medicine AS m
        SET quantity = m.quantity - v.qty,
            updated_at = CURRENT_TIMESTAMP
        FROM (VALUES ${Prisma.join(decrementValues)}) AS v(id, qty)
        WHERE m.id = v.id
          AND m.is_active = true
          AND m.quantity >= v.qty
        RETURNING m.id
      `;
      if (decremented.length !== requestedQuantities.size) {
        const decrementedIds = new Set(
          decremented.map((row) => row.id.toString()),
        );
        for (const [pidStr] of requestedQuantities.entries()) {
          if (decrementedIds.has(pidStr)) continue;
          const medicine = medicines.find((p) => p.id.toString() === pidStr)!;
          throw new CheckoutError(
            `Insufficient stock for "${medicine.name}". Please rescan the item.`,
            409,
          );
        }
      }
    }

    const totalAmount = lines.reduce(
      (sum, l) => sum.plus(l.total),
      new Prisma.Decimal(0),
    );
    const effectiveDiscount = requestedDiscount.gt(totalAmount)
      ? totalAmount
      : requestedDiscount;
    const finalAmount = totalAmount.minus(effectiveDiscount);

    const now = new Date();
    const controlNumber = `ZN${now.getFullYear().toString().slice(2)}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}${Math.floor(Math.random() * 100000000).toString().padStart(8, "0")}`;

    const createdSale = await tx.sale.create({
      data: {
        userId: user.id,
        idempotencyKey,
        prescriptionId: verifiedPrescriptionId,
        totalAmount,
        discount: effectiveDiscount,
        finalAmount,
        paymentMethod,
        paymentConfirmed: true,
        controlNumber,
        termsAccepted: true,
        customerFullName,
        customerEmail,
        customerPhone,
        customerAddress,
        status: "completed",
        date: new Date(),
        items: {
          create: lines.map((l) => ({
            medicineId: l.medicineId,
            quantity: l.quantity,
            price: l.price,
            total: l.total,
          })),
        },
      },
      include: { items: true },
    });

    if (createdSale.items.length > 0) {
      const movementNow = new Date();
      await tx.stockMovement.createMany({
        data: createdSale.items.map((itemRow) => ({
          medicineId: itemRow.medicineId,
          saleItemId: itemRow.id,
          quantity: itemRow.quantity,
          movementType: "OUT",
          performedById: user.id,
          reference: `SALE-${createdSale.id.toString()}`,
          notes: `POS checkout (${paymentMethod})`,
          date: movementNow,
          updatedAt: movementNow,
        })),
      });
    }

    if (scannedLines.length > 0) {
      await markScannedBarcodesSold(tx, createdSale.id, scannedLines);
    } else {
      await markSaleBarcodesSold(
        tx,
        createdSale.id,
        new Map(
          Array.from(requestedQuantities.entries()).map(([id, qty]) => [
            BigInt(id),
            qty,
          ]),
        ),
      );
    }

    return {
      ...createdSale,
      lines,
      medicines,
      stockChanges: medicines.map((medicine) => ({
        medicineId: medicine.id,
        medicineName: medicine.name,
        pharmacyId: medicine.pharmacyId,
        previousQuantity: medicine.quantity,
        newQuantity:
          medicine.quantity -
          (requestedQuantities.get(medicine.id.toString()) ?? 0),
      })),
    };
  });

  const totalSoldUnits = sale.lines.reduce((sum, l) => sum + l.quantity, 0);
  const saleSubtotal = Number(sale.totalAmount);
  const saleDiscount = Number(sale.discount);

  const receipt = generateReceipt({
    saleId: sale.id.toString(),
    controlNumber: sale.controlNumber ?? "",
    customerFullName,
    customerEmail,
    items: sale.lines.map((line) => ({
      productId: line.medicineId.toString(),
      productName: line.medicineName,
      price: Number(line.price),
      quantity: line.quantity,
      lineTotal: Number(line.total),
      unitOfMeasure: line.unitOfMeasure,
      packageSize: line.packageSize,
    })),
    subtotal: saleSubtotal,
    discount: saleDiscount,
    grandTotal: Number(sale.finalAmount),
    paymentMethod: sale.paymentMethod,
    paymentStatus: "confirmed",
    createdAt: sale.createdAt,
  });

  // Post-commit side effects are independent: run them in parallel so the
  // receipt returns without serial audit/notification/email round-trips.
  const sideEffects: Array<Promise<unknown>> = [
    recordAuditLog({
      actorId: user.id,
      action: "POS_SALE_COMPLETED",
      entityType: "SALE",
      entityId: sale.id.toString(),
      summary: `POS sale #${sale.id.toString()} completed (${totalSoldUnits} unit(s), ${sale.paymentMethod}).`,
    }),
    ...sale.stockChanges.map((change) =>
      notifyStockLevelCrossing({
        productId: change.medicineId,
        productName: change.medicineName,
        pharmacyId: change.pharmacyId,
        previousQuantity: change.previousQuantity,
        newQuantity: change.newQuantity,
        excludeUserId: user.id,
      }).catch(() => undefined),
    ),
  ];
  if (
    isLargeDiscount(saleSubtotal, saleDiscount) &&
    saleDiscount >= LARGE_DISCOUNT_MIN_AMOUNT
  ) {
    const salePharmacyId =
      user.pharmacyId ?? sale.stockChanges[0]?.pharmacyId ?? null;
    const pct = Math.round((saleDiscount / saleSubtotal) * 100);
    sideEffects.push(
      notifyPharmacyUsers(salePharmacyId, ["manager"], {
        type: "LARGE_DISCOUNT",
        severity: "warning",
        title: "Large discount given",
        body: `Sale #${sale.id.toString()} gave a ${pct}% discount (TZS ${saleDiscount.toLocaleString()} off TZS ${saleSubtotal.toLocaleString()}) by ${user.fullName || user.username}.`,
        linkPath: `/sales/${sale.id.toString()}`,
        entityType: "SALE",
        entityId: sale.id.toString(),
        dedupeKeyBase: `LARGE_DISCOUNT:${sale.id.toString()}`,
        excludeUserId: user.id,
      }).catch(() => undefined),
    );
  }
  if (customerEmail) {
    sideEffects.push(
      sendOrderEmail(
        customerEmail,
        `Receipt #${sale.id.toString()} — PharmGo Pharmacy`,
        receipt,
      ).catch(() => undefined),
    );
  }
  await Promise.all(sideEffects);

  // Assemble the response DTO from the transaction result instead of
  // re-fetching the sale after commit.
  const medicineById = new Map(
    sale.medicines.map((medicine) => [medicine.id.toString(), medicine]),
  );
  const fullSale = {
    ...sale,
    user: {
      fullName: user.fullName,
      username: user.username,
      pharmacyId: user.pharmacyId,
    },
    items: sale.items.map((item) => ({
      ...item,
      medicine: medicineById.get(item.medicineId.toString()) ?? null,
    })),
  };

  return {
    sale: saleDTO(fullSale),
    receipt,
    ...(idempotencyKey ? {} : {}),
  };
}

/** Cancel a sale: restock atomically, IN movements, release barcodes. */
export async function cancelSale(user: CurrentUser, saleId: bigint) {
  const existing = await loadAccessibleSale(user, saleId);
  if (existing.status === "cancelled") {
    throw new CheckoutError("This sale is already cancelled.", 400);
  }
  if (existing.status === "refunded") {
    throw new CheckoutError(
      "This sale was refunded; it cannot be cancelled.",
      400,
    );
  }

  await prisma.$transaction(async (tx) => {
    const increments = new Map<string, { id: bigint; quantity: number }>();
    for (const item of existing.items) {
      const key = item.medicineId.toString();
      const entry = increments.get(key) ?? {
        id: item.medicineId,
        quantity: 0,
      };
      entry.quantity += item.quantity;
      increments.set(key, entry);
    }
    if (increments.size > 0) {
      const values = Array.from(increments.values()).map(
        (entry) =>
          Prisma.sql`(${entry.id}::bigint, ${entry.quantity}::int)`,
      );
      await tx.$executeRaw`
        UPDATE pharmgo_medicine AS m
        SET quantity = m.quantity + v.qty,
            updated_at = CURRENT_TIMESTAMP
        FROM (VALUES ${Prisma.join(values)}) AS v(id, qty)
        WHERE m.id = v.id
      `;
    }
    if (existing.items.length > 0) {
      const movementNow = new Date();
      await tx.stockMovement.createMany({
        data: existing.items.map((item) => ({
          medicineId: item.medicineId,
          saleItemId: item.id,
          quantity: item.quantity,
          movementType: "IN",
          performedById: user.id,
          reference: `SALE-${saleId.toString()}-CANCELLED`,
          notes: "Sale cancelled — restocked",
          date: movementNow,
          updatedAt: movementNow,
        })),
      });
    }
    await releaseSaleBarcodes(tx, saleId);
    await tx.sale.update({
      where: { id: saleId },
      data: { status: "cancelled" },
    });
  });

  const pharmacyId =
    user.pharmacyId ??
    existing.items.find((i) => i.medicine.pharmacyId)?.medicine.pharmacyId ??
    null;
  await Promise.all([
    recordAuditLog({
      actorId: user.id,
      action: "POS_SALE_CANCELLED",
      entityType: "SALE",
      entityId: saleId.toString(),
      summary: `Sale #${saleId.toString()} cancelled and restocked by ${user.fullName || user.username}.`,
    }),
    notifyPharmacyUsers(pharmacyId, ["manager"], {
      type: "SALE_CANCELLED",
      severity: "warning",
      title: "Sale cancelled",
      body: `Sale #${saleId.toString()} was cancelled and its items restocked by ${user.fullName || user.username}.`,
      linkPath: `/sales/${saleId.toString()}`,
      entityType: "SALE",
      entityId: saleId.toString(),
      dedupeKeyBase: `SALE_CANCELLED:${saleId.toString()}`,
      excludeUserId: user.id,
    }).catch(() => undefined),
  ]);

  return saleDTO({ ...existing, status: "cancelled" });
}

// ---------------------------------------------------------------------------
// Returns / refunds
// ---------------------------------------------------------------------------

export interface SaleReturnLabel {
  id: string;
  barcode: string;
  legacy_barcode: string | null;
  batch_no: string | null;
  expiry_date: string | null;
  sold: boolean;
}

export interface SaleReturnItem {
  id: string;
  medicine_id: string;
  medicine_name: string | null;
  barcode: string | null;
  quantity: number;
  price: string;
  total: string;
  unit_of_measure: string | null;
  package_size: number | null;
  returned: boolean;
  labels: SaleReturnLabel[];
}

export interface SaleReturnState {
  sale: ReturnType<typeof saleDTO>;
  items: SaleReturnItem[];
  refunded: boolean;
  fully_returned: boolean;
}

function returnReference(saleId: bigint, saleItemId: bigint): string {
  return `SALE-${saleId.toString()}-RETURN-${saleItemId.toString()}`;
}

type LoadedSale = Awaited<ReturnType<typeof loadAccessibleSale>>;

/** Build the return state for an already loaded, access-checked sale. */
async function buildSaleReturnState(
  sale: LoadedSale,
): Promise<SaleReturnState> {
  const saleId = sale.id;
  const expectedRefs = sale.items.map((item) =>
    returnReference(saleId, item.id),
  );
  const [labels, restocks] = await Promise.all([
    prisma.medicineBarcode.findMany({
      where: { saleId },
      select: {
        id: true,
        barcode: true,
        legacyBarcode: true,
        medicineId: true,
        batchNo: true,
        expiryDate: true,
        soldAt: true,
      },
      orderBy: { createdAt: "asc" },
    }),
    expectedRefs.length > 0
      ? prisma.stockMovement.findMany({
          where: { reference: { in: expectedRefs } },
          select: { reference: true },
        })
      : Promise.resolve([] as Array<{ reference: string | null }>),
  ]);
  const returnedRefs = new Set(restocks.map((r) => r.reference));
  const labelsByMedicine = new Map<string, typeof labels>();
  for (const label of labels) {
    const key = label.medicineId.toString();
    const list = labelsByMedicine.get(key);
    if (list) list.push(label);
    else labelsByMedicine.set(key, [label]);
  }
  const items: SaleReturnItem[] = sale.items.map((item) => {
    const itemLabels = labelsByMedicine.get(item.medicineId.toString()) ?? [];
    return {
      id: item.id.toString(),
      medicine_id: item.medicineId.toString(),
      medicine_name: item.medicine.name,
      barcode: item.medicine.barcode,
      quantity: item.quantity,
      price: String(item.price),
      total: String(item.total),
      unit_of_measure: item.medicine.unitOfMeasure ?? null,
      package_size: item.medicine.packageSize ?? null,
      returned: returnedRefs.has(returnReference(saleId, item.id)),
      labels: itemLabels.map((l) => ({
        id: l.id,
        barcode: l.barcode,
        legacy_barcode: l.legacyBarcode,
        batch_no: l.batchNo,
        expiry_date: l.expiryDate ? l.expiryDate.toISOString() : null,
        sold: l.soldAt !== null,
      })),
    };
  });
  const refunded = sale.status === "refunded";
  return {
    sale: saleDTO(sale),
    items,
    refunded,
    fully_returned: refunded && items.every((i) => i.returned),
  };
}

/** One sale with its sold unit labels and per-item return status. */
export async function getSaleReturnState(
  user: CurrentUser,
  saleId: bigint,
): Promise<SaleReturnState> {
  const sale = await loadAccessibleSale(user, saleId);
  return buildSaleReturnState(sale);
}

/** Find a sale by its receipt control number for the return flow. */
export async function lookupSaleForReturn(
  user: CurrentUser,
  controlNumber: string,
): Promise<SaleReturnState> {
  const term = controlNumber.trim();
  if (!term) throw new CheckoutError("Enter the receipt control number.", 400);
  const sale = await prisma.sale.findFirst({
    where: { controlNumber: term, ...saleScopeWhere(user) },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  if (!sale) {
    throw new CheckoutError("No sale matches that control number.", 404);
  }
  return getSaleReturnState(user, sale.id);
}

/** Confirm the refund for a sale. Idempotent; items are restocked later. */
export async function confirmSaleRefund(
  user: CurrentUser,
  saleId: bigint,
): Promise<SaleReturnState> {
  const sale = await loadAccessibleSale(user, saleId);
  if (sale.status === "cancelled") {
    throw new CheckoutError(
      "This sale was cancelled and cannot be refunded.",
      400,
    );
  }
  const refundedSale: LoadedSale =
    sale.status === "refunded" ? sale : { ...sale, status: "refunded" };
  if (sale.status !== "refunded") {
    await prisma.sale.update({
      where: { id: saleId },
      data: { status: "refunded" },
    });
    const pharmacyId =
      user.pharmacyId ??
      sale.items.find((i) => i.medicine.pharmacyId)?.medicine.pharmacyId ??
      null;
    await Promise.all([
      recordAuditLog({
        actorId: user.id,
        action: "POS_SALE_REFUNDED",
        entityType: "SALE",
        entityId: saleId.toString(),
        summary: `Sale #${saleId.toString()} refunded by ${user.fullName || user.username}.`,
      }),
      notifyPharmacyUsers(pharmacyId, ["manager"], {
        type: "SALE_REFUNDED",
        severity: "warning",
        title: "Sale refunded",
        body: `Sale #${saleId.toString()} was refunded by ${user.fullName || user.username}. Items are restocked as they are returned.`,
        linkPath: `/sales/${saleId.toString()}`,
        entityType: "SALE",
        entityId: saleId.toString(),
        dedupeKeyBase: `SALE_REFUNDED:${saleId.toString()}`,
        excludeUserId: user.id,
      }).catch(() => undefined),
    ]);
  }
  return buildSaleReturnState(refundedSale);
}

/**
 * Return one sale item to stock after a refund: quantity back on the
 * medicine, an IN movement tagged with the return reference, and the
 * item's sold unit labels released to unsold stock.
 */
export async function returnSaleItem(
  user: CurrentUser,
  saleId: bigint,
  saleItemId: bigint,
): Promise<SaleReturnState> {
  const sale = await loadAccessibleSale(user, saleId);
  if (sale.status === "cancelled") {
    throw new CheckoutError(
      "This sale was cancelled; its items were already restocked.",
      400,
    );
  }
  if (sale.status !== "refunded") {
    throw new CheckoutError(
      "Confirm the refund before returning items to stock.",
      400,
    );
  }
  const item = sale.items.find((i) => i.id === saleItemId);
  if (!item) throw new CheckoutError("Sale item not found.", 404);
  const reference = returnReference(saleId, item.id);

  await prisma.$transaction(async (tx) => {
    const already = await tx.stockMovement.findFirst({
      where: { reference },
      select: { id: true },
    });
    if (already) {
      throw new CheckoutError("This item was already returned to stock.", 400);
    }
    await tx.medicine.update({
      where: { id: item.medicineId },
      data: { quantity: { increment: item.quantity } },
    });
    await tx.stockMovement.create({
      data: {
        medicineId: item.medicineId,
        saleItemId: item.id,
        quantity: item.quantity,
        movementType: "IN",
        performedById: user.id,
        reference,
        notes: "Sale return — restocked",
      },
    });
    // Release this medicine's sold unit labels back to unsold stock.
    await tx.medicineBarcode.updateMany({
      where: { saleId, medicineId: item.medicineId },
      data: { soldAt: null, saleId: null },
    });
  });

  const [state] = await Promise.all([
    buildSaleReturnState(sale),
    recordAuditLog({
      actorId: user.id,
      action: "POS_SALE_RETURNED_TO_STOCK",
      entityType: "SALE",
      entityId: saleId.toString(),
      summary: `Sale #${saleId.toString()} item ${item.id.toString()} (${item.medicine.name} ×${item.quantity}) returned to stock by ${user.fullName || user.username}.`,
    }),
  ]);

  return state;
}
