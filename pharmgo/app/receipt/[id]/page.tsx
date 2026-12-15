"use client";

// Thermal receipt for a completed sale (print / WhatsApp share).

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { fetchSale } from "@/hooks/useSales";
import { ReceiptPrinter } from "@/components/pos/receipt-printer";
import { useAuth } from "@/components/auth/auth-provider";
import { portalHref } from "@/lib/auth/roles";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { SkeletonText } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/ui/page-header";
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
    <div className="mx-auto w-full max-w-[820px] space-y-6">
      <PageHeader
        eyebrow="Point of Sale"
        title={`Receipt #${params.id}`}
        description="Thermal receipt — print it or share it to the customer on WhatsApp."
        actions={
          <>
            <Link href={portalHref(user?.role, "/sales")}>
              <Button variant="secondary">All sales</Button>
            </Link>
            <Link href={portalHref(user?.role, "/pos")}>
              <Button>New sale</Button>
            </Link>
          </>
        }
      />

      {loading ? (
        <Card>
          <CardContent className="space-y-3 py-6">
            <SkeletonText className="h-10 w-1/2" />
            <SkeletonText />
            <SkeletonText className="w-2/3" />
          </CardContent>
        </Card>
      ) : error ? (
        <Card className="border-danger/30">
          <CardContent className="py-6 text-center text-sm text-red-100">
            {error}
          </CardContent>
        </Card>
      ) : sale ? (
        <ReceiptPrinter sale={sale} />
      ) : null}
    </div>
  );
}
