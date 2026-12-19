"use client";

// Medicine detail & edit: pricing/margin, stock intake with batch+expiry,
// per-unit/pack labels, photo, activation.

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { useCategories } from "@/hooks/useCategories";
import { fetchMedicine } from "@/hooks/useProducts";
import { apiDelete, apiGet, apiPatch, apiPost, apiUpload, errorMessage, errorMessageWithStatus } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { MedicineImage } from "@/components/medicine-image";
import { BarcodeIcon, PrinterIcon } from "@/components/ui/icons";
import { BarcodeCameraScanner } from "@/components/barcode-camera-scanner";
import {
  consumeGenericFromQuery,
  GenericNameField,
} from "@/components/medicine-generic-field";
import { normalizeRole, portalHref } from "@/lib/auth/roles";
import { useToast } from "@/components/ui/toast";
import {
  appendImageFile,
  IMAGE_ACCEPT,
  validateImageFile,
} from "@/lib/image-upload";
import type { Medicine, MedicineBarcodeLabel } from "@/types/api";

const PIECE_UNITS = new Set(["each", "tablet", "capsule"]);

function isPieceUnit(unit: string): boolean {
  return PIECE_UNITS.has(unit);
}

export default function MedicineDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();
  const role = normalizeRole(user?.role);
  const canEdit = role === "admin" || role === "manager" || role === "dispenser";

  const [medicine, setMedicine] = React.useState<Medicine | null>(null);
  const [labels, setLabels] = React.useState<MedicineBarcodeLabel[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [scanBatchOpen, setScanBatchOpen] = React.useState(false);
  const [scanStockBatchOpen, setScanStockBatchOpen] = React.useState(false);

  const [form, setForm] = React.useState({
    name: "",
    strength: "",
    brand: "",
    generic_name: "",
    unit_of_measure: "each",
    price: "",
    cost_price: "",
    category_id: "",
    requires_prescription: false,
    is_active: true,
    description: "",
    batch_no: "",
    expiry_date: "",
  });

  const [stockForm, setStockForm] = React.useState({
    total_packages: "0",
    package_size: "1",
    add_stock: "0",
    batch_no: "",
    expiry_date: "",
  });
  const [stockBusy, setStockBusy] = React.useState(false);
  const [stockOpen, setStockOpen] = React.useState(false);

  const imageInputRef = React.useRef<HTMLInputElement>(null);

  const scanBatchNumber = (code: string) => {
    set({ batch_no: code });
    setScanBatchOpen(false);
    toast("Scanned barcode filled as the batch number.");
  };

  const scanStockBatchNumber = (code: string) => {
    setStockForm((prev) => ({ ...prev, batch_no: code }));
    setScanStockBatchOpen(false);
    toast("Scanned barcode filled as the batch number.");
  };

  const { data: categories } = useCategories();

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [detail, labelRows] = await Promise.all([
        fetchMedicine(params.id),
        apiGet<MedicineBarcodeLabel[]>(`/api/medicines/${params.id}/barcodes/`, {
          bypassCache: true,
        }).catch(() => [] as MedicineBarcodeLabel[]),
      ]);
      const pickedGeneric = consumeGenericFromQuery();
      setMedicine(detail);
      setLabels(Array.isArray(labelRows) ? labelRows : []);
      setForm({
        name: detail.name,
        strength: detail.strength ?? "",
        brand: detail.brand ?? "",
        generic_name: pickedGeneric ?? detail.generic_name ?? "",
        unit_of_measure: detail.unit_of_measure,
        price: detail.price,
        cost_price: detail.cost_price,
        category_id: detail.category_id ?? "",
        requires_prescription: detail.requires_prescription,
        is_active: detail.is_active,
        description: detail.description,
        batch_no: detail.batch_no ?? "",
        expiry_date: detail.expiry_date?.slice(0, 10) ?? "",
      });
      setStockForm((prev) => ({
        ...prev,
        total_packages: "0",
        package_size: prev.package_size || "1",
        add_stock: "0",
        batch_no: detail.batch_no ?? "",
        expiry_date: detail.expiry_date?.slice(0, 10) ?? "",
      }));
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const set = (patch: Partial<typeof form>) =>
    setForm((prev) => ({ ...prev, ...patch }));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const updated = await apiPatch<Medicine>(`/api/medicines/${params.id}/`, {
        name: form.name.trim(),
        strength: form.strength.trim(),
        brand: form.brand.trim(),
        generic_name: form.generic_name.trim(),
        unit_of_measure: form.unit_of_measure,
        price: Number(form.price),
        cost_price: Number(form.cost_price),
        category_id: form.category_id || null,
        requires_prescription: form.requires_prescription,
        is_active: form.is_active,
        description: form.description,
        batch_no: form.batch_no.trim() || null,
        expiry_date: form.expiry_date || null,
      });
      setMedicine(updated);
      await load();
      toast("Medicine updated.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const addStock = async (event: React.FormEvent) => {
    event.preventDefault();
    setStockBusy(true);
    try {
      if (!stockForm.batch_no.trim()) {
        throw new Error("Batch number is required for new stock.");
      }
      if (!stockForm.expiry_date) {
        throw new Error("Expiry date is required for new stock.");
      }
      const isPiece = isPieceUnit(form.unit_of_measure);
      let quantity: number;
      if (isPiece) {
        const totalPackages = Math.max(
          0,
          Math.floor(Number(stockForm.total_packages) || 0),
        );
        const piecesPerPackage = Math.max(
          1,
          Math.floor(Number(stockForm.package_size) || 1),
        );
        quantity = totalPackages * piecesPerPackage;
      } else {
        quantity = Math.max(0, Math.floor(Number(stockForm.add_stock) || 0));
      }
      if (quantity <= 0) {
        throw new Error("Quantity must be a positive whole number.");
      }
      await apiPost(`/api/medicines/${params.id}/stock/`, {
        quantity,
        batch_no: stockForm.batch_no.trim() || undefined,
        expiry_date: stockForm.expiry_date || undefined,
      });
      toast("Stock added — unit labels minted.");
      setStockForm((p) => ({
        ...p,
        total_packages: "0",
        add_stock: "0",
        batch_no: "",
        expiry_date: "",
      }));
      setScanStockBatchOpen(false);
      await load();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setStockBusy(false);
    }
  };

  const deleteLabel = async (id: string) => {
    if (!window.confirm("Delete this unsold label?")) return;
    try {
      await apiDelete(`/api/barcodes/${id}/`);
      toast("Label deleted.");
      await load();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const uploadImage = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const problem = validateImageFile(file);
    if (problem) {
      toast(problem, "error");
      event.target.value = "";
      return;
    }
    try {
      const fd = new FormData();
      await appendImageFile(fd, file);
      await apiUpload(`/api/medicines/${params.id}/image/`, fd);
      toast("Photo updated.");
      await load();
    } catch (err) {
      toast(errorMessageWithStatus(err), "error");
    } finally {
      event.target.value = "";
    }
  };

  const deleteMedicine = async () => {
    if (
      !window.confirm(
        "Permanently delete this medicine, its inventory and barcodes, and every sale containing it? Other items in mixed sales will also be deleted. This cannot be undone.",
      )
    ) {
      return;
    }
    try {
      await apiDelete(`/api/medicines/${params.id}/`);
      toast("Medicine and related sales permanently deleted.");
      router.push(portalHref(user?.role, "/medicines"));
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  if (!medicine) {
    return (
      <Card className="border-danger/30">
        <CardContent className="py-10 text-center text-sm text-red-100">
          {error ?? "Medicine not found."}
        </CardContent>
      </Card>
    );
  }

  const price = Number(form.price) || 0;
  const cost = Number(form.cost_price) || 0;
  const margin = price > 0 ? Math.round(((price - cost) / price) * 1000) / 10 : 0;
  const pieceUnit = ["each", "tablet", "capsule"].includes(form.unit_of_measure);

  const currentPiecesPerPackage =
    isPieceUnit(medicine.unit_of_measure) && (medicine.package_size ?? 0) > 0
      ? medicine.package_size
      : null;
  const currentPackages = currentPiecesPerPackage
    ? Math.floor(medicine.quantity / currentPiecesPerPackage)
    : null;
  const loosePieces = currentPiecesPerPackage
    ? medicine.quantity % currentPiecesPerPackage
    : null;

  return (
    <div className="mobile-zoom-panel mx-auto w-full max-w-[1120px] space-y-4">
      <PageHeader
        eyebrow="Medicine"
        title={medicine.name}
        description={[medicine.strength, medicine.generic_name ?? medicine.brand, medicine.pharmacy_name]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <>
            <a
              href={`/api/barcodes/label/pdf/?medicine_id=${medicine.id}`}
              target="_blank"
              rel="noreferrer"
            >
              <Button variant="secondary">
                <PrinterIcon size={16} /> Print primary label
              </Button>
            </a>
            <Link href={portalHref(user?.role, "/medicines")}>
              <Button variant="ghost">All medicines</Button>
            </Link>
          </>
        }
      />

      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <Badge tone={medicine.is_active ? "success" : "neutral"}>
          {medicine.is_active ? "Active" : "Inactive"}
        </Badge>
        {medicine.strength ? (
          <Badge tone="neutral">{medicine.strength}</Badge>
        ) : null}
        {medicine.package_size ? (
          <Badge tone="neutral">
            Pack of {medicine.package_size}
            {medicine.package_price
              ? ` · intake TZS ${Number(medicine.package_price).toLocaleString()}`
              : ""}
          </Badge>
        ) : null}
        {medicine.batch_no ? (
          <Badge tone="neutral">Batch {medicine.batch_no}</Badge>
        ) : null}
        {medicine.expiry_date ? (
          <Badge tone="warning">
            Exp {medicine.expiry_date.slice(0, 10)}
          </Badge>
        ) : null}
        <Badge tone={medicine.stock === 0 ? "danger" : medicine.stock <= 10 ? "warning" : "success"}>
          {medicine.stock} in stock
        </Badge>
        {medicine.requires_prescription ? <Badge tone="warning">Prescription required</Badge> : null}
        <Badge tone="neutral">Barcode {medicine.barcode}</Badge>
        <span className="text-sm text-muted">
          Margin{" "}
          <strong className={margin >= 0 ? "text-success" : "text-danger"}>{margin}%</strong>
        </span>
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs">
        {currentPackages !== null ? (
          <span className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-muted">
            Current packages{" "}
            <strong className="text-foreground">{currentPackages}</strong>
            {loosePieces ? (
              <span className="ml-1 text-faint">+{loosePieces} loose</span>
            ) : null}
          </span>
        ) : null}
        {currentPiecesPerPackage !== null ? (
          <span className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-muted">
            Pieces per package{" "}
            <strong className="text-foreground">{currentPiecesPerPackage}</strong>
          </span>
        ) : null}
        <span className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-muted">
          Current units{" "}
          <strong className="text-foreground">{medicine.quantity}</strong>
        </span>
      </div>

      {error ? (
        <p className="mb-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-100">{error}</p>
      ) : null}

      <div className="grid items-start gap-3 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-4">
          <form onSubmit={save}>
            <Card>
              <CardHeader title="Details & pricing" />
              <CardContent className="space-y-3 py-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field labelTone="muted" label="Name">
                    <Input value={form.name} onChange={(e) => set({ name: e.target.value })} required disabled={!canEdit} />
                  </Field>
                  <Field labelTone="muted" label="Strength">
                    <Input value={form.strength} onChange={(e) => set({ strength: e.target.value })} disabled={!canEdit} placeholder="500 mg" />
                  </Field>
                  <Field labelTone="muted" label="Generic (active ingredient)">
                    <GenericNameField
                      value={form.generic_name}
                      onChange={(generic_name) => set({ generic_name })}
                      disabled={!canEdit}
                    />
                  </Field>
                  <Field labelTone="muted" label="Unit of measure">
                    <Select value={form.unit_of_measure} onChange={(e) => set({ unit_of_measure: e.target.value })} disabled={!canEdit}>
                      <option value="each">Each (piece)</option>
                      <option value="tablet">Tablet</option>
                      <option value="capsule">Capsule</option>
                      <option value="strip">Strip</option>
                      <option value="bottle">Bottle</option>
                      <option value="ml">Millilitre (ml)</option>
                      <option value="box">Box</option>
                      <option value="pack">Pack</option>
                    </Select>
                  </Field>
                  <Field labelTone="muted" label={pieceUnit ? "Selling price per piece (TZS)" : "Selling price (TZS)"}>
                    <Input type="number" min={0} step="0.01" value={form.price} onChange={(e) => set({ price: e.target.value })} disabled={!canEdit} />
                  </Field>
                  <Field labelTone="muted" label={pieceUnit ? "Cost price per piece (TZS)" : "Cost price (TZS)"}>
                    <Input type="number" min={0} step="0.01" value={form.cost_price} onChange={(e) => set({ cost_price: e.target.value })} disabled={!canEdit} />
                  </Field>
                  <Field labelTone="muted" label="Category">
                    <Select value={form.category_id} onChange={(e) => set({ category_id: e.target.value })} disabled={!canEdit}>
                      <option value="">No category</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </Select>
                  </Field>
                  <div className="space-y-1.5">
                    <Field labelTone="muted" label="Default batch number">
                      <Input value={form.batch_no} onChange={(e) => set({ batch_no: e.target.value })} disabled={!canEdit} placeholder="Required for tracked stock" />
                    </Field>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={!canEdit}
                      className="h-7 px-2 text-[11px]"
                      onClick={() => setScanBatchOpen((open) => !open)}
                    >
                      <BarcodeIcon size={13} /> Scan batch barcode
                    </Button>
                    {scanBatchOpen ? (
                      <div className="rounded-xl border border-white/10 bg-black/20 p-3">
                        <BarcodeCameraScanner
                          title="Scan a batch barcode"
                          onScan={scanBatchNumber}
                          onClose={() => setScanBatchOpen(false)}
                        />
                      </div>
                    ) : null}
                  </div>
                  <Field labelTone="muted" label="Default batch expiry">
                    <Input type="date" value={form.expiry_date} onChange={(e) => set({ expiry_date: e.target.value })} disabled={!canEdit} />
                  </Field>
                </div>
                <p className="text-xs text-muted">
                  Set a batch and expiry to make legacy untracked pieces sellable. New stock receipts keep their own batch details.
                </p>

                <label className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={form.requires_prescription}
                    onChange={(e) => set({ requires_prescription: e.target.checked })}
                    disabled={!canEdit}
                    className="h-4 w-4 accent-[#D2E2EC]"
                  />
                  Requires an approved prescription (Rx)
                </label>
                <label className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => set({ is_active: e.target.checked })}
                    disabled={!canEdit}
                    className="h-4 w-4 accent-[#D2E2EC]"
                  />
                  Active (visible at POS)
                </label>

                <Field labelTone="muted" label="Description">
                  <Textarea value={form.description} onChange={(e) => set({ description: e.target.value })} disabled={!canEdit} />
                </Field>

                <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
                  <MedicineImage
                    src={medicine.image_url}
                    alt={medicine.name}
                    className="h-14 w-14 shrink-0 rounded-xl object-cover"
                    fallback={
                      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-primary/10 font-display text-xl font-bold text-primary">
                        {medicine.name.charAt(0)}
                      </span>
                    }
                  />
                  <div className="min-w-0">
                    {canEdit ? (
                      <>
                        <input ref={imageInputRef} type="file" accept={IMAGE_ACCEPT} className="hidden" onChange={(e) => void uploadImage(e)} />
                        <Button size="sm" variant="secondary" onClick={() => imageInputRef.current?.click()}>
                          Upload photo
                        </Button>
                      </>
                    ) : (
                      <p className="text-sm font-semibold text-foreground">Medicine photo</p>
                    )}
                    <p className="mt-1 text-[11px] text-faint">PNG, JPEG, WEBP or GIF up to 5 MB.</p>
                  </div>
                </div>

                {canEdit ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="submit" loading={saving}>Save changes</Button>
                    <Button type="button" variant="danger" onClick={() => void deleteMedicine()}>
                      Delete medicine
                    </Button>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </form>

          {canEdit ? (
            <Card>
              <CardContent className="space-y-3 py-4">
                {!stockOpen ? (
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full"
                    onClick={() => setStockOpen(true)}
                  >
                    Add medicine stock
                  </Button>
                ) : (
                  <form onSubmit={addStock} className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-foreground">Add stock</p>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setStockOpen(false)}
                      >
                        Cancel
                      </Button>
                    </div>
                    {pieceUnit ? (
                      <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
                        <Field
                          labelTone="muted"
                          label="Total packages"
                          hint="Boxes / packs added."
                        >
                          <Input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            step={1}
                            value={stockForm.total_packages}
                            onChange={(e) => setStockForm((p) => ({ ...p, total_packages: e.target.value }))}
                            required
                          />
                        </Field>
                        <Field
                          labelTone="muted"
                          label="Pieces per package"
                          hint="Pieces inside one package."
                        >
                          <Input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            step={1}
                            value={stockForm.package_size}
                            onChange={(e) => setStockForm((p) => ({ ...p, package_size: e.target.value }))}
                            required
                          />
                        </Field>
                      </div>
                    ) : (
                      <Field
                        labelTone="muted"
                        label="Units received"
                        hint="Quantity added to stock."
                      >
                        <Input
                          type="number"
                          min={1}
                          step={1}
                          value={stockForm.add_stock}
                          onChange={(e) => setStockForm((p) => ({ ...p, add_stock: e.target.value }))}
                          required
                        />
                      </Field>
                    )}
                    <div className="flex items-end gap-2">
                      <div className="min-w-0 flex-1">
                        <Field labelTone="muted" label="Batch number">
                          <Input
                            value={stockForm.batch_no}
                            onChange={(e) => setStockForm((p) => ({ ...p, batch_no: e.target.value }))}
                            placeholder="e.g. B-2411"
                          />
                        </Field>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setScanStockBatchOpen((open) => !open)
                        }
                      >
                        Scan barcode
                      </Button>
                    </div>
                    {scanStockBatchOpen ? (
                      <div className="rounded-xl border border-white/10 bg-black/20 p-3">
                        <BarcodeCameraScanner
                          title="Scan a batch barcode for this stock"
                          onScan={scanStockBatchNumber}
                          onClose={() => setScanStockBatchOpen(false)}
                        />
                      </div>
                    ) : null}
                    <Field labelTone="muted" label="Expiry date">
                      <Input
                        type="date"
                        value={stockForm.expiry_date}
                        onChange={(e) => setStockForm((p) => ({ ...p, expiry_date: e.target.value }))}
                        required
                      />
                    </Field>
                    <Button type="submit" className="w-full" loading={stockBusy}>
                      Confirm add stock
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title="Labels" subtitle={`${labels.length} unsold label(s)`} />
            <CardContent className="space-y-3 py-3">
              <ul className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                {labels.length === 0 ? (
                  <li className="text-sm text-muted">No unsold labels. Add stock to mint them.</li>
                ) : (
                  labels.slice(0, 40).map((label) => (
                    <li key={label.id} className="flex items-center gap-2 rounded-lg bg-white/[0.03] px-3 py-2 text-sm">
                      <BarcodeIcon size={15} className="shrink-0 text-primary" />
                      <span className="min-w-0 flex-1 truncate">
                        {label.barcode}
                        {label.quantity_multiplier !== 1 ? ` · pack ×${label.quantity_multiplier}` : ""}
                        {label.batch_no ? ` · ${label.batch_no}` : ""}
                        {label.expiry_date ? ` · exp ${label.expiry_date.slice(0, 10)}` : ""}
                      </span>
                      {label.is_primary ? <Badge tone="primary">Primary</Badge> : null}
                      <button
                        type="button"
                        aria-label={`Delete label ${label.barcode}`}
                        onClick={() => void deleteLabel(label.id)}
                        className="rounded-lg px-2 py-1 text-xs font-semibold text-faint hover:text-danger"
                      >
                        Delete
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
