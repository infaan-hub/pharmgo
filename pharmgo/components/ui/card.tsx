"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-[22px] border border-white/[0.07] bg-[#2a2a2e] text-foreground shadow-card",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-3 border-b border-white/[0.06] px-4 py-3 sm:px-5 sm:py-4",
        className,
      )}
    >
      <div className="min-w-0">
        <h3 className="font-display text-sm font-semibold tracking-tight text-white sm:text-base">
          {title}
        </h3>
        {subtitle ? (
          <p className="mt-0.5 text-[11px] text-muted sm:text-xs">{subtitle}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function CardContent({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn("px-4 py-3 sm:px-5 sm:py-4", className)}>{children}</div>;
}
