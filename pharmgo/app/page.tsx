"use client";

// Pharmacy picker (public root). Signed-in staff land on their portal home.

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { BuildingIcon, ArrowRightIcon, SearchIcon } from "@/components/ui/icons";
import { Input } from "@/components/ui/input";
import { defaultHomeForRole } from "@/lib/auth/roles";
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
    const load = async (attempt: number): Promise<void> => {
      try {
        const res = await fetch("/api/pharmacies/", { cache: "no-store" });
        if (!res.ok) throw new Error("Could not load pharmacies.");
        const data = (await res.json()) as PublicPharmacy[];
        if (!cancelled) setPharmacies(Array.isArray(data) ? data : []);
      } catch {
        if (cancelled) return;
        // Neon computes wake from suspend on first hit — retry once.
        if (attempt === 0) {
          window.setTimeout(() => void load(1), 2500);
          return;
        }
        setLoadError("Could not load the pharmacy list. Please retry.");
      }
    };
    void load(0);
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
    <div className="flex min-h-[84vh] items-center justify-center px-4 py-10">
      <div className="w-full max-w-2xl space-y-6">
        <div className="space-y-3 text-center">
          <span className="inline-flex items-center gap-3 text-foreground">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FCFAEE]">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="#4CAF50" aria-hidden="true" className="h-5 w-auto max-w-[80%]">
                <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z" />
              </svg>
            </span>
            <span className="font-display text-lg font-extrabold tracking-tight text-white">
              PharmGo
            </span>
          </span>
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              Choose your pharmacy
            </h1>
            <p className="text-sm text-muted">
              Trusted Medicine, Delivered with Care — pick a branch to sign
              in to its POS workspace.
            </p>
          </div>
        </div>

        <div className="relative">
          <SearchIcon size={17} className="pointer-events-none absolute left-3.5 top-1/2 z-10 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search pharmacies by name, area, or phone…"
            className="pl-10"
            aria-label="Search pharmacies"
          />
        </div>

        {loadError ? (
          <div className="rounded-[10px] border border-danger/25 bg-danger-soft px-4 py-3 text-center text-sm text-danger">
            {loadError}
          </div>
        ) : null}

        {filtered.length === 0 && !loadError ? (
          <div className="rounded-[22px] border border-border bg-[#2a2a2e] p-6 text-center shadow-card">
            <p className="text-sm text-muted">No pharmacies match your search yet.</p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {filtered.map((pharmacy) => (
              <Link
                key={pharmacy.id}
                href={`/login/${pharmacy.id}`}
                className="group rounded-[22px] border border-border bg-[#2a2a2e] p-5 shadow-card transition-colors hover:border-primary/40"
              >
                <div className="flex items-center gap-3">
                  {pharmacy.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={pharmacy.image_url}
                      alt={pharmacy.name}
                      className="h-12 w-12 shrink-0 rounded-[10px] object-cover"
                    />
                  ) : (
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[10px] bg-[#FCFAEE] text-primary">
                      <BuildingIcon size={22} />
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground group-hover:text-primary">
                      {pharmacy.name}
                    </p>
                    <p className="truncate text-xs text-muted">
                      {pharmacy.location || "Location on file"}
                    </p>
                    {pharmacy.phone ? (
                      <p className="truncate text-xs text-muted-foreground">{pharmacy.phone}</p>
                    ) : null}
                  </div>
                </div>
                <p className="mt-3 flex items-center gap-1 text-xs font-medium text-primary">
                  Staff sign-in <ArrowRightIcon size={13} />
                </p>
              </Link>
            ))}
          </div>
        )}

        <div className="text-center">
          <Link
            href="/admin-admin/login"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/10 bg-[#2a2a2e] px-3.5 text-xs font-semibold text-[#e4e4e7] transition-colors hover:border-white/20 hover:bg-[#38383f]"
          >
            Administrator login <ArrowRightIcon size={14} />
          </Link>
        </div>
      </div>
    </div>
  );
}
