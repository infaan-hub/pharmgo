// Dashboard aggregation service.
//
// Every figure is computed from the Prisma models. Revenue only counts
// confirmed payments, plus legacy sales marked paid before a payment row
// existed. Cancelled sales are never revenue. All periods are evaluated
// in the Africa/Dar_es_Salaam business timezone.

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  buildDashboardBuckets,
  buildDashboardPeriod,
  type DashboardRange,
} from "@/lib/dashboard-range";
import { LOW_STOCK_THRESHOLD } from "@/lib/inventory";
import {
  medicineScopeWhere,
  resolvePharmacyScope,
  saleScopeWhere,
} from "@/lib/pharmacy-access";
import type { CurrentUser } from "@/lib/auth/request";

function num(value: Prisma.Decimal | number | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const n = typeof value === "number" ? value : Number(value.toString());
  return Number.isFinite(n) ? n : 0;
}

/** Confirmed-revenue sale filter for a window. */
function revenueWhere(
  start: Date,
  end: Date,
  scope: Prisma.SaleWhereInput,
): Prisma.SaleWhereInput {
  return {
    ...scope,
    createdAt: { gte: start, lt: end },
    status: { not: "cancelled" },
    OR: [
      { payment: { is: { status: "confirmed" } } },
      { payment: { is: null }, paymentConfirmed: true },
    ],
  };
}

async function aggregateWindow(
  start: Date,
  end: Date,
  scope: Prisma.SaleWhereInput,
) {
  const [sales, items] = await Promise.all([
    prisma.sale.findMany({
      where: revenueWhere(start, end, scope),
      select: { finalAmount: true, discount: true },
    }),
    prisma.saleItem.findMany({
      where: {
        sale: revenueWhere(start, end, scope),
      },
      select: {
        quantity: true,
        price: true,
        medicine: { select: { costPrice: true } },
      },
    }),
  ]);
  const revenue = sales.reduce((s, x) => s + num(x.finalAmount), 0);
  const discount = sales.reduce((s, x) => s + num(x.discount), 0);
  const grossProfit =
    items.reduce(
      (s, i) => s + (num(i.price) - num(i.medicine.costPrice)) * i.quantity,
      0,
    ) - discount;
  const units = items.reduce((s, i) => s + i.quantity, 0);
  return { revenue, discount, grossProfit, units, salesCount: sales.length };
}

export async function getDashboardOverview(
  user: CurrentUser,
  range: DashboardRange,
  requestedPharmacyId?: bigint | null,
) {
  const period = buildDashboardPeriod(range, new Date());
  const saleScope = saleScopeWhere(user, requestedPharmacyId);
  const medScope = medicineScopeWhere(user, requestedPharmacyId);
  const scopeInfo = resolvePharmacyScope(user, requestedPharmacyId);
  const pharmacyId =
    scopeInfo.type === "pharmacy" ? scopeInfo.pharmacyId : null;

  const [current, previous] = await Promise.all([
    aggregateWindow(period.start, period.end, saleScope),
    aggregateWindow(period.previousStart, period.previousEnd, saleScope),
  ]);

  const buckets = buildDashboardBuckets(period);
  const bucketValues = await Promise.all(
    buckets.map(async (bucket) => {
      const [agg, unitsAgg] = await Promise.all([
        prisma.sale.aggregate({
          where: revenueWhere(bucket.start, bucket.end, saleScope),
          _sum: { finalAmount: true },
          _count: { _all: true },
        }),
        prisma.saleItem.aggregate({
          where: { sale: revenueWhere(bucket.start, bucket.end, saleScope) },
          _sum: { quantity: true },
        }),
      ]);
      return {
        label: bucket.label,
        revenue: num(agg._sum.finalAmount),
        sales: agg._count._all,
        units: unitsAgg._sum.quantity ?? 0,
      };
    }),
  );

  const [byMethod, topSellers, recentSales, lowStock, inventoryAgg] =
    await Promise.all([
      prisma.sale.groupBy({
        by: ["paymentMethod"],
        where: revenueWhere(period.start, period.end, saleScope),
        _sum: { finalAmount: true },
        _count: { _all: true },
      }),
      prisma.saleItem.groupBy({
        by: ["medicineId"],
        where: { sale: revenueWhere(period.start, period.end, saleScope) },
        _sum: { quantity: true, total: true },
        orderBy: { _sum: { quantity: "desc" } },
        take: 5,
      }),
      prisma.sale.findMany({
        where: {
          ...saleScope,
          createdAt: { gte: period.start, lt: period.end },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 6,
        include: {
          user: { select: { fullName: true, username: true } },
          payment: { select: { status: true, controlNumber: true } },
          items: {
            select: { medicine: { select: { name: true } }, quantity: true },
          },
        },
      }),
      prisma.medicine.findMany({
        where: {
          ...medScope,
          isActive: true,
          quantity: { lte: LOW_STOCK_THRESHOLD },
        },
        orderBy: [{ quantity: "asc" }, { name: "asc" }],
        take: 6,
        select: { id: true, name: true, quantity: true, barcode: true },
      }),
      prisma.medicine.aggregate({
        where: { ...medScope, isActive: true },
        _count: { _all: true },
        _sum: { quantity: true },
      }),
    ]);

  // Resolve top-seller names.
  const topSellerIds = topSellers.map((t) => t.medicineId);
  const topMedicines = topSellerIds.length
    ? await prisma.medicine.findMany({
        where: { id: { in: topSellerIds } },
        select: { id: true, name: true, barcode: true },
      })
    : [];
  const medById = new Map(topMedicines.map((m) => [m.id.toString(), m]));

  // Product profitability (margin) for the period.
  const profitRows = await prisma.saleItem.groupBy({
    by: ["medicineId"],
    where: { sale: revenueWhere(period.start, period.end, saleScope) },
    _sum: { quantity: true, total: true },
  });
  const profitMeds = profitRows.length
    ? await prisma.medicine.findMany({
        where: { id: { in: profitRows.map((r) => r.medicineId) } },
        select: { id: true, name: true, costPrice: true, price: true },
      })
    : [];
  const profitById = new Map(profitMeds.map((m) => [m.id.toString(), m]));
  const profitability = profitRows
    .map((r) => {
      const med = profitById.get(r.medicineId.toString());
      if (!med) return null;
      const revenue = num(r._sum.total);
      const cost = num(med.costPrice) * (r._sum.quantity ?? 0);
      const profit = revenue - cost;
      return {
        medicine_id: r.medicineId.toString(),
        medicine_name: med.name,
        quantity: r._sum.quantity ?? 0,
        revenue,
        cost,
        profit,
        margin_pct:
          revenue > 0 ? Math.round((profit / revenue) * 10000) / 100 : 0,
      };
    })
    .filter(Boolean)
    .sort((a, b) => (b!.profit - a!.profit) || 0)
    .slice(0, 10);

  const stockValue = await prisma.medicine.aggregate({
    where: { ...medScope, isActive: true },
    _sum: { quantity: true },
  });
  void stockValue;

  const outOfStock = await prisma.medicine.count({
    where: { ...medScope, isActive: true, quantity: 0 },
  });

  // Pending-payment queue totals + latest stock movements (alerts/stock
  // activity panels).
  const pendingWhere: Prisma.PaymentWhereInput = {
    status: "pending",
    ...(pharmacyId
      ? { sale: { user: { pharmacyId } } }
      : scopeInfo.type === "pharmacy"
        ? { sale: { user: { pharmacyId: scopeInfo.pharmacyId } } }
        : {}),
  };
  const [pendingRows, recentMovements] = await Promise.all([
    prisma.payment.findMany({
      where: pendingWhere,
      select: { sale: { select: { finalAmount: true } } },
      take: 500,
    }),
    prisma.stockMovement.findMany({
      where: {
        ...(Object.keys(medScope).length > 0 ? { medicine: medScope } : {}),
      },
      orderBy: [{ date: "desc" }, { id: "desc" }],
      take: 4,
      include: {
        medicine: { select: { name: true } },
        performedBy: { select: { fullName: true, username: true } },
      },
    }),
  ]);
  const pendingCount = pendingRows.length;
  const pendingAmount = pendingRows.reduce(
    (sum, p) => sum + num(p.sale.finalAmount),
    0,
  );

  const pctChange = (cur: number, prev: number) =>
    prev === 0 ? (cur === 0 ? 0 : 100) : Math.round(((cur - prev) / prev) * 10000) / 100;

  return {
    range,
    generated_at: new Date().toISOString(),
    period: {
      start: period.start.toISOString(),
      end: period.end.toISOString(),
    },
    pharmacy_id: pharmacyId?.toString() ?? null,
    scope: scopeInfo.type,
    metrics: {
      revenue: current.revenue,
      revenue_change_pct: pctChange(current.revenue, previous.revenue),
      sales_count: current.salesCount,
      sales_change_pct: pctChange(current.salesCount, previous.salesCount),
      units_sold: current.units,
      units_change_pct: pctChange(current.units, previous.units),
      gross_profit: current.grossProfit,
      gross_margin_pct:
        current.revenue > 0
          ? Math.round((current.grossProfit / current.revenue) * 1000) / 10
          : 0,
      profit_change_pct: pctChange(current.grossProfit, previous.grossProfit),
      discounts_given: current.discount,
      average_basket:
        current.salesCount > 0
          ? Math.round((current.revenue / current.salesCount) * 100) / 100
          : 0,
    },
    trend: bucketValues,
    payment_methods: byMethod.map((m) => ({
      method: m.paymentMethod,
      revenue: num(m._sum.finalAmount),
      sales: m._count._all,
    })),
    top_sellers: topSellers.map((t) => {
      const med = medById.get(t.medicineId.toString());
      return {
        medicine_id: t.medicineId.toString(),
        medicine_name: med?.name ?? "Medicine",
        barcode: med?.barcode ?? null,
        quantity: t._sum.quantity ?? 0,
        revenue: num(t._sum.total),
      };
    }),
    profitability,
    recent_sales: recentSales.map((s) => ({
      id: s.id.toString(),
      customer_name: s.customerFullName || "Walk-in Customer",
      cashier_name: s.user ? s.user.fullName || s.user.username : null,
      control_number: s.payment?.controlNumber ?? null,
      payment_status: s.payment?.status ?? null,
      total: num(s.finalAmount),
      status: s.status,
      item_count: s.items.reduce((sum, i) => sum + i.quantity, 0),
      created_at: s.createdAt.toISOString(),
    })),
    inventory: {
      medicines: inventoryAgg._count._all,
      units_in_stock: inventoryAgg._sum.quantity ?? 0,
      low_stock: lowStock.length,
      out_of_stock: outOfStock,
    },
    low_stock_items: lowStock.map((m) => ({
      id: m.id.toString(),
      name: m.name,
      barcode: m.barcode,
      quantity: m.quantity,
    })),
    pending_payments: {
      count: pendingCount,
      amount: pendingAmount,
    },
    recent_movements: recentMovements.map((m) => ({
      id: m.id.toString(),
      medicine_name: m.medicine.name,
      movement_type: m.movementType,
      quantity: m.quantity,
      performed_by_name: m.performedBy
        ? m.performedBy.fullName || m.performedBy.username
        : null,
      date: m.date.toISOString(),
    })),
  };
}
