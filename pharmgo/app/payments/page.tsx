"use client";

// Payment reconciliation queue: confirm/pending/failed/refunded + proof.

import * as React from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { usePayments } from "@/hooks/usePayments";
import { apiPatch, errorMessage } from "@/lib/api";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { SkeletonText } from "@/components/ui/skeleton";
import { Table, TableHead, Th, Td, TableRow } from "@/components/ui/table";
import { formatBusinessDateTime, formatMoney } from "@/lib/format";
import { portalHref } from "@/lib/auth/roles";
import { useToast } from "@/components/ui/toast";

const STATUSES = ["confirmed", "pending", "failed", "refunded"] as const;

export default function PaymentsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [status, setStatus] = React.useState("");
  const { data, loading, error, refresh } = usePayments({
    status: status || undefined,
  });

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

  return (
    <div>
      <PageHeader
        eyebrow="Point of Sale"
        title="Payments"
        description="Reconcile every sale payment — confirm mobile-money and card payments, attach proof, or mark failures/refunds."
        actions={
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-48" aria-label="Status filter">
            <option value="">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </Select>
        }
      />

      {error ? (
        <p className="mb-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-100">{error}</p>
      ) : null}

      <Card>
        {loading ? (
          <CardContent className="space-y-3 py-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <SkeletonText key={i} className="h-10" />
            ))}
          </CardContent>
        ) : (data?.results?.length ?? 0) === 0 ? (
          <EmptyState title="No payments found" subtitle="Payments from POS sales will queue here for reconciliation." />
        ) : (
          <Table>
            <TableHead>
              <Th>Control</Th><Th>Sale</Th><Th>Cashier</Th><Th>Method</Th><Th>Status</Th><Th>Proof</Th><Th className="text-right">Amount</Th><Th className="text-right">Actions</Th>
            </TableHead>
            <tbody>
              {data!.results.map((p) => (
                <TableRow key={p.id}>
                  <Td>
                    <span className="font-semibold text-foreground">{p.control_number}</span>
                    <span className="block text-xs text-faint">{formatBusinessDateTime(p.created_at)}</span>
                  </Td>
                  <Td>
                    <Link href={portalHref(user?.role, `/sales/${p.sale_id}`)} className="font-medium text-primary hover:underline">
                      #{p.sale_id}
                    </Link>
                    <span className="block text-xs text-faint">{p.customer_name ?? ""}</span>
                  </Td>
                  <Td>{p.cashier_name ?? "—"}</Td>
                  <Td className="capitalize">{p.payment_method.replace(/_/g, " ")}</Td>
                  <Td><StatusBadge status={p.status} /></Td>
                  <Td>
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
                  <Td className="text-right font-semibold">{formatMoney(p.sale_total ?? 0)}</Td>
                  <Td className="text-right">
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
        )}
      </Card>
    </div>
  );
}
