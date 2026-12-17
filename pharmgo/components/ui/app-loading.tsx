import Image from "next/image";

export function AppLoading({ label = "Loading.." }: { label?: string }) {
  return (
    <div
      className="flex min-h-dvh items-center justify-center bg-canvas px-4"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center gap-4 text-center">
        <Image
          src="/icon-192.png"
          alt=""
          aria-hidden="true"
          width={44}
          height={44}
          className="animate-pulse rounded-2xl"
        />
        <p className="text-xs font-medium text-muted">{label}</p>
      </div>
    </div>
  );
}
