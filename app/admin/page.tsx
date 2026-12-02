/**
 * MBY Consulting - Administrative dashboard route
 *
 * ADM-UI.04 / D02 / D03.03-C05-E03
 *
 * Local demonstration only.
 * No private administrative data.
 * Mutually exclusive with real authentication.
 */

import { headers } from "next/headers";
import { notFound } from "next/navigation";

import AdminShell from "@/components/admin/admin-shell";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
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

  return <AdminShell />;
}
