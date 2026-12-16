"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { BellIcon, XIcon } from "@/components/ui/icons";
import { LOW_STOCK_THRESHOLD } from "@/lib/inventory";
import { portalHref } from "@/lib/auth/roles";
import { useAuth } from "@/components/auth/auth-provider";
import { cn } from "@/lib/utils";

/** Dashboard alerts button: low/out-of-stock counts. */
export function AlertsMenu({
  lowStock,
  outOfStock,
  threshold = LOW_STOCK_THRESHOLD,
  alertButtonView = false,
}: {
  lowStock: number;
  outOfStock: number;
  threshold?: number;
  alertButtonView?: boolean;
}) {
  const { user } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [mobile, setMobile] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const total = lowStock + outOfStock;
  const useSheet = alertButtonView && mobile;

  React.useEffect(() => {
    const query = window.matchMedia("(max-width: 639px)");
    const update = () => setMobile(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  React.useEffect(() => {
    if (!open || useSheet) return;
    const onClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open, useSheet]);

  React.useEffect(() => {
    if (!open || !useSheet) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, useSheet]);

  const rows = [
    {
      label: "Out of stock",
      detail:
        outOfStock > 0
          ? `${outOfStock} medicine(s) at zero stock`
          : "Nothing is out of stock",
      tone: outOfStock > 0 ? "text-danger" : "text-muted",
      href: portalHref(user?.role, "/stock/movements"),
    },
    {
      label: "Low stock",
      detail:
        lowStock > 0
          ? `${lowStock} medicine(s) at or below ${threshold} units`
          : `All stock above ${threshold} units`,
      tone: lowStock > 0 ? "text-warning" : "text-muted",
      href: portalHref(user?.role, "/stock/movements"),
    },
  ];

  const panel = (
    <>
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
        <p className="text-sm font-semibold text-white">Needs attention</p>
        {useSheet ? (
          <button
            type="button"
            aria-label="Close alerts"
            onClick={() => setOpen(false)}
            className="rounded-lg p-1.5 text-faint hover:bg-white/[0.06] hover:text-foreground"
          >
            <XIcon size={16} />
          </button>
        ) : null}
      </div>
      <ul className="divide-y divide-white/[0.05]">
        {rows.map((row) => (
          <li key={row.label}>
            <Link
              href={row.href}
              onClick={() => setOpen(false)}
              className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-white/[0.04]"
            >
              <span>
                <span className="block text-sm font-medium text-foreground">{row.label}</span>
                <span className={cn("block text-xs", row.tone)}>{row.detail}</span>
              </span>
              <span className="text-faint">›</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={total > 0 ? `Alerts, ${total} need attention` : "Alerts"}
        aria-haspopup={useSheet ? "dialog" : "true"}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "relative inline-flex h-8 items-center border border-border bg-white/[0.04] transition-colors hover:border-border-hover cursor-pointer",
          alertButtonView
            ? "justify-center gap-1.5 rounded-md px-3 text-xs font-medium text-foreground hover:bg-surface-subtle"
            : "w-8 justify-center rounded-full text-muted hover:text-white",
        )}
      >
        {alertButtonView ? "Alert" : null}
        {!alertButtonView ? <BellIcon size={16} /> : null}
        {total > 0 ? (
          <span
            className={cn(
              "flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[9px] font-bold text-white tabular-nums",
              !alertButtonView && "absolute -right-0.5 -top-0.5",
            )}
          >
            {total > 99 ? "99+" : total}
          </span>
        ) : null}
      </button>

      {open && !useSheet ? (
        <div className="absolute right-0 top-10 z-50 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-[22px] border border-white/10 bg-card shadow-popover">
          {panel}
        </div>
      ) : null}
      {open && useSheet && typeof document !== "undefined"
        ? createPortal(
            <div className="fixed inset-0 z-[80]">
              <button
                type="button"
                aria-label="Close alerts"
                onClick={() => setOpen(false)}
                className="absolute inset-0 bg-black/60"
              />
              <section
                role="dialog"
                aria-modal="true"
                aria-label="Needs attention"
                className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-3xl border border-white/10 bg-card pb-[env(safe-area-inset-bottom)] shadow-2xl"
              >
                <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-white/20" />
                {panel}
              </section>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
