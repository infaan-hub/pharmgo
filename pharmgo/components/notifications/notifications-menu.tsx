"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useNotifications } from "@/components/notifications/notifications-provider";
import { BellIcon, TrashIcon, CheckIcon } from "@/components/ui/icons";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

export function NotificationsBell() {
  const router = useRouter();
  const {
    notifications,
    unreadCount,
    markRead,
    markAllRead,
    deleteOne,
    clearAll,
    subscribePush,
    pushEnabled,
  } = useNotifications();
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  const severityClass = (severity: string) =>
    severity === "critical"
      ? "bg-danger"
      : severity === "warning"
        ? "bg-warning"
        : severity === "success"
          ? "bg-success"
          : "bg-primary";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="Notifications"
        onClick={() => setOpen((v) => !v)}
        className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-muted transition hover:bg-white/[0.08] hover:text-foreground"
      >
        <BellIcon size={19} />
        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 top-12 z-50 w-[22rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-white/10 bg-card shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3">
            <p className="text-sm font-semibold text-foreground">
              Notifications{" "}
              {unreadCount > 0 ? (
                <span className="text-muted">({unreadCount} unread)</span>
              ) : null}
            </p>
            <div className="flex items-center gap-1">
              {unreadCount > 0 ? (
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  className="rounded-lg px-2 py-1 text-xs font-medium text-primary hover:bg-primary/10"
                >
                  Mark all read
                </button>
              ) : null}
              {notifications.length > 0 ? (
                <button
                  type="button"
                  aria-label="Clear all notifications"
                  onClick={() => void clearAll()}
                  className="rounded-lg p-1.5 text-faint hover:bg-white/[0.06] hover:text-danger"
                >
                  <TrashIcon size={15} />
                </button>
              ) : null}
            </div>
          </div>

          <div className="max-h-[24rem] overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted">
                No notifications yet. Stock alerts, payment updates, and
                prescription decisions will appear here.
              </p>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={cn(
                    "group flex gap-3 border-b border-white/[0.05] px-4 py-3 last:border-0",
                    !n.is_read && "bg-primary/[0.06]",
                  )}
                >
                  <span
                    className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", severityClass(n.severity))}
                  />
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      className="block w-full text-left"
                      onClick={() => {
                        void markRead(n.id);
                        setOpen(false);
                        if (n.link_path) router.push(n.link_path);
                      }}
                    >
                      <p className="text-sm font-semibold leading-snug text-foreground">
                        {n.title}
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted">{n.body}</p>
                      <p className="mt-1 text-[11px] text-faint">{timeAgo(n.created_at)}</p>
                    </button>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    {!n.is_read ? (
                      <button
                        type="button"
                        aria-label="Mark as read"
                        onClick={() => void markRead(n.id)}
                        className="rounded-lg p-1.5 text-faint opacity-0 transition hover:bg-white/[0.07] hover:text-primary group-hover:opacity-100"
                      >
                        <CheckIcon size={14} />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      aria-label="Delete notification"
                      onClick={() => void deleteOne(n.id)}
                      className="rounded-lg p-1.5 text-faint opacity-0 transition hover:bg-white/[0.07] hover:text-danger group-hover:opacity-100"
                    >
                      <TrashIcon size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="flex items-center justify-between border-t border-white/[0.07] px-4 py-2.5">
            <Link
              href="/profile"
              className="text-xs font-medium text-muted hover:text-primary"
              onClick={() => setOpen(false)}
            >
              Notification settings are automatic
            </Link>
            {pushEnabled ? (
              <button
                type="button"
                onClick={async () => {
                  await subscribePush();
                }}
                className="text-xs font-medium text-primary hover:underline"
              >
                Enable device alerts
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
