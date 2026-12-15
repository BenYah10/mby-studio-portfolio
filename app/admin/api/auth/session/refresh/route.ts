/**
 * MBY Consulting - Administrative session refresh.
 * POST only. Isolated local TEST.
 */

import {
  handleAdminSessionEndpoint,
} from "@/lib/admin/admin-session-http";

export const runtime = "nodejs";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request
) {

  return handleAdminSessionEndpoint(
    request,
    "refresh"
  );

}
