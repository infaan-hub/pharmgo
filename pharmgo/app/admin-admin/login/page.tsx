"use client";

import { LoginForm } from "@/components/auth/login-form";

export default function AdminLoginPage() {
  return (
    <div className="mx-auto w-full max-w-md px-4 py-10">
      <div className="rounded-3xl border border-white/[0.08] bg-card p-6 shadow-2xl sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="white" aria-hidden="true">
              <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z" />
            </svg>
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">
              Administrator
            </p>
            <h1 className="font-display text-2xl font-semibold text-foreground">
              PharmGo Admin
            </h1>
            <p className="text-sm text-muted">
              Platform-wide management access.
            </p>
          </div>
        </div>
        <LoginForm adminOnly />
      </div>
      <p className="mt-5 text-center text-xs text-faint">
        Pharmacy managers and dispensers use their own pharmacy sign-in page.
      </p>
    </div>
  );
}
