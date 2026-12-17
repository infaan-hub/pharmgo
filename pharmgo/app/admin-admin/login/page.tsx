"use client";

import Image from "next/image";
import { LoginForm } from "@/components/auth/login-form";

export default function AdminLoginPage() {
  return (
    <div className="flex min-h-[84vh] items-center justify-center px-4 py-10">
      <div className="w-full max-w-[380px] space-y-6">
        <div className="space-y-3 text-center">
          <Image
            src="/pharm-platform-logo.png"
            alt="Pharm Platform"
            width={978}
            height={329}
            priority
            className="mx-auto h-16 w-auto max-w-full object-contain"
          />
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

        <p className="text-center text-xs text-muted">
          Pharmacy managers and dispensers use their own pharmacy sign-in page.
        </p>
      </div>
    </div>
  );
}
