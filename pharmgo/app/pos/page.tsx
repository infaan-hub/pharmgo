"use client";

// Unified catalogue POS terminal: search/filter catalogue, scan-to-cart,
// order ticket panel. Card and table views share one visual language.

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { usePosCart } from "@/hooks/usePosCart";
import { useProducts } from "@/hooks/useProducts";
import { useCategories } from "@/hooks/useCategories";
import { CustomerCheckoutFields } from "@/components/pos/checkout-fields";
import { BarcodeCameraScanner } from "@/components/barcode-camera-scanner";
import { PosHeader, QuantityStepper } from "@/components/pos/pos-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";
import { SkeletonText } from "@/components/ui/skeleton";
import { Table, TableHead, Th, Td, TableRow } from "@/components/ui/table";
import { CameraIcon, SearchIcon, XIcon } from "@/components/ui/icons";
import { formatMoney } from "@/lib/format";
import { errorMessage } from "@/lib/api";
import { isAdminRole, normalizeRole, portalHref } from "@/lib/auth/roles";
import { useToast } from "@/components/ui/toast";
import type { Medicine } from "@/types/api";

export default function PosPage() {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();
  const cart = usePosCart();
  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [category, setCategory] = React.useState("");
  const [scanOpen, setScanOpen] = React.useState(false);

  const role = normalizeRole(user?.role);
  const isViewOnly = isAdminRole(role);
  const hideOrderTicket = isViewOnly || role === "manager";

  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const { data, loading, error, refresh } = useProducts({
    search: debouncedSearch || undefined,
    category: category || undefined,
    take: undefined,
    page_size: 200,
  } as never);
  const { data: categories } = useCategories();

  const doCheckout = async () => {
    if (cart.hasRxItems && !cart.prescriptionId) {
      toast("Attach an approved prescription for the Rx items in this cart.", "error");
      return;
    }
    try {
      const receipt = await cart.checkout();
      toast(`Sale #${receipt.saleId} completed.`);
      router.push(portalHref(role, `/receipt/${receipt.saleId}`));
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const productCard = (medicine: Medicine) => (
    <Card key={medicine.id} className="overflow-hidden">
      <CardContent className="py-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate font-semibold text-foreground">{medicine.name}</p>
            <p className="mt-0.5 truncate text-xs text-faint">
              {medicine.barcode}
              {medicine.category_name ? ` · ${medicine.category_name}` : ""}
            </p>
          </div>
          {medicine.requires_prescription ? <Badge tone="warning">Rx</Badge> : null}
        </div>
        <div className="mt-3 flex items-end justify-between gap-2">
          <div>
            <p className="font-display text-lg font-bold text-foreground">
              {formatMoney(medicine.price)}
            </p>
            <p className={medicine.stock === 0 ? "text-xs font-semibold text-danger" : medicine.stock <= 10 ? "text-xs font-semibold text-warning" : "text-xs text-faint"}>
              {medicine.stock} in stock
            </p>
          </div>
          <Button
            size="sm"
            disabled={medicine.stock === 0}
            onClick={() => cart.addMedicine(medicine)}
          >
            Add
          </Button>
        </div>
      </CardContent>
    </Card>
  );

  return (
    <div>
      <PosHeader
        eyebrow="Point of Sale"
        title="Counter checkout"
        description="Browse the catalogue, scan unit labels, or search by name/barcode — checkout is confirmed by the server before any receipt."
        // actions rendered below via toolbar
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <SearchIcon size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search medicines or scan a barcode…"
            className="pl-10"
            aria-label="Search medicines"
          />
        </div>
        <Select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="w-48"
          aria-label="Category"
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </Select>
        <Button variant="secondary" onClick={() => setScanOpen(true)}>
          <CameraIcon size={17} /> Scan
        </Button>
        <Link href={portalHref(role, "/shopping-cart")}>
          <Button variant="ghost">Basket ({cart.items.filter((i) => !i.pending).reduce((s, i) => s + i.quantity, 0)})</Button>
        </Link>
      </div>

      {scanOpen ? (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => setScanOpen(false)}>
          <div
            className="w-full max-w-lg rounded-t-3xl border border-white/10 bg-card p-5 shadow-2xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <BarcodeCameraScanner
              title="Scan a medicine label"
              onScan={async (code) => {
                await cart.addByBarcode(code);
                setScanOpen(false);
              }}
              onClose={() => setScanOpen(false)}
            />
          </div>
        </div>
      ) : null}

      {error ? (
        <Card className="mb-4 border-danger/30">
          <CardContent className="flex items-center justify-between py-3">
            <p className="text-sm text-red-100">{error}</p>
            <Button size="sm" variant="secondary" onClick={refresh}>Retry</Button>
          </CardContent>
        </Card>
      ) : null}

      <div className={hideOrderTicket ? "" : "grid gap-4 xl:grid-cols-[1fr_400px]"}>
        <div>
          {loading ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <SkeletonText key={i} className="h-32" />
              ))}
            </div>
          ) : (data?.results?.length ?? 0) === 0 ? (
            <Card>
              <EmptyState
                title="No medicines found"
                subtitle="Try another search, or add medicines from the catalogue."
              />
            </Card>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data!.results.map(productCard)}
              </div>
              <Card className="mt-4">
                <Table>
                  <TableHead>
                    <Th>Medicine</Th><Th>Barcode</Th><Th>Price</Th><Th>Stock</Th><Th />
                  </TableHead>
                  <tbody>
                    {data!.results.slice(0, 20).map((m) => (
                      <TableRow key={m.id}>
                        <Td>
                          <span className="font-medium text-foreground">{m.name}</span>
                          {m.requires_prescription ? <Badge tone="warning" className="ml-2">Rx</Badge> : null}
                        </Td>
                        <Td className="text-muted">{m.barcode}</Td>
                        <Td>{formatMoney(m.price)}</Td>
                        <Td>{m.stock}</Td>
                        <Td className="text-right">
                          <Button size="sm" variant="secondary" disabled={m.stock === 0} onClick={() => cart.addMedicine(m)}>
                            Add
                          </Button>
                        </Td>
                      </TableRow>
                    ))}
                  </tbody>
                </Table>
              </Card>
            </>
          )}
        </div>

        {!hideOrderTicket ? (
          <Card className="h-fit xl:sticky xl:top-20">
            <div className="border-b border-white/[0.07] px-5 py-4">
              <h3 className="font-display text-lg font-semibold text-foreground">Order ticket</h3>
              <p className="text-xs text-muted">
                {cart.items.length} line(s)
                {cart.pendingCount > 0 ? ` · ${cart.pendingCount} scanning…` : ""}
              </p>
            </div>
            <CardContent className="space-y-4 py-4">
              {cart.items.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted">
                  Ticket is empty. Add medicines or scan a label.
                </p>
              ) : (
                <ul className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                  {cart.items.map((item) => (
                    <li key={item.key} className="flex items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">
                          {item.pending ? "Checking…" : item.medicineName}
                          {item.requiresPrescription ? (
                            <Badge tone="warning" className="ml-2">Rx</Badge>
                          ) : null}
                        </p>
                        <p className="text-xs text-faint">
                          {formatMoney(item.price)} each
                        </p>
                      </div>
                      {item.pending ? (
                        <Badge tone="warning">Checking</Badge>
                      ) : (
                        <>
                          <QuantityStepper
                            small
                            value={item.quantity}
                            onChange={(value) => cart.setQuantity(item.key, value)}
                          />
                          <span className="w-16 text-right text-sm font-semibold">
                            {formatMoney(item.price * item.quantity)}
                          </span>
                          <button
                            type="button"
                            aria-label={`Remove ${item.medicineName}`}
                            onClick={() => cart.removeItem(item.key)}
                            className="rounded-lg p-1 text-faint hover:text-danger"
                          >
                            <XIcon size={15} />
                          </button>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              <CustomerCheckoutFields
                customer={cart.customer}
                onCustomerChange={cart.setCustomer}
                paymentMethod={cart.paymentMethod}
                onPaymentMethodChange={cart.setPaymentMethod}
                discount={cart.discount}
                onDiscountChange={cart.setDiscount}
                prescriptionId={cart.prescriptionId}
                onPrescriptionChange={cart.setPrescriptionId}
                hasRxItems={cart.hasRxItems}
              />

              {cart.error ? (
                <p className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-red-100">
                  {cart.error}
                </p>
              ) : null}

              <dl className="space-y-1.5 border-t border-white/[0.07] pt-3 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted">Subtotal</dt>
                  <dd>{formatMoney(cart.subtotal)}</dd>
                </div>
                {cart.effectiveDiscount > 0 ? (
                  <div className="flex justify-between">
                    <dt className="text-muted">Discount</dt>
                    <dd className="text-warning">-{formatMoney(cart.effectiveDiscount)}</dd>
                  </div>
                ) : null}
                <div className="flex justify-between text-base font-bold">
                  <dt>Total</dt>
                  <dd>{formatMoney(cart.total)}</dd>
                </div>
              </dl>

              <Button
                className="w-full"
                size="lg"
                loading={cart.checkingOut}
                disabled={cart.items.filter((i) => !i.pending).length === 0 || cart.pendingCount > 0}
                onClick={() => void doCheckout()}
              >
                Complete sale · {formatMoney(cart.total)}
              </Button>
              <p className="text-center text-xs text-faint">
                Online-only checkout — the server confirms pricing and
                stock before a receipt is issued.
              </p>
            </CardContent>
          </Card>
        ) : (
          <p className="mt-3 text-xs text-faint">
            {isViewOnly
              ? "Administrators browse the catalogue here; complete sales from a pharmacy workspace terminal."
              : "Managers use the barcode-first terminal for checkout."}
          </p>
        )}
      </div>
    </div>
  );
}
