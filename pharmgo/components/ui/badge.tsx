"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export type Tone = "neutral" | "success" | "warning" | "danger" | "primary";

const TONES: Record<Tone, string> = {
  neutral: "border-white/10 bg-[#38383f] text-foreground",
  success: "border-transparent bg-[#D2E2EC] text-canvas shadow-sm",
  warning: "border-transparent bg-[#D2E2EC] text-canvas shadow-sm",
  danger: "border-transparent bg-[#e53935] text-white shadow-sm",
  primary: "border-[#D2E2EC]/35 bg-[#D2E2EC]/15 text-[#D2E2EC]",
};

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: Tone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-3 py-0.5 text-[11px] font-semibold leading-4",
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function statusTone(status: string | null | undefined): Tone {
  const s = (status ?? "").toLowerCase();
  if (["confirmed", "completed", "delivered", "approved", "active"].includes(s)) return "success";
  if (["pending", "pending_payment", "in_progress", "open", "refunded"].includes(s)) return "warning";
  if (["cancelled", "failed", "rejected", "out_of_stock", "expired"].includes(s)) return "danger";
  return "neutral";
}

export function StatusBadge({ status }: { status: string | null | undefined }) {
  if (!status) return <Badge>—</Badge>;
  return (
    <Badge tone={statusTone(status)}>
      {status.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
    </Badge>
  );
}
