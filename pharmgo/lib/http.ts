import { NextResponse } from "next/server";
import { ZodError } from "zod";

/** Marketplace-style JSON responses: raw payloads, `{detail}` on errors. */

export function json<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json(data, init);
}

export function badRequest(message: string): NextResponse {
  return NextResponse.json({ detail: message }, { status: 400 });
}

export function unauthorized(
  message = "Authentication credentials were not provided.",
): NextResponse {
  return NextResponse.json({ detail: message }, { status: 401 });
}

export function forbidden(
  message = "You do not have permission to perform this action.",
): NextResponse {
  return NextResponse.json({ detail: message }, { status: 403 });
}

export function notFound(message = "Not found."): NextResponse {
  return NextResponse.json({ detail: message }, { status: 404 });
}

export function conflict(message: string): NextResponse {
  return NextResponse.json({ detail: message }, { status: 409 });
}

export function validationError(err: ZodError): NextResponse {
  const errors: Record<string, string[]> = {};
  for (const issue of err.issues) {
    const key = issue.path.join(".") || "detail";
    (errors[key] ??= []).push(issue.message);
  }
  return NextResponse.json(
    { detail: "Validation failed.", errors },
    { status: 400 },
  );
}

export function serverError(message = "Something went wrong."): NextResponse {
  return NextResponse.json({ detail: message }, { status: 500 });
}

/** Convert any thrown value into a standard error response. */
export function errorResponse(err: unknown): NextResponse {
  if (err instanceof ZodError) return validationError(err);
  console.error("[api] unhandled error:", err);
  return serverError(err instanceof Error ? err.message : undefined);
}
