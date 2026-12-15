/** Pure administrative environment policy. No I/O, no secrets in errors. */
export type AdminEnvironment = "test" | "production";
export type EnvironmentVariables = Readonly<Record<string, string | undefined>>;

export const ADMIN_PRODUCTION_RELEASE_APPROVED: boolean = false;

export function resolveAdminProfile(env: EnvironmentVariables) {
  const environment = env.MBY_ADMIN_ENVIRONMENT;
  if (environment === "test" && env.NODE_ENV === "development" &&
      !env.VERCEL && !env.VERCEL_ENV && !env.VERCEL_TARGET_ENV) {
    return { environment, projectRef: "qnunowufhniuehjbgwsi", origin: "http://127.0.0.1:3000", hostname: "127.0.0.1", secure: false, cookiePrefix: "mby-admin-test" } as const;
  }
  if (environment === "production" && env.NODE_ENV === "production" &&
      env.VERCEL === "1" && env.VERCEL_ENV === "production" &&
      (!env.VERCEL_TARGET_ENV || env.VERCEL_TARGET_ENV === "production")) {
    return { environment, projectRef: "qlhiygprhsezgcjlhvup", origin: "https://mbyconsulting.ca", hostname: "mbyconsulting.ca", secure: true, cookiePrefix: "mby-admin-prod" } as const;
  }
  return null;
}

export function isAdminReleaseAllowed(profile: NonNullable<ReturnType<typeof resolveAdminProfile>>) {
  return profile.environment === "test" || ADMIN_PRODUCTION_RELEASE_APPROVED;
}

export function isAdminDemoAllowed(env: EnvironmentVariables): boolean {
  const p = resolveAdminProfile(env);
  return p?.environment === "test" && env.MBY_ADMIN_ENABLED === "0" && env.MBY_ADMIN_LOCAL_DEMO === "1";
}

export function validateAdminDatabaseUrl(raw: string | undefined, projectRef: string): URL {
  try {
    if (!raw) throw new Error();
    const url = new URL(raw);
    if (url.protocol !== "postgresql:" || url.hostname !== "aws-0-ca-central-1.pooler.supabase.com" ||
        url.port !== "5432" || url.pathname !== "/postgres" ||
        decodeURIComponent(url.username) !== `mby_admin_login.${projectRef}` || !url.password) throw new Error();
    url.search = "";
    url.hash = "";
    return url;
  } catch {
    throw new Error("Invalid administrative database identity.");
  }
}

export function resolveAdminConfiguration(env: EnvironmentVariables) {
  const p = resolveAdminProfile(env);
  if (!p || !isAdminReleaseAllowed(p) || env.MBY_ADMIN_ENABLED !== "1" || env.MBY_ADMIN_LOCAL_DEMO !== "0") {
    throw new Error("Administrative environment rejected.");
  }
  const url = `https://${p.projectRef}.supabase.co`;
  const publishableKey = env.MBY_ADMIN_SUPABASE_PUBLISHABLE_KEY;
  if (env.MBY_ADMIN_SUPABASE_URL !== url || env.MBY_ADMIN_ALLOWED_HOSTNAME !== p.hostname ||
      !publishableKey || !/^sb_publishable_\S+$/.test(publishableKey)) {
    throw new Error("Administrative Auth configuration invalid.");
  }
  // Check database destination before any Auth operation can begin.
  validateAdminDatabaseUrl(env.MBY_ADMIN_DATABASE_URL, p.projectRef);
  const keys = [env.MBY_ADMIN_SESSION_ENCRYPTION_KEY, env.MBY_ADMIN_MFA_COOKIE_ENCRYPTION_KEY, env.MBY_ADMIN_RATE_LIMIT_HMAC_SECRET];
  if (!keys[0] || !/^[0-9a-f]{64}$/i.test(keys[0]) || keys.slice(1).some(key => !key || !/^[0-9a-f]{64}$/.test(key)) || new Set(keys.map(key => key?.toLowerCase())).size !== 3) {
    throw new Error("Administrative cryptographic configuration invalid.");
  }
  return { ...p, url, publishableKey, cookieName: `${p.cookiePrefix}-auth` };
}

export function isAdminPageAllowed(env: EnvironmentVariables, host: string | null, origin: string | null): boolean {
  const p = resolveAdminProfile(env);
  if (!p || !isAdminReleaseAllowed(p) || host !== new URL(p.origin).host || (origin !== null && origin !== p.origin)) return false;
  if (isAdminDemoAllowed(env)) return true;
  try { resolveAdminConfiguration(env); return true; } catch { return false; }
}
