"use client";

// Bounded in-memory cache of protected image blobs (repeat medicine list /
// detail views during a session). Only blobs are cached — never object URLs;
// each component creates and revokes its own URL. Cleared whenever the access
// token is cleared (sign-out / session end) so one user's images can never be
// shown to the next user.

const IMAGE_CACHE_TTL_MS = 10 * 60 * 1000;
const IMAGE_CACHE_MAX_ENTRIES = 120;
const IMAGE_CACHE_MAX_BYTES = 48 * 1024 * 1024;

interface CacheEntry {
  blob: Blob;
  expiresAt: number;
}

const entries = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<Blob>>();
let totalBytes = 0;
let generation = 0;

function removeEntry(key: string): void {
  const existing = entries.get(key);
  if (!existing) return;
  totalBytes -= existing.blob.size;
  entries.delete(key);
}

function trim(now: number): void {
  for (const [key, entry] of entries) {
    if (entry.expiresAt <= now) removeEntry(key);
  }
  while (entries.size > IMAGE_CACHE_MAX_ENTRIES || totalBytes > IMAGE_CACHE_MAX_BYTES) {
    const oldest = entries.keys().next().value;
    if (oldest === undefined) break;
    removeEntry(oldest);
  }
}

export function getCachedProtectedImage(src: string): Blob | undefined {
  const entry = entries.get(src);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    removeEntry(src);
    return undefined;
  }
  // Refresh recency for bounded eviction.
  entries.delete(src);
  entries.set(src, entry);
  return entry.blob;
}

export function setCachedProtectedImage(src: string, blob: Blob): void {
  if (!blob || blob.size === 0 || blob.size > IMAGE_CACHE_MAX_BYTES) return;
  const now = Date.now();
  removeEntry(src);
  entries.set(src, { blob, expiresAt: now + IMAGE_CACHE_TTL_MS });
  totalBytes += blob.size;
  trim(now);
}

/** Returns a cached blob or coalesces concurrent loads for the same src. */
export function getOrLoadProtectedImage(
  src: string,
  loader: () => Promise<Blob>,
): Promise<Blob> {
  const cached = getCachedProtectedImage(src);
  if (cached) return Promise.resolve(cached);

  const pending = inFlight.get(src);
  if (pending) return pending;

  const startedAt = generation;
  let promise: Promise<Blob> | null = null;
  promise = (async () => {
    try {
      const blob = await loader();
      if (startedAt === generation) {
        setCachedProtectedImage(src, blob);
      }
      return blob;
    } finally {
      if (inFlight.get(src) === promise) inFlight.delete(src);
    }
  })();
  inFlight.set(src, promise);
  return promise;
}

export function clearProtectedImageCache(): void {
  generation += 1;
  entries.clear();
  inFlight.clear();
  totalBytes = 0;
}
