"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { readMarketPosReceipt } from "@/hooks/useMarketPosCart";
import { useAuth } from "@/components/auth/auth-provider";
import { portalHref } from "@/lib/auth/roles";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { formatMoney } from "@/lib/format";

/** Last barcode-terminal receipt (persisted locally after checkout). */
export function MarketReceiptPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [receipt, setReceipt] = React.useState<ReturnType<typeof readMarketPosReceipt>>(null);

  React.useEffect(() => {
    setReceipt(readMarketPosReceipt());
  }, []);

  if (!receipt) {
    return (
      <div>
        <PageHeader eyebrow="Counter POS" title="Last receipt" />
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted">
            No recent barcode-terminal sale on this device yet.
            <div className="mt-4">
              <Link href={portalHref(user?.role, "/pos")}>
                <Button>Start a sale</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow="Counter POS"
        title={`Sale #${receipt.saleId}`}
        description={`${receipt.scannedCount} label(s) · ${formatMoney(receipt.grandTotal)} · ${receipt.paymentMethod}`}
        actions={
          <Button
            onClick={() =>
              router.push(portalHref(user?.role, `/receipt/${receipt.saleId}`))
            }
          >
            Open thermal receipt
          </Button>
        }
      />
      <Card>
        <CardContent className="py-4">
          <pre className="whitespace-pre-wrap rounded-xl bg-black/30 p-4 font-mono text-xs leading-relaxed text-foreground">
            {receipt.receiptText}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}
