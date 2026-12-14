"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import {
  BarcodeIcon,
  BoxIcon,
  BuildingIcon,
  CardIcon,
  CartIcon,
  ChartIcon,
  ClipboardIcon,
  HomeIcon,
  PillIcon,
  ReceiptIcon,
  SettingsIcon,
  UsersIcon,
  ChatIcon,
  XIcon,
} from "@/components/ui/icons";
import { normalizeRole, portalHref } from "@/lib/auth/roles";
import { SUPPORT_WHATSAPP_NUMBER } from "@/lib/support";
import { DownloadAppButton } from "@/components/layout/download-app";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  path: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  roles: string[];
}

const ALL_STAFF = ["admin", "manager", "dispenser"];

// Canonical root paths; portalHref() namespaces them per role.
const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", path: "/dashboard", icon: HomeIcon, roles: [...ALL_STAFF, "viewer"] },
  { label: "Point of Sale", path: "/pos", icon: CartIcon, roles: ALL_STAFF },
  { label: "Medicines", path: "/medicines", icon: PillIcon, roles: [...ALL_STAFF, "viewer"] },
  { label: "Categories", path: "/categories", icon: BoxIcon, roles: [...ALL_STAFF, "viewer"] },
  { label: "Barcodes", path: "/barcodes", icon: BarcodeIcon, roles: ALL_STAFF },
  { label: "Stock", path: "/stock", icon: ClipboardIcon, roles: ["admin", "manager"] },
  { label: "Stock Movements", path: "/stock/movements", icon: ClipboardIcon, roles: ALL_STAFF },
  { label: "Sales", path: "/sales", icon: ReceiptIcon, roles: ALL_STAFF },
  { label: "Payments", path: "/payments", icon: CardIcon, roles: ALL_STAFF },
  { label: "Prescriptions", path: "/prescriptions", icon: ClipboardIcon, roles: ALL_STAFF },
  { label: "Reports", path: "/reports", icon: ChartIcon, roles: ["admin", "manager"] },
  { label: "Pharmacies", path: "/pharmacies", icon: BuildingIcon, roles: ["admin"] },
  { label: "Users", path: "/users", icon: UsersIcon, roles: ["admin"] },
  { label: "Settings", path: "/settings", icon: SettingsIcon, roles: ["admin"] },
];

export function Sidebar({
  isOpen,
  onClose,
  onNavigate,
}: {
  isOpen: boolean;
  onClose: () => void;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const { user } = useAuth();
  const role = normalizeRole(user?.role);
  const items = NAV_ITEMS.filter((item) => item.roles.includes(role));

  const isActive = (href: string) => {
    if (href === "/admin" || href === "/manager" || href === "/dispenser") {
      return pathname === href;
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <aside
      className={cn(
        "fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col border-r border-white/[0.07] bg-surface transition-transform duration-200 print:hidden",
        isOpen ? "translate-x-0" : "-translate-x-full",
        "lg:translate-x-0",
      )}
    >
      <div className="flex items-center gap-3 px-5 pb-4 pt-5">
        <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary shadow-[0_8px_20px_rgba(76,175,80,0.4)]">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="white" aria-hidden="true">
            <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z" />
          </svg>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-base font-semibold leading-tight text-foreground">
            PharmGo
          </p>
          <p className="truncate text-[11px] uppercase tracking-[0.14em] text-faint">
            Pharmacy POS
          </p>
        </div>
        <button
          type="button"
          aria-label="Close menu"
          onClick={onClose}
          className="rounded-lg p-1.5 text-faint hover:bg-white/[0.07] hover:text-foreground lg:hidden"
        >
          <XIcon size={17} />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        {items.map((item) => {
          const href = portalHref(role, item.path);
          const Icon = item.icon;
          const active = isActive(href);
          return (
            <Link
              key={item.path}
              href={href}
              onClick={onNavigate}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
                active
                  ? "bg-primary/15 text-primary"
                  : "text-muted hover:bg-white/[0.05] hover:text-foreground",
              )}
            >
              <Icon size={19} />
              <span>{item.label}</span>
            </Link>
          );
        })}

        {role === "manager" ? (
          <Link
            href="/manager/setting"
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
              pathname.startsWith("/manager/setting")
                ? "bg-primary/15 text-primary"
                : "text-muted hover:bg-white/[0.05] hover:text-foreground",
            )}
          >
            <SettingsIcon size={19} />
            <span>Pharmacy Settings</span>
          </Link>
        ) : null}

        <div className="pt-3">
          <DownloadAppButton />
          {role === "manager" || role === "dispenser" ? (
            <a
              href={`https://wa.me/${SUPPORT_WHATSAPP_NUMBER}?text=${encodeURIComponent(
                "Hello PharmGo support, I need help with my pharmacy account.",
              )}`}
              target="_blank"
              rel="noreferrer"
              className="mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-muted transition hover:bg-white/[0.05] hover:text-foreground"
            >
              <ChatIcon size={19} />
              <span>24/7 Support</span>
            </a>
          ) : null}
        </div>
      </nav>

      {user ? (
        <div className="border-t border-white/[0.07] px-5 py-3">
          <p className="truncate text-sm font-semibold text-foreground">
            {user.full_name || user.username}
          </p>
          <p className="truncate text-xs capitalize text-faint">
            {role === "manager" ? "Pharmacy Manager" : role}
          </p>
        </div>
      ) : null}
    </aside>
  );
}
