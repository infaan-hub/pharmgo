export function AppLoading({ label = "Loading.." }: { label?: string }) {
  return (
    <div
      className="flex min-h-dvh items-center justify-center bg-canvas px-4"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="flex h-11 w-11 animate-pulse items-center justify-center rounded-2xl bg-[#D2E2EC]">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="#1C1C1E" aria-hidden="true" className="h-6 w-auto max-w-[80%]">
            <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z" />
          </svg>
        </div>
        <p className="text-xs font-medium text-muted">{label}</p>
      </div>
    </div>
  );
}
