"use client";

// Create medicine: catalogue entry + opening stock. Piece-based units
// (each / tablet / capsule) and strips capture package conversion and
// per-unit pricing; every unit can carry batch/expiry metadata at creation.
// Barcode codes and label sizes are generated automatically.

import * as React from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { useCategories } from "@/hooks/useCategories";
import { apiGet, apiPost, apiUpload, errorMessage, errorMessageWithStatus } from "@/lib/api";
import { isAdminRole, portalHref } from "@/lib/auth/roles";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { PageHeader } from "@/components/ui/page-header";
import { CameraIcon } from "@/components/ui/icons";
import { BarcodeCameraScanner } from "@/components/barcode-camera-scanner";
import {
  consumeGenericFromQuery,
  GenericNameField,
} from "@/components/medicine-generic-field";
import { useToast } from "@/components/ui/toast";
import {
  appendImageFile,
  IMAGE_ACCEPT,
  validateImageFile,
} from "@/lib/image-upload";
import type { Pharmacy } from "@/types/api";

const PIECE_UNITS = new Set(["each", "tablet", "capsule"]);
const STRIP_UNIT = "strip";
const INNER_UNIT_LABELS: Record<string, { one: string; many: string }> = {
  each: { one: "piece", many: "pieces" },
  tablet: { one: "tablet", many: "tablets" },
  capsule: { one: "capsule", many: "capsules" },
  strip: { one: "strip", many: "strips" },
};
const OUTER_UNIT_LABELS: Record<string, { one: string; many: string }> = {
  bottle: { one: "bottle", many: "bottles" },
  ml: { one: "ml", many: "ml" },
  box: { one: "box", many: "boxes" },
  pack: { one: "pack", many: "packs" },
};

function unitLabel(unit: string): string {
  return unit || "unit";
}

function money(value: number): string {
  return value.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function NewMedicinePage() {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();
  const admin = isAdminRole(user?.role);

  const [pharmacies, setPharmacies] = React.useState<Pharmacy[]>([]);
  const [pharmacyId, setPharmacyId] = React.useState("");
  const { data: categories } = useCategories(pharmacyId || undefined);

  const [form, setForm] = React.useState({
    name: "",
    strength: "",
    brand: "",
    generic_name: "",
    unit_of_measure: "",
    price: "",
    cost_price: "",
    category_id: "",
    total_packages: "1",
    package_size: "",
    quantity: "0",
    batch_no: "",
    expiry_date: "",
    requires_prescription: false,
    description: "",
  });
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [scanBatchOpen, setScanBatchOpen] = React.useState(false);
  const [photoFile, setPhotoFile] = React.useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = React.useState<string | null>(null);
  const photoInputRef = React.useRef<HTMLInputElement>(null);

  const pickPhoto = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    if (file) {
      const problem = validateImageFile(file);
      if (problem) {
        toast(problem, "error");
        event.target.value = "";
        return;
      }
    }
    setPhotoFile(file);
    setPhotoPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return file ? URL.createObjectURL(file) : null;
    });
  };

  React.useEffect(() => {
    if (!admin) return;
    apiGet<Pharmacy[]>("/api/admin/pharmacies/", { bypassCache: true })
      .then((rows) => setPharmacies(Array.isArray(rows) ? rows : []))
      .catch(() => undefined);
  }, [admin]);

  const set = (patch: Partial<typeof form>) =>
    setForm((prev) => ({ ...prev, ...patch }));

  // A generic picked on /medicines/generic comes back as ?generic=<name>.
  React.useEffect(() => {
    const picked = consumeGenericFromQuery();
    if (picked) setForm((prev) => ({ ...prev, generic_name: picked }));
  }, []);

  const useScannedBatchNumber = (code: string) => {
    set({ batch_no: code });
    setScanBatchOpen(false);
    toast("Scanned barcode filled as the batch number.");
  };

  const unitSelected = form.unit_of_measure !== "";
  const pieceUnit =
    unitSelected && PIECE_UNITS.has(form.unit_of_measure);
  const stripUnit = form.unit_of_measure === STRIP_UNIT;
  const packagedUnit = pieceUnit || stripUnit;
  const priceUnit = unitLabel(form.unit_of_measure);
  const innerUnit =
    INNER_UNIT_LABELS[form.unit_of_measure] ?? { one: "unit", many: "units" };
  const outerUnit =
    OUTER_UNIT_LABELS[form.unit_of_measure] ?? { one: priceUnit, many: priceUnit };
  const totalPackages = Math.max(0, Math.floor(Number(form.total_packages) || 0));
  const piecesPerPackage = Math.max(0, Math.floor(Number(form.package_size) || 0));
  const openingPieces = packagedUnit ? totalPackages * piecesPerPackage : 0;
  const openingQuantity = packagedUnit
    ? openingPieces
    : Math.max(0, Math.floor(Number(form.quantity) || 0));
  const sellingPrice = Number(form.price) || 0;
  const packagePrice = packagedUnit
    ? Math.round(sellingPrice * piecesPerPackage * 100) / 100
    : sellingPrice;
  const packageCost = Number(form.cost_price) || 0;
  const costPerUnit =
    packagedUnit && piecesPerPackage > 0 && packageCost > 0
      ? packageCost / piecesPerPackage
      : 0;
  const costHint = packagedUnit
    ? piecesPerPackage > 0
      ? `Total cost of one package; divided by ${piecesPerPackage} ${innerUnit.many}${
          costPerUnit > 0
            ? ` = TZS ${money(costPerUnit)} per ${priceUnit}`
            : ""
        }. Defaults to 70% of selling price when blank.`
      : `Total cost of one package; divided by the number of ${innerUnit.many} per package. Defaults to 70% of selling price when blank.`
    : unitSelected
      ? `Cost for one ${priceUnit}. Defaults to 70% of selling price when blank.`
      : "Defaults to 70% of selling price when blank.";

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        strength: form.strength.trim() || undefined,
        brand: form.brand.trim() || undefined,
        generic_name: form.generic_name.trim() || undefined,
        unit_of_measure: form.unit_of_measure,
        // Packaged units store the selling price per sellable unit; the
        // package price is derived from that unit price × units per package.
        price: packagePrice,
        cost_price: form.cost_price ? Number(form.cost_price) : undefined,
        category_id: form.category_id || undefined,
        batch_no: form.batch_no.trim() || undefined,
        expiry_date: form.expiry_date || undefined,
        requires_prescription: form.requires_prescription,
        description: form.description,
        pharmacy_id: admin ? pharmacyId : undefined,
      };
      if (packagedUnit) {
        payload.total_packages = Number(form.total_packages) || 0;
        payload.package_size = Number(form.package_size);
        payload.price_per_piece = sellingPrice;
        payload.package_price = packagePrice;
      } else if (unitSelected) {
        payload.quantity = openingQuantity;
      }

      const created = await apiPost<{ id: string }>("/api/medicines/", payload);
      if (photoFile) {
        let imageError: string | null = null;
        try {
          const fd = new FormData();
          await appendImageFile(fd, photoFile);
          await apiUpload(`/api/medicines/${created.id}/image/`, fd);
        } catch (err) {
          imageError = errorMessageWithStatus(err);
        }
        if (imageError) {
          toast(
            `Medicine created, but photo upload failed: ${imageError}. You can retry from the medicine page.`,
            "error",
          );
          router.push(portalHref(user?.role, `/medicines/${created.id}`));
          return;
        }
      }
      toast(
        openingQuantity > 0
          ? `Medicine created — ${openingQuantity.toLocaleString()} ${form.unit_of_measure} unit(s) in stock.`
          : "Medicine created. Add stock from the medicine page.",
      );
      router.push(portalHref(user?.role, `/medicines/${created.id}`));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mobile-zoom-panel mx-auto w-full max-w-[860px] space-y-4 sm:space-y-6">
      <PageHeader
        eyebrow="Inventory"
        title="Add medicine"
        description="Enter strength, pricing and packaging. Prices follow the selected unit of measure; barcodes are generated automatically."
      />

      <form onSubmit={submit}>
        <Card>
          <CardHeader
            title="Medicine details"
            subtitle="Fields marked * are required."
          />
          <CardContent className="space-y-4 py-4 sm:py-5">
            {error ? (
              <p className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-100">
                {error}
              </p>
            ) : null}

            {admin ? (
              <Field labelTone="muted" label="Pharmacy">
                <Select
                  value={pharmacyId}
                  onChange={(e) => setPharmacyId(e.target.value)}
                  required
                >
                  <option value="">Select a pharmacy…</option>
                  {pharmacies.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
              <Field
                labelTone="muted"
                label="Medicine name *"
                className="sm:col-span-2"
              >
                <Input
                  value={form.name}
                  onChange={(e) => set({ name: e.target.value })}
                  required
                  placeholder="Paracetamol"
                />
              </Field>

              <Field labelTone="muted" label="Strength">
                <Input
                  value={form.strength}
                  onChange={(e) => set({ strength: e.target.value })}
                  placeholder="500 mg"
                />
              </Field>

              <Field labelTone="muted" label="Generic (active ingredient)">
                <GenericNameField
                  value={form.generic_name}
                  onChange={(generic_name) => set({ generic_name })}
                />
              </Field>

              <Field labelTone="muted" label="Category">
                <Select
                  value={form.category_id}
                  onChange={(e) => set({ category_id: e.target.value })}
                >
                  <option value="">No category</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field labelTone="muted" label="Unit of measure">
                <Select
                  value={form.unit_of_measure}
                  onChange={(e) => set({ unit_of_measure: e.target.value })}
                  required
                >
                  <option value="">Select unit of measure</option>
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
            </div>

            {!unitSelected ? (
              <p className="rounded-xl border border-dashed border-white/10 px-3 py-2.5 text-xs text-muted">
                Select a unit of measure to set the selling price, cost price,
                and opening stock.
              </p>
            ) : null}

            {packagedUnit ? (
              <section className="space-y-3 rounded-2xl border border-primary/20 bg-primary/[0.04] p-3 sm:p-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
                    Pricing, packaging &amp; stock
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    Stock is counted in {innerUnit.many}. Selling price is per{" "}
                    {priceUnit}; cost is entered per package and divided across
                    the {innerUnit.many}.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
                  <Field
                    labelTone="muted"
                    label={`Selling price per ${priceUnit} (TZS) *`}
                    hint={`POS selling price for one ${priceUnit}.`}
                  >
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="0.01"
                      value={form.price}
                      onChange={(e) => set({ price: e.target.value })}
                      required
                      placeholder={stripUnit ? "1500" : "200"}
                    />
                  </Field>

                  <Field
                    labelTone="muted"
                    label="Cost price per package (TZS)"
                    hint={costHint}
                  >
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="0.01"
                      value={form.cost_price}
                      onChange={(e) => set({ cost_price: e.target.value })}
                      placeholder="2800"
                    />
                  </Field>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
                  <Field
                    labelTone="muted"
                    label="Total packages *"
                    hint="Boxes / packs received."
                  >
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={1}
                      value={form.total_packages}
                      onChange={(e) =>
                        set({ total_packages: e.target.value })
                      }
                      required
                    />
                  </Field>

                  <Field
                    labelTone="muted"
                    label={`${
                      innerUnit.many.charAt(0).toUpperCase() +
                      innerUnit.many.slice(1)
                    } per package *`}
                    hint={`${
                      innerUnit.many.charAt(0).toUpperCase() +
                      innerUnit.many.slice(1)
                    } inside one package.`}
                  >
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      step={1}
                      value={form.package_size}
                      onChange={(e) => set({ package_size: e.target.value })}
                      required
                      placeholder={stripUnit ? "10" : "20"}
                    />
                  </Field>
                </div>

                <div className="flex flex-wrap gap-x-3 gap-y-1 rounded-xl bg-black/20 px-3 py-2 text-[11px] text-muted">
                  <span>
                    Opening stock:{" "}
                    <strong className="text-foreground">
                      {openingPieces.toLocaleString()} {innerUnit.many}
                    </strong>
                    {totalPackages > 0 && piecesPerPackage > 0
                      ? ` (${totalPackages} × ${piecesPerPackage})`
                      : ""}
                  </span>
                  {costPerUnit > 0 ? (
                    <span>
                      Cost per {priceUnit}:{" "}
                      <strong className="text-foreground">
                        TZS {money(costPerUnit)}
                      </strong>
                    </span>
                  ) : null}
                  {sellingPrice > 0 && piecesPerPackage > 0 ? (
                    <span>
                      Package selling price:{" "}
                      <strong className="text-foreground">
                        TZS {money(packagePrice)}
                      </strong>
                    </span>
                  ) : null}
                </div>
              </section>
            ) : null}

            {unitSelected && !packagedUnit ? (
              <section className="space-y-3 rounded-2xl border border-primary/20 bg-primary/[0.04] p-3 sm:p-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
                    Pricing &amp; opening stock
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    Stock is counted in {outerUnit.many}. Selling and cost price
                    are per {priceUnit}.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
                  <Field
                    labelTone="muted"
                    label={`Selling price per ${priceUnit} (TZS) *`}
                    hint={`POS selling price for one ${priceUnit}.`}
                  >
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="0.01"
                      value={form.price}
                      onChange={(e) => set({ price: e.target.value })}
                      required
                      placeholder="500"
                    />
                  </Field>

                  <Field
                    labelTone="muted"
                    label={`Cost price per ${priceUnit} (TZS)`}
                    hint={costHint}
                  >
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="0.01"
                      value={form.cost_price}
                      onChange={(e) => set({ cost_price: e.target.value })}
                      placeholder="350"
                    />
                  </Field>
                </div>

                <Field
                  labelTone="muted"
                  label={`Quantity received (${form.unit_of_measure})`}
                  hint={`Stock and one barcode label per ${priceUnit}. Enter 0 if no stock is being received yet.`}
                >
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={500000}
                    step={1}
                    value={form.quantity}
                    onChange={(e) => set({ quantity: e.target.value })}
                    required
                  />
                </Field>
                <p className="text-[11px] text-muted">
                  Opening stock:{" "}
                  <strong className="text-foreground">
                    {openingQuantity.toLocaleString()}{" "}
                    {openingQuantity === 1 ? outerUnit.one : outerUnit.many}
                  </strong>
                </p>
              </section>
            ) : null}

            {unitSelected ? (
              <>
            <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Field labelTone="muted" label="Batch number">
                    <Input
                      value={form.batch_no}
                      onChange={(e) => set({ batch_no: e.target.value })}
                      placeholder="e.g. B-2411"
                      required={openingQuantity > 0}
                    />
                  </Field>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setScanBatchOpen((open) => !open)}
                >
                  Scan barcode
                </Button>
              </div>
              {scanBatchOpen ? (
                <div className="rounded-xl border border-white/10 bg-black/20 p-3 sm:col-span-2">
                  <BarcodeCameraScanner
                    title="Scan a batch barcode"
                    onScan={useScannedBatchNumber}
                    onClose={() => setScanBatchOpen(false)}
                  />
                </div>
              ) : null}

              <Field
                labelTone="muted"
                label="Expiry date"
                className="w-full max-w-[240px] sm:max-w-none"
              >
                <Input
                  type="date"
                  value={form.expiry_date}
                  onChange={(e) => set({ expiry_date: e.target.value })}
                  required={openingQuantity > 0}
                />
              </Field>
            </div>

            <label className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-foreground">
              <input
                type="checkbox"
                checked={form.requires_prescription}
                onChange={(e) =>
                  set({ requires_prescription: e.target.checked })
                }
                className="h-4 w-4 shrink-0 accent-[#D2E2EC]"
              />
              Requires an approved prescription to sell (Rx)
            </label>

            <Field labelTone="muted" label="Description">
              <Textarea
                value={form.description}
                onChange={(e) => set({ description: e.target.value })}
                placeholder="Uses, dosage notes, directions…"
              />
            </Field>
              </>
            ) : null}

            <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
              {photoPreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photoPreview}
                  alt="Medicine preview"
                  decoding="async"
                  className="h-14 w-14 shrink-0 rounded-xl object-cover"
                />
              ) : (
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <CameraIcon size={20} />
                </span>
              )}
              <div className="min-w-0">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept={IMAGE_ACCEPT}
                  className="hidden"
                  onChange={pickPhoto}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => photoInputRef.current?.click()}
                >
                  {photoFile ? "Change photo" : "Add photo"}
                </Button>
                <p className="mt-1 text-[11px] text-faint">
                  PNG, JPEG, WEBP or GIF up to 5 MB.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button type="submit" size="lg" loading={submitting}>
                Create medicine
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="lg"
                onClick={() =>
                  router.push(portalHref(user?.role, "/medicines"))
                }
              >
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
