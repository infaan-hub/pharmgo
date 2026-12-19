import { afterEach, describe, expect, it, vi } from "vitest";

async function importDbModule() {
  vi.resetModules();
  return await import("@/lib/db");
}

describe("Prisma connection pool tuning", () => {
  afterEach(() => {
    delete process.env.DATABASE_URL;
    delete process.env.DATABASE_CONNECTION_LIMIT;
    delete process.env.DATABASE_POOL_TIMEOUT_MS;
    delete process.env.DATABASE_CONNECT_TIMEOUT_MS;
  });

  it("appends default pool params to DATABASE_URL", async () => {
    process.env.DATABASE_URL =
      "postgresql://user:pass@localhost:5432/pharmgo?sslmode=require";
    await importDbModule();
    const url = process.env.DATABASE_URL ?? "";
    expect(url).toContain("connection_limit=4");
    expect(url).toContain("pool_timeout=10000");
    expect(url).toContain("connect_timeout_ms=5000");
  });

  it("keeps pool params already present in the URL", async () => {
    process.env.DATABASE_URL =
      "postgresql://user:pass@localhost:5432/pharmgo?connection_limit=2";
    await importDbModule();
    const url = process.env.DATABASE_URL ?? "";
    expect(url).toContain("connection_limit=2");
    expect(url).not.toContain("connection_limit=4");
  });

  it("honors pool tuning env overrides", async () => {
    process.env.DATABASE_URL =
      "postgresql://user:pass@localhost:5432/pharmgo";
    process.env.DATABASE_CONNECTION_LIMIT = "9";
    process.env.DATABASE_POOL_TIMEOUT_MS = "2500";
    process.env.DATABASE_CONNECT_TIMEOUT_MS = "1000";
    await importDbModule();
    const url = process.env.DATABASE_URL ?? "";
    expect(url).toContain("connection_limit=9");
    expect(url).toContain("pool_timeout=2500");
    expect(url).toContain("connect_timeout_ms=1000");
  });
});
