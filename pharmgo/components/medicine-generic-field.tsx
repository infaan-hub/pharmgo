"use client";

// Generic (active ingredient) field shared by the medicine create and edit
// forms. Tapping it opens the generic picker; the picker hands the chosen
// name back as `?generic=<name>` on the form path.

import * as React from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { ChevronRightIcon, XIcon } from "@/components/ui/icons";
import { FIELD_CLASS } from "@/components/ui/input";
import { portalHref } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";

/**
 * Reads a picked generic from `?generic=`, removes it from the address bar
 * (so later reloads/saves cannot re-apply a stale pick) and returns it.
 */
export function consumeGenericFromQuery(): string | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const picked = params.get("generic");
  if (!picked) return null;
  params.delete("generic");
  const qs = params.toString();
  window.history.replaceState(
    null,
    "",
    `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`,
  );
  return picked;
}

export function GenericNameField({
  value,
  onChange,
  disabled = false,
}: {
  value: string;
  onChange: (name: string) => void;
  disabled?: boolean;
}) {
  const router = useRouter();
  const { user } = useAuth();

  const openPicker = () => {
    if (disabled) return;
    const returnPath = `${window.location.pathname}`;
    router.push(
      `${portalHref(user?.role, "/medicines/generic")}?return=${encodeURIComponent(returnPath)}`,
    );
  };

  return (
    <span className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={openPicker}
        disabled={disabled}
        className={cn(
          FIELD_CLASS,
          "items-center justify-between gap-2 text-left",
          !value && "text-muted-foreground",
        )}
      >
        <span className="truncate">
          {value || "Select active ingredient"}
        </span>
        <ChevronRightIcon size={14} className="shrink-0 text-muted" />
      </button>
      {value && !disabled ? (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear generic name"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-white/10 hover:text-foreground"
        >
          <XIcon size={14} />
        </button>
      ) : null}
    </span>
  );
}
