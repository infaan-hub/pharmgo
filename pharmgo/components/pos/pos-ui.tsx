"use client";

import * as React from "react";
import { MinusIcon, PlusIcon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

export function PosHeader({
  eyebrow,
  title,
  description,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="mb-5 min-w-0 space-y-1">
      {eyebrow ? (
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
          {eyebrow}
        </p>
      ) : null}
      <h1 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl">
        {title}
      </h1>
      {description ? (
        <p className="max-w-2xl text-xs text-muted sm:text-sm">{description}</p>
      ) : null}
    </div>
  );
}

export function QuantityStepper({
  value,
  onChange,
  min = 0,
  max,
  small = false,
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  small?: boolean;
}) {
  const btn = small ? "h-7 w-7" : "h-9 w-9";
  return (
    <div className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-[#151518] p-1">
      <button
        type="button"
        aria-label="Decrease quantity"
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
        className={cn(
          "flex items-center justify-center rounded-full bg-primary text-canvas transition hover:bg-primary-dark disabled:opacity-35",
          btn,
        )}
      >
        <MinusIcon size={small ? 13 : 16} />
      </button>
      <span className={cn("min-w-8 text-center font-semibold tabular-nums text-foreground", small ? "text-sm" : "text-base")}>
        {value}
      </span>
      <button
        type="button"
        aria-label="Increase quantity"
        disabled={max !== undefined && value >= max}
        onClick={() => onChange(max !== undefined ? Math.min(max, value + 1) : value + 1)}
        className={cn(
          "flex items-center justify-center rounded-full bg-primary text-canvas transition hover:bg-primary-dark disabled:opacity-35",
          btn,
        )}
      >
        <PlusIcon size={small ? 13 : 16} />
      </button>
    </div>
  );
}
