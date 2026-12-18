import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { buildReportPdf } from "@/lib/report-pdf";
import type { ReportsResponse } from "@/types/api";

function makeReport(overrides: Partial<ReportsResponse> = {}): ReportsResponse {
  return {
    range: "today",
    period: {
      start: "2026-12-18T00:00:00.000Z",
      end: "2026-12-18T23:59:59.000Z",
    },
    pharmacy_id: "1",
    scope: "pharmacy",
    metrics: {
      revenue: 120000,
      revenue_change_pct: 4.2,
      sales_count: 3,
      sales_change_pct: 0,
      units_sold: 12,
      units_change_pct: 0,
      gross_profit: 30000,
      gross_margin_pct: 25,
      profit_change_pct: 1.5,
      discounts_given: 500,
      average_basket: 40000,
    },
    trend: [],
    payment_methods: [{ method: "cash", revenue: 120000, sales: 3 }],
    top_sellers: [],
    profitability: {
      items: [
        {
          medicine_id: "1",
          medicine_name: "Paracetamol 500mg",
          barcode: "900000000001",
          category: "Analgesics",
          stock: 10,
          price: 4500,
          cost_price: 2800,
          margin_per_unit: 1700,
          units_sold: 5,
          discount_provided: 0,
          profit_earned: 8500,
          stock_cost_value: 28000,
          potential_profit: 17000,
          quantity: 5,
          revenue: 22500,
          cost: 14000,
          profit: 8500,
          margin_pct: 37.8,
        },
      ],
      totals: {
        stock_cost_value: 28000,
        retail_value: 45000,
        potential_profit: 17000,
        profit_earned: 30000,
        discount_provided: 500,
        products_count: 1,
        stock_units: 10,
      },
    },
    recent_sales: [],
    inventory: {
      medicines: 1,
      units_in_stock: 10,
      low_stock: 0,
      out_of_stock: 0,
    },
    low_stock_items: [],
    recent_movements: [],
    z_report: {
      revenue: 120000,
      discounts_given: 500,
      gross_profit: 30000,
      gross_margin_pct: 25,
      sales_count: 3,
      units_sold: 12,
      average_basket: 40000,
      payment_methods: [{ method: "cash", revenue: 120000, sales: 3 }],
    },
    cashier_activity: [
      {
        user_id: "4",
        name: "Infaan Manager",
        role: "manager",
        sales_count: 3,
        revenue: 120000,
      },
    ],
    dead_stock: {
      threshold_days: 60,
      items: [
        {
          medicine_id: "2",
          medicine_name: "Old Syrup",
          barcode: "900000000002",
          stock: 4,
          price: 6000,
          stock_value: 16000,
          last_sold_at: null,
        },
      ],
      totals: { count: 1, units: 4, stock_value: 16000 },
    },
    ...overrides,
  } as ReportsResponse;
}

describe("report PDF", () => {
  it("renders a loadable one-page document", async () => {
    const bytes = await buildReportPdf(makeReport(), {
      rangeLabel: "Today (Z-Report)",
      pharmacyLabel: "PharmGo Pharmacy",
    });
    expect(bytes.length).toBeGreaterThan(1000);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    const [page] = doc.getPages();
    expect(page!.getWidth()).toBeCloseTo(595.28, 1);
  });

  it("spills onto extra pages when the tables are long", async () => {
    const report = makeReport();
    report.cashier_activity = Array.from({ length: 120 }).map((_, i) => ({
      user_id: String(i + 1),
      name: `Cashier Number ${i + 1}`,
      role: "dispenser",
      sales_count: 3,
      revenue: 45000,
    }));
    const bytes = await buildReportPdf(report, {
      rangeLabel: "This year",
      pharmacyLabel: "All pharmacies",
    });
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThan(1);
  });

  it("survives an empty report", async () => {
    const report = makeReport({
      z_report: {
        revenue: 0,
        discounts_given: 0,
        gross_profit: 0,
        gross_margin_pct: 0,
        sales_count: 0,
        units_sold: 0,
        average_basket: 0,
        payment_methods: [],
      },
      cashier_activity: [],
      profitability: { items: [], totals: makeReport().profitability.totals },
      dead_stock: {
        threshold_days: 60,
        items: [],
        totals: { count: 0, units: 0, stock_value: 0 },
      },
    });
    const bytes = await buildReportPdf(report, {
      rangeLabel: "This week",
      pharmacyLabel: "Pharmacy",
    });
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
  });
});
