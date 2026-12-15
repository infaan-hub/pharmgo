"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export const FIELD_CLASS =
  "flex h-10 w-full min-w-0 rounded-full border border-white/10 bg-[#151518] px-4 py-1.5 text-sm text-foreground transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground hover:border-white/20 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25 disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:opacity-60 sm:h-9";

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type, ...props }, ref) => (
  <input
    ref={ref}
    type={type}
    className={cn(FIELD_CLASS, className)}
    {...props}
  />
));
Input.displayName = "Input";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      "flex w-full min-w-0 rounded-[22px] border border-white/10 bg-[#151518] px-4 py-3 text-sm text-foreground transition-colors placeholder:text-muted-foreground hover:border-white/20 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25 disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:opacity-60",
      className,
    )}
    {...props}
  />
));
Textarea.displayName = "Textarea";

export function Field({
  label,
  children,
  hint,
  className,
  labelTone = "foreground",
  largeLabel = false,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
  className?: string;
  labelTone?: "foreground" | "muted";
  largeLabel?: boolean;
}) {
  return (
    <label className={cn("block space-y-1.5", className)}>
      <span
        className={
          labelTone === "muted"
            ? largeLabel
              ? "text-sm font-medium text-muted"
              : "text-xs font-medium text-muted"
            : largeLabel
              ? "text-sm font-medium text-foreground"
              : "text-xs font-medium text-foreground"
        }
      >
        {label}
      </span>
      {children}
      {hint ? (
        <span className="block text-[11px] text-muted-foreground">{hint}</span>
      ) : null}
    </label>
  );
}
