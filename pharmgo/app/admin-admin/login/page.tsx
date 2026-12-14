"use client";

import { LoginForm } from "@/components/auth/login-form";

export default function AdminLoginPage() {
  return (
    <div className="flex min-h-[84vh] items-center justify-center px-4 py-10">
      <div className="w-full max-w-[380px] space-y-6">
        <div className="space-y-3 text-center">
          <span className="inline-flex items-center gap-3 text-foreground">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FCFAEE]">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="#4CAF50" aria-hidden="true" className="h-5 w-auto max-w-[80%]">
                <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z" />
              </svg>
            </span>
            <span className="font-display text-lg font-extrabold tracking-tight text-white">
              PharmGo
            </span>
          </span>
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
