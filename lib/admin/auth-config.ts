/**
 * MBY Consulting - Administrative Auth configuration
 *
 * ADM-UI.04 / D03.03
 * Server-side only.
 * Explicit TEST environment isolation.
 */

import "server-only";

const TEST_PROJECT_REF = "qnunowufhniuehjbgwsi";

const TEST_SUPABASE_URL =
  `https://${TEST_PROJECT_REF}.supabase.co`;

const LOCAL_ORIGIN = "http://127.0.0.1:3000";

export const ADMIN_AUTH_COOKIE_NAME =
  "mby-admin-test-auth";

export function getAdminAuthConfig() {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.VERCEL ||
    process.env.VERCEL_ENV ||
    process.env.MBY_ADMIN_ENVIRONMENT !== "test" ||
    process.env.MBY_ADMIN_SUPABASE_URL !==
      TEST_SUPABASE_URL ||
    process.env.MBY_ADMIN_ALLOWED_HOSTNAME !==
      "127.0.0.1"
  ) {
    throw new Error(
      "Administrative Auth environment rejected."
    );
  }

  const publishableKey =
    process.env.MBY_ADMIN_SUPABASE_PUBLISHABLE_KEY;

  if (
    !publishableKey ||
    !publishableKey.startsWith("sb_publishable_")
  ) {
    throw new Error(
      "Administrative Auth configuration invalid."
    );
  }

  return {
    url: TEST_SUPABASE_URL,
    publishableKey,
    origin: LOCAL_ORIGIN,
    cookieName: ADMIN_AUTH_COOKIE_NAME,
  };
}

export function isAdminAuthEnabled(): boolean {
  return (
    process.env.NODE_ENV === "development" &&
    !process.env.VERCEL &&
    !process.env.VERCEL_ENV &&
    process.env.MBY_ADMIN_ENVIRONMENT === "test" &&
    process.env.MBY_ADMIN_ENABLED === "1" &&
    process.env.MBY_ADMIN_LOCAL_DEMO === "0"
  );
}
