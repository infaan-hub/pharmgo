"use client";

// Generic (active ingredient) picker. Opened from the medicine create/edit
// forms; the chosen name is handed back to the opener through
// `?generic=<name>` on the return path.

import * as React from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { PageHeader } from "@/components/ui/page-header";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ArrowLeftIcon, SearchIcon } from "@/components/ui/icons";
import { GENERIC_CATEGORIES } from "@/lib/generics";
import { portalHref } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";

/** Only same-origin app paths may be used as a return target. */
function safeReturnPath(raw: string | null, fallback: string): string {
  if (!raw) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return fallback;
  }
  return raw;
}

function withGeneric(path: string, name: string): string {
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}generic=${encodeURIComponent(name)}`;
}

export default function GenericPickerPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [search, setSearch] = React.useState("");
  const [returnPath, setReturnPath] = React.useState<string | null>(null);

  React.useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("return");
    setReturnPath(
      safeReturnPath(
        raw,
        portalHref(user?.role, "/medicines/new"),
      ),
    );
    // The return target is read once from the URL; re-reading on role change
    // would override the opener's path.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fallbackPath = portalHref(user?.role, "/medicines/new");
  const target = returnPath ?? fallbackPath;

  const pick = (name: string) => {
    router.push(withGeneric(target, name));
  };

  const needle = search.trim().toLowerCase();
  const categories = React.useMemo(() => {
    if (!needle) return GENERIC_CATEGORIES;
    return GENERIC_CATEGORIES.map((category) => ({
      ...category,
      items: category.items.filter((item) =>
        item.toLowerCase().includes(needle),
      ),
    })).filter((category) => category.items.length > 0);
  }, [needle]);

  return (
    <div className="mx-auto w-full max-w-[1100px]">
      <PageHeader
        eyebrow="Medicine reference"
        title="Generic (active ingredient)"
        description="Pick the active ingredient from the Tanzania generic medicines reference list."
        actions={
          <button
            type="button"
            onClick={() => router.push(target)}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-foreground"
          >
            <ArrowLeftIcon size={16} />
            Back to form
          </button>
        }
      />

      <div className="relative mb-4 max-w-md">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">
          <SearchIcon size={16} />
        </span>
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search active ingredient…"
          aria-label="Search generic medicines"
          className="pl-9"
          autoFocus
        />
      </div>

      {categories.length === 0 ? (
        <p className="rounded-[22px] border border-border bg-[#2a2a2e] p-6 text-center text-sm text-muted">
          No generic matches “{search.trim()}”.
        </p>
      ) : (
        <div className="space-y-4">
          {categories.map((category) => (
            <section
              key={category.id}
              className="rounded-[22px] border border-border bg-[#2a2a2e] p-4 shadow-card sm:p-5"
            >
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h2 className="font-display text-sm font-bold text-white sm:text-base">
                  {category.label}
                </h2>
                <Badge tone="neutral">{category.items.length}</Badge>
              </div>
              <div className="flex flex-wrap gap-2">
                {category.items.map((item) => (
                  <button
                    key={`${category.id}-${item}`}
                    type="button"
                    onClick={() => pick(item)}
                    className={cn(
                      "rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-foreground",
                      "transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary",
                      "focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                    )}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <p className="mt-5 rounded-[18px] border border-white/[0.08] bg-white/[0.02] px-4 py-3 text-[11px] leading-relaxed text-muted">
        <span className="font-semibold text-foreground">Educational reference, not prescribing guidance.</span>{" "}
        This list is not an official register of medicines approved in
        Tanzania and is not exhaustive. Some items are prescription-only,
        controlled, specialist-use or hospital medicines. Verify registration
        and permitted use with TMDA and the current national STG/NEMLIT
        guidelines, and confirm strength, dosage form and dose with a
        qualified healthcare professional.
      </p>
    </div>
  );
}
