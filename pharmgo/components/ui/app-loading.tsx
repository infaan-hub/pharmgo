export function AppLoading({ label = "Loading PharmGo…" }: { label?: string }) {
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center gap-4 px-6 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-primary shadow-[0_10px_30px_rgba(76,175,80,0.4)]">
        <svg width="34" height="34" viewBox="0 0 24 24" fill="white" aria-hidden="true">
          <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z" />
        </svg>
      </div>
      <p className="text-sm font-medium text-muted">{label}</p>
      <div className="h-1.5 w-44 overflow-hidden rounded-full bg-white/10">
        <div className="h-full w-1/3 animate-pulse rounded-full bg-primary" />
      </div>
    </div>
  );
}
