import * as React from "react";
import { cn } from "@/lib/utils";
import { FIELD_CLASS } from "@/components/ui/input";

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(FIELD_CLASS, "appearance-none [&>option]:bg-card", className)}
    {...props}
  >
    {children}
  </select>
));
Select.displayName = "Select";
