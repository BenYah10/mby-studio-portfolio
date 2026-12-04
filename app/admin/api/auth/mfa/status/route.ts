/**
 * MBY Consulting - Administrative MFA status endpoint
 *
 * ADM-UI.04 / D03.03-D02-C03
 * POST only. Local TEST only.
 * Shared administrative HTTP security boundary.
 */

import {
  handleMfaEndpoint,
} from "@/lib/admin/mfa-http";

export const runtime = "nodejs";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleMfaEndpoint(request, "status");
}
