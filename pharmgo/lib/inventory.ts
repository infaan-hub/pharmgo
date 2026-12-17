// Shared inventory thresholds. Medicines do not currently store a
// per-medicine minimum, so the dashboard, stock API, and notifications
// all use these configured values.

export const LOW_STOCK_THRESHOLD = 10;
export const REORDER_LEVEL = 20;

/** Medicines expiring within this many days raise a warning. */
export const EXPIRY_WARNING_DAYS = 30;

/** In-stock medicines with no sale in this many days count as dead stock. */
export const DEAD_STOCK_DAYS = 60;
