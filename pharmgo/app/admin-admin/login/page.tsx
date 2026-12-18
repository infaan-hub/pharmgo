"use client";

import Link from "next/link";
import { LoginForm } from "@/components/auth/login-form";
import { BrandLogo } from "@/components/ui/brand-logo";
import { Button } from "@/components/ui/button";

export default function AdminLoginPage() {
  return (
    <div className="flex min-h-[84vh] items-center justify-center px-4 py-10">
      <div className="w-full max-w-[380px] space-y-6">
        <div className="space-y-3 text-center">
          <div className="flex flex-col items-center gap-2">
            <BrandLogo size={64} priority />
            <span className="font-display text-base font-extrabold tracking-tight text-foreground">
              Pharm Platform
            </span>
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              Administrator sign-in
            </h1>
            <p className="text-sm text-muted">
              Platform-wide management access for every pharmacy.
            </p>
          </div>
        </div>

        <div className="rounded-[22px] border border-border bg-[#2a2a2e] p-6 shadow-card">
          <LoginForm adminOnly />
        </div>

        <Link href="/stores" className="block">
          <Button variant="secondary" className="w-full">
            Choose pharmacy
          </Button>
        </Link>

        <p className="text-center text-xs text-muted">
          Pharmacy managers and dispensers use their own pharmacy sign-in page.
        </p>
      </div>
    </div>
  );
}
