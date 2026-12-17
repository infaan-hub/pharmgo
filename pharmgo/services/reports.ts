import { prisma } from "@/lib/db";
import { getDashboardOverview } from "@/lib/dashboard";
import { buildDashboardPeriod, type DashboardRange } from "@/lib/dashboard-range";
import { normalizeRole } from "@/lib/auth/roles";
import { medicineScopeWhere, resolvePharmacyScope, saleScopeWhere } from "@/lib/pharmacy-access";
import { DEAD_STOCK_DAYS } from "@/lib/inventory";
import type { CurrentUser } from "@/lib/auth/request";
import { Prisma } from "@prisma/client";

function num(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const n = typeof value === "number" ? value : Number(value.toString());
  return Number.isFinite(n) ? n : 0;
}

/**
 * End-of-day Z-Report + gross-profit analytics + per-cashier activity.
 * Manager/admin only (route-enforced).
 */
export async function getReports(
  user: CurrentUser,
  range: DashboardRange,
  requestedPharmacyId?: bigint | null,
) {
  const overview = await getDashboardOverview(user, range, requestedPharmacyId);
  const period = buildDashboardPeriod(range, new Date());
  const scope = saleScopeWhere(user, requestedPharmacyId);
  const scopeInfo = resolvePharmacyScope(user, requestedPharmacyId);
  const pharmacyId = scopeInfo.type === "pharmacy" ? scopeInfo.pharmacyId : null;

  const revenueWhere: Prisma.SaleWhereInput = {
    ...scope,
    createdAt: { gte: period.start, lt: period.end },
    status: { not: "cancelled" },
    paymentConfirmed: true,
  };

  // Per-cashier activity.
  const sales = await prisma.sale.findMany({
    where: revenueWhere,
    select: {
      userId: true,
      finalAmount: true,
      user: { select: { fullName: true, username: true, role: true } },
    },
  });
  const byCashier = new Map<string, {
    user_id: string;
    name: string;
    role: string;
    sales_count: number;
    revenue: number;
  }>();
  for (const s of sales) {
    const key = s.userId?.toString() ?? "unknown";
    const row = byCashier.get(key) ?? {
      user_id: key,
      name: s.user ? s.user.fullName || s.user.username : "Unknown",
      role: s.user?.role ? normalizeRole(s.user.role) : "unknown",
      sales_count: 0,
      revenue: 0,
    };
    row.sales_count += 1;
    row.revenue += num(s.finalAmount);
    byCashier.set(key, row);
  }

  // Dead stock: in-stock medicines with no sale in the last N days.
  const medScope = medicineScopeWhere(user, requestedPharmacyId);
  const cutoff = new Date(Date.now() - DEAD_STOCK_DAYS * 86_400_000);
  const inStock = await prisma.medicine.findMany({
    where: { ...medScope, isActive: true, quantity: { gt: 0 } },
    select: {
      id: true,
      name: true,
      barcode: true,
      quantity: true,
      price: true,
      costPrice: true,
    },
    orderBy: { name: "asc" },
  });
  const lastSold =
    inStock.length > 0
      ? await prisma.saleItem.groupBy({
          by: ["medicineId"],
          where: {
            medicineId: { in: inStock.map((m) => m.id) },
            sale: { status: { not: "cancelled" } },
          },
          _max: { createdAt: true },
        })
      : [];
  const lastSoldById = new Map(
    lastSold.map((r) => [r.medicineId.toString(), r._max.createdAt]),
  );
  const deadAll = inStock
    .filter((m) => {
      const at = lastSoldById.get(m.id.toString());
      return !at || at.getTime() < cutoff.getTime();
    })
    .map((m) => ({
      medicine_id: m.id.toString(),
      medicine_name: m.name,
      barcode: m.barcode,
      stock: m.quantity,
      price: num(m.price),
      stock_value: num(m.costPrice) * m.quantity,
      last_sold_at:
        lastSoldById.get(m.id.toString())?.toISOString() ?? null,
    }))
    .sort((a, b) => b.stock_value - a.stock_value);
  const deadStock = {
    threshold_days: DEAD_STOCK_DAYS,
    items: deadAll.slice(0, 100),
    totals: {
      count: deadAll.length,
      units: deadAll.reduce((s, i) => s + i.stock, 0),
      stock_value:
        Math.round(deadAll.reduce((s, i) => s + i.stock_value, 0) * 100) / 100,
    },
  };

  return {
    range,
    period: overview.period,
    pharmacy_id: pharmacyId?.toString() ?? null,
    z_report: {
      revenue: overview.metrics.revenue,
      discounts_given: overview.metrics.discounts_given,
      gross_profit: overview.metrics.gross_profit,
      gross_margin_pct: overview.metrics.gross_margin_pct,
      sales_count: overview.metrics.sales_count,
      units_sold: overview.metrics.units_sold,
      average_basket: overview.metrics.average_basket,
      payment_methods: overview.payment_methods,
    },
    metrics: overview.metrics,
    trend: overview.trend,
    top_sellers: overview.top_sellers,
    profitability: overview.profitability,
    dead_stock: deadStock,
    cashier_activity: Array.from(byCashier.values()).sort(
      (a, b) => b.revenue - a.revenue,
    ),
  };
}
