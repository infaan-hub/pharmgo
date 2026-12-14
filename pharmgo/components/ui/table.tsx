"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export function Table({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="w-full overflow-auto rounded-[20px]">
      <table
        className={cn(
          "w-full min-w-[640px] border-separate border-spacing-y-1.5 text-sm sm:min-w-full",
          className,
        )}
      >
        {children}
      </table>
    </div>
  );
}

export function TableHead({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <thead
      className={cn(
        "[&_tr]:bg-[#38383f] [&_th:first-child]:rounded-l-full [&_th:last-child]:rounded-r-full",
        className,
      )}
    >
      {children}
    </thead>
  );
}

export function Th({
  className,
  children,
}: {
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <th
      className={cn(
        "h-10 px-4 text-left text-xs font-medium tracking-wide text-[#d4d4d8]",
        className,
      )}
    >
      {children}
    </th>
  );
}

export function Td({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <td className={cn("px-4 py-3 align-middle text-foreground", className)}>{children}</td>;
}

export function TableRow({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <tr
      className={cn(
        "transition-colors hover:bg-white/[0.04] data-[selected]:bg-primary-soft/60",
        className,
      )}
    >
      {children}
    </tr>
  );
}
