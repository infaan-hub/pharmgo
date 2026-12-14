"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { useNotifications } from "@/components/notifications/notifications-provider";
import { CartIcon, HomeIcon, PillIcon, BellIcon } from "@/components/ui/icons";
import { portalHref } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";

/** Glass bottom navigation shown only in the installed app at phone widths. */
export function useAppNavBarShown(): boolean {
  const [shown, setShown] = React.useState(false);
  React.useEffect(() => {
    const query = window.matchMedia("(max-width: 1023px)");
    const standaloneQuery = window.matchMedia("(display-mode: standalone)");
    const navStandalone =
      (navigator as unknown as { standalone?: boolean }).standalone === true;
    const sync = () =>
      setShown(query.matches && (standaloneQuery.matches || navStandalone));
    sync();
    query.addEventListener("change", sync);
    standaloneQuery.addEventListener("change", sync);
    return () => {
      query.removeEventListener("change", sync);
      standaloneQuery.removeEventListener("change", sync);
    };
  }, []);
  return shown;
}

export function AppNavBar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { user } = useAuth();
  const { unreadCount } = useNotifications();
  const shown = useAppNavBarShown();

  if (!shown || !user) return null;

  const role = user.role;
  const items = [
    { label: "Home", path: "/dashboard", icon: HomeIcon },
    { label: "POS", path: "/pos", icon: CartIcon },
    { label: "Medicines", path: "/medicines", icon: PillIcon },
    { label: "Alerts", path: "/profile", icon: BellIcon, badge: unreadCount },
  ];

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#1c1d22]/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl print:hidden">
      <div className="mx-auto flex max-w-lg items-stretch justify-around px-2 py-1.5">
        {items.map((item) => {
          const href =
            item.label === "Alerts"
              ? portalHref(role, "/profile")
              : portalHref(role, item.path);
          const Icon = item.icon;
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={item.label}
              href={href}
              onClick={onNavigate}
              className={cn(
                "relative flex flex-1 flex-col items-center gap-0.5 rounded-2xl px-3 py-2 text-[11px] font-semibold transition",
                active ? "text-primary" : "text-muted",
              )}
            >
              {item.label === "Alerts" && user.profile_image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.profile_image_url}
                  alt=""
                  className="h-6 w-6 rounded-full object-cover"
                />
              ) : (
                <span className="relative">
                  <Icon size={22} />
                  {item.badge && item.badge > 0 ? (
                    <span className="absolute -right-2.5 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[9px] font-bold text-white">
                      {item.badge > 9 ? "9+" : item.badge}
                    </span>
                  ) : null}
                </span>
              )}
              <span>{item.label === "Alerts" ? "Profile" : item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
