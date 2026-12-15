"use client";

// Create medicine: catalogue entry + opening stock (labels minted server-side).

import * as React from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { useCategories } from "@/hooks/useCategories";
import { apiGet, apiPost, errorMessage } from "@/lib/api";
import { isAdminRole, portalHref } from "@/lib/auth/roles";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/ui/toast";
import type { Pharmacy } from "@/types/api";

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
    brand: "",
    sku: "",
    unit_of_measure: "each",
    price: "",
    cost_price: "",
    quantity: "0",
    barcode: "",
    barcode_label_size: "40x25",
    category_id: "",
    requires_prescription: false,
    description: "",
  });
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!admin) return;
    apiGet<Pharmacy[]>("/api/admin/pharmacies/", { bypassCache: true })
      .then((rows) => setPharmacies(Array.isArray(rows) ? rows : []))
      .catch(() => undefined);
  }, [admin]);

  const set = (patch: Partial<typeof form>) =>
    setForm((prev) => ({ ...prev, ...patch }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const created = await apiPost<{ id: string }>("/api/medicines/", {
        name: form.name.trim(),
        brand: form.brand.trim() || undefined,
        sku: form.sku.trim() || undefined,
        unit_of_measure: form.unit_of_measure,
        price: Number(form.price),
        cost_price: form.cost_price ? Number(form.cost_price) : undefined,
        quantity: Number(form.quantity) || 0,
        barcode: form.barcode.trim() || undefined,
        barcode_label_size: form.barcode_label_size,
        category_id: form.category_id || undefined,
        requires_prescription: form.requires_prescription,
        description: form.description,
        pharmacy_id: admin ? pharmacyId : undefined,
      });
      toast(`Medicine created${Number(form.quantity) > 0 ? " — unit labels minted for opening stock" : ""}.`);
      router.push(portalHref(user?.role, `/medicines/${created.id}`));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1000px] space-y-6">
      <PageHeader
        eyebrow="Inventory"
        title="Add medicine"
        description="Opening stock mints one barcode label per unit automatically."
      />

      <form onSubmit={submit}>
        <Card>
          <CardHeader title="Medicine details" />
          <CardContent className="space-y-4 py-5">
            {error ? (
              <p className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-100">{error}</p>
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
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </Select>
              </Field>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field labelTone="muted" label="Name *">
                <Input value={form.name} onChange={(e) => set({ name: e.target.value })} required placeholder="Paracetamol 500mg" />
              </Field>
              <Field labelTone="muted" label="Brand">
                <Input value={form.brand} onChange={(e) => set({ brand: e.target.value })} placeholder="Manufacturer / brand" />
              </Field>
              <Field labelTone="muted" label="SKU">
                <Input value={form.sku} onChange={(e) => set({ sku: e.target.value })} placeholder="Optional internal SKU" />
              </Field>
              <Field labelTone="muted" label="Unit of measure">
                <Select value={form.unit_of_measure} onChange={(e) => set({ unit_of_measure: e.target.value })}>
                  <option value="each">Each (unit)</option>
                  <option value="tablet">Tablet</option>
                  <option value="capsule">Capsule</option>
                  <option value="strip">Strip</option>
                  <option value="bottle">Bottle</option>
                  <option value="ml">Millilitre (ml)</option>
                  <option value="box">Box</option>
                  <option value="pack">Pack</option>
                </Select>
              </Field>
              <Field labelTone="muted" label="Selling price (TZS) *">
                <Input type="number" min={0} step="0.01" value={form.price} onChange={(e) => set({ price: e.target.value })} required placeholder="4500" />
              </Field>
              <Field labelTone="muted" label="Cost price (TZS)" hint="Defaults to 70% of selling price when blank.">
                <Input type="number" min={0} step="0.01" value={form.cost_price} onChange={(e) => set({ cost_price: e.target.value })} placeholder="3150" />
              </Field>
              <Field labelTone="muted" label="Opening stock">
                <Input type="number" min={0} step={1} value={form.quantity} onChange={(e) => set({ quantity: e.target.value })} />
              </Field>
              <Field labelTone="muted" label="Primary barcode" hint="Leave blank to auto-generate a compact 12-digit code.">
                <Input value={form.barcode} onChange={(e) => set({ barcode: e.target.value })} placeholder="Auto-generated if blank" />
              </Field>
              <Field labelTone="muted" label="Category">
                <Select value={form.category_id} onChange={(e) => set({ category_id: e.target.value })}>
                  <option value="">No category</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </Select>
              </Field>
              <Field labelTone="muted" label="Barcode label size">
                <Select value={form.barcode_label_size} onChange={(e) => set({ barcode_label_size: e.target.value })}>
                  <option value="40x25">40 × 25 mm</option>
                  <option value="30x20">30 × 20 mm</option>
                </Select>
              </Field>
            </div>

            <label className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-foreground">
              <input
                type="checkbox"
                checked={form.requires_prescription}
                onChange={(e) => set({ requires_prescription: e.target.checked })}
                className="h-4 w-4 accent-[#4caf50]"
              />
              Requires an approved prescription to sell (Rx)
            </label>

            <Field labelTone="muted" label="Description">
              <Textarea value={form.description} onChange={(e) => set({ description: e.target.value })} placeholder="Uses, dosage notes, directions…" />
            </Field>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button type="submit" size="lg" loading={submitting}>
                Create medicine
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="lg"
                onClick={() => router.push(portalHref(user?.role, "/medicines"))}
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
