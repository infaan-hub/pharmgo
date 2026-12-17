"use client";

// Returns desk step 2: scan each sold medicine to reveal the labels it was
// sold with (barcode, batch, expiry), then return it to stock.

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { apiGet, apiPost, errorMessage } from "@/lib/api";
import { useAuth } from "@/components/auth/auth-provider";
import { BarcodeCameraScanner } from "@/components/barcode-camera-scanner";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ArrowLeftIcon, BarcodeIcon } from "@/components/ui/icons";
import { SkeletonText } from "@/components/ui/skeleton";
import { formatBusinessDateTime } from "@/lib/format";
import { normalizeRole, portalHref } from "@/lib/auth/roles";
import { useToast } from "@/components/ui/toast";
import type { SaleReturnItem, SaleReturnState } from "@/types/api";

export default function SaleReturnedPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;
  const { user } = useAuth();
  const toast = useToast();
  const role = normalizeRole(user?.role);
  const canRestock = role === "manager" || role === "admin";

  const [state, setState] = React.useState<SaleReturnState | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [scan, setScan] = React.useState("");
  const [scanError, setScanError] = React.useState<string | null>(null);
  const [revealed, setRevealed] = React.useState<Set<string>>(new Set());
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [scanOpen, setScanOpen] = React.useState(false);
  const scanRef = React.useRef<HTMLInputElement | null>(null);

  const load = React.useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const data = await apiGet<SaleReturnState>(`/api/sales/${id}/return`, {
        bypassCache: true,
      });
      setState(data);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const handleScan = (raw: string) => {
    const code = raw.trim();
    if (!code || !state) return;
    const item = state.items.find(
      (i) =>
        i.barcode === code ||
        i.labels.some((l) => l.barcode === code || l.legacy_barcode === code),
    );
    if (!item) {
      setScanError(`No sold medicine on this sale matches "${code}".`);
      return;
    }
    setScanError(null);
    setScan("");
    setRevealed((prev) => new Set(prev).add(item.id));
    setScanOpen(false);
    toast(`${item.medicine_name ?? "Medicine"} found.`);
    window.setTimeout(() => {
      document
        .getElementById(`return-item-${item.id}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 50);
  };

  const returnItem = async (item: SaleReturnItem) => {
    if (!id) return;
    setBusyId(item.id);
    try {
      const data = await apiPost<SaleReturnState>(
        `/api/sales/${id}/return/items/${item.id}`,
        {},
      );
      setState(data);
      toast(`${item.medicine_name ?? "Medicine"} returned to stock.`);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusyId(null);
      scanRef.current?.focus();
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1000px] space-y-5">
      <Link
        href={portalHref(user?.role, "/sales")}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-foreground"
      >
        <ArrowLeftIcon size={16} />
        Back to sales
      </Link>

      {loading ? (
        <SkeletonText lines={6} />
      ) : error ? (
        <div className="rounded-lg border border-danger/25 bg-danger-soft px-4 py-2.5 text-sm text-danger">
          {error}
        </div>
      ) : state ? (
        <>
          <Card>
            <CardHeader
              title={`Return sale #${state.sale.id} to stock`}
              subtitle={`${formatBusinessDateTime(state.sale.created_at)} · ${state.sale.customer_full_name} · control #${state.sale.control_number ?? "—"}`}
              action={<StatusBadge status={state.sale.status} />}
            />
            <CardContent className="space-y-3 py-4">
              {!state.refunded ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/25 bg-warning-soft px-4 py-2.5 text-sm text-warning">
                  <span>Confirm the refund before returning items to stock.</span>
                  <Link
                    href={portalHref(user?.role, "/sales/return")}
                  >
                    <Button size="sm" variant="secondary">
                      Go to refund
                    </Button>
                  </Link>
                </div>
              ) : state.fully_returned ? (
                <p className="rounded-lg border border-success/25 bg-success-soft px-4 py-2.5 text-sm text-success">
                  Every item on this sale has been returned to stock.
                </p>
              ) : null}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleScan(scan);
                }}
                className="flex flex-col gap-2 sm:flex-row"
              >
                <Input
                  ref={scanRef}
                  value={scan}
                  onChange={(e) => setScan(e.target.value)}
                  placeholder="Scan the sold medicine barcode…"
                  aria-label="Scan sold medicine"
                  className="flex-1 font-mono"
                  autoFocus
                />
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setScanOpen(true)}
                    disabled={!state.refunded}
                  >
                    <BarcodeIcon size={16} /> Scan
                  </Button>
                  <Button type="submit" disabled={!scan.trim() || !state.refunded}>
                    Find
                  </Button>
                </div>
              </form>
              {scanError ? (
                <p role="alert" className="text-sm text-danger">
                  {scanError}
                </p>
              ) : null}
              <p className="text-xs text-muted">
                Scan a medicine on this sale to reveal the barcodes, batch
                numbers, and expiry dates it was sold with.
              </p>
            </CardContent>
          </Card>

          <div className="space-y-3">
            {state.items.map((item) => {
              const open = revealed.has(item.id) || item.returned;
              return (
                <div key={item.id} id={`return-item-${item.id}`}>
                  <Card>
                    <CardContent className="space-y-3 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">
                            {item.medicine_name ?? "Medicine"}
                          </p>
                          <p className="text-xs text-faint">
                            {item.barcode ?? "no barcode"} · sold {item.quantity}{" "}
                            {item.unit_of_measure ?? "unit(s)"}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {item.returned ? (
                            <Badge tone="success">Returned</Badge>
                          ) : open ? (
                            <Badge tone="warning">Awaiting return</Badge>
                          ) : (
                            <Badge tone="neutral">Scan to open</Badge>
                          )}
                        </div>
                      </div>

                      {open ? (
                        item.labels.length > 0 ? (
                          <div className="overflow-hidden rounded-xl border border-white/[0.08]">
                            <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 border-b border-white/[0.06] bg-white/[0.03] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-faint">
                              <span>Barcode</span>
                              <span>Batch</span>
                              <span>Expiry</span>
                            </div>
                            {item.labels.map((l) => (
                              <div
                                key={l.id}
                                className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 border-b border-white/[0.05] px-3 py-1.5 font-mono text-[11px] last:border-b-0"
                              >
                                <span className="truncate text-foreground" title={l.barcode}>
                                  {l.barcode}
                                </span>
                                <span className="truncate text-muted">{l.batch_no ?? "—"}</span>
                                <span className="truncate text-muted">
                                  {l.expiry_date ? l.expiry_date.slice(0, 10) : "—"}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-muted">
                            No unit labels were stamped for this item; its batch
                            and expiry are on the medicine record.
                          </p>
                        )
                      ) : null}

                      {open ? (
                        <div className="flex justify-end">
                          <Button
                            size="sm"
                            loading={busyId === item.id}
                            disabled={
                              item.returned || !canRestock || !state.refunded
                            }
                            onClick={() => void returnItem(item)}
                          >
                            Return to stock
                          </Button>
                        </div>
                      ) : null}
                    </CardContent>
                  </Card>
                </div>
              );
            })}
          </div>
        </>
      ) : null}

      {scanOpen ? (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4 print:hidden"
          onClick={() => setScanOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-t-3xl border border-white/10 bg-card p-5 shadow-2xl sm:rounded-[22px]"
            onClick={(e) => e.stopPropagation()}
          >
            <BarcodeCameraScanner
              title="Scan the sold medicine"
              onScan={handleScan}
              onClose={() => setScanOpen(false)}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
