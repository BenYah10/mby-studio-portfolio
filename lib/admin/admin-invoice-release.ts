import "server-only";

import type { AdminEnvironment } from "./admin-environment-policy";

export function isAdminInvoiceReleaseEnabled(environment: AdminEnvironment): boolean {
  return environment === "test" ||
    (environment === "production" && process.env.MBY_ADMIN_INVOICES_PRODUCTION === "1");
}
