"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { useNotifications } from "@/components/notifications/notifications-provider";
import { openNotificationsSheet } from "@/components/notifications/notifications-menu";
import {
  BarcodeIcon,
  BellIcon,
  BoxIcon,
  BuildingIcon,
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
import {
  canAccessPath,
  isAdminRole,
  normalizeRole,
  portalHref,
  roleLabel,
} from "@/lib/auth/roles";
import { SUPPORT_WHATSAPP_NUMBER } from "@/lib/support";
import { DownloadAppButton } from "@/components/layout/download-app";
import { readPosCartCount } from "@/hooks/usePosCart";
import { readMarketPosScanCount } from "@/hooks/useMarketPosCart";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  exact?: boolean;
  badge?: "cart";
  action?: "notifications";
};

type NavSection = { title: string; items: NavItem[] };

const NAV_SECTIONS: NavSection[] = [
  {
    title: "Overview",
    items: [{ href: "/dashboard", label: "Overview", icon: HomeIcon, exact: true }],
  },
  {
    title: "Sell",
    items: [
      { href: "/pos", label: "Point of Sale", icon: CartIcon, badge: "cart" },
      { href: "/sales", label: "Sales", icon: ReceiptIcon },
    ],
  },
  {
    title: "Inventory",
    items: [
      { href: "/medicines", label: "Medicines", icon: PillIcon },
      { href: "/categories", label: "Categories", icon: BoxIcon },
      { href: "/stock/movements", label: "Stock Movements", icon: ClipboardIcon },
      { href: "/barcodes", label: "Print Labels", icon: BarcodeIcon },
      { href: "/prescriptions", label: "Prescriptions", icon: ClipboardIcon },
    ],
  },
  {
    title: "People",
    items: [
      { href: "/pharmacies", label: "Pharmacies", icon: BuildingIcon },
      { href: "/users", label: "Users & Permissions", icon: UsersIcon },
    ],
  },
  {
    title: "System",
    items: [
      {
        href: "#notifications",
        label: "Notifications",
        icon: BellIcon,
        action: "notifications",
      },
      { href: "/reports", label: "Reports", icon: ChartIcon },
      { href: "/notification", label: "Notification Tests", icon: BellIcon },
      { href: "/manager/setting", label: "Pharmacy Settings", icon: SettingsIcon },
      { href: "/settings", label: "Settings", icon: SettingsIcon },
      { href: "/profile", label: "My Profile", icon: UsersIcon },
    ],
  },
];

function isActive(item: NavItem, pathname: string) {
  const href = item.href;
  if (
    item.exact ||
    href === "/" ||
    href === "/admin" ||
    href === "/manager" ||
    href === "/dispenser"
  ) {
    return pathname === href;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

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
  const { user, logout } = useAuth();
  const { unreadCount } = useNotifications();
  const [cartCount, setCartCount] = React.useState(0);
  const role = normalizeRole(user?.role);
  const isAdmin = isAdminRole(role);

  React.useEffect(() => {
    const sync = () =>
      setCartCount(readPosCartCount() + readMarketPosScanCount());
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener("sz-cart-change", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("sz-cart-change", sync);
    };
  }, []);

  const visibleSections = NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items
      .filter((item) => {
        if (item.action === "notifications") return Boolean(user);
        if (item.href === "/manager/setting") return role === "manager";
        return canAccessPath(role, item.href);
      })
      .map((item) => ({
        ...item,
        href: item.action ? item.href : portalHref(role, item.href),
      })),
  })).filter((section) => section.items.length > 0);

  const portalSubtitle = isAdmin
    ? "Admin Portal"
    : user
      ? `${roleLabel(role)} Portal`
      : "Pharmacy Operations";
  const userName = user ? user.full_name || user.username : "";
  const userInitials =
    userName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0))
      .join("")
      .toUpperCase() || "?";

  return (
    <aside
      id="app-sidebar"
      aria-hidden={!isOpen}
      inert={!isOpen}
      className={`fixed inset-y-0 left-0 z-50 w-64 border-r border-white/[0.06] bg-[#252528] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-2xl transition-transform duration-200 print:hidden ${
        isOpen ? "translate-x-0" : "-translate-x-full"
      }`}
      aria-label="Main navigation"
    >
      <div className="flex h-full flex-col">
        <div className="flex h-20 shrink-0 items-center gap-3 px-5">
          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#D2E2EC]">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="#1C1C1E" aria-hidden="true" className="h-6 w-auto max-w-[80%]">
              <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z" />
            </svg>
          </div>
          <div className="min-w-0">
            <span className="block truncate font-display text-base font-extrabold tracking-tight text-white">
              PharmGo
            </span>
            <span className="block truncate text-[11px] font-medium text-[#D2E2EC]">
              {portalSubtitle}
            </span>
          </div>
          <button
            type="button"
            className="ml-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/5 text-muted transition-colors hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Close navigation"
            onClick={onClose}
          >
            <XIcon size={16} />
          </button>
        </div>

        <div className="relative flex min-h-0 flex-1 overflow-hidden py-2">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1 bottom-1 left-0 w-[60px] rounded-r-[34px] bg-[#505056] shadow-[inset_-1px_0_0_rgba(255,255,255,0.12),4px_0_16px_rgba(0,0,0,0.3)]"
          />
          <nav className="relative z-10 flex-1 space-y-4 overflow-y-auto py-3 pr-3" aria-label="Main">
            {visibleSections.map((section) => (
              <div key={section.title} className="space-y-1">
                <p className="pl-[74px] pr-2 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#71717a]">
                  {section.title}
                </p>
                {section.items.map((item) => {
                  const active =
                    item.action === "notifications" ? false : isActive(item, pathname);
                  const Icon = item.icon;
                  const content = (
                    <>
                      <span className="relative flex w-[60px] shrink-0 items-center justify-center">
                        <span
                          className={cn(
                            "flex h-9 w-9 items-center justify-center rounded-xl transition-all",
                            active
                              ? "bg-[#252528] text-[#D2E2EC] shadow-[0_4px_12px_rgba(0,0,0,0.4)]"
                              : "text-white/90 group-hover:bg-white/10 group-hover:text-white",
                          )}
                        >
                          <span className="h-4 w-4 [&>svg]:h-4 [&>svg]:w-4">
                            <Icon size={16} />
                          </span>
                        </span>
                        {active ? (
                          <span className="absolute -right-1 h-2.5 w-2.5 rounded-full bg-[#D2E2EC] ring-2 ring-[#252528]" />
                        ) : null}
                      </span>
                      <span
                        className={cn(
                          "ml-3.5 flex-1 truncate transition-colors",
                          active
                            ? "font-semibold text-[#D2E2EC]"
                            : "text-[#a1a1aa] group-hover:text-white",
                        )}
                      >
                        {item.label}
                      </span>
                      {item.action === "notifications" && unreadCount > 0 ? (
                        <span className="mr-1 rounded-full bg-danger px-2 py-0.5 text-[10px] font-bold text-white tabular-nums">
                          {unreadCount > 9 ? "9+" : unreadCount}
                        </span>
                      ) : null}
                      {item.badge === "cart" && cartCount > 0 ? (
                        <span
                          className={cn(
                            "mr-1 rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums",
                            active ? "bg-[#D2E2EC] text-canvas" : "bg-[#38383f] text-white",
                          )}
                        >
                          {cartCount}
                        </span>
                      ) : null}
                    </>
                  );
                  const itemClassName =
                    "group relative flex w-full items-center py-1.5 text-left text-[13px] font-medium transition-colors";

                  return item.action === "notifications" ? (
                    <button
                      key={item.href}
                      type="button"
                      aria-haspopup="dialog"
                      onClick={() => {
                        openNotificationsSheet();
                        onNavigate?.();
                      }}
                      className={itemClassName}
                    >
                      {content}
                    </button>
                  ) : (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={itemClassName}
                    >
                      {content}
                    </Link>
                  );
                })}
              </div>
            ))}

            <div className="pt-1">
              <DownloadAppButton rail />
            </div>

            {role === "manager" || role === "dispenser" ? (
              <div className="pt-1">
                <a
                  href={`https://wa.me/${SUPPORT_WHATSAPP_NUMBER}?text=${encodeURIComponent(
                    "Hello PharmGo support, I need help with my pharmacy account.",
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="group relative flex items-center py-1.5 text-[13px] font-medium text-[#a1a1aa] transition-colors hover:text-[#D2E2EC]"
                >
                  <span className="flex w-[60px] shrink-0 items-center justify-center">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl text-white/90 transition-all group-hover:bg-white/10 group-hover:text-[#D2E2EC]">
                      <span className="h-4 w-4 [&>svg]:h-4 [&>svg]:w-4">
                        <ChatIcon size={16} />
                      </span>
                    </span>
                  </span>
                  <span className="ml-3.5 flex-1 truncate">24/7 Support</span>
                  <span className="mr-1 rounded-full bg-[#25d366]/15 px-2 py-0.5 text-[10px] font-bold text-[#25d366]">
                    WhatsApp
                  </span>
                </a>
              </div>
            ) : null}
          </nav>
        </div>

        {user ? (
          <div className="shrink-0 border-t border-white/[0.06] px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-[#38383f] text-xs font-bold text-white">
                {user.profile_image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={user.profile_image_url}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  userInitials
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold text-white">
                  {userName}
                </p>
                <p className="truncate text-[11px] text-[#D2E2EC]">
                  {roleLabel(role)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              className="mt-3 inline-flex w-full items-center justify-center rounded-xl bg-[#e53935] px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#c62828]"
            >
              Log out
            </button>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
