"use client";

import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { portalHref } from "@/lib/auth/roles";
import { ArrowRightIcon } from "@/components/ui/icons";
import {
  formatCount,
  formatMoney,
  formatMoneyAdaptive,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import { Card, CardHeader } from "@/components/ui/card";
import type { DashboardOverview } from "@/types/api";

function moneyClass(value: number): string {
  return value < 0 ? "text-danger" : "text-foreground";
}

type Profitability = DashboardOverview["profitability"];

export function MedicProfitability({
  profitability,
  rangeLabel,
}: {
  profitability: Profitability;
  rangeLabel: string;
}) {
  const { user } = useAuth();
  const { items, totals } = profitability;

  const totalStats: Array<{ label: string; value: string }> = [
    { label: "Stock cost total", value: formatMoneyAdaptive(totals.stock_cost_value) },
    { label: "Retail value", value: formatMoneyAdaptive(totals.retail_value) },
    { label: "Potential profit", value: formatMoneyAdaptive(totals.potential_profit) },
    {
      label: `Profit earned (${rangeLabel})`,
      value: formatMoneyAdaptive(totals.profit_earned),
    },
    {
      label: `Discount provided (${rangeLabel})`,
      value: formatMoneyAdaptive(totals.discount_provided),
    },
  ];

  return (
    <Card aria-label="Medic profit and stock" className="mobile-zoom-panel">
      <CardHeader
        title="Medic Profit & Stock"
        subtitle={`Selling price, cost, and profit for each medicine (${formatCount(totals.products_count)} active · ${formatCount(totals.stock_units)} units in stock) · top ${items.length} by potential profit`}
        action={
          <Link
            href={portalHref(user?.role, "/medicines")}
            className="group inline-flex items-center gap-2 text-xs font-semibold text-white transition-colors hover:text-[#D2E2EC]"
          >
            <span>View medicines</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#48484f] text-white transition-colors group-hover:bg-[#D2E2EC] group-hover:text-canvas">
              <ArrowRightIcon size={13} />
            </span>
          </Link>
        }
      />

      <div className="grid grid-cols-2 border-b border-white/[0.06] sm:grid-cols-5">
        {totalStats.map((stat) => (
          <div key={stat.label} className="px-3 py-2 sm:px-5 sm:py-3">
            <p className="truncate text-[10px] font-medium uppercase tracking-wide text-muted">
              {stat.label}
            </p>
            <p
              className="mt-1 truncate font-display text-sm font-semibold tabular-nums text-white sm:text-lg"
              title={stat.value}
            >
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-4 py-6 text-center sm:px-5 sm:py-10">
          <p className="text-sm font-medium text-foreground">No active medicines yet</p>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted">
            Medicine selling prices, costs, and stock profit will appear here
            once medicines are registered.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs sm:min-w-[760px]">
            <thead>
              <tr className="border-b border-white/[0.06] text-muted">
                <th className="py-2 pl-3 pr-2 font-medium sm:py-2.5 sm:pl-5 sm:pr-3">Medicine</th>
                <th className="px-2 py-2 text-right font-medium sm:px-3 sm:py-2.5">Stock</th>
                <th className="px-2 py-2 text-right font-medium sm:px-3 sm:py-2.5">Selling</th>
                <th className="px-2 py-2 text-right font-medium sm:px-3 sm:py-2.5">Cost</th>
                <th className="px-2 py-2 text-right font-medium sm:px-3 sm:py-2.5">Profit / unit</th>
                <th className="px-2 py-2 text-right font-medium sm:px-3 sm:py-2.5">Sold</th>
                <th className="px-2 py-2 text-right font-medium sm:px-3 sm:py-2.5">Discount</th>
                <th className="px-2 py-2 text-right font-medium sm:px-3 sm:py-2.5">Profit earned</th>
                <th className="py-2 pl-2 pr-3 text-right font-medium sm:py-2.5 sm:pl-3 sm:pr-5">Stock value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {items.map((item) => (
                <tr key={item.medicine_id} className="transition-colors hover:bg-white/[0.03]">
                  <td className="max-w-[220px] py-2 pl-3 pr-2 sm:py-2.5 sm:pl-5 sm:pr-3">
                    <Link
                      href={portalHref(user?.role, `/medicines/${item.medicine_id}`)}
                      className="block truncate font-medium text-white hover:text-[#D2E2EC] hover:underline"
                    >
                      {item.medicine_name}
                    </Link>
                    <p className="truncate text-[10px] text-muted">
                      {item.barcode}
                      {item.category ? ` · ${item.category}` : ""}
                    </p>
                  </td>
                  <td className="px-2 py-2 text-right font-semibold tabular-nums text-foreground sm:px-3 sm:py-2.5">
                    {formatCount(item.stock)}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-foreground sm:px-3 sm:py-2.5">
                    {formatMoney(item.price)}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-muted sm:px-3 sm:py-2.5">
                    {formatMoney(item.cost_price)}
                  </td>
                  <td
                    className={cn(
                      "px-2 py-2 text-right font-semibold tabular-nums sm:px-3 sm:py-2.5",
                      moneyClass(item.margin_per_unit),
                    )}
                  >
                    {formatMoney(item.margin_per_unit)}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-muted sm:px-3 sm:py-2.5">
                    {formatCount(item.units_sold)}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-muted sm:px-3 sm:py-2.5">
                    {formatMoney(item.discount_provided)}
                  </td>
                  <td
                    className={cn(
                      "px-2 py-2 text-right font-semibold tabular-nums sm:px-3 sm:py-2.5",
                      moneyClass(item.profit_earned),
                    )}
                  >
                    {formatMoney(item.profit_earned)}
                  </td>
                  <td className="py-2 pl-2 pr-3 text-right tabular-nums text-foreground sm:py-2.5 sm:pl-3 sm:pr-5">
                    {formatMoney(item.stock_cost_value)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
