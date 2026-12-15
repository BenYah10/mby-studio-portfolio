import "server-only";
import { resolveAdminConfiguration, isAdminDemoAllowed, isAdminPageAllowed, validateAdminDatabaseUrl } from "./admin-environment-policy";

export function getAdminEnvironment() { return resolveAdminConfiguration(process.env); }
export function isAdminEnvironmentEnabled(): boolean {
  try { getAdminEnvironment(); return true; } catch { return false; }
}
export function isAdminDemoEnabled(): boolean { return isAdminDemoAllowed(process.env); }
export function isAdminPageRequestAllowed(host: string | null, origin: string | null): boolean {
  const allowed = isAdminPageAllowed(process.env, host, origin);

  if (process.env.VERCEL_ENV === "production" ||
      process.env.MBY_ADMIN_ENVIRONMENT === "production") {

    const env = process.env;
    const expectedRef = "qlhiygprhsezgcjlhvup";

    let databaseIdentityValid = false;

    try {
      validateAdminDatabaseUrl(
        env.MBY_ADMIN_DATABASE_URL,
        expectedRef
      );
      databaseIdentityValid = true;
    } catch {
      databaseIdentityValid = false;
    }

    const keys = [
      env.MBY_ADMIN_SESSION_ENCRYPTION_KEY,
      env.MBY_ADMIN_MFA_COOKIE_ENCRYPTION_KEY,
      env.MBY_ADMIN_RATE_LIMIT_HMAC_SECRET
    ];

    const siteKeyPresent =
      Boolean(env.MBY_ADMIN_TURNSTILE_SITE_KEY?.trim());

    if (!allowed || !siteKeyPresent) {
      console.warn("[MBY-DEF021]", {
        pageAllowed: allowed,
        nodeProduction: env.NODE_ENV === "production",
        vercelRuntime: env.VERCEL === "1",
        vercelProduction: env.VERCEL_ENV === "production",
        vercelTargetValid: !env.VERCEL_TARGET_ENV ||
          env.VERCEL_TARGET_ENV === "production",
        adminEnvironmentValid:
          env.MBY_ADMIN_ENVIRONMENT === "production",
        adminEnabled: env.MBY_ADMIN_ENABLED === "1",
        localDemoDisabled: env.MBY_ADMIN_LOCAL_DEMO === "0",
        configuredHostnameValid:
          env.MBY_ADMIN_ALLOWED_HOSTNAME === "mbyconsulting.ca",
        requestHostnameValid: host === "mbyconsulting.ca",
        requestOriginValid:
          origin === null || origin === "https://mbyconsulting.ca",
        supabaseUrlValid:
          env.MBY_ADMIN_SUPABASE_URL ===
          `https://${expectedRef}.supabase.co`,
        publishableKeyValid:
          /^sb_publishable_\S+$/.test(
            env.MBY_ADMIN_SUPABASE_PUBLISHABLE_KEY ?? ""
          ),
        databaseIdentityValid,
        sessionKeyValid:
          /^[0-9a-f]{64}$/i.test(keys[0] ?? ""),
        mfaKeyValid:
          /^[0-9a-f]{64}$/.test(keys[1] ?? ""),
        hmacKeyValid:
          /^[0-9a-f]{64}$/.test(keys[2] ?? ""),
        distinctKeys: Boolean(
          keys.every(Boolean) &&
          new Set(
            keys.map(key => key?.toLowerCase())
          ).size === 3
        ),
        siteKeyPresent
      });
    }
  }

  return allowed;
}
export function getAdminDatabaseUrl(): URL {
  const p = getAdminEnvironment();
  return validateAdminDatabaseUrl(process.env.MBY_ADMIN_DATABASE_URL, p.projectRef);
}
export function getAdminCookieName(kind: "auth" | "mfa" | "session"): string {
  return `${getAdminEnvironment().cookiePrefix}-${kind}`;
}
