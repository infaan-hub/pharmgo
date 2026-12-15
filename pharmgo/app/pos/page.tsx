"use client";

// Unified catalogue POS terminal: pill search, scan-to-cart bar,
// circular category row, floating product medallion cards (or table),
// and the perforated order-ticket panel.

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { usePosCart } from "@/hooks/usePosCart";
import { useProducts } from "@/hooks/useProducts";
import { useCategories } from "@/hooks/useCategories";
import { CustomerCheckoutFields } from "@/components/pos/checkout-fields";
import { QuantityStepper } from "@/components/pos/pos-ui";
import { BarcodeCameraScanner } from "@/components/barcode-camera-scanner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { SkeletonText } from "@/components/ui/skeleton";
import { Table, TableHead, Th, Td, TableRow } from "@/components/ui/table";
import {
  ArrowRightIcon,
  CameraIcon,
  CartIcon,
  PillIcon,
  SearchIcon,
  XIcon,
} from "@/components/ui/icons";
import { formatMoney } from "@/lib/format";
import { errorMessage } from "@/lib/api";
import { isAdminRole, normalizeRole, portalHref } from "@/lib/auth/roles";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

export default function PosPage() {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();
  const cart = usePosCart();
  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [category, setCategory] = React.useState("");
  const [scanOpen, setScanOpen] = React.useState(false);
  const [viewMode, setViewMode] = React.useState<"cards" | "table">("cards");
  const [scanValue, setScanValue] = React.useState("");
  const [scanSuccess, setScanSuccess] = React.useState<string | null>(null);
  const [scanError, setScanError] = React.useState<string | null>(null);
  const [scanning, setScanning] = React.useState(false);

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
    page_size: 100,
  });
  const { data: categories } = useCategories();
  const products = data?.results ?? [];
  const itemCount = cart.items
    .filter((i) => !i.pending)
    .reduce((sum, i) => sum + i.quantity, 0);

  const handleScan = async (code: string) => {
    setScanning(true);
    setScanError(null);
    setScanSuccess(null);
    try {
      const name = await cart.addByBarcode(code);
      setScanSuccess(`Added ${name}.`);
      setScanValue("");
    } catch (err) {
      setScanError(errorMessage(err));
      throw err;
    } finally {
      setScanning(false);
    }
  };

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

  const stockBadge = (qty: number) =>
    qty <= 0 ? (
      <Badge tone="danger">{qty}</Badge>
    ) : qty <= 10 ? (
      <Badge tone="warning">{qty}</Badge>
    ) : (
      <Badge tone="success">{qty}</Badge>
    );

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <h1 className="sr-only">Pharmacy POS</h1>

      <div
        className={cn(
          "grid grid-cols-1 gap-6",
          !hideOrderTicket && "xl:grid-cols-[minmax(0,1.58fr)_390px] xl:items-start",
        )}
      >
        {/* LEFT: pill search, scanner bar, circular categories, products */}
        <div className="space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex flex-1 items-center">
              <Input
                placeholder="Search medicines, categories, or barcode…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-11 w-full rounded-full border-white/10 bg-[#141416] pr-12 pl-5 text-sm text-white placeholder:text-[#71717a]"
                aria-label="Search medicines"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-[#48484f] text-white"
              >
                <SearchIcon size={16} />
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant={viewMode === "cards" ? "default" : "secondary"}
                onClick={() => setViewMode((v) => (v === "cards" ? "table" : "cards"))}
              >
                {viewMode === "cards" ? "Table View" : "Cards View"}
              </Button>
              <Link href={portalHref(role, "/shopping-cart")}>
                <Button size="sm" variant="secondary">
                  Full Cart ({itemCount})
                </Button>
              </Link>
              <Link href={portalHref(role, "/sales")}>
                <Button size="sm" variant="secondary">
                  Orders <ArrowRightIcon size={14} />
                </Button>
              </Link>
            </div>
          </div>

          {!isViewOnly ? (
            <Card>
              <CardContent className="space-y-3 p-4">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (scanValue.trim()) void handleScan(scanValue.trim());
                  }}
                  className="flex flex-col gap-2 sm:flex-row sm:items-center"
                >
                  <Input
                    value={scanValue}
                    onChange={(e) => setScanValue(e.target.value)}
                    placeholder="Scan barcode and press Enter…"
                    autoComplete="off"
                    spellCheck={false}
                    disabled={scanning || cart.checkingOut}
                    className="flex-1"
                    aria-label="Barcode scan"
                  />
                  <div className="flex items-center gap-2">
                    <Button
                      type="submit"
                      disabled={!scanValue.trim() || scanning || cart.checkingOut}
                    >
                      {scanning ? "Looking…" : "+ Scan Add"}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setScanOpen(true)}
                      disabled={cart.checkingOut}
                    >
                      <CameraIcon size={16} /> Camera Scan
                    </Button>
                  </div>
                </form>
                {scanError ? (
                  <div
                    role="alert"
                    className="rounded-xl border border-danger/30 bg-danger/15 px-3.5 py-2 text-xs text-danger"
                  >
                    {scanError}
                  </div>
                ) : null}
                {scanSuccess ? (
                  <div
                    role="status"
                    className="rounded-xl border border-[#4caf50]/30 bg-[#4caf50]/15 px-3.5 py-2 text-xs text-[#4caf50]"
                  >
                    {scanSuccess}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#4caf50]/30 bg-[#4caf50]/10 px-4 py-3 text-xs text-white">
              <div>
                <span className="font-bold text-[#4caf50]">
                  Admin POS Supervision ·{" "}
                </span>
                Viewing all {products.length} registered medicines (view-only mode).
              </div>
            </div>
          )}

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
                  title="Scan a medicine label"
                  onScan={handleScan}
                  onClose={() => setScanOpen(false)}
                />
              </div>
            </div>
          ) : null}

          {categories.length > 0 ? (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">Categories</h2>
                  <p className="text-xs text-muted">
                    <span className="font-semibold text-[#4caf50]">
                      {categories.length}+
                    </span>{" "}
                    Categories added this week
                  </p>
                </div>
                <Link
                  href={portalHref(role, "/categories")}
                  className="group inline-flex items-center gap-2 text-xs font-semibold text-white hover:text-[#4caf50]"
                >
                  <span>View More</span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#48484f] text-white group-hover:bg-[#4caf50]">
                    ›
                  </span>
                </Link>
              </div>

              <div className="flex items-center gap-3.5 overflow-x-auto pb-1.5">
                <button
                  type="button"
                  onClick={() => setCategory("")}
                  className="flex shrink-0 flex-col items-center gap-1.5 cursor-pointer"
                >
                  <span
                    className={cn(
                      "flex h-16 w-16 items-center justify-center rounded-full bg-[#2e2e33] text-white shadow-none transition-all",
                      category === ""
                        ? "scale-105 text-[#4caf50] ring-2 ring-[#4caf50]"
                        : "opacity-85 hover:scale-105 hover:opacity-100",
                    )}
                  >
                    <PillIcon size={24} />
                  </span>
                  <span
                    className={cn(
                      "text-[11px] font-semibold",
                      category === "" ? "text-[#4caf50]" : "text-[#d4d4d8]",
                    )}
                  >
                    All ({products.length})
                  </span>
                </button>
                {categories.map((cat, idx) => {
                  const active = category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategory(active ? "" : cat.id)}
                      className="flex shrink-0 flex-col items-center gap-1.5 cursor-pointer"
                    >
                      <span
                        className={cn(
                          "flex h-16 w-16 items-center justify-center overflow-hidden rounded-full bg-[#2e2e33] text-white shadow-none transition-all",
                          active
                            ? "scale-105 text-[#4caf50] ring-2 ring-[#4caf50]"
                            : "opacity-85 hover:scale-105 hover:opacity-100",
                        )}
                      >
                        <span className="text-lg font-bold text-[#4caf50]">
                          {cat.name.slice(0, 2).toUpperCase()}
                        </span>
                        <span className="sr-only">{idx}</span>
                      </span>
                      <span
                        className={cn(
                          "max-w-[82px] truncate text-[11px] font-semibold",
                          active ? "text-[#4caf50]" : "text-[#d4d4d8]",
                        )}
                      >
                        {cat.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-white">Popular Medicines</h2>
                <p className="text-xs text-muted">
                  <span className="font-semibold text-[#4caf50]">
                    {products.length}+
                  </span>{" "}
                  items ready for instant checkout
                </p>
              </div>
              <Link
                href={portalHref(role, "/medicines")}
                className="group inline-flex items-center gap-2 text-xs font-semibold text-white hover:text-[#4caf50]"
              >
                <span>View More</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#48484f] text-white group-hover:bg-[#4caf50]">
                  ›
                </span>
              </Link>
            </div>

            {error ? (
              <Card className="border-danger/30">
                <CardContent className="flex items-center justify-between py-4">
                  <p className="text-sm text-danger">{error}</p>
                  <Button size="sm" variant="secondary" onClick={refresh}>
                    Try again
                  </Button>
                </CardContent>
              </Card>
            ) : loading ? (
              <div className="grid grid-cols-2 gap-x-3 gap-y-12 pt-9 lg:grid-cols-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <SkeletonText key={i} className="h-40" />
                ))}
              </div>
            ) : products.length === 0 ? (
              <EmptyState
                title="No medicines found"
                description="Try clearing your search or category filter."
              />
            ) : viewMode === "table" ? (
              <Table>
                <TableHead>
                  <Th>Medicine</Th>
                  <Th className="text-right">Price</Th>
                  <Th className="text-right">Stock</Th>
                  <Th className="text-right">Action</Th>
                </TableHead>
                <tbody>
                  {products.map((p) => (
                    <TableRow key={p.id}>
                      <Td>
                        <div className="font-semibold text-white">{p.name}</div>
                        <div className="text-xs text-muted">
                          {p.category_name ?? "General"}
                          {p.barcode ? ` · ${p.barcode}` : ""}
                        </div>
                      </Td>
                      <Td className="text-right font-semibold text-white tabular-nums">
                        {formatMoney(p.price)}
                      </Td>
                      <Td className="text-right">{stockBadge(p.stock)}</Td>
                      <Td className="text-right">
                        {isViewOnly ? (
                          <Badge tone="neutral">View-Only</Badge>
                        ) : (
                          <Button
                            size="sm"
                            onClick={() => cart.addMedicine(p)}
                            disabled={p.stock <= 0 || cart.checkingOut}
                          >
                            + Add
                          </Button>
                        )}
                      </Td>
                    </TableRow>
                  ))}
                </tbody>
              </Table>
            ) : (
              <div
                className={cn(
                  "grid grid-cols-2 gap-x-3 gap-y-12 pt-9 sm:gap-x-4 sm:gap-y-14 sm:pt-10 lg:grid-cols-3",
                  hideOrderTicket && "xl:grid-cols-4 2xl:grid-cols-5",
                )}
              >
                {products.map((p) => {
                  const out = p.stock <= 0;
                  return (
                    <div
                      key={p.id}
                      onClick={() => {
                        if (!isViewOnly && !out && !cart.checkingOut) {
                          cart.addMedicine(p);
                        }
                      }}
                      className={cn(
                        "group relative flex flex-col rounded-[22px] border border-white/[0.07] bg-[#2a2a2e] px-2.5 pt-12 pb-3 text-center shadow-none transition-all duration-200 sm:rounded-2xl sm:px-4 sm:pt-16 sm:pb-4",
                        out
                          ? "cursor-not-allowed opacity-55"
                          : isViewOnly
                            ? "hover:border-[#4caf50]/45"
                            : "cursor-pointer hover:border-[#4caf50]/45",
                      )}
                    >
                      <div className="absolute -top-8 left-1/2 flex h-20 w-20 -translate-x-1/2 items-center justify-center sm:-top-10 sm:h-24 sm:w-24">
                        {p.image_url && p.image_available ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={p.image_url}
                            alt={p.name}
                            loading="lazy"
                            decoding="async"
                            className="max-h-20 max-w-20 rounded-2xl object-contain transition-transform duration-300 sm:max-h-24 sm:max-w-24"
                          />
                        ) : (
                          <div className="flex h-16 w-16 flex-col items-center justify-center rounded-full border border-white/10 bg-[#2e2e33] text-white shadow-none sm:h-20 sm:w-20">
                            <PillIcon size={24} className="text-[#4caf50]" />
                            <span className="mt-0.5 text-[9px] font-semibold text-[#d4d4d8]">
                              {p.name.slice(0, 2).toUpperCase()}
                            </span>
                          </div>
                        )}
                      </div>

                      <h3 className="line-clamp-1 font-display text-[13px] font-bold text-white group-hover:text-[#4caf50] sm:text-sm">
                        {p.name}
                      </h3>
                      <p className="mt-0.5 hidden text-[10px] font-medium text-[#71717a] sm:block">
                        {p.brand ?? p.category_name ?? "Pharmacy"}
                      </p>
                      <p className="mt-1 font-display text-sm font-semibold text-white tabular-nums sm:mt-0.5 sm:text-base">
                        {formatMoney(p.price)}
                      </p>

                      <div className="mt-2.5 flex items-end justify-between gap-1 border-t border-white/[0.06] pt-2 text-[10px] sm:mt-3 sm:pt-2.5 sm:text-[11px]">
                        <div className="flex items-center gap-1 font-bold text-white">
                          {p.requires_prescription ? (
                            <Badge tone="warning">Rx</Badge>
                          ) : (
                            <span className="max-w-[72px] truncate text-[#a1a1aa]">
                              {p.category_name ?? "OTC"}
                            </span>
                          )}
                        </div>
                        <div className="text-right leading-tight">
                          <span className="block font-mono text-[11px] font-semibold text-[#a1a1aa]">
                            {p.stock}
                          </span>
                          <span className="text-[10px] font-bold text-white">Total Stock</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT: order ticket */}
        {!hideOrderTicket ? (
          <aside className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#3c3c42] p-5 text-white shadow-none xl:sticky xl:top-20">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CartIcon size={18} className="text-[#4caf50]" />
                <h2 className="font-display text-base font-bold text-white">Cart</h2>
                {itemCount > 0 ? (
                  <span className="rounded-full bg-[#4caf50] px-2 py-0.5 text-[10px] font-bold text-white">
                    {itemCount}
                  </span>
                ) : null}
              </div>
              {cart.items.length > 0 ? (
                <button
                  type="button"
                  className="cursor-pointer text-[11px] font-semibold text-[#4caf50] hover:underline"
                  onClick={() => cart.clear()}
                >
                  Clear
                </button>
              ) : null}
            </div>

            <div className="mt-4 space-y-3">
              {cart.items.length === 0 ? (
                <p className="py-6 text-center text-sm text-white/60">
                  Cart is empty — add medicines or scan a label.
                </p>
              ) : (
                cart.items.map((item) => (
                  <div key={item.key} className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-white">
                        {item.pending ? "Checking…" : item.medicineName}
                        {item.requiresPrescription && !item.pending ? (
                          <Badge tone="warning" className="ml-2">Rx</Badge>
                        ) : null}
                      </p>
                      <p className="text-xs text-white/55">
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
                        <span className="w-16 text-right text-sm font-semibold tabular-nums text-white">
                          {formatMoney(item.price * item.quantity)}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove ${item.medicineName}`}
                          onClick={() => cart.removeItem(item.key)}
                          className="rounded-lg p-1 text-white/50 hover:text-danger"
                        >
                          <XIcon size={15} />
                        </button>
                      </>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="mt-5 border-t border-dashed border-white/15 pt-4">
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
            </div>

            {cart.error ? (
              <p className="mt-3 rounded-xl border border-danger/30 bg-danger/15 px-3.5 py-2 text-xs text-danger">
                {cart.error}
              </p>
            ) : null}

            <dl className="mt-4 space-y-1.5 border-t border-dashed border-white/15 pt-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-white/60">Subtotal</dt>
                <dd className="tabular-nums">{formatMoney(cart.subtotal)}</dd>
              </div>
              {cart.effectiveDiscount > 0 ? (
                <div className="flex justify-between">
                  <dt className="text-white/60">Discount</dt>
                  <dd className="tabular-nums text-[#7ed784]">
                    -{formatMoney(cart.effectiveDiscount)}
                  </dd>
                </div>
              ) : null}
              <div className="flex items-baseline justify-between pt-1">
                <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7ed784]">
                  Total
                </dt>
                <dd className="font-display text-xl font-semibold tabular-nums text-white sm:text-2xl">
                  {formatMoney(cart.total)}
                </dd>
              </div>
            </dl>

            <Button
              className="mt-4 w-full"
              size="lg"
              loading={cart.checkingOut}
              disabled={
                cart.items.filter((i) => !i.pending).length === 0 ||
                cart.pendingCount > 0
              }
              onClick={() => void doCheckout()}
            >
              Complete sale · {formatMoney(cart.total)}
            </Button>
            <p className="mt-3 text-center text-[11px] text-white/45">
              Online-only checkout — the server confirms pricing and stock
              before a receipt is issued.
            </p>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
