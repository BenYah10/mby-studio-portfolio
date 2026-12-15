/**
 * MBY Consulting - Administrative MFA page
 *
 * ADM-UI.04 / D03.03-D02-D01
 * Supports TEST and approved Production environments.
 * No authentication material serialized into page props.
 * No administrative dashboard access.
 */

import type { Metadata } from "next";

import { cookies, headers } from "next/headers";

import {
  notFound,
  redirect,
} from "next/navigation";

import AdminMfa from "@/components/admin/admin-mfa";

import { getAdminEnvironment } from "@/lib/admin/admin-environment";

import {
  getAdminAuthConfig,
  isAdminAuthEnabled,
} from "@/lib/admin/auth-config";

import {
  getAdminMfaCookieName,
  decryptIntermediateMfaSession,
} from "@/lib/admin/mfa-session-crypto";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "MBY Consulting - MFA",
  robots: {
    index: false,
    follow: false,
  },
  referrer: "no-referrer",
};

export default async function AdminMfaPage({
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

  const store = await cookies();

  const matches = store.getAll(
    getAdminMfaCookieName()
  );

  if (matches.length !== 1) {
    redirect("/admin/login/");
  }

  // This check validates only the encrypted cookie.
  // The HTTP endpoints remain responsible for native
  // Auth and database authorization.

  let validCookie = false;

  try {

    decryptIntermediateMfaSession(
      matches[0].value
    );

    validCookie = true;

  } catch {

    validCookie = false;

  }

  if (!validCookie) {
    redirect("/admin/login/");
  }

  const params = await searchParams;

  const language =
    params.lang === "en" ? "en" : "fr";

  return (
    <AdminMfa
      initialLanguage={language}
      environment={getAdminEnvironment().environment}
    />
  );

}
