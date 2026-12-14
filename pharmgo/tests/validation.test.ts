import { describe, expect, it } from "vitest";
import {
  changePasswordSchema,
  makePasswordSchema,
  usernameSchema,
} from "@/lib/validation";

describe("usernameSchema", () => {
  it("lowercases and accepts valid usernames", () => {
    expect(usernameSchema.parse("Fatma_Manager")).toBe("fatma_manager");
    expect(usernameSchema.parse("dispenser_1")).toBe("dispenser_1");
  });

  it("rejects short, uppercase-only-symbol, and spaced names", () => {
    expect(() => usernameSchema.parse("ab")).toThrow();
    expect(() => usernameSchema.parse("bad name")).toThrow();
    expect(() => usernameSchema.parse("bad-name!")).toThrow();
  });
});

describe("makePasswordSchema", () => {
  it("accepts a strong password", () => {
    expect(makePasswordSchema().safeParse("Tricky!Falcon42").success).toBe(true);
  });

  it("rejects too-short and all-numeric passwords", () => {
    expect(makePasswordSchema().safeParse("Ab1!xyz").success).toBe(false);
    expect(makePasswordSchema().safeParse("12345678901").success).toBe(false);
  });

  it("rejects common passwords", () => {
    expect(makePasswordSchema().safeParse("password123").success).toBe(false);
  });

  it("rejects passwords similar to personal data", () => {
    const schema = makePasswordSchema({ username: "fatma", firstName: "Fatma" });
    expect(schema.safeParse("Fatma2026!").success).toBe(false);
  });
});

describe("changePasswordSchema", () => {
  it("accepts matching strong passwords", () => {
    const result = changePasswordSchema.safeParse({
      current_password: "Old!Passw0rd",
      new_password: "New!Falcon42",
      new_password_confirm: "New!Falcon42",
    });
    expect(result.success).toBe(true);
  });

  it("rejects mismatched confirmation", () => {
    const result = changePasswordSchema.safeParse({
      current_password: "Old!Passw0rd",
      new_password: "New!Falcon42",
      new_password_confirm: "Different!42",
    });
    expect(result.success).toBe(false);
  });
});
