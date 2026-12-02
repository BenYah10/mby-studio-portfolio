/**
 * MBY Consulting - Administrative login route
 *
 * ADM-UI.04 / D03.03-C05-E07
 *
 * Strict local TEST isolation.
 * Mutually exclusive demonstration and Auth modes.
 * No administrative dashboard access granted.
 */

import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";

import AdminLogin from "@/components/admin/admin-login";

import {
  getAdminAuthConfig,
  isAdminAuthEnabled,
} from "@/lib/admin/auth-config";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "MBY Consulting — Connexion administrative",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminLoginPage() {
  const requestHeaders = await headers();

  // Strict local TEST boundary.

  if (
    process.env.NODE_ENV !== "development" ||
    process.env.VERCEL ||
    process.env.VERCEL_ENV ||
    process.env.MBY_ADMIN_ENVIRONMENT !== "test" ||
    requestHeaders.get("host") !== "127.0.0.1:3000"
  ) {
    notFound();
  }

  const demonstrationMode =
    process.env.MBY_ADMIN_ENABLED === "0" &&
    process.env.MBY_ADMIN_LOCAL_DEMO === "1";

  const authenticationMode =
    isAdminAuthEnabled();

  // Reject contradictory or incomplete configurations.

  if (!demonstrationMode && !authenticationMode) {
    notFound();
  }

  if (authenticationMode) {
    try {
      getAdminAuthConfig();
    } catch {
      notFound();
    }
  }

  const siteKey =
    process.env.MBY_ADMIN_TURNSTILE_SITE_KEY?.trim();

  if (!siteKey) {
    notFound();
  }

  return (
    <AdminLogin
      siteKey={siteKey}
      authEnabled={authenticationMode}
    />
  );
}
