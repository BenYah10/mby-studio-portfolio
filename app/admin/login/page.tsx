/**
 * MBY Consulting - Administrative login route
 *
 * ADM-UI.04 / D03.03-C03
 * Local interface preview only.
 * Authentication submission remains disabled.
 */

import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";

import AdminLogin from "@/components/admin/admin-login";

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

  if (
    process.env.NODE_ENV !== "development" ||
    process.env.VERCEL ||
    process.env.VERCEL_ENV ||
    process.env.MBY_ADMIN_ENVIRONMENT !== "test" ||
    process.env.MBY_ADMIN_ENABLED !== "0" ||
    process.env.MBY_ADMIN_LOCAL_DEMO !== "1" ||
    requestHeaders.get("host") !== "127.0.0.1:3000"
  ) {
    notFound();
  }

  return <AdminLogin />;
}
