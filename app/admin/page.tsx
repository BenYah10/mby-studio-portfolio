/**
 * MBY Consulting - Protected administrative dashboard.
 * Administrative TEST and Production environments.
 * AAL2 and RBAC validation before rendering.
 */

import { headers } from "next/headers";
import { isAdminInvoiceReleaseEnabled } from "@/lib/admin/admin-invoice-release";
import { notFound } from "next/navigation";

import { AdminBusinessEnvironment } from "@/components/admin/admin-business-environment";
import AdminShell from "@/components/admin/admin-shell";
import AdminSessionBoundary from "@/components/admin/admin-session-boundary";

import {
  getAdminAuthConfig,
  isAdminAuthEnabled,
} from "@/lib/admin/auth-config";

import {
  requireAdminPageAccess,
} from "@/lib/admin/admin-access";

import { isAdminPageRequestAllowed, isAdminDemoEnabled } from "@/lib/admin/admin-environment";

export const dynamic = "force-dynamic";

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{
    lang?: string | string[];
  }>;
}) {

  const requestHeaders = await headers();

  if (!isAdminPageRequestAllowed(requestHeaders.get("host"), requestHeaders.get("origin"))) {
    notFound();
  }

  const demo =
    isAdminDemoEnabled();

  if (demo) {
    return <AdminBusinessEnvironment environment="test"><AdminShell /></AdminBusinessEnvironment>;
  }

  if (!isAdminAuthEnabled()) {
    notFound();
  }

  let config: ReturnType<typeof getAdminAuthConfig>;
  try {
    config = getAdminAuthConfig();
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
      <AdminBusinessEnvironment
        environment={config.environment}
        invoicesEnabled={isAdminInvoiceReleaseEnabled(config.environment)}
      >
        <AdminShell />
      </AdminBusinessEnvironment>
    </AdminSessionBoundary>
  );

}
