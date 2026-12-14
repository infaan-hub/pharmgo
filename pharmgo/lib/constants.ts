/** Shared business constants. */

export const PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export const USERNAME_REGEX = /^[a-z0-9_]{4,20}$/;
export const USERNAME_REGEX_MSG =
  "Use 4–20 lowercase letters, numbers, or underscores.";

/** Password validation rules (implemented in lib/validation.ts). */
export const MIN_PASSWORD_LENGTH = 8;

export const COMMON_PASSWORDS = new Set([
  "password",
  "password1",
  "password123",
  "12345678",
  "123456789",
  "1234567890",
  "qwertyui",
  "qwerty123",
  "iloveyou",
  "admin123",
  "welcome1",
  "welcome123",
  "letmein1",
  "abc12345",
  "passw0rd",
  "pharmgo1",
  "medicine1",
  "sunshine1",
  "football1",
]);

/** A discount at/above this percentage triggers a manager alert. */
export const LARGE_DISCOUNT_THRESHOLD_PCT = 20;
/** …but only when the amount discounted is at least this many TZS. */
export const LARGE_DISCOUNT_MIN_AMOUNT = 5000;

/** Notifications expire from the bell after this long. */
export const NOTIFICATION_TTL_MS = 72 * 60 * 60 * 1000;
