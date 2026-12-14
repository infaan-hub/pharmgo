import crypto from "crypto";

/**
 * PBKDF2-SHA256 password hashing.
 * Hash format: `pbkdf2_sha256$<iterations>$<salt>$<base64-dk>`
 */

const ALGORITHM = "pbkdf2_sha256";
const SALT_ALPHABET =
  "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const DEFAULT_ITERATIONS = 1_000_000;
const DK_LEN = 32; // sha256 digest size

function pbkdf2Base64(password: string, salt: string, iterations: number): string {
  return crypto
    .pbkdf2Sync(password, salt, iterations, DK_LEN, "sha256")
    .toString("base64");
}

function generateSalt(length = 12): string {
  let salt = "";
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) {
    salt += SALT_ALPHABET[(bytes[i] as number) % SALT_ALPHABET.length];
  }
  return salt;
}

/** Hash a password into `pbkdf2_sha256$...` format. */
export function hashPassword(password: string): string {
  const salt = generateSalt();
  const dk = pbkdf2Base64(password, salt, DEFAULT_ITERATIONS);
  return `${ALGORITHM}$${DEFAULT_ITERATIONS}$${salt}$${dk}`;
}

/** Verify a password against a stored hash. */
export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 4) return false;
  const [algorithm, iterationsRaw, salt, expected] = parts as [
    string,
    string,
    string,
    string,
  ];
  if (algorithm !== ALGORITHM) return false;
  const iterations = Number(iterationsRaw);
  if (!Number.isInteger(iterations) || iterations <= 0) return false;
  try {
    const actual = pbkdf2Base64(password, salt, iterations);
    return crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
  } catch {
    return false;
  }
}

/** True when the stored value looks like a usable password hash
 *  (excludes unusable-password markers such as "!..."). */
export function isUsablePassword(stored: string | null | undefined): boolean {
  return Boolean(stored) && !stored!.startsWith("!");
}
