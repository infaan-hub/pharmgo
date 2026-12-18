// Public landing page. The pharmacy picker (staff sign-in) lives at /stores.

import Link from "next/link";
import { BrandLogo } from "@/components/ui/brand-logo";
import { Button } from "@/components/ui/button";
import { ChatIcon } from "@/components/ui/icons";

const JOIN_WHATSAPP_URL = "https://wa.me/255711252758";

export default function HomePage() {
  return (
    <div className="flex min-h-[84vh] items-center justify-center px-4 py-10">
      <div className="w-full max-w-xl space-y-7 text-center">
        <div className="flex flex-col items-center gap-2">
          <BrandLogo size={64} priority />
          <span className="font-display text-base font-extrabold tracking-tight text-foreground">
            Pharm Platform
          </span>
        </div>

        <div className="space-y-3">
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Modern pharmacy POS & inventory
          </h1>
          <p className="text-sm leading-relaxed text-muted sm:text-base">
            Pharm Platform runs your pharmacy end to end: point of sale, stock
            and expiry tracking, barcode labels, prescriptions, staff roles, and
            clear daily reports across every branch.
          </p>
        </div>

        <div className="flex flex-col items-center gap-3">
          <a href={JOIN_WHATSAPP_URL} target="_blank" rel="noreferrer">
            <Button size="lg">
              <ChatIcon size={17} /> Join in Pharm Platform
            </Button>
          </a>
          <p className="text-xs text-faint">
            Already registered?{" "}
            <Link
              href="/stores"
              className="font-semibold text-primary hover:underline"
            >
              Choose your pharmacy
            </Link>{" "}
            to sign in.
          </p>
        </div>
      </div>
    </div>
  );
}
