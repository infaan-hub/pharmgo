"use client";

// Payments & reconciliation: confirmed/pending totals, filter by status,
// confirm/pending/failed/refund with proof images.

import * as React from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { usePayments } from "@/hooks/usePayments";
import { apiGet, apiPatch, errorMessage } from "@/lib/api";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Select } from "@/components/ui/select";
import { SkeletonText } from "@/components/ui/skeleton";
import { Table, TableHead, Th, Td, TableRow } from "@/components/ui/table";
import { formatBusinessDateTime, formatCount, formatMoney } from "@/lib/format";
import { isAdminRole, portalHref } from "@/lib/auth/roles";
import { usePharmacyScope } from "@/hooks/usePharmacyScope";
import { useToast } from "@/components/ui/toast";
import type { Paginated, PaymentDTO, Pharmacy } from "@/types/api";
import { cn } from "@/lib/utils";

const STATUSES = ["confirmed", "pending", "failed", "refunded"] as const;

function StatCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "success" | "warning" | "foreground";
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <p className="text-xs font-medium text-muted">{label}</p>
        <p
          className={cn(
            "mt-1 font-display text-2xl font-bold tabular-nums",
            tone === "success"
              ? "text-success"
              : tone === "warning"
                ? "text-warning"
                : "text-foreground",
          )}
        >
          {value}
        </p>
      </CardContent>
    </Card>
  );
}

export default function PaymentsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const admin = isAdminRole(user?.role);
  const { pharmacyId: scopePharmacyId, setPharmacyId: setScopePharmacyId } =
    usePharmacyScope();
  const [status, setStatus] = React.useState("");
  const [pharmacyId, setPharmacyId] = React.useState("");
  const [pharmacies, setPharmacies] = React.useState<Pharmacy[]>([]);
  const [allRows, setAllRows] = React.useState<PaymentDTO[]>([]);

  React.useEffect(() => {
    if (scopePharmacyId !== "all") setPharmacyId(scopePharmacyId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    if (!admin) return;
    apiGet<Pharmacy[]>("/api/admin/pharmacies/", { bypassCache: true })
      .then((rows) => setPharmacies(Array.isArray(rows) ? rows : []))
      .catch(() => undefined);
  }, [admin]);

  const { data, loading, error, refresh } = usePayments({
    status: status || undefined,
    pharmacy_id: pharmacyId || undefined,
  });

  React.useEffect(() => {
    let cancelled = false;
    const qs = new URLSearchParams({ page_size: "100" });
    if (pharmacyId) qs.set("pharmacy_id", pharmacyId);
    apiGet<Paginated<PaymentDTO>>(`/api/payments/?${qs.toString()}`, {
      bypassCache: true,
    })
      .then((d) => {
        if (!cancelled) setAllRows(d.results ?? []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [pharmacyId, data?.count]);

  const confirmed = allRows.filter((p) => p.status === "confirmed");
  const pending = allRows.filter((p) => p.status === "pending");
  const confirmedVolume = confirmed.reduce(
    (s, p) => s + Number(p.sale_total ?? 0),
    0,
  );
  const pendingAmount = pending.reduce(
    (s, p) => s + Number(p.sale_total ?? 0),
    0,
  );

  const setStatusFor = async (id: string, next: string) => {
    try {
      await apiPatch(`/api/payments/${id}/`, { status: next });
      toast(`Payment marked ${next}.`);
      refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const uploadProof = async (paymentId: string, file: File) => {
    const fd = new FormData();
    fd.append("proof", file);
    try {
      const res = await fetch(`/api/payments/${paymentId}/proof/`, {
        method: "POST",
        credentials: "include",
        headers: {
          Authorization: `Bearer ${sessionStorage.getItem("pharmgo_access_token") ?? ""}`,
        },
        body: fd,
      });
      if (!res.ok) throw new Error("Proof upload failed.");
      toast("Payment proof attached.");
      refresh();
    } catch {
      toast("Proof upload failed. Please retry.", "error");
    }
  };

  const headCls = "h-7 px-1.5 text-[9px] sm:h-10 sm:px-4 sm:text-xs";
  const cellCls = "px-1.5 py-1.5 text-[10px] sm:px-4 sm:py-3 sm:text-sm";

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Payments</h1>
        <p className="mt-1 text-sm text-muted">
          Track confirmed and pending payments, and reconcile mobile-money
          proofs for every sale.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Confirmed Volume" value={formatMoney(confirmedVolume)} tone="success" />
        <StatCard label="Confirmed Count" value={formatCount(confirmed.length)} />
        <StatCard label="Pending Amount" value={formatMoney(pendingAmount)} tone="warning" />
        <StatCard label="Pending Approval" value={formatCount(pending.length)} />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="sm:w-44" aria-label="Status filter">
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </Select>
        {admin ? (
          <Select
            value={pharmacyId}
            onChange={(e) => {
              setPharmacyId(e.target.value);
              setScopePharmacyId(e.target.value || "all");
            }}
            className="sm:w-48"
            aria-label="Pharmacy filter"
          >
            <option value="">All pharmacies</option>
            {pharmacies.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </Select>
        ) : null}
      </div>

      {error ? (
        <div className="rounded-lg border border-danger/25 bg-danger-soft px-4 py-2.5 text-sm text-danger">
          {error}
        </div>
      ) : null}

      {loading && !data ? (
        <SkeletonText lines={6} />
      ) : (data?.results?.length ?? 0) === 0 ? (
        <EmptyState title="No payments found" subtitle="Payments from POS sales will queue here for reconciliation." />
      ) : (
        <div className="overflow-hidden rounded-[22px] border border-border bg-background shadow-sm">
          <Table className="min-w-[340px] text-[10px] sm:min-w-full sm:text-sm">
            <TableHead>
              <Th className={headCls}>Control</Th>
              <Th className={headCls}>Sale</Th>
              <Th className={`${headCls} hidden sm:table-cell`}>Cashier</Th>
              <Th className={headCls}>Method</Th>
              <Th className={headCls}>Status</Th>
              <Th className={headCls}>Proof</Th>
              <Th className={`${headCls} text-right`}>Amount</Th>
              <Th className={`${headCls} text-right`}>Actions</Th>
            </TableHead>
            <tbody>
              {data!.results.map((p) => (
                <TableRow key={p.id}>
                  <Td className={`${cellCls} whitespace-nowrap font-mono font-semibold`}>
                    {p.control_number}
                    <span className="block text-[10px] font-normal text-muted sm:text-xs">
                      {formatBusinessDateTime(p.created_at)}
                    </span>
                  </Td>
                  <Td className={cellCls}>
                    <Link href={portalHref(user?.role, `/sales/${p.sale_id}`)} className="font-medium text-primary hover:underline">
                      #{p.sale_id}
                    </Link>
                    <span className="block max-w-[72px] truncate text-[10px] text-muted sm:max-w-none sm:text-xs">
                      {p.customer_name ?? ""}
                    </span>
                  </Td>
                  <Td className={`${cellCls} hidden sm:table-cell`}>{p.cashier_name ?? "—"}</Td>
                  <Td className={`${cellCls} capitalize`}>{p.payment_method.replace(/_/g, " ")}</Td>
                  <Td className={cellCls}><StatusBadge status={p.status} /></Td>
                  <Td className={cellCls}>
                    {p.proof_available ? (
                      <a href={p.proof_url ?? "#"} target="_blank" rel="noreferrer">
                        <Badge tone="primary">View proof</Badge>
                      </a>
                    ) : (
                      <label className="cursor-pointer text-xs font-semibold text-primary hover:underline">
                        Attach proof
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void uploadProof(p.id, file);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    )}
                  </Td>
                  <Td className={`${cellCls} text-right font-semibold tabular-nums`}>
                    {formatMoney(p.sale_total ?? 0)}
                  </Td>
                  <Td className={`${cellCls} text-right`}>
                    <div className="flex flex-wrap justify-end gap-1">
                      {p.status !== "confirmed" ? (
                        <Button size="sm" onClick={() => void setStatusFor(p.id, "confirmed")}>Confirm</Button>
                      ) : null}
                      {p.status !== "pending" ? (
                        <Button size="sm" variant="secondary" onClick={() => void setStatusFor(p.id, "pending")}>Pending</Button>
                      ) : null}
                      {p.status !== "failed" ? (
                        <Button size="sm" variant="ghost" onClick={() => void setStatusFor(p.id, "failed")}>Failed</Button>
                      ) : null}
                      {p.status !== "refunded" ? (
                        <Button size="sm" variant="danger" onClick={() => void setStatusFor(p.id, "refunded")}>Refund</Button>
                      ) : null}
                    </div>
                  </Td>
                </TableRow>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </div>
  );
}
