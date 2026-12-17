import Image from "next/image";
import { cn } from "@/lib/utils";

/** Circular Pharm Platform logo badge used across app chrome and receipts. */
export function BrandLogo({
  size = 40,
  className,
  priority = false,
}: {
  size?: number;
  className?: string;
  priority?: boolean;
}) {
  return (
    <Image
      src="/pharm-platform-logo-circle.png"
      alt="Pharm Platform"
      width={size}
      height={size}
      priority={priority}
      className={cn("shrink-0 rounded-full object-cover", className)}
      style={{ width: size, height: size }}
    />
  );
}
