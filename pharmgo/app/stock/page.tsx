"use client";

// Stock control: visual camera counting, barcode IN/OUT, and controlled
// adjustments (damaged / lost / expired / count).

import * as React from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { useProducts } from "@/hooks/useProducts";
import { VisualItemCameraCounter } from "@/components/visual-item-camera-counter";
import { apiGet, apiPost, errorMessage } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { PageHeader } from "@/components/ui/page-header";
import { Table, TableHead, Th, Td, TableRow } from "@/components/ui/table";
import { CameraIcon, ClipboardIcon } from "@/components/ui/icons";
import { portalHref } from "@/lib/auth/roles";
import { useToast } from "@/components/ui/toast";
import type { Medicine, Paginated } from "@/types/api";

const REASONS = [
  { value: "COUNT", label: "Physical count (reconcile)" },
  { value: "ADJUSTMENT_IN", label: "Adjustment in (+)" },
  { value: "ADJUSTMENT_OUT", label: "Adjustment out (−)" },
  { value: "DAMAGED", label: "Damaged write-off" },
  { value: "LOST", label: "Lost write-off" },
  { value: "EXPIRED", label: "Expired write-off" },
] as const;

export default function StockPage() {
  const { user } = useAuth();
  const toast = useToast();
  const { data: medicinesData } = useProducts({ page_size: 100 });
  const medicines = medicinesData?.results ?? [];

  const [medicineId, setMedicineId] = React.useState("");
  const [counted, setCounted] = React.useState(0);
  const [adjust, setAdjust] = React.useState({
    reason: "COUNT" as string,
    quantity: "",
    notes: "",
  });
  const [barcodeForm, setBarcodeForm] = React.useState({
    barcode: "",
    type: "IN" as "IN" | "OUT",
    quantity: "",
  });
  const [busy, setBusy] = React.useState(false);
  const [lowStock, setLowStock] = React.useState<Medicine[]>([]);

  const selected = medicines.find((m) => m.id === medicineId);

  const loadLow = React.useCallback(async () => {
    try {
      const data = await apiGet<Paginated<Medicine>>(
        "/api/stock/?low_only=true&page_size=50",
        { bypassCache: true },
      );
      setLowStock(data.results ?? []);
    } catch {
      setLowStock([]);
    }
  }, []);

  React.useEffect(() => {
    void loadLow();
  }, [loadLow]);

  const submitAdjustment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!medicineId) {
      toast("Select a medicine first.", "error");
      return;
    }
    setBusy(true);
    try {
      const result = await apiPost<{ new_quantity: number }>(
        "/api/stock/adjustments/",
        {
          medicineId,
          reason: adjust.reason,
          quantity: Number(adjust.quantity) || 0,
          notes: adjust.notes.trim() || undefined,
        },
      );
      toast(`Stock updated — now ${result.new_quantity} unit(s).`);
      setAdjust((p) => ({ ...p, quantity: "", notes: "" }));
      void loadLow();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const recordVisualCount = async () => {
    if (!medicineId) {
      toast("Select a medicine before recording a count.", "error");
      return;
    }
    setBusy(true);
    try {
      const result = await apiPost<{ new_quantity: number }>(
        "/api/stock/adjustments/",
        { medicineId, reason: "COUNT", quantity: counted },
      );
      toast(`Count recorded — stock is now ${result.new_quantity}.`);
      void loadLow();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const submitBarcodeMovement = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await apiPost("/api/stock/movements/", {
        barcode: barcodeForm.barcode.trim(),
        type: barcodeForm.type,
        quantity: barcodeForm.quantity
          ? Number(barcodeForm.quantity)
          : undefined,
      });
      toast(`${barcodeForm.type} movement recorded.`);
      setBarcodeForm((p) => ({ ...p, barcode: "", quantity: "" }));
      void loadLow();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-6">
      <PageHeader
        eyebrow="Inventory"
        title="Stock control"
        description="Count visually, receive/issue by barcode, or write off damaged, lost, and expired stock — every move is audited."
        actions={
          <Link href={portalHref(user?.role, "/stock/movements")}>
            <Button variant="secondary">
              <ClipboardIcon size={16} /> Movement ledger
            </Button>
          </Link>
        }
      />

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div className="space-y-4">
          <Card>
            <CardHeader
              title="Visual counter"
              subtitle="Count items on camera, then record the physical count."
            />
            <CardContent className="space-y-4 py-4">
              <Field largeLabel label="Medicine to count">
                <Select value={medicineId} onChange={(e) => setMedicineId(e.target.value)}>
                  <option value="">Select a medicine…</option>
                  {medicines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} — {m.stock} in stock
                    </option>
                  ))}
                </Select>
              </Field>
              <VisualItemCameraCounter onCounted={setCounted} />
              <Button
                type="button"
                className="w-full"
                disabled={busy || !medicineId}
                onClick={() => void recordVisualCount()}
              >
                <CameraIcon size={16} /> Record count of {counted}
              </Button>
              {selected ? (
                <p className="text-xs text-faint">
                  System quantity for {selected.name}: {selected.stock}. Recording
                  a COUNT sets stock to the counted quantity.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Low stock" subtitle="At or below 10 units" />
            {lowStock.length === 0 ? (
              <CardContent className="py-6 text-center text-sm text-muted">
                Nothing is low right now.
              </CardContent>
            ) : (
              <Table>
                <TableHead>
                  <Th>Medicine</Th><Th>Stock</Th><Th />
                </TableHead>
                <tbody>
                  {lowStock.map((m) => (
                    <TableRow key={m.id}>
                      <Td>
                        <Link href={portalHref(user?.role, `/medicines/${m.id}`)} className="font-medium text-foreground hover:text-primary">
                          {m.name}
                        </Link>
                      </Td>
                      <Td>
                        <Badge tone={m.stock === 0 ? "danger" : "warning"}>{m.stock}</Badge>
                      </Td>
                      <Td className="text-right text-xs text-faint">{m.barcode}</Td>
                    </TableRow>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Barcode receive / issue" subtitle="Scan or type a unit label code." />
            <CardContent className="py-4">
              <form onSubmit={submitBarcodeMovement} className="space-y-3">
                <Field largeLabel label="Barcode">
                  <Input
                    value={barcodeForm.barcode}
                    onChange={(e) => setBarcodeForm((p) => ({ ...p, barcode: e.target.value }))}
                    placeholder="Scan or type code…"
                    required
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field largeLabel label="Direction">
                    <Select
                      value={barcodeForm.type}
                      onChange={(e) => setBarcodeForm((p) => ({ ...p, type: e.target.value as "IN" | "OUT" }))}
                    >
                      <option value="IN">Receive (IN)</option>
                      <option value="OUT">Issue (OUT)</option>
                    </Select>
                  </Field>
                  <Field largeLabel label="Quantity" hint="Blank = label pack size">
                    <Input
                      type="number"
                      min={1}
                      step={1}
                      value={barcodeForm.quantity}
                      onChange={(e) => setBarcodeForm((p) => ({ ...p, quantity: e.target.value }))}
                      placeholder="Pack size"
                    />
                  </Field>
                </div>
                <Button type="submit" className="w-full" loading={busy}>
                  Record {barcodeForm.type} movement
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Stock adjustment" subtitle="Counts and write-offs need a reason and are audit-logged." />
            <CardContent className="py-4">
              <form onSubmit={submitAdjustment} className="space-y-3">
                <Field largeLabel label="Medicine">
                  <Select value={medicineId} onChange={(e) => setMedicineId(e.target.value)} required>
                    <option value="">Select a medicine…</option>
                    {medicines.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} — {m.stock} in stock
                      </option>
                    ))}
                  </Select>
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field largeLabel label="Reason">
                    <Select value={adjust.reason} onChange={(e) => setAdjust((p) => ({ ...p, reason: e.target.value }))}>
                      {REASONS.map((r) => (
                        <option key={r.value} value={r.value}>{r.label}</option>
                      ))}
                    </Select>
                  </Field>
                  <Field largeLabel label={adjust.reason === "COUNT" ? "Counted on hand" : "Quantity"}>
                    <Input
                      type="number"
                      min={0}
                      step={1}
                      value={adjust.quantity}
                      onChange={(e) => setAdjust((p) => ({ ...p, quantity: e.target.value }))}
                      required
                    />
                  </Field>
                </div>
                <Field largeLabel label="Notes / reason detail">
                  <Input
                    value={adjust.notes}
                    onChange={(e) => setAdjust((p) => ({ ...p, notes: e.target.value }))}
                    placeholder="e.g. Broken bottles, expired batch B-2411"
                  />
                </Field>
                <Button type="submit" className="w-full" loading={busy}>
                  Apply adjustment
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
