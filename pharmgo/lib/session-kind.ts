/** Server-side session-kind hint from headers supplied by the client
 *  (the PWA client sends its detected kind in the login/refresh body;
 *  this is only a fallback for header-based signals). */
export function detectSessionClientKindServer(
  headers: Headers,
): "app" | "browser" {
  const kind = headers.get("x-pharmgo-client-kind");
  return kind === "app" ? "app" : "browser";
}
