// Backwards-compatible re-export; canonical implementation lives in
// lib/auth/password.ts.
export {
  hashPassword,
  verifyPassword,
  isUsablePassword,
} from "@/lib/auth/password";
