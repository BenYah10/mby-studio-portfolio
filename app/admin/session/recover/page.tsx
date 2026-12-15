/**
 * MBY Consulting - Administrative session recovery.
 * No private dashboard data rendered here.
 */

import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

import {
  isAdminAuthEnabled,
  getAdminAuthConfig,
} from "@/lib/admin/auth-config";

import {
  readAdminSessionHandle,
} from "@/lib/admin/admin-session-cookie";

import AdminSessionRecovery from
  "@/components/admin/admin-session-recovery";

export const dynamic = "force-dynamic";

export default async function RecoveryPage({
  searchParams,
}: {
  searchParams: Promise<{
    lang?: string | string[];
  }>;
}) {

  if (!isAdminAuthEnabled()) {
    notFound();
  }

  const config = getAdminAuthConfig();
  const requestHeaders = await headers();

  if (
    requestHeaders.get("host") !==
      new URL(config.origin).host
  ) {
    notFound();
  }

  const params = await searchParams;

  const language =
    params.lang === "en" ? "en" : "fr";

  if (!(await readAdminSessionHandle())) {

    redirect(
      "/admin/login/?lang=" + language
    );

  }

  return (
    <AdminSessionRecovery language={language} />
  );

}
