"use client";

import * as React from "react";
import { apiDelete, apiGet, apiPost } from "@/lib/api";
import { useAuth } from "@/components/auth/auth-provider";
import { isPublicPath } from "@/lib/auth/roles";
import { usePathname } from "next/navigation";
import type { AppNotification } from "@/types/api";

interface NotificationsResponse {
  results: AppNotification[];
  unread_count: number;
}

interface NotificationsContextValue {
  notifications: AppNotification[];
  unreadCount: number;
  loading: boolean;
  refresh: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  deleteOne: (id: string) => Promise<void>;
  clearAll: () => Promise<void>;
  subscribePush: () => Promise<boolean>;
  pushEnabled: boolean;
}

const NotificationsContext =
  React.createContext<NotificationsContextValue | null>(null);

export function useNotifications(): NotificationsContextValue {
  const ctx = React.useContext(NotificationsContext);
  if (!ctx) {
    throw new Error("useNotifications must be used within NotificationsProvider");
  }
  return ctx;
}

const POLL_MS = 30_000;

export function NotificationsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  const pathname = usePathname();
  const [notifications, setNotifications] = React.useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = React.useState(0);
  const [loading, setLoading] = React.useState(false);
  const [pushEnabled, setPushEnabled] = React.useState(false);
  const onPortalPage = Boolean(user) && !isPublicPath(pathname);
  const refreshInFlightRef = React.useRef<Promise<void> | null>(null);

  const refresh = React.useCallback(async () => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    // Coalesce overlapping refresh triggers (focus + visibility + poll).
    if (refreshInFlightRef.current) return refreshInFlightRef.current;
    const run = (async () => {
      setLoading(true);
      try {
        const data = await apiGet<NotificationsResponse>("/api/notifications/", {
          bypassCache: true,
        });
        setNotifications(data.results ?? []);
        setUnreadCount(data.unread_count ?? 0);
      } catch {
        // keep last known state on transient failures
      } finally {
        setLoading(false);
        refreshInFlightRef.current = null;
      }
    })();
    refreshInFlightRef.current = run;
    return run;
  }, [user]);

  React.useEffect(() => {
    void refresh();
  }, [refresh, user?.id]);

  React.useEffect(() => {
    if (!onPortalPage) return;
    const poll = () => {
      // Hidden tabs and offline clients do not need background bell polls;
      // becoming visible/online triggers an immediate catch-up refresh.
      if (document.visibilityState !== "visible") return;
      if (navigator.onLine === false) return;
      void refresh();
    };
    const interval = window.setInterval(poll, POLL_MS);
    const onFocus = () => poll();
    const onVisible = () => poll();
    const onOnline = () => poll();
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [onPortalPage, refresh]);

  React.useEffect(() => {
    if (!user) return;
    apiGet<{ enabled: boolean }>(`/api/push/status`, { bypassCache: true })
      .then((s) => setPushEnabled(Boolean(s.enabled)))
      .catch(() => setPushEnabled(false));
  }, [user]);

  const markRead = React.useCallback(async (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)),
    );
    setUnreadCount((c) => Math.max(0, c - 1));
    await apiPost("/api/notifications/read", { id }).catch(() => undefined);
  }, []);

  const markAllRead = React.useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
    await apiPost("/api/notifications/read", { all: true }).catch(() => undefined);
  }, []);

  const deleteOne = React.useCallback(async (id: string) => {
    setNotifications((prev) => {
      const target = prev.find((n) => n.id === id);
      if (target && !target.is_read) {
        setUnreadCount((c) => Math.max(0, c - 1));
      }
      return prev.filter((n) => n.id !== id);
    });
    await apiDelete(`/api/notifications/?id=${encodeURIComponent(id)}`).catch(
      () => undefined,
    );
  }, []);

  const clearAll = React.useCallback(async () => {
    setNotifications([]);
    setUnreadCount(0);
    await apiDelete(`/api/notifications/?all=1`).catch(() => undefined);
  }, []);

  const subscribePush = React.useCallback(async (): Promise<boolean> => {
    try {
      const status = await apiGet<{ enabled: boolean; public_key: string | null }>(
        `/api/push/status`,
        { bypassCache: true },
      );
      if (!status.enabled || !status.public_key) return false;
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        return false;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return false;
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(status.public_key),
      });
      const json = subscription.toJSON();
      await apiPost("/api/push/subscribe", {
        endpoint: json.endpoint,
        keys: json.keys,
        userAgent: navigator.userAgent,
      });
      return true;
    } catch {
      return false;
    }
  }, []);

  const value = React.useMemo<NotificationsContextValue>(
    () => ({
      notifications,
      unreadCount,
      loading,
      refresh,
      markRead,
      markAllRead,
      deleteOne,
      clearAll,
      subscribePush,
      pushEnabled,
    }),
    [
      notifications,
      unreadCount,
      loading,
      refresh,
      markRead,
      markAllRead,
      deleteOne,
      clearAll,
      subscribePush,
      pushEnabled,
    ],
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}
    </NotificationsContext.Provider>
  );
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(new ArrayBuffer(rawData.length));
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
