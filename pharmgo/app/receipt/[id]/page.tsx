"use client";

// Thermal receipt for a completed sale, presented as a tactile receipt
// printer: status screen, paper feed, print and WhatsApp share.

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { fetchSale } from "@/hooks/useSales";
import { ReceiptPrinter } from "@/components/pos/receipt-printer";
import { useAuth } from "@/components/auth/auth-provider";
import { portalHref } from "@/lib/auth/roles";
import { ArrowLeftIcon } from "@/components/ui/icons";
import { errorMessage } from "@/lib/api";
import type { SaleDTO } from "@/types/api";

export default function ReceiptPage() {
  const params = useParams<{ id: string }>();
  const { user } = useAuth();
  const [sale, setSale] = React.useState<SaleDTO | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSale(null);
    fetchSale(params.id)
      .then((d) => {
        if (!cancelled) setSale(d);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [params.id]);

  return (
    <div className="receipt-page mx-auto w-full max-w-[420px] print:max-w-none">
      <div className="mb-4 flex items-center print:hidden">
        <Link
          href={portalHref(user?.role, "/sales")}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted transition-colors hover:text-white"
        >
          <ArrowLeftIcon size={15} /> All sales
        </Link>
      </div>

      <h1 className="sr-only">Receipt #{params.id}</h1>

      <ReceiptPrinter sale={sale} loading={loading} error={error} />
    </div>
  );
}
