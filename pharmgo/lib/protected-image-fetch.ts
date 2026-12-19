// Shared loader for protected image URLs. Mirrors the apiGet auth flow:
// use the access token when present, refresh once on 401, and accept the
// session cookie as a fallback (the image routes accept either).

import { refreshAccessToken } from "@/lib/api";
import { getAccessToken } from "@/lib/auth/client";

export async function fetchProtectedImage(src: string): Promise<Blob> {
  let token = getAccessToken();
  if (!token) token = (await refreshAccessToken())?.access ?? null;
  if (!token) throw new Error("Your session has expired.");

  const request = (accessToken: string) =>
    fetch(src, {
      headers: { Authorization: `Bearer ${accessToken}` },
      credentials: "include",
    });

  let response = await request(token);
  if (response.status === 401) {
    token = (await refreshAccessToken())?.access ?? null;
    if (token) response = await request(token);
  }
  if (!response.ok) throw new Error(`Image request failed (${response.status}).`);
  const blob = await response.blob();
  if (blob.size === 0) throw new Error("Image response was empty.");
  return blob;
}
