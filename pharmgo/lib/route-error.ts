import { ZodError } from "zod";
import { json, serverError, validationError } from "@/lib/http";
import { BarcodeError } from "@/services/barcode.service";
import { BarcodeSaleError } from "@/services/barcode-sale.service";

/** Map a thrown service error to a marketplace-style error response. */
export function routeError(err: unknown) {
  if (err instanceof ZodError) return validationError(err);
  if (err instanceof BarcodeSaleError) {
    const status =
      err.code === "sold"
        ? 409
        : err.code === "not_found" || err.code === "inactive"
          ? 404
          : 400;
    return json({ detail: err.message }, { status });
  }
  if (err instanceof BarcodeError) {
    const status =
      err.code === "not_found"
        ? 404
        : err.code === "conflict"
          ? 409
          : err.code === "unavailable"
            ? 503
            : 400;
    return json({ detail: err.message }, { status });
  }
  if (
    err &&
    typeof err === "object" &&
    "status" in err &&
    typeof (err as { status: unknown }).status === "number" &&
    err instanceof Error
  ) {
    return json(
      { detail: err.message },
      { status: (err as { status: number }).status },
    );
  }
  console.error("[api] unhandled error:", err);
  return serverError(err instanceof Error ? err.message : undefined);
}
