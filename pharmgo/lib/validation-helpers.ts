/** Small free-text sanitizers shared by API routes. */

/** Trim and length-cap free text; undefined when blank. */
export function text(
  value: unknown,
  maxLength = 1000,
): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().slice(0, maxLength);
  return trimmed || undefined;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isEmailValid(value: string): boolean {
  return EMAIL_RE.test(value.trim());
}
