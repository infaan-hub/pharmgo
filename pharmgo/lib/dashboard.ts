// Dashboard aggregation service.
//
// Every figure is computed from the Prisma models. Revenue only counts
// completed, paid sales (paymentConfirmed). Cancelled sales are never
// revenue. All periods are evaluated in the Africa/Dar_es_Salaam
// business timezone.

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
import { normalizeRole } from "@/lib/auth/roles";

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
    paymentConfirmed: true,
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

  // One fetch for the whole period, bucketed in memory below (and reused
  // by the profitability computation) — per-bucket queries blow the RLS
  // transaction timeout on remote (Neon) databases.
  const [periodSales, periodItems] = await Promise.all([
    prisma.sale.findMany({
      where: revenueWhere(period.start, period.end, saleScope),
      select: { finalAmount: true, createdAt: true },
      take: 10000,
    }),
    prisma.saleItem.findMany({
      where: { sale: revenueWhere(period.start, period.end, saleScope) },
      select: {
        medicineId: true,
        quantity: true,
        total: true,
        createdAt: true,
        sale: { select: { discount: true, totalAmount: true } },
      },
    }),
  ]);
  const buckets = buildDashboardBuckets(period);
  const bucketValues = buckets.map((bucket) => {
    let revenue = 0;
    let sales = 0;
    for (const s of periodSales) {
      if (s.createdAt >= bucket.start && s.createdAt < bucket.end) {
        revenue += num(s.finalAmount);
        sales += 1;
      }
    }
    let units = 0;
    for (const item of periodItems) {
      if (item.createdAt >= bucket.start && item.createdAt < bucket.end) {
        units += item.quantity;
      }
    }
    return { label: bucket.label, revenue, sales, units };
  });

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

  // Medic profitability: every active medicine ranked by potential profit
  // ((selling - cost) x units in stock), with period sales/discount share.
  const activeMeds = await prisma.medicine.findMany({
    where: { ...medScope, isActive: true },
    select: {
      id: true,
      name: true,
      barcode: true,
      price: true,
      costPrice: true,
      quantity: true,
      category: { select: { name: true } },
    },
  });
  const soldById = new Map<
    string,
    { units: number; revenue: number; discountShare: number }
  >();
  for (const item of periodItems) {
    const key = item.medicineId.toString();
    const entry = soldById.get(key) ?? { units: 0, revenue: 0, discountShare: 0 };
    entry.units += item.quantity;
    entry.revenue += num(item.total);
    const saleTotal = num(item.sale.totalAmount);
    if (saleTotal > 0) {
      entry.discountShare +=
        num(item.sale.discount) * (num(item.total) / saleTotal);
    }
    soldById.set(key, entry);
  }
  const profitabilityItems = activeMeds
    .map((med) => {
      const price = num(med.price);
      const costPrice = num(med.costPrice);
      const marginPerUnit = price - costPrice;
      const sold = soldById.get(med.id.toString()) ?? {
        units: 0,
        revenue: 0,
        discountShare: 0,
      };
      const cost = costPrice * sold.units;
      const profitEarned = sold.revenue - cost - sold.discountShare;
      return {
        medicine_id: med.id.toString(),
        medicine_name: med.name,
        barcode: med.barcode,
        category: med.category?.name ?? null,
        stock: med.quantity,
        price,
        cost_price: costPrice,
        margin_per_unit: marginPerUnit,
        units_sold: sold.units,
        discount_provided: Math.round(sold.discountShare * 100) / 100,
        profit_earned: Math.round(profitEarned * 100) / 100,
        stock_cost_value: costPrice * med.quantity,
        potential_profit: marginPerUnit * med.quantity,
        // Backwards-compatible fields for the reports table.
        quantity: sold.units,
        revenue: sold.revenue,
        cost,
        profit: Math.round(profitEarned * 100) / 100,
        margin_pct:
          sold.revenue > 0
            ? Math.round((profitEarned / sold.revenue) * 10000) / 100
            : 0,
      };
    })
    .sort(
      (a, b) =>
        b.potential_profit - a.potential_profit ||
        b.profit_earned - a.profit_earned,
    )
    .slice(0, 10);
  const stockCostValue = activeMeds.reduce(
    (sum, m) => sum + num(m.costPrice) * m.quantity,
    0,
  );
  const retailValue = activeMeds.reduce(
    (sum, m) => sum + num(m.price) * m.quantity,
    0,
  );
  const profitability = {
    items: profitabilityItems,
    totals: {
      stock_cost_value: stockCostValue,
      retail_value: retailValue,
      potential_profit: retailValue - stockCostValue,
      profit_earned: current.grossProfit,
      discount_provided: current.discount,
      products_count: activeMeds.length,
      stock_units: activeMeds.reduce((s, m) => s + m.quantity, 0),
    },
  };

  const stockValue = await prisma.medicine.aggregate({
    where: { ...medScope, isActive: true },
    _sum: { quantity: true },
  });
  void stockValue;

  const outOfStock = await prisma.medicine.count({
    where: { ...medScope, isActive: true, quantity: 0 },
  });

  // Latest stock movements (stock activity panel).
  const recentMovements = await prisma.stockMovement.findMany({
    where: {
      ...(Object.keys(medScope).length > 0 ? { medicine: medScope } : {}),
    },
    orderBy: [{ date: "desc" }, { id: "desc" }],
    take: 4,
    include: {
      medicine: { select: { name: true } },
      performedBy: { select: { fullName: true, username: true } },
    },
  });

  const pctChange = (cur: number, prev: number) =>
    prev === 0 ? (cur === 0 ? 0 : 100) : Math.round(((cur - prev) / prev) * 10000) / 100;

  // Admin: rank pharmacies by confirmed revenue in the period.
  const isAdmin = normalizeRole(user.role) === "admin";
  let topPharmacies: Array<{
    pharmacy_id: string | null;
    name: string;
    revenue: number;
    sales: number;
  }> = [];
  if (isAdmin) {
    const rows = await prisma.sale.findMany({
      where: revenueWhere(period.start, period.end, saleScope),
      select: { finalAmount: true, user: { select: { pharmacyId: true } } },
      take: 10000,
    });
    const byPharmacy = new Map<string, { revenue: number; sales: number }>();
    for (const row of rows) {
      const key = row.user?.pharmacyId?.toString() ?? "unassigned";
      const entry = byPharmacy.get(key) ?? { revenue: 0, sales: 0 };
      entry.revenue += num(row.finalAmount);
      entry.sales += 1;
      byPharmacy.set(key, entry);
    }
    const pharmacyIds = [...byPharmacy.keys()]
      .filter((k) => k !== "unassigned")
      .map((k) => BigInt(k));
    const pharmacies = pharmacyIds.length
      ? await prisma.pharmacy.findMany({
          where: { id: { in: pharmacyIds } },
          select: { id: true, name: true },
        })
      : [];
    const nameById = new Map(pharmacies.map((p) => [p.id.toString(), p.name]));
    topPharmacies = [...byPharmacy.entries()]
      .map(([key, value]) => ({
        pharmacy_id: key === "unassigned" ? null : key,
        name:
          key === "unassigned"
            ? "Unassigned"
            : (nameById.get(key) ?? "Pharmacy"),
        revenue: Math.round(value.revenue * 100) / 100,
        sales: value.sales,
      }))
      .sort((a, b) => b.revenue - a.revenue || b.sales - a.sales)
      .slice(0, 5);
  }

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
    top_pharmacies: topPharmacies,
    profitability,
    recent_sales: recentSales.map((s) => ({
      id: s.id.toString(),
      customer_name: s.customerFullName || "Walk-in Customer",
      cashier_name: s.user ? s.user.fullName || s.user.username : null,
      control_number: s.controlNumber ?? null,
      payment_status: s.paymentConfirmed ? "confirmed" : null,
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
