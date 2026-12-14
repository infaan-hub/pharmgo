// Applies idempotent additive schema guarantees (barcode sequence +
// RLS role/policies) via `prisma db execute`. Runs as part of `npm run
// build`. Tolerant: when no database is reachable (CI typecheck builds,
// fresh checkouts) it warns and exits 0 so the build never hard-fails;
// run `npm run prisma:deploy:safe` once DATABASE_URL is configured.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const sqlFile = path.join(here, "ensure_additive_schema.sql");

// Load .env (when present) so `npm run build` sees DATABASE_URL without
// requiring it to be exported in the shell first.
try {
  process.loadEnvFile(path.join(here, "..", ".env"));
} catch {
  // no .env — rely on ambient environment
}

if (!process.env.DATABASE_URL) {
  console.warn("[ensure-schema] DATABASE_URL unset — skipping (build continues).");
  process.exit(0);
}
if (!existsSync(sqlFile)) {
  console.warn("[ensure-schema] SQL file missing — skipping.");
  process.exit(0);
}

const result = spawnSync(
  "npx",
  ["prisma", "db", "execute", "--file", sqlFile, "--schema", path.join(here, "..", "prisma", "schema.prisma")],
  { stdio: "inherit", shell: process.platform === "win32" },
);

if (result.status !== 0) {
  console.warn(
    "[ensure-schema] Database unreachable or schema not ready — skipping " +
      "(run `npm run prisma:deploy` then `npm run prisma:deploy:safe`).",
  );
  process.exit(0);
}
console.log("[ensure-schema] Additive schema applied.");
