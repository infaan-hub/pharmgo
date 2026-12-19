import { prisma } from "@/lib/db";
import { getDashboardOverview } from "@/lib/dashboard";
import { buildDashboardPeriod, type DashboardRange } from "@/lib/dashboard-range";
import { normalizeRole } from "@/lib/auth/roles";
import {
  medicineScopeSql,
  resolvePharmacyScope,
  saleScopeWhere,
} from "@/lib/pharmacy-access";
import { DEAD_STOCK_DAYS } from "@/lib/inventory";
import type { CurrentUser } from "@/lib/auth/request";
import { Prisma } from "@prisma/client";

function num(
  value: Prisma.Decimal | number | string | bigint | null | undefined,
): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === "bigint") return Number(value);
  const n = typeof value === "number" ? value : Number(value.toString());
  return Number.isFinite(n) ? n : 0;
}

type DeadStockRow = {
  id: bigint;
  name: string;
  barcode: string;
  quantity: number;
  price: string;
  cost_price: string;
  last_sold_at: Date | null;
  total_count: number;
  total_units: bigint;
  total_stock_value: string;
};

/**
 * End-of-day Z-Report + gross-profit analytics + per-cashier activity.
 * Manager/admin only (route-enforced).
 */
export async function getReports(
  user: CurrentUser,
  range: DashboardRange,
  requestedPharmacyId?: bigint | null,
) {
  const period = buildDashboardPeriod(range, new Date());
  const scope = saleScopeWhere(user, requestedPharmacyId);
  const scopeInfo = resolvePharmacyScope(user, requestedPharmacyId);
  const pharmacyId =
    scopeInfo.type === "pharmacy" ? scopeInfo.pharmacyId : null;

  const revenueWhere: Prisma.SaleWhereInput = {
    ...scope,
    createdAt: { gte: period.start, lt: period.end },
    status: { not: "cancelled" },
    paymentConfirmed: true,
  };

  // Per-cashier activity: aggregated in the database, then user names are
  // resolved in one batch query instead of loading every sale row.
  const cashierPromise = (async () => {
    const groups = await prisma.sale.groupBy({
      by: ["userId"],
      where: revenueWhere,
      _sum: { finalAmount: true },
      _count: { _all: true },
    });
    const userIds = groups
      .map((g) => g.userId)
      .filter((id): id is bigint => id !== null);
    const users = userIds.length
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, fullName: true, username: true, role: true },
        })
      : [];
    const userById = new Map(users.map((u) => [u.id.toString(), u]));
    return groups
      .map((group) => {
        const key = group.userId?.toString() ?? "unknown";
        const cashier =
          group.userId !== null ? userById.get(key) : undefined;
        return {
          user_id: key,
          name: cashier
            ? cashier.fullName || cashier.username
            : "Unknown",
          role: cashier?.role ? normalizeRole(cashier.role) : "unknown",
          sales_count: group._count._all,
          revenue: num(group._sum.finalAmount),
        };
      })
      .sort((a, b) => b.revenue - a.revenue);
  })();

  // Dead stock: in-stock medicines with no non-cancelled sale in the last N
  // days. A lateral index lookup finds each medicine's last sale; window
  // aggregates return totals and the top 100 rows in one query.
  const cutoff = new Date(Date.now() - DEAD_STOCK_DAYS * 86_400_000);
  const deadStockPromise = (async () => {
    const rows = await prisma.$queryRaw<DeadStockRow[]>`
      WITH dead AS (
        SELECT m.id,
               m.name,
               m.barcode,
               m.quantity,
               m.price::text AS price,
               m.cost_price::text AS cost_price,
               ls.last_sold_at
        FROM pharmgo_medicine m
        LEFT JOIN LATERAL (
          SELECT MAX(si.created_at) AS last_sold_at
          FROM pharmgo_saleitem si
          JOIN pharmgo_sale s ON s.id = si.sale_id
          WHERE si.medicine_id = m.id AND s.status <> 'cancelled'
        ) ls ON true
        WHERE m.is_active = true
          AND m.quantity > 0
          AND ${medicineScopeSql(user, requestedPharmacyId)}
          AND (ls.last_sold_at IS NULL OR ls.last_sold_at < ${cutoff})
      )
      SELECT id,
             name,
             barcode,
             quantity,
             price,
             cost_price,
             last_sold_at,
             (COUNT(*) OVER ())::int AS total_count,
             (SUM(quantity) OVER ())::bigint AS total_units,
             (SUM(cost_price::numeric * quantity) OVER ())::text AS total_stock_value
      FROM dead
      ORDER BY cost_price::numeric * quantity DESC
      LIMIT 100
    `;
    const first = rows[0];
    return {
      threshold_days: DEAD_STOCK_DAYS,
      items: rows.map((row) => ({
        medicine_id: row.id.toString(),
        medicine_name: row.name,
        barcode: row.barcode,
        stock: row.quantity,
        price: num(row.price),
        stock_value: num(row.cost_price) * row.quantity,
        last_sold_at: row.last_sold_at
          ? new Date(row.last_sold_at).toISOString()
          : null,
      })),
      totals: {
        count: first?.total_count ?? 0,
        units: num(first?.total_units ?? 0),
        stock_value:
          Math.round(num(first?.total_stock_value ?? 0) * 100) / 100,
      },
    };
  })();

  const [overview, cashierActivity, deadStock] = await Promise.all([
    getDashboardOverview(user, range, requestedPharmacyId),
    cashierPromise,
    deadStockPromise,
  ]);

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
    cashier_activity: cashierActivity,
  };
}
