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
  medicineScopeSql,
  medicineScopeWhere,
  resolvePharmacyScope,
  saleScopeSql,
  saleScopeWhere,
} from "@/lib/pharmacy-access";
import type { CurrentUser } from "@/lib/auth/request";
import { normalizeRole } from "@/lib/auth/roles";
import { getZonedParts } from "@/lib/timezone";

function num(
  value: Prisma.Decimal | number | string | bigint | null | undefined,
): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === "bigint") return Number(value);
  const n = typeof value === "number" ? value : Number(value.toString());
  return Number.isFinite(n) ? n : 0;
}

/** Confirmed-revenue sale filter for a window in SQL (sale aliased as `s`). */
function revenueSql(
  start: Date,
  end: Date,
  scope: Prisma.Sql,
): Prisma.Sql {
  return Prisma.sql`(${scope})
    AND s.created_at >= ${start}
    AND s.created_at < ${end}
    AND s.payment_confirmed = true
    AND s.status <> 'cancelled'`;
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

type WindowAggregateRow = {
  revenue: string;
  discount: string;
  sales_count: number;
  units: bigint;
  gross_profit_base: string;
};

async function aggregateWindow(
  start: Date,
  end: Date,
  scope: Prisma.Sql,
) {
  const revenueFilter = revenueSql(start, end, scope);
  const [row] = await prisma.$queryRaw<WindowAggregateRow[]>`
    WITH sales AS (
      SELECT COALESCE(SUM(s.final_amount), 0)::text AS revenue,
             COALESCE(SUM(s.discount), 0)::text AS discount,
             COUNT(*)::int AS sales_count
      FROM pharmgo_sale s
      WHERE ${revenueFilter}
    ),
    items AS (
      SELECT COALESCE(SUM(si.quantity), 0)::bigint AS units,
             COALESCE(
               SUM((si.price - m.cost_price) * si.quantity),
               0
             )::text AS gross_profit_base
      FROM pharmgo_saleitem si
      JOIN pharmgo_sale s ON s.id = si.sale_id
      JOIN pharmgo_medicine m ON m.id = si.medicine_id
      WHERE ${revenueFilter}
    )
    SELECT sales.revenue,
           sales.discount,
           sales.sales_count,
           items.units,
           items.gross_profit_base
    FROM sales CROSS JOIN items
  `;
  const discount = num(row?.discount);
  return {
    revenue: num(row?.revenue),
    discount,
    grossProfit: num(row?.gross_profit_base) - discount,
    units: num(row?.units),
    salesCount: row?.sales_count ?? 0,
  };
}

type BucketAggregateRow = {
  bucket: string;
  revenue: string | null;
  sales: number | null;
  units: bigint | null;
};

/**
 * Chart buckets in one grouped query. Timestamps are bucketed in the business
 * timezone (Africa/Dar_es_Salaam, UTC+3 year-round, no DST).
 */
async function aggregateBuckets(
  period: ReturnType<typeof buildDashboardPeriod>,
  scope: Prisma.Sql,
) {
  const pattern =
    period.range === "today"
      ? "YYYY-MM-DD HH24"
      : period.range === "year"
        ? "YYYY-MM"
        : "YYYY-MM-DD";
  const revenueFilter = revenueSql(period.start, period.end, scope);
  return prisma.$queryRaw<BucketAggregateRow[]>`
    WITH sales AS (
      SELECT to_char(
               s.created_at AT TIME ZONE 'Africa/Dar_es_Salaam',
               ${pattern}
             ) AS bucket,
             COALESCE(SUM(s.final_amount), 0)::text AS revenue,
             COUNT(*)::int AS sales
      FROM pharmgo_sale s
      WHERE ${revenueFilter}
      GROUP BY 1
    ),
    items AS (
      SELECT to_char(
               s.created_at AT TIME ZONE 'Africa/Dar_es_Salaam',
               ${pattern}
             ) AS bucket,
             COALESCE(SUM(si.quantity), 0)::bigint AS units
      FROM pharmgo_sale s
      JOIN pharmgo_saleitem si ON si.sale_id = s.id
      WHERE ${revenueFilter}
      GROUP BY 1
    )
    SELECT COALESCE(sales.bucket, items.bucket) AS bucket,
           sales.revenue AS revenue,
           sales.sales AS sales,
           items.units AS units
    FROM sales
    FULL OUTER JOIN items ON items.bucket = sales.bucket
  `;
}

function bucketKey(
  start: Date,
  range: ReturnType<typeof buildDashboardPeriod>["range"],
): string {
  const p = getZonedParts(start);
  const yyyy = String(p.year).padStart(4, "0");
  const mm = String(p.month).padStart(2, "0");
  const dd = String(p.day).padStart(2, "0");
  if (range === "today") return `${yyyy}-${mm}-${dd} ${String(p.hour).padStart(2, "0")}`;
  if (range === "year") return `${yyyy}-${mm}`;
  return `${yyyy}-${mm}-${dd}`;
}

type InventoryTotalsRow = {
  products_count: number;
  stock_units: bigint;
  stock_cost_value: string;
  retail_value: string;
  out_of_stock: number;
};

type ProfitabilityRow = {
  id: bigint;
  name: string;
  barcode: string;
  category_name: string | null;
  quantity: number;
  price: string;
  cost_price: string;
  units_sold: bigint;
  revenue: string;
  discount_share: string;
};

type TopPharmacyRow = {
  pharmacy_id: bigint | null;
  pharmacy_name: string | null;
  revenue: string;
  sales: number;
};

type TopSellerRow = {
  medicine_id: bigint;
  medicine_name: string;
  barcode: string | null;
  quantity: bigint;
  revenue: string;
};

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
  const saleScopeFragment = saleScopeSql(user, requestedPharmacyId);
  const medScopeFragment = medicineScopeSql(user, requestedPharmacyId);
  const periodFilter = revenueSql(period.start, period.end, saleScopeFragment);

  const buckets = buildDashboardBuckets(period);
  const [
    current,
    previous,
    bucketRows,
    totalsRows,
    profitabilityRows,
    topSellers,
    byMethod,
    recentSales,
    lowStock,
    recentMovements,
  ] = await Promise.all([
    aggregateWindow(period.start, period.end, saleScopeFragment),
    aggregateWindow(
      period.previousStart,
      period.previousEnd,
      saleScopeFragment,
    ),
    aggregateBuckets(period, saleScopeFragment),
    prisma.$queryRaw<InventoryTotalsRow[]>`
      SELECT COUNT(*)::int AS products_count,
             COALESCE(SUM(m.quantity), 0)::bigint AS stock_units,
             COALESCE(SUM(m.cost_price * m.quantity), 0)::text AS stock_cost_value,
             COALESCE(SUM(m.price * m.quantity), 0)::text AS retail_value,
             COUNT(*) FILTER (WHERE m.quantity = 0)::int AS out_of_stock
      FROM pharmgo_medicine m
      WHERE m.is_active = true AND ${medScopeFragment}
    `,
    prisma.$queryRaw<ProfitabilityRow[]>`
      WITH sold AS (
        SELECT si.medicine_id,
               SUM(si.quantity)::bigint AS units,
               COALESCE(SUM(si.total), 0)::text AS revenue,
               COALESCE(
                 SUM(
                   CASE
                     WHEN s.total_amount > 0
                     THEN s.discount * si.total / s.total_amount
                     ELSE 0
                   END
                 ),
                 0
               )::text AS discount_share
        FROM pharmgo_saleitem si
        JOIN pharmgo_sale s ON s.id = si.sale_id
        WHERE ${periodFilter}
        GROUP BY si.medicine_id
      )
      SELECT m.id,
             m.name,
             m.barcode,
             c.name AS category_name,
             m.quantity,
             m.price::text AS price,
             m.cost_price::text AS cost_price,
             COALESCE(sold.units, 0)::bigint AS units_sold,
             COALESCE(sold.revenue, '0') AS revenue,
             COALESCE(sold.discount_share, '0') AS discount_share
      FROM pharmgo_medicine m
      LEFT JOIN pharmgo_category c ON c.id = m.category_id
      LEFT JOIN sold ON sold.medicine_id = m.id
      WHERE m.is_active = true AND ${medScopeFragment}
      ORDER BY (m.price - m.cost_price) * m.quantity DESC,
               (
                 COALESCE(sold.revenue, '0')::numeric
                 - m.cost_price * COALESCE(sold.units, 0)
                 - COALESCE(sold.discount_share, '0')::numeric
               ) DESC
      LIMIT 10
    `,
    prisma.$queryRaw<TopSellerRow[]>`
      SELECT si.medicine_id,
             m.name AS medicine_name,
             m.barcode,
             SUM(si.quantity)::bigint AS quantity,
             COALESCE(SUM(si.total), 0)::text AS revenue
      FROM pharmgo_saleitem si
      JOIN pharmgo_sale s ON s.id = si.sale_id
      JOIN pharmgo_medicine m ON m.id = si.medicine_id
      WHERE ${periodFilter}
      GROUP BY si.medicine_id, m.name, m.barcode
      ORDER BY SUM(si.quantity) DESC
      LIMIT 5
    `,
    prisma.sale.groupBy({
      by: ["paymentMethod"],
      where: revenueWhere(period.start, period.end, saleScope),
      _sum: { finalAmount: true },
      _count: { _all: true },
    }),
    prisma.sale.findMany({
      where: {
        ...saleScope,
        createdAt: { gte: period.start, lt: period.end },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 6,
      select: {
        id: true,
        customerFullName: true,
        controlNumber: true,
        paymentConfirmed: true,
        finalAmount: true,
        status: true,
        createdAt: true,
        user: { select: { fullName: true, username: true } },
        items: { select: { quantity: true } },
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
    prisma.stockMovement.findMany({
      where: {
        ...(Object.keys(medScope).length > 0 ? { medicine: medScope } : {}),
      },
      orderBy: [{ date: "desc" }, { id: "desc" }],
      take: 4,
      select: {
        id: true,
        movementType: true,
        quantity: true,
        date: true,
        medicine: { select: { name: true } },
        performedBy: { select: { fullName: true, username: true } },
      },
    }),
  ]);

  const bucketByKey = new Map<string, BucketAggregateRow>(
    bucketRows.map((row) => [row.bucket, row]),
  );
  const bucketValues = buckets.map((bucket) => {
    const row = bucketByKey.get(bucketKey(bucket.start, period.range));
    return {
      label: bucket.label,
      revenue: num(row?.revenue),
      sales: row?.sales ?? 0,
      units: num(row?.units),
    };
  });

  const totals = totalsRows[0] ?? {
    products_count: 0,
    stock_units: 0n,
    stock_cost_value: "0",
    retail_value: "0",
    out_of_stock: 0,
  };
  const stockCostValue = num(totals.stock_cost_value);
  const retailValue = num(totals.retail_value);

  // Medic profitability: top active medicines ranked by potential profit
  // ((selling - cost) x units in stock), with period sales/discount share.
  const profitabilityItems = profitabilityRows.map((row) => {
    const price = num(row.price);
    const costPrice = num(row.cost_price);
    const marginPerUnit = price - costPrice;
    const sold = {
      units: num(row.units_sold),
      revenue: num(row.revenue),
      discountShare: num(row.discount_share),
    };
    const cost = costPrice * sold.units;
    const profitEarned = sold.revenue - cost - sold.discountShare;
    return {
      medicine_id: row.id.toString(),
      medicine_name: row.name,
      barcode: row.barcode,
      category: row.category_name ?? null,
      stock: row.quantity,
      price,
      cost_price: costPrice,
      margin_per_unit: marginPerUnit,
      units_sold: sold.units,
      discount_provided: Math.round(sold.discountShare * 100) / 100,
      profit_earned: Math.round(profitEarned * 100) / 100,
      stock_cost_value: costPrice * row.quantity,
      potential_profit: marginPerUnit * row.quantity,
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
  });
  const profitability = {
    items: profitabilityItems,
    totals: {
      stock_cost_value: stockCostValue,
      retail_value: retailValue,
      potential_profit: retailValue - stockCostValue,
      profit_earned: current.grossProfit,
      discount_provided: current.discount,
      products_count: totals.products_count,
      stock_units: num(totals.stock_units),
    },
  };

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
    const rows = await prisma.$queryRaw<TopPharmacyRow[]>`
      SELECT u.pharmacy_id AS pharmacy_id,
             p.name AS pharmacy_name,
             COALESCE(SUM(s.final_amount), 0)::text AS revenue,
             COUNT(*)::int AS sales
      FROM pharmgo_sale s
      LEFT JOIN pharmgo_user u ON u.id = s.user_id
      LEFT JOIN pharmgo_pharmacy p ON p.id = u.pharmacy_id
      WHERE ${periodFilter}
      GROUP BY u.pharmacy_id, p.name
    `;
    topPharmacies = rows
      .map((row) => ({
        pharmacy_id:
          row.pharmacy_id === null ? null : row.pharmacy_id.toString(),
        name:
          row.pharmacy_id === null
            ? "Unassigned"
            : (row.pharmacy_name ?? "Pharmacy"),
        revenue: Math.round(num(row.revenue) * 100) / 100,
        sales: row.sales,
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
    top_sellers: topSellers.map((t) => ({
      medicine_id: t.medicine_id.toString(),
      medicine_name: t.medicine_name || "Medicine",
      barcode: t.barcode ?? null,
      quantity: num(t.quantity),
      revenue: num(t.revenue),
    })),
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
      medicines: totals.products_count,
      units_in_stock: num(totals.stock_units),
      low_stock: lowStock.length,
      out_of_stock: totals.out_of_stock,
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
