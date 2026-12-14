/** Canonical pharmacy gateway URLs (login page + installed-app manifest). */

export function pharmacyLoginPath(pharmacyId: bigint | string): string {
  return `/login/${pharmacyId.toString()}`;
}

export function pharmacyLoginUrl(
  pharmacyId: bigint | string,
  origin: string,
): string {
  return `${origin.replace(/\/$/, "")}${pharmacyLoginPath(pharmacyId)}`;
}
