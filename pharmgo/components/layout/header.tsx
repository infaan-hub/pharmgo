"use client";

import * as React from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { NotificationsBell } from "@/components/notifications/notifications-menu";
import { MenuIcon, SearchIcon, XIcon } from "@/components/ui/icons";
import { portalHref, roleLabel } from "@/lib/auth/roles";
import { readPosCartCount } from "@/hooks/usePosCart";
import { readMarketPosScanCount } from "@/hooks/useMarketPosCart";

export function Header({
  title,
  sidebarOpen,
  onToggleSidebar,
}: {
  title: string;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
}) {
  const { user, logout } = useAuth();
  const [cartCount, setCartCount] = React.useState(0);

  React.useEffect(() => {
    const sync = () => {
      setCartCount(readPosCartCount() + readMarketPosScanCount());
    };
    sync();
    window.addEventListener("sz-cart-change", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("sz-cart-change", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const role = user?.role;
  const initials = (user?.full_name || user?.username || "PG")
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="app-header sticky top-0 z-30 shrink-0 border-b border-white/[0.06] bg-[#1c1c1e]/95 backdrop-blur-md print:hidden">
      <div className="app-header-inner flex h-full min-w-0 items-center justify-between gap-3 px-3 sm:px-5 lg:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <button
            type="button"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#2a2a2e] text-muted transition-colors hover:bg-[#38383f] hover:text-white cursor-pointer"
            aria-label={sidebarOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={sidebarOpen}
            aria-controls="app-sidebar"
            onClick={onToggleSidebar}
          >
            {sidebarOpen ? <XIcon size={17} /> : <MenuIcon size={18} />}
          </button>

          {/* Pill workspace bar */}
          <Link
            href={portalHref(role, "/medicines")}
            className="flex h-10 max-w-md flex-1 items-center justify-between gap-2 rounded-full border border-white/10 bg-[#141416] pl-4 pr-1.5 text-xs text-muted transition-colors hover:border-white/20"
          >
            <span className="truncate">
              <strong className="font-semibold text-white">{title}</strong>
            </span>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#48484f] text-white">
              <SearchIcon size={14} />
            </span>
          </Link>
        </div>

        <div className="flex items-center gap-2">
          <NotificationsBell />

          {role && role !== "viewer" ? (
            <Link
              href={portalHref(role, "/pos")}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#4caf50] px-3.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#43a047]"
            >
              <span>Cart / POS</span>
              {cartCount > 0 ? (
                <span className="rounded-full bg-black/30 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                  {cartCount}
                </span>
              ) : null}
            </Link>
          ) : null}

          {user ? (
            <>
              <Link
                href={portalHref(role, "/profile")}
                className="hidden items-center gap-2.5 rounded-full border border-white/10 bg-[#2a2a2e] py-1 pr-2.5 pl-3 transition-colors hover:bg-[#38383f] sm:flex"
              >
                <div className="text-right leading-tight">
                  <p className="text-xs font-semibold text-white">
                    {user.full_name || user.username}
                  </p>
                  <p className="text-[10px] text-[#4caf50]">{roleLabel(role)}</p>
                </div>
                <div className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-[#4caf50] text-[11px] font-bold text-white">
                  {user.profile_image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={user.profile_image_url}
                      alt={user.full_name || user.username}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    initials
                  )}
                </div>
              </Link>
              <button
                type="button"
                onClick={() => void logout()}
                className="hidden h-9 items-center rounded-full border border-white/10 bg-[#2a2a2e] px-3.5 text-xs font-semibold text-[#e4e4e7] transition-colors hover:border-white/20 hover:bg-[#38383f] sm:inline-flex"
              >
                Log out
              </button>
            </>
          ) : null}
        </div>
      </div>
    </header>
  );
}
