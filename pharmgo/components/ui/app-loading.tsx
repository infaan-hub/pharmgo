import { BrandLogo } from "@/components/ui/brand-logo";

export function AppLoading({ label = "Loading.." }: { label?: string }) {
  return (
    <div
      className="flex min-h-dvh items-center justify-center bg-canvas px-4"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center gap-4 text-center">
        <BrandLogo size={44} className="animate-pulse" />
        <p className="text-xs font-medium text-muted">{label}</p>
      </div>
    </div>
  );
}
