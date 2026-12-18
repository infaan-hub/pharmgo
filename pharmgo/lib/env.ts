// Centralized environment configuration. Secrets are read lazily from
// process.env so `next build` and unit tests that do not hit runtime
// secrets never fail at module import time.

function required(name: string, value: string | undefined): string {
  if (!value || value.trim() === "") {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

function optional(value: string | undefined): string {
  return (value ?? "").trim();
}

/** Every absolute http(s) origin inside a configured value, in order. */
function configuredOrigins(): string[] {
  const origins: string[] = [];
  for (const candidate of optional(process.env.NEXT_PUBLIC_APP_URL).split(/[\s,]+/)) {
    if (!/^https?:\/\//i.test(candidate)) continue;
    try {
      const url = new URL(candidate);
      if (!origins.includes(url.origin)) origins.push(url.origin);
    } catch {
      // Ignore unparseable fragments.
    }
  }
  return origins;
}

function isLocalOrigin(origin: string): boolean {
  return /(^|\/\/)(localhost|127\.0\.0\.1)(:|\/|$)/.test(origin);
}

export const env = {
  get databaseUrl(): string {
    return required("DATABASE_URL", process.env.DATABASE_URL);
  },
  /** HMAC secret for JWT signing. JWT_SECRET wins; AUTH_SECRET is the
   *  legacy fallback so existing deployments keep working. */
  get jwtSecret(): string {
    return required(
      "JWT_SECRET",
      process.env.JWT_SECRET || process.env.AUTH_SECRET,
    );
  },
  /** Canonical app origin for metadata (`metadataBase`). */
  get appUrl(): string {
    return configuredOrigins()[0] || "http://localhost:3000";
  },
  /** Public origin baked into QR codes, share links, and Open Graph URLs. */
  get publicUrl(): string {
    const configured = configuredOrigins().find(
      (origin) => !isLocalOrigin(origin),
    );
    return configured || "http://localhost:3000";
  },
  get nodeEnv(): string {
    return process.env.NODE_ENV ?? "development";
  },
  get isProduction(): boolean {
    return this.nodeEnv === "production";
  },
  get smtpConfigured(): boolean {
    return Boolean(optional(process.env.SMTP_HOST));
  },
  /** Enables the admin "send test notification" sender. */
  get notificationTestEnabled(): boolean {
    const value = optional(process.env.NOTIFICATION_TEST_ENABLED).toLowerCase();
    return value === "true" || value === "1";
  },
  /** Shared secret presented by the scheduler to /api/cron/* routes. */
  get cronSecret(): string {
    return optional(process.env.CRON_SECRET);
  },
  /** Postgres Row-Level Security enforcement (requires the RLS migration:
   *  restricted role + policies). App-layer pharmacy scoping always applies. */
  get rlsEnabled(): boolean {
    return optional(process.env.ENABLE_RLS).toLowerCase() === "true";
  },
  get vapidPublicKey(): string {
    return optional(process.env.VAPID_PUBLIC_KEY);
  },
  get vapidPrivateKey(): string {
    return optional(process.env.VAPID_PRIVATE_KEY);
  },
  get vapidSubject(): string {
    return optional(process.env.VAPID_SUBJECT) || "http://localhost:3000";
  },
  get webPushEnabled(): boolean {
    return Boolean(this.vapidPublicKey && this.vapidPrivateKey);
  },
};

export const ACCESS_TOKEN_TTL_SECONDS = 30 * 60; // 30 minutes
// Browser sessions end after this long without activity: every refresh
// slides the window, and the first refresh after 3 idle hours fails.
export const BROWSER_SESSION_TTL_SECONDS = 3 * 60 * 60; // 3 hours idle
// Installed-app (standalone PWA) sessions use a long sliding refresh
// window: every refresh extends it, until explicit sign-out.
export const APP_REFRESH_TOKEN_TTL_SECONDS = 365 * 24 * 60 * 60; // 365 days, sliding
// Legacy fallback for refresh tokens issued before session kinds existed.
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days
