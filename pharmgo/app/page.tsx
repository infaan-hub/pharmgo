"use client";

// Pharmacy picker (public root). Signed-in staff land on their portal home.

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { BuildingIcon, ArrowRightIcon, SearchIcon } from "@/components/ui/icons";
import { Input } from "@/components/ui/input";
import { defaultHomeForRole } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";
import type { PublicPharmacy } from "@/types/api";

export default function PharmacyPickerPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [pharmacies, setPharmacies] = React.useState<PublicPharmacy[]>([]);
  const [search, setSearch] = React.useState("");
  const [loadError, setLoadError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!loading && user) {
      router.replace(defaultHomeForRole(user.role));
    }
  }, [loading, router, user]);

  React.useEffect(() => {
    let cancelled = false;
    fetch("/api/pharmacies/", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Could not load pharmacies.");
        return res.json() as Promise<PublicPharmacy[]>;
      })
      .then((data) => {
        if (!cancelled) setPharmacies(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setLoadError("Could not load the pharmacy list. Please retry.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = pharmacies.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.location.toLowerCase().includes(q) ||
      p.phone.toLowerCase().includes(q)
    );
  });

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-10 sm:px-6">
      <div className="text-center">
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-[1.75rem] bg-primary shadow-[0_16px_40px_rgba(76,175,80,0.45)]">
          <svg width="44" height="44" viewBox="0 0 24 24" fill="white" aria-hidden="true">
            <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z" />
          </svg>
        </div>
        <h1 className="mt-5 font-display text-4xl font-bold text-foreground sm:text-5xl">
          PharmGo
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
          Trusted Medicine, Delivered with Care. Choose your pharmacy to
          sign in to its POS workspace.
        </p>
      </div>

      <div className="relative mx-auto mt-8 max-w-xl">
        <SearchIcon size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search pharmacies by name, area, or phone…"
          className="pl-11"
          aria-label="Search pharmacies"
        />
      </div>

      {loadError ? (
        <p className="mt-8 text-center text-sm text-warning">{loadError}</p>
      ) : null}

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((pharmacy) => (
          <Link
            key={pharmacy.id}
            href={`/login/${pharmacy.id}`}
            className="group overflow-hidden rounded-3xl border border-white/[0.08] bg-card transition hover:border-primary/40 hover:shadow-[0_18px_40px_rgba(0,0,0,0.45)]"
          >
            <div className="relative h-36 overflow-hidden bg-card-alt">
              {pharmacy.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={pharmacy.image_url}
                  alt={pharmacy.name}
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-faint">
                  <BuildingIcon size={52} />
                </div>
              )}
              <span className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur transition group-hover:bg-primary">
                <ArrowRightIcon size={17} />
              </span>
            </div>
            <div className="p-4">
              <h2 className="truncate font-display text-lg font-semibold text-foreground">
                {pharmacy.name}
              </h2>
              <p className="mt-1 truncate text-sm text-muted">
                {pharmacy.location || "Location on file"}
              </p>
              {pharmacy.phone ? (
                <p className="mt-0.5 text-xs text-faint">{pharmacy.phone}</p>
              ) : null}
              <p className="mt-3 text-xs font-bold uppercase tracking-[0.14em] text-primary">
                Staff sign-in
              </p>
            </div>
          </Link>
        ))}
      </div>

      {filtered.length === 0 && !loadError ? (
        <p className={cn("mt-10 text-center text-sm text-muted")}>
          No pharmacies match your search yet.
        </p>
      ) : null}

      <div className="mt-12 text-center">
        <Link
          href="/admin-admin/login"
          className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-5 py-2.5 text-sm font-semibold text-foreground transition hover:border-primary/40 hover:bg-primary/10"
        >
          Administrator login <ArrowRightIcon size={16} />
        </Link>
      </div>
    </div>
  );
}
