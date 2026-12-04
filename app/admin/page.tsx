/**
 * MBY Consulting - Protected administrative dashboard.
 * Isolated local TEST environment.
 * AAL2 and RBAC validation before rendering.
 */

import { headers } from "next/headers";
import { notFound } from "next/navigation";

import AdminShell from "@/components/admin/admin-shell";
import AdminSessionBoundary from "@/components/admin/admin-session-boundary";

import {
  getAdminAuthConfig,
  isAdminAuthEnabled,
} from "@/lib/admin/auth-config";

import {
  requireAdminPageAccess,
} from "@/lib/admin/admin-access";

export const dynamic = "force-dynamic";

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{
    lang?: string | string[];
  }>;
}) {

  const requestHeaders = await headers();

  if (
    process.env.NODE_ENV !== "development" ||
    process.env.VERCEL ||
    process.env.VERCEL_ENV ||
    process.env.MBY_ADMIN_ENVIRONMENT !== "test" ||
    requestHeaders.get("host") !== "127.0.0.1:3000"
  ) {
    notFound();
  }

  const demo =
    process.env.MBY_ADMIN_ENABLED === "0" &&
    process.env.MBY_ADMIN_LOCAL_DEMO === "1";

  if (demo) {
    return <AdminShell />;
  }

  if (!isAdminAuthEnabled()) {
    notFound();
  }

  try {
    getAdminAuthConfig();
  } catch {
    notFound();
  }

  const params = await searchParams;

  const language =
    params.lang === "en" ? "en" : "fr";

  const access =
    await requireAdminPageAccess(
      "dashboard.read",
      language
    );

  return (
    <AdminSessionBoundary
      language={language}
      expiresAt={access.session.expiresAt.getTime()}
      idleExpiresAt={access.session.idleExpiresAt.getTime()}
      tokenExpiresAt={access.identity.expiresAt * 1000}
    >
      <AdminShell />
    </AdminSessionBoundary>
  );

}
