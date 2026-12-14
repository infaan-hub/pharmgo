// pg_dump-based backup of DATABASE_URL into ./backups/pharmgo-<timestamp>.sql
// Requires pg_dump on PATH (PostgreSQL bin) or PGBIN env pointing at it.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const dir = path.resolve(process.cwd(), "backups");
fs.mkdirSync(dir, { recursive: true });
const out = path.join(dir, `pharmgo-${stamp}.sql`);

const pgDump = process.env.PGBIN
  ? path.join(process.env.PGBIN, "pg_dump.exe")
  : "pg_dump";

const result = spawnSync(pgDump, ["--no-owner", "--file", out, url], {
  stdio: "inherit",
  shell: process.platform === "win32" && !process.env.PGBIN,
});

if (result.status !== 0) {
  console.error("pg_dump failed — check PostgreSQL tools on PATH or set PGBIN.");
  process.exit(1);
}
console.log(`Backup written: ${out}`);
