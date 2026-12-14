"use client";

import { DashboardPageView } from "@/components/dashboard/dashboard-page-view";
import { useAuth } from "@/components/auth/auth-provider";
import { normalizeRole } from "@/lib/auth/roles";

export default function DashboardPage() {
  const { user } = useAuth();
  const role = normalizeRole(user?.role);
  const variant =
    role === "admin"
      ? "admin"
      : role === "manager"
        ? "manager"
        : role === "dispenser"
          ? "dispenser"
          : "viewer";
  return <DashboardPageView variant={variant} />;
}
