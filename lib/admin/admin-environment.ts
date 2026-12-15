import "server-only";
import { resolveAdminConfiguration, isAdminDemoAllowed, isAdminPageAllowed, validateAdminDatabaseUrl } from "./admin-environment-policy";

export function getAdminEnvironment() { return resolveAdminConfiguration(process.env); }
export function isAdminEnvironmentEnabled(): boolean {
  try { getAdminEnvironment(); return true; } catch { return false; }
}
export function isAdminDemoEnabled(): boolean { return isAdminDemoAllowed(process.env); }
export function isAdminPageRequestAllowed(host: string | null, origin: string | null): boolean {
  return isAdminPageAllowed(process.env, host, origin);
}
export function getAdminDatabaseUrl(): URL {
  const p = getAdminEnvironment();
  return validateAdminDatabaseUrl(process.env.MBY_ADMIN_DATABASE_URL, p.projectRef);
}
export function getAdminCookieName(kind: "auth" | "mfa" | "session"): string {
  return `${getAdminEnvironment().cookiePrefix}-${kind}`;
}
