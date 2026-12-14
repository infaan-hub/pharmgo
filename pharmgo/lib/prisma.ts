// Backwards-compatible re-export. Canonical client (with the RLS proxy)
// lives in lib/db.ts.
export { prisma, basePrisma, runUnrestricted } from "@/lib/db";
