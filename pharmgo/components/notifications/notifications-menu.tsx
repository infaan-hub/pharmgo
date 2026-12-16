"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useNotifications } from "@/components/notifications/notifications-provider";
import { BellIcon, TrashIcon, CheckIcon, XIcon } from "@/components/ui/icons";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

const OPEN_NOTIFICATIONS_EVENT = "pharmgo:open-notifications-sheet";

export function openNotificationsSheet() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(OPEN_NOTIFICATIONS_EVENT));
  }
}

function NotificationsPanel({
  onClose,
  sheet,
}: {
  onClose: () => void;
  sheet: boolean;
}) {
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

  const severityClass = (severity: string) =>
    severity === "critical"
      ? "bg-danger"
      : severity === "warning"
        ? "bg-warning"
        : severity === "success"
          ? "bg-success"
          : "bg-primary";

  return (
    <>
      {sheet ? (
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-white/20 sm:hidden" />
      ) : null}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-3">
        <p className="min-w-0 text-sm font-semibold text-foreground">
          Notifications{" "}
          {unreadCount > 0 ? (
            <span className="text-muted">({unreadCount} unread)</span>
          ) : null}
        </p>
        <div className="flex shrink-0 items-center gap-1">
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
          {sheet ? (
            <button
              type="button"
              aria-label="Close notifications"
              onClick={onClose}
              className="rounded-lg p-1.5 text-faint hover:bg-white/[0.06] hover:text-foreground"
            >
              <XIcon size={16} />
            </button>
          ) : null}
        </div>
      </div>

      <div className={sheet ? "min-h-0 flex-1 overflow-y-auto" : "max-h-[24rem] overflow-y-auto"}>
        {notifications.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted">
            No notifications yet. Stock alerts, prescription decisions will appear here.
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
                    onClose();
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
                    className="rounded-lg p-1.5 text-faint opacity-100 transition hover:bg-white/[0.07] hover:text-primary sm:opacity-0 sm:group-hover:opacity-100"
                  >
                    <CheckIcon size={14} />
                  </button>
                ) : null}
                <button
                  type="button"
                  aria-label="Delete notification"
                  onClick={() => void deleteOne(n.id)}
                  className="rounded-lg p-1.5 text-faint opacity-100 transition hover:bg-white/[0.07] hover:text-danger sm:opacity-0 sm:group-hover:opacity-100"
                >
                  <TrashIcon size={14} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-white/[0.07] px-4 py-2.5">
        <Link
          href="/profile"
          className="text-xs font-medium text-muted hover:text-primary"
          onClick={onClose}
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
    </>
  );
}

export function NotificationsBell() {
  const { unreadCount } = useNotifications();
  const [open, setOpen] = React.useState(false);
  const [mobile, setMobile] = React.useState(false);
  const [sheetRequested, setSheetRequested] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const sheet = mobile || sheetRequested;

  const close = React.useCallback(() => {
    setOpen(false);
    setSheetRequested(false);
  }, []);

  React.useEffect(() => {
    const query = window.matchMedia("(max-width: 639px)");
    const update = () => setMobile(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  React.useEffect(() => {
    const openSheet = () => {
      setSheetRequested(true);
      setOpen(true);
    };
    window.addEventListener(OPEN_NOTIFICATIONS_EVENT, openSheet);
    return () => window.removeEventListener(OPEN_NOTIFICATIONS_EVENT, openSheet);
  }, []);

  React.useEffect(() => {
    if (!open || sheet) return;
    const onClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) close();
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open, sheet, close]);

  React.useEffect(() => {
    if (!open || !sheet) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, sheet, close]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="Notifications"
        aria-expanded={open}
        onClick={() => {
          setSheetRequested(false);
          setOpen((value) => !value);
        }}
        className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-muted transition hover:bg-white/[0.08] hover:text-foreground"
      >
        <BellIcon size={19} />
        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        ) : null}
      </button>

      {open && !sheet ? (
        <div className="absolute right-0 top-12 z-50 w-[22rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-white/10 bg-card shadow-2xl">
          <NotificationsPanel onClose={close} sheet={false} />
        </div>
      ) : null}

      {open && sheet && typeof document !== "undefined"
        ? createPortal(
            <div className="fixed inset-0 z-[80]">
              <button
                type="button"
                aria-label="Close notifications"
                onClick={close}
                className="absolute inset-0 bg-black/60"
              />
              <section
                role="dialog"
                aria-modal="true"
                aria-label="Notifications"
                className="absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-card pb-[env(safe-area-inset-bottom)] shadow-2xl sm:inset-x-auto sm:bottom-6 sm:right-6 sm:top-auto sm:max-h-[calc(100dvh-3rem)] sm:w-[26rem] sm:rounded-2xl sm:pb-0"
              >
                <NotificationsPanel onClose={close} sheet />
              </section>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
