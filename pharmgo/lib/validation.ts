import { z } from "zod";
import {
  USERNAME_REGEX,
  USERNAME_REGEX_MSG,
  MIN_PASSWORD_LENGTH,
  COMMON_PASSWORDS,
} from "@/lib/constants";

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(USERNAME_REGEX, USERNAME_REGEX_MSG);

/** Password validators: length, common, numeric, user similarity. */
export function makePasswordSchema(context?: {
  username?: string;
  email?: string;
  firstName?: string;
  lastName?: string;
}): z.ZodString {
  return z
    .string()
    .min(MIN_PASSWORD_LENGTH, "Password must be at least 8 characters.")
    .refine((v) => !/^\d+$/.test(v), "This password is entirely numeric.")
    .refine(
      (v) => !COMMON_PASSWORDS.has(v.toLowerCase()),
      "This password is too common.",
    )
    .refine(
      (v) => {
        if (!context) return true;
        const lower = v.toLowerCase();
        const attrs = [
          context.username,
          context.email?.split("@")[0],
          context.firstName,
          context.lastName,
        ]
          .filter(Boolean)
          .map((a) => (a as string).toLowerCase())
          .filter((a) => a.length >= 3);
        return !attrs.some((a) => lower.includes(a) || a.includes(lower));
      },
      "The password is too similar to your other personal data.",
    );
}

/** Admin-provisioned staff account creation (no public registration). */
export const adminCreateUserSchema = z.object({
  username: usernameSchema,
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string(),
  first_name: z.string().trim().max(150).optional(),
  last_name: z.string().trim().max(150).optional(),
  full_name: z.string().trim().min(1).max(255).optional(),
  phone: z.string().trim().min(1).max(20),
  role: z.enum(["manager", "dispenser", "viewer"]).optional(),
  pharmacy_id: z.string().trim().optional(),
});

export type AdminCreateUserInput = z.infer<typeof adminCreateUserSchema>;

export const changePasswordSchema = z
  .object({
    current_password: z.string().min(1),
    new_password: z.string(),
    new_password_confirm: z.string(),
  })
  .superRefine((val, ctx) => {
    if (val.new_password !== val.new_password_confirm) {
      ctx.addIssue({
        code: "custom",
        path: ["new_password_confirm"],
        message: "Passwords do not match.",
      });
    }
    const result = makePasswordSchema().safeParse(val.new_password);
    if (!result.success) {
      for (const issue of result.error.issues) {
        ctx.addIssue({
          code: "custom",
          path: ["new_password"],
          message: issue.message,
        });
      }
    }
  });

export const updateProfileSchema = z.object({
  first_name: z.string().trim().max(150).optional(),
  last_name: z.string().trim().max(150).optional(),
  full_name: z.string().trim().max(255).optional(),
  phone: z.string().trim().max(20).optional(),
  address: z.string().trim().max(1000).optional(),
});

/** Query-string helpers. */
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  page_size: z.coerce.number().int().min(1).max(100).optional(),
});

export const booleanQuery = z
  .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
  .transform((v) => v === true || v === "true" || v === "1");
