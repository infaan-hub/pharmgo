"use client";

// Medicine detail & edit: pricing/margin, stock intake with batch+expiry,
// per-unit/pack labels, photo, activation.

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { useCategories } from "@/hooks/useCategories";
import { fetchMedicine } from "@/hooks/useProducts";
import { apiDelete, apiGet, apiPatch, apiPost, errorMessage } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { BarcodeIcon, PrinterIcon } from "@/components/ui/icons";
import { normalizeRole, portalHref } from "@/lib/auth/roles";
import { useToast } from "@/components/ui/toast";
import type { Medicine, MedicineBarcodeLabel } from "@/types/api";
import { BarcodeCameraScanner } from "@/components/barcode-camera-scanner";

const PIECE_UNITS = new Set(["each", "tablet", "capsule"]);

function isPieceUnit(unit: string): boolean {
  return PIECE_UNITS.has(unit);
}

interface LookupResult {
  medicine: { id: string; name: string };
  packaging: { quantityMultiplier: number; unitId: string };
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

  const [form, setForm] = React.useState({
    name: "",
    strength: "",
    brand: "",
    unit_of_measure: "each",
    price: "",
    cost_price: "",
    category_id: "",
    total_packages: "1",
    package_size: "1",
    add_stock: "0",
    requires_prescription: false,
    is_active: true,
    description: "",
  });

  const [stockForm, setStockForm] = React.useState({
    quantity: "10",
    batch_no: "",
    expiry_date: "",
  });
  const [stockBusy, setStockBusy] = React.useState(false);
  const [scanOpen, setScanOpen] = React.useState(false);

  const [labelForm, setLabelForm] = React.useState({
    unit_id: "",
    quantity_multiplier: "1",
    batch_no: "",
    expiry_date: "",
  });
  const [labelBusy, setLabelBusy] = React.useState(false);
  const imageInputRef = React.useRef<HTMLInputElement>(null);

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
      setMedicine(detail);
      setLabels(Array.isArray(labelRows) ? labelRows : []);
      setForm({
        name: detail.name,
        strength: detail.strength ?? "",
        brand: detail.brand ?? "",
        unit_of_measure: detail.unit_of_measure,
        price: detail.price,
        cost_price: detail.cost_price,
        category_id: detail.category_id ?? "",
        requires_prescription: detail.requires_prescription,
        is_active: detail.is_active,
        description: detail.description,
        total_packages:
          isPieceUnit(detail.unit_of_measure) && detail.quantity > 0
            ? String(Math.floor(detail.quantity / (detail.package_size ?? 1)))
            : "0",
        package_size:
          isPieceUnit(detail.unit_of_measure) && detail.package_size != null
            ? String(detail.package_size)
            : "1",
        add_stock: String(detail.quantity),
      });
      setStockForm((prev) => ({
        ...prev,
        batch_no: prev.batch_no || detail.batch_no || "",
        expiry_date: prev.expiry_date || "",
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
      const isPiece = isPieceUnit(form.unit_of_measure);
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        strength: form.strength.trim(),
        brand: form.brand.trim(),
        unit_of_measure: form.unit_of_measure,
        price: Number(form.price),
        cost_price: Number(form.cost_price),
        category_id: form.category_id || null,
        requires_prescription: form.requires_prescription,
        is_active: form.is_active,
        description: form.description,
      };
      if (isPiece) {
        const totalPackages = Math.max(
          0,
          Math.floor(Number(form.total_packages) || 0),
        );
        const piecesPerPackage = Math.max(
          1,
          Math.floor(Number(form.package_size) || 1),
        );
        payload.quantity = totalPackages * piecesPerPackage;
        payload.package_size = piecesPerPackage;
      } else {
        payload.quantity = Math.max(0, Math.floor(Number(form.add_stock) || 0));
        payload.package_size = null;
      }
      const updated = await apiPatch<Medicine>(`/api/medicines/${params.id}/`, payload);
      setMedicine(updated);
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
      if (!stockForm.expiry_date) {
        throw new Error("Expiry date is required for new stock.");
      }
      await apiPost(`/api/medicines/${params.id}/stock/`, {
        quantity: Number(stockForm.quantity),
        batch_no: stockForm.batch_no.trim() || undefined,
        expiry_date: stockForm.expiry_date || undefined,
      });
      toast("Stock received — unit labels minted.");
      await load();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setStockBusy(false);
    }
  };

  const handleReceiveScan = async (code: string) => {
    const trimmed = code.trim();
    if (!trimmed) return;
    if (!medicine) return;
    try {
      const found = await apiGet<LookupResult>(
        `/api/barcodes/lookup/?barcode=${encodeURIComponent(trimmed)}`,
        { bypassCache: true },
      );
      if (found.medicine.id !== medicine.id) {
        throw new Error("That barcode belongs to a different medicine.");
      }
      const multiplier = found.packaging.quantityMultiplier;
      setStockForm((p) => ({ ...p, quantity: String(multiplier) }));
      toast(`Scanned ${trimmed} — quantity set to ${multiplier}.`);
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const addLabel = async (event: React.FormEvent) => {
    event.preventDefault();
    setLabelBusy(true);
    try {
      await apiPost("/api/barcodes/", {
        medicine_id: params.id,
        unit_id: labelForm.unit_id.trim() || undefined,
        quantity_multiplier: Number(labelForm.quantity_multiplier) || 1,
        batch_no: labelForm.batch_no.trim() || undefined,
        expiry_date: labelForm.expiry_date || undefined,
      });
      toast("Label created.");
      await load();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setLabelBusy(false);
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
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await fetch(`/api/medicines/${params.id}/image/`, {
        method: "POST",
        credentials: "include",
        headers: { Authorization: `Bearer ${sessionStorage.getItem("pharmgo_access_token") ?? ""}` },
        body: fd,
      });
      if (!res.ok) throw new Error("Upload failed.");
      toast("Photo updated.");
      await load();
    } catch {
      toast("Photo upload failed. Please retry.", "error");
    }
  };

  const deactivate = async () => {
    if (!window.confirm("Deactivate this medicine? It will disappear from POS and the catalogue.")) return;
    try {
      await apiDelete(`/api/medicines/${params.id}/`);
      toast("Medicine deactivated.");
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

  return (
    <div className="mx-auto w-full max-w-[1280px] space-y-6">
      <PageHeader
        eyebrow="Medicine"
        title={medicine.name}
        description={[medicine.strength, medicine.brand, medicine.pharmacy_name]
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

      <div className="mb-4 flex flex-wrap items-center gap-2">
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

      {error ? (
        <p className="mb-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-100">{error}</p>
      ) : null}

      <div className="grid items-start gap-4 xl:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-4">
          <form onSubmit={save}>
            <Card>
              <CardHeader title="Details & pricing" />
              <CardContent className="space-y-4 py-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field labelTone="muted" label="Name">
                    <Input value={form.name} onChange={(e) => set({ name: e.target.value })} required disabled={!canEdit} />
                  </Field>
                  <Field labelTone="muted" label="Strength">
                    <Input value={form.strength} onChange={(e) => set({ strength: e.target.value })} disabled={!canEdit} placeholder="500 mg" />
                  </Field>
                  <Field labelTone="muted" label="Brand">
                    <Input value={form.brand} onChange={(e) => set({ brand: e.target.value })} disabled={!canEdit} />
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
                  {pieceUnit ? (
                    <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
                      <Field
                        labelTone="muted"
                        label="Total packages"
                        hint="Boxes / packs received."
                      >
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          step={1}
                          value={form.total_packages}
                          onChange={(e) => set({ total_packages: e.target.value })}
                          disabled={!canEdit}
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
                          value={form.package_size}
                          onChange={(e) => set({ package_size: e.target.value })}
                          disabled={!canEdit}
                          required
                        />
                      </Field>
                    </div>
                  ) : (
                    <Field
                      labelTone="muted"
                      label="Add stock"
                      hint="Sets the medicine's current stock."
                    >
                      <Input
                        type="number"
                        min={0}
                        step={1}
                        value={form.add_stock}
                        onChange={(e) => set({ add_stock: e.target.value })}
                        disabled={!canEdit}
                        required
                      />
                    </Field>
                  )}
                </div>

                <label className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={form.requires_prescription}
                    onChange={(e) => set({ requires_prescription: e.target.checked })}
                    disabled={!canEdit}
                    className="h-4 w-4 accent-[#4caf50]"
                  />
                  Requires an approved prescription (Rx)
                </label>
                <label className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => set({ is_active: e.target.checked })}
                    disabled={!canEdit}
                    className="h-4 w-4 accent-[#4caf50]"
                  />
                  Active (visible at POS)
                </label>

                <Field labelTone="muted" label="Description">
                  <Textarea value={form.description} onChange={(e) => set({ description: e.target.value })} disabled={!canEdit} />
                </Field>

                {canEdit ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="submit" loading={saving}>Save changes</Button>
                    <Button type="button" variant="danger" onClick={() => void deactivate()}>
                      Deactivate medicine
                    </Button>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </form>

          <Card>
            <CardHeader title="Photo" subtitle="Shown in the catalogue and POS." />
            <CardContent className="flex items-center gap-4 py-4">
              {medicine.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={medicine.image_url} alt={medicine.name} className="h-24 w-24 rounded-2xl object-cover" />
              ) : (
                <span className="flex h-24 w-24 items-center justify-center rounded-2xl bg-primary/10 font-display text-3xl font-bold text-primary">
                  {medicine.name.charAt(0)}
                </span>
              )}
              {canEdit ? (
                <div>
                  <input ref={imageInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => void uploadImage(e)} />
                  <Button variant="secondary" onClick={() => imageInputRef.current?.click()}>
                    Upload photo
                  </Button>
                  <p className="mt-2 text-xs text-faint">PNG, JPEG, WEBP or GIF up to 5 MB.</p>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title="Receive stock" subtitle="Mints one label per unit; batch + expiry stamp the whole intake." />
            <CardContent className="py-4">
              <form onSubmit={addStock} className="space-y-3">
                <Field labelTone="muted" label="Units received">
                  <Input type="number" min={1} step={1} value={stockForm.quantity} onChange={(e) => setStockForm((p) => ({ ...p, quantity: e.target.value }))} required />
                </Field>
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
                    size="sm"
                    variant="ghost"
                    onClick={() => setScanOpen(true)}
                  >
                    scan
                  </Button>
                </div>
                <Field labelTone="muted" label="Expiry date">
                  <Input type="date" value={stockForm.expiry_date} onChange={(e) => setStockForm((p) => ({ ...p, expiry_date: e.target.value }))} required />
                </Field>
                <Button type="submit" className="w-full" loading={stockBusy} disabled={!canEdit}>
                  Receive &amp; mint labels
                </Button>
              </form>
              {scanOpen ? (
                <div className="pt-3">
                  <BarcodeCameraScanner
                    title="Scan barcode"
                    continuous={false}
                    onScan={handleReceiveScan}
                    onClose={() => setScanOpen(false)}
                  />
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Labels" subtitle={`${labels.length} unsold label(s)`} />
            <CardContent className="space-y-4 py-4">
              <ul className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                {labels.length === 0 ? (
                  <li className="text-sm text-muted">No unsold labels. Receive stock to mint them.</li>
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

              {canEdit ? (
                <form onSubmit={addLabel} className="space-y-3 border-t border-white/[0.07] pt-4">
                  <p className="text-sm font-semibold text-foreground">Add pack label</p>
                  <Field labelTone="muted" label="Pack name / unit" hint="e.g. Strip of 10, Carton of 12">
                    <Input value={labelForm.unit_id} onChange={(e) => setLabelForm((p) => ({ ...p, unit_id: e.target.value }))} placeholder="Strip of 10" />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field labelTone="muted" label="Units per pack">
                      <Input type="number" min={1} step="0.001" value={labelForm.quantity_multiplier} onChange={(e) => setLabelForm((p) => ({ ...p, quantity_multiplier: e.target.value }))} />
                    </Field>
                    <Field labelTone="muted" label="Batch">
                      <Input value={labelForm.batch_no} onChange={(e) => setLabelForm((p) => ({ ...p, batch_no: e.target.value }))} />
                    </Field>
                  </div>
                  <Field labelTone="muted" label="Expiry date">
                    <Input type="date" value={labelForm.expiry_date} onChange={(e) => setLabelForm((p) => ({ ...p, expiry_date: e.target.value }))} />
                  </Field>
                  <Button type="submit" variant="secondary" className="w-full" loading={labelBusy}>
                    Create label (code auto-generated)
                  </Button>
                </form>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
