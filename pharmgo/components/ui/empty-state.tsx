"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export function EmptyState({
  title,
  subtitle,
  description,
  action,
  className,
}: {
  title: string;
  subtitle?: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  const desc = description ?? subtitle;
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-[22px] border border-dashed border-border bg-[#2a2a2e] px-6 py-12 text-center",
        className,
      )}
      role="status"
      aria-label={title}
    >
      <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-md border border-border bg-surface-subtle text-muted">
        <svg
          className="h-5 w-5"
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.6}
            d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5.586a1 1 0 0 1 .707.293l5.414 5.414a1 1 0 0 1 .293.707V19a2 2 0 0 1-2 2z"
          />
        </svg>
      </div>
      <h3 className="mt-3 text-sm font-semibold text-foreground">{title}</h3>
      {desc ? <p className="mt-1 max-w-sm text-xs text-muted">{desc}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
