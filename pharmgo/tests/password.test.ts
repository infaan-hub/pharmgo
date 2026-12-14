import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/password";

const DJANGO_VECTOR = {
  password: "correct horse battery staple",
  hash: "pbkdf2_sha256$1000000$abc123XYZ789$QRzPBpB8Kr2tCa2jwKsFjW3QqiZ0wK+BiszEBGY3njI=",
};

describe("PBKDF2 password hashing", () => {
  it("round-trips hash → verify", () => {
    const stored = hashPassword("s3cure-Passw0rd!");
    expect(stored.startsWith("pbkdf2_sha256$1000000$")).toBe(true);
    expect(verifyPassword("s3cure-Passw0rd!", stored)).toBe(true);
  });

  it("rejects a wrong password", () => {
    const stored = hashPassword("s3cure-Passw0rd!");
    expect(verifyPassword("wrong-password", stored)).toBe(false);
  });

  it("verifies a precomputed pbkdf2_sha256 hash", () => {
    expect(verifyPassword(DJANGO_VECTOR.password, DJANGO_VECTOR.hash)).toBe(true);
  });

  it("rejects the wrong password against a stored hash", () => {
    expect(verifyPassword("nope", DJANGO_VECTOR.hash)).toBe(false);
  });

  it("uses a 12-char salt and 44-char base64 digest", () => {
    const stored = hashPassword("abcdefgh");
    const [, , salt, dk] = stored.split("$");
    expect(salt).toHaveLength(12);
    expect(dk).toHaveLength(44);
  });

  it("salts differ between hashes of the same password", () => {
    const a = hashPassword("same-password");
    const b = hashPassword("same-password");
    expect(a).not.toBe(b);
    expect(verifyPassword("same-password", a)).toBe(true);
    expect(verifyPassword("same-password", b)).toBe(true);
  });

  it.each([
    ["", "malformed too few segments"],
    ["pbkdf2_sha256$1000000$salt", "three segments"],
    ["pbkdf2_sha256$1000000$salt$abc$extra", "five segments"],
    ["sha1$1000000$salt$abc", "wrong algorithm"],
    ["pbkdf2_sha256$-5$salt$abc", "negative iterations"],
    ["pbkdf2_sha256$abc$salt$abc", "non-integer iterations"],
    ["pbkdf2_sha256$1000000$salt$not-base64!!", "bad digest"],
  ])("returns false for malformed stored hash (%s)", (stored) => {
    expect(verifyPassword("anything", stored)).toBe(false);
  });

  it("returns false for an empty stored hash", () => {
    expect(verifyPassword("anything", "")).toBe(false);
  });
});
