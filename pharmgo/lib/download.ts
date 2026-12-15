"use client";

// Browser file-download helpers. Fetch with the active Bearer token (and one
// silent refresh on 401) so protected PDF endpoints work from buttons instead
// of plain links.

import { getAccessToken } from "@/lib/auth/client";
import { refreshAccessToken } from "@/lib/api";

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function authorizedFetch(url: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers ?? {});
  const token = getAccessToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  return fetch(url, {
    ...init,
    credentials: "include",
    cache: "no-store",
    headers,
  });
}

export async function downloadAuthorizedFile(
  url: string,
  init: RequestInit = {},
): Promise<{ blob: Blob; filename: string | null }> {
  let res = await authorizedFetch(url, init);
  if (res.status === 401) {
    const refreshed = await refreshAccessToken();
    if (refreshed?.access) res = await authorizedFetch(url, init);
  }
  if (!res.ok) {
    let detail = "";
    try {
      const body = (await res.json()) as {
        detail?: unknown;
        message?: unknown;
      };
      if (typeof body.detail === "string") detail = body.detail;
      else if (typeof body.message === "string") detail = body.message;
    } catch {
      // Non-JSON error body; use the generic fallback message.
    }
    throw new Error(detail || "Download failed.");
  }
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  return {
    blob: await res.blob(),
    filename: match?.[1]?.trim() ?? null,
  };
}
