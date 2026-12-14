import type { PharmacyInput } from "@/services/pharmacies";

/** Map a snake_case JSON body to PharmacyInput (route handlers only). */
export function readPharmacyInput(
  body: Record<string, unknown>,
): PharmacyInput {
  return {
    name: typeof body.name === "string" ? body.name : undefined,
    location: typeof body.location === "string" ? body.location : undefined,
    phone: typeof body.phone === "string" ? body.phone : undefined,
    licenceNumber:
      typeof body.licence_number === "string" ? body.licence_number : undefined,
    licenceExpiryDate:
      typeof body.licence_expiry_date === "string"
        ? body.licence_expiry_date
        : body.licence_expiry_date === null
          ? null
          : undefined,
    subscriptionStartAt:
      typeof body.subscription_start_at === "string"
        ? body.subscription_start_at
        : body.subscription_start_at === null
          ? null
          : undefined,
    subscriptionEndAt:
      typeof body.subscription_end_at === "string"
        ? body.subscription_end_at
        : body.subscription_end_at === null
          ? null
          : undefined,
    subscriptionBonusDays:
      typeof body.subscription_bonus_days === "number"
        ? body.subscription_bonus_days
        : undefined,
  };
}
