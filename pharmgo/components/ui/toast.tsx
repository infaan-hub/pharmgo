"use client";

import * as React from "react";
import { CheckIcon, AlertIcon, XIcon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

type ToastKind = "success" | "error" | "info";

interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}

const ToastContext = React.createContext<{
  toast: (message: string, kind?: ToastKind) => void;
} | null>(null);

export function useToast(): (message: string, kind?: ToastKind) => void {
  const ctx = React.useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx.toast;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);
  const nextId = React.useRef(1);

  const dismiss = React.useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = React.useCallback(
    (message: string, kind: ToastKind = "success") => {
      const id = nextId.current++;
      setToasts((prev) => [...prev.slice(-3), { id, message, kind }]);
      window.setTimeout(() => dismiss(id), 4200);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[100] flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2 print:hidden"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cn(
              "animate-toast-in pointer-events-auto flex items-start gap-2.5 rounded-[22px] border px-3.5 py-3 shadow-card",
              t.kind === "error"
                ? "border-danger/30 bg-danger-soft text-danger"
                : t.kind === "info"
                  ? "border-border bg-card text-foreground"
                  : "border-success/25 bg-success-soft text-success",
            )}
          >
            <span className="mt-0.5 shrink-0">
              {t.kind === "error" ? (
                <AlertIcon size={16} />
              ) : (
                <CheckIcon size={16} />
              )}
            </span>
            <p className="min-w-0 flex-1 text-sm font-medium">{t.message}</p>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismiss(t.id)}
              className="shrink-0 cursor-pointer p-0.5 opacity-70 hover:opacity-100"
            >
              <XIcon size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
