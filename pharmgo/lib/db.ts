// Prisma client + request-scoped RLS context.
//
// Public routes and auth bootstrap use the owner connection directly (the
// owner has BYPASSRLS). Authenticated API routes may be wrapped by
// `withRls()` (lib/rls.ts), which opens a transaction, switches to the
// restricted RLS role, and stores the transaction in AsyncLocalStorage.
// This proxy routes every `prisma.*` call made during that request through
// the transaction, so all helpers/services inherit the RLS context
// without changing their call sites.

import { AsyncLocalStorage } from "node:async_hooks";
import { PrismaClient, type Prisma } from "@prisma/client";

// Tune the Prisma connection pool via connection-string query params
// (Prisma reads connection_limit / pool_timeout / connect_timeout_ms
// from DATABASE_URL). Values already present in the URL win; the
// DATABASE_CONNECTION_LIMIT / DATABASE_POOL_TIMEOUT_MS /
// DATABASE_CONNECT_TIMEOUT_MS env vars override the defaults.
// Applied before the first PrismaClient is constructed.

const DEFAULT_CONNECTION_LIMIT = "4";
const DEFAULT_POOL_TIMEOUT_MS = "10000";
const DEFAULT_CONNECT_TIMEOUT_MS = "5000";

function applyConnectionPoolParams(): void {
  const raw = process.env.DATABASE_URL;
  if (!raw) return;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return;
  }
  if (!url.searchParams.has("connection_limit")) {
    url.searchParams.set(
      "connection_limit",
      process.env.DATABASE_CONNECTION_LIMIT?.trim() || DEFAULT_CONNECTION_LIMIT,
    );
  }
  if (!url.searchParams.has("pool_timeout")) {
    url.searchParams.set(
      "pool_timeout",
      process.env.DATABASE_POOL_TIMEOUT_MS?.trim() || DEFAULT_POOL_TIMEOUT_MS,
    );
  }
  if (!url.searchParams.has("connect_timeout_ms")) {
    url.searchParams.set(
      "connect_timeout_ms",
      process.env.DATABASE_CONNECT_TIMEOUT_MS?.trim() ||
        DEFAULT_CONNECT_TIMEOUT_MS,
    );
  }
  process.env.DATABASE_URL = url.toString();
}

applyConnectionPoolParams();

export type RlsRole = "admin" | "viewer" | "pharmacy" | "none";

export type RlsClient = PrismaClient | Prisma.TransactionClient;

export interface RlsStore {
  client: RlsClient;
  /** True for an explicit owner/root operation (e.g. admin notification fan-out). */
  unrestricted: boolean;
  role: RlsRole;
  userId: bigint | null;
  pharmacyId: bigint | null;
}

// Reuse one client (and one AsyncLocalStorage) across hot reloads in dev.
const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  rlsStorage?: AsyncLocalStorage<RlsStore>;
};

export const basePrisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    omit: {
      user: { profileImageData: true },
      pharmacy: { imageData: true },
      medicine: { imageData: true },
      prescription: { imageData: true, image: true },
    },
  });

export const rlsStorage =
  globalForPrisma.rlsStorage ?? new AsyncLocalStorage<RlsStore>();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = basePrisma;
  globalForPrisma.rlsStorage = rlsStorage;
}

export const prisma = new Proxy(basePrisma, {
  get(target, prop) {
    const store = rlsStorage.getStore();

    // Nested `$transaction` calls inside an RLS request must reuse the
    // already-open transaction; Prisma does not support nesting.
    if (prop === "$transaction") {
      return async (arg: unknown, options?: unknown) => {
        if (!store || store.unrestricted) {
          return (target.$transaction as (...args: unknown[]) => unknown)(
            arg,
            options,
          );
        }
        if (typeof arg === "function") {
          return (arg as (tx: Prisma.TransactionClient) => unknown)(
            store.client as Prisma.TransactionClient,
          );
        }
        if (Array.isArray(arg)) {
          // Array-form promises were created through this proxy, so they
          // are already bound to the request transaction.
          return Promise.all(arg);
        }
        return (target.$transaction as (...args: unknown[]) => unknown)(
          arg,
          options,
        );
      };
    }

    const client = store?.client ?? target;
    const value = Reflect.get(client as object, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
}) as PrismaClient;

/**
 * Run a helper (typically cross-pharmacy admin notification fan-out) on
 * the owner connection, temporarily bypassing the request's RLS
 * transaction. The previous AsyncLocalStorage context is restored
 * automatically.
 */
export function runUnrestricted<T>(fn: () => T): T {
  if (!rlsStorage.getStore()) return fn();
  return rlsStorage.run(
    {
      client: basePrisma,
      unrestricted: true,
      role: "admin",
      userId: null,
      pharmacyId: null,
    },
    fn,
  );
}
