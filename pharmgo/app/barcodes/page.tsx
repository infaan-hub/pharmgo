"use client";

// Bulk Code-128 label print studio.

import * as React from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { apiGet, errorMessage } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { SkeletonText } from "@/components/ui/skeleton";
import { Table, TableHead, Th, Td, TableRow } from "@/components/ui/table";
import { BarcodeIcon, PrinterIcon, SearchIcon } from "@/components/ui/icons";
import { formatMoney } from "@/lib/format";
import { isAdminRole, portalHref } from "@/lib/auth/roles";
import { usePharmacyScope } from "@/hooks/usePharmacyScope";
import { useToast } from "@/components/ui/toast";
import type { Pharmacy } from "@/types/api";

interface StudioMedicine {
  id: string;
  name: string;
  barcode: string;
  barcodeLabelSize: string;
  price: string;
  stock: number;
  category: { id: string; name: string } | null;
  barcodes: Array<{
    id: string;
    barcode: string;
    unitId: string | null;
    quantityMultiplier: number;
    isPrimary: boolean;
    batchNo: string | null;
    expiryDate: string | null;
  }>;
}

export default function BarcodesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const admin = isAdminRole(user?.role);
  const [medicines, setMedicines] = React.useState<StudioMedicine[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");
  const [pharmacies, setPharmacies] = React.useState<Pharmacy[]>([]);
  const { pharmacyId: scopePharmacyId, setPharmacyId: setScopePharmacyId } = usePharmacyScope();
  const [pharmacyId, setPharmacyId] = React.useState("");

  React.useEffect(() => {
    if (scopePharmacyId !== "all") setPharmacyId(scopePharmacyId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [printingAll, setPrintingAll] = React.useState(false);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const suffix = pharmacyId ? `?pharmacy_id=${pharmacyId}` : "";
      const rows = await apiGet<StudioMedicine[]>(`/api/barcodes/${suffix}`, {
        bypassCache: true,
      });
      setMedicines(Array.isArray(rows) ? rows : []);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [pharmacyId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  React.useEffect(() => {
    if (!admin) return;
    apiGet<Pharmacy[]>("/api/admin/pharmacies/", { bypassCache: true })
      .then((rows) => setPharmacies(Array.isArray(rows) ? rows : []))
      .catch(() => undefined);
  }, [admin]);

  const filtered = medicines.filter((m) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      m.name.toLowerCase().includes(q) ||
      m.barcode.toLowerCase().includes(q)
    );
  });

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const printPdf = async (medicineIds?: string[]) => {
    setPrintingAll(true);
    try {
      const token = sessionStorage.getItem("pharmgo_access_token") ?? "";
      const res = await fetch("/api/barcodes/label/pdf/all/", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          pharmacy_id: pharmacyId || undefined,
          medicine_ids: medicineIds,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(errorMessage(body) || "Print failed.");
      }
      const pdfBlob = await res.blob();
      const url = URL.createObjectURL(pdfBlob);
      window.open(url, "_blank");
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setPrintingAll(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Barcodes"
        title="Label print studio"
        description="Code-128 shelf & sticker labels (30×20 / 40×25 mm) for primary codes and every unsold unit/pack label."
        actions={
          <>
            <Button
              variant="secondary"
              loading={printingAll}
              onClick={() => void printPdf(selected.size ? Array.from(selected) : undefined)}
            >
              <PrinterIcon size={16} />
              {selected.size ? `Print selected (${selected.size})` : "Print all labels"}
            </Button>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <SearchIcon size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search medicines or barcodes…"
            className="pl-10"
            aria-label="Search barcodes"
          />
        </div>
        {admin ? (
          <Select value={pharmacyId} onChange={(e) => { setPharmacyId(e.target.value); setScopePharmacyId(e.target.value || "all"); }} className="w-52" aria-label="Pharmacy">
            <option value="">All pharmacies</option>
            {pharmacies.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </Select>
        ) : null}
      </div>

      {error ? (
        <p className="mb-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-100">{error}</p>
      ) : null}

      <Card>
        {loading ? (
          <CardContent className="space-y-3 py-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <SkeletonText key={i} className="h-12" />
            ))}
          </CardContent>
        ) : filtered.length === 0 ? (
          <EmptyState title="No barcodes found" subtitle="Medicines with stock will list their primary and unit labels here." />
        ) : (
          <Table>
            <TableHead>
              <Th className="w-10"><span className="sr-only">Select</span></Th>
              <Th>Medicine</Th><Th>Primary barcode</Th><Th>Labels</Th><Th>Price</Th><Th>Stock</Th><Th className="text-right">Print</Th>
            </TableHead>
            <tbody>
              {filtered.map((m) => (
                <TableRow key={m.id}>
                  <Td>
                    <input
                      type="checkbox"
                      checked={selected.has(m.id)}
                      onChange={() => toggle(m.id)}
                      aria-label={`Select ${m.name} labels`}
                      className="h-4 w-4 accent-[#4caf50]"
                    />
                  </Td>
                  <Td>
                    <Link href={portalHref(user?.role, `/medicines/${m.id}`)} className="font-semibold text-foreground hover:text-primary">
                      {m.name}
                    </Link>
                    <span className="block text-xs text-faint">
                      {m.category?.name ?? "No category"} · {m.barcodeLabelSize}mm
                    </span>
                  </Td>
                  <Td>
                    <span className="inline-flex items-center gap-1.5 text-muted">
                      <BarcodeIcon size={15} className="text-primary" /> {m.barcode}
                    </span>
                  </Td>
                  <Td>
                    <Badge tone={m.barcodes.length > 0 ? "primary" : "neutral"}>
                      {m.barcodes.length} unsold
                    </Badge>
                    {m.barcodes.slice(0, 2).map((b) => (
                      <span key={b.id} className="block truncate text-xs text-faint">
                        {b.barcode}
                        {b.batchNo ? ` · ${b.batchNo}` : ""}
                      </span>
                    ))}
                  </Td>
                  <Td>{formatMoney(m.price)}</Td>
                  <Td>{m.stock}</Td>
                  <Td className="text-right">
                    <a href={`/api/barcodes/label/pdf/?medicine_id=${m.id}`} target="_blank" rel="noreferrer">
                      <Button size="sm" variant="secondary">
                        <PrinterIcon size={14} /> Label
                      </Button>
                    </a>
                  </Td>
                </TableRow>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card className="mt-4">
        <CardHeader title="Buying label stock" subtitle="Cards, printer, and ribbons" />
        <CardContent className="py-4 text-sm leading-relaxed text-muted">
          Print on 30×20&nbsp;mm or 40×25&nbsp;mm thermal labels. Compact 12-digit unit
          codes stay scannable at the smallest card size, and every printed
          unit label matches one row in the barcode viewer — sold labels
          disappear there automatically after checkout.
        </CardContent>
      </Card>
    </div>
  );
}
