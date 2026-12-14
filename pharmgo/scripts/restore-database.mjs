// Restore a pg_dump SQL backup into DATABASE_URL via psql.
// Usage: node scripts/restore-database.mjs backups/pharmgo-<timestamp>.sql
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const url = process.env.DATABASE_URL;
const file = process.argv[2];
if (!url) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}
if (!file || !fs.existsSync(path.resolve(file))) {
  console.error("Usage: node scripts/restore-database.mjs <backup.sql>");
  process.exit(1);
}

const psql = process.env.PGBIN
  ? path.join(process.env.PGBIN, "psql.exe")
  : "psql";

console.warn("Restoring will overwrite the current database schema/data. Continuing…");
const result = spawnSync(
  psql,
  [url, "-v", "ON_ERROR_STOP=1", "-f", path.resolve(file)],
  { stdio: "inherit", shell: process.platform === "win32" && !process.env.PGBIN },
);

if (result.status !== 0) {
  console.error("Restore failed.");
  process.exit(1);
}
console.log("Restore complete. Run `npm run prisma:deploy:safe` afterwards.");
