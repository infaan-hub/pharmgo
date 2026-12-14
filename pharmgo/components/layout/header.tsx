"use client";

import * as React from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { NotificationsBell } from "@/components/notifications/notifications-menu";
import { MenuIcon } from "@/components/ui/icons";
import { portalHref, roleLabel } from "@/lib/auth/roles";
import { readPosCartCount } from "@/hooks/usePosCart";
import { readMarketPosScanCount } from "@/hooks/useMarketPosCart";
import { CartIcon } from "@/components/ui/icons";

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

  return (
    <header className="sticky top-0 z-40 flex items-center gap-3 border-b border-white/[0.07] bg-canvas/90 px-4 py-3 backdrop-blur print:hidden sm:px-6">
      <button
        type="button"
        aria-label={sidebarOpen ? "Close sidebar" : "Open sidebar"}
        aria-expanded={sidebarOpen}
        onClick={onToggleSidebar}
        className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-muted transition hover:bg-white/[0.08] hover:text-foreground lg:hidden"
      >
        <MenuIcon size={19} />
      </button>
      <p className="min-w-0 flex-1 truncate font-display text-lg font-semibold text-foreground lg:hidden">
        {title}
      </p>
      <div className="ml-auto flex items-center gap-2">
        {role && role !== "viewer" ? (
          <Link
            href={portalHref(role, "/pos")}
            aria-label="Open POS"
            className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-muted transition hover:bg-white/[0.08] hover:text-foreground"
          >
            <CartIcon size={19} />
            {cartCount > 0 ? (
              <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-white">
                {cartCount}
              </span>
            ) : null}
          </Link>
        ) : null}

        <NotificationsBell />

        {user ? (
          <div className="flex items-center gap-3">
            <Link
              href={portalHref(role, "/profile")}
              className="hidden items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] py-1.5 pl-1.5 pr-3 transition hover:bg-white/[0.08] sm:flex"
            >
              {user.profile_image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.profile_image_url}
                  alt=""
                  className="h-7 w-7 rounded-lg object-cover"
                />
              ) : (
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-xs font-bold text-white">
                  {(user.full_name || user.username || "?").charAt(0).toUpperCase()}
                </span>
              )}
              <span className="max-w-[9rem] truncate text-left">
                <span className="block truncate text-xs font-semibold leading-tight text-foreground">
                  {user.full_name || user.username}
                </span>
                <span className="block text-[10px] leading-tight text-faint">
                  {roleLabel(role)}
                </span>
              </span>
            </Link>
            <button
              type="button"
              onClick={() => void logout()}
              className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-muted transition hover:bg-danger/15 hover:text-danger"
            >
              Log out
            </button>
          </div>
        ) : null}
      </div>
    </header>
  );
}
