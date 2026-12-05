import "server-only";
/**
 * MBY Consulting - Administrative retention read endpoint.
 *
 * Local TEST only.
 * Same-origin POST.
 * Independent session and RBAC verification.
 * No sensitive credentials in responses.
 */

import { NextResponse } from "next/server";

import {
  getAdminAuthConfig,
  isAdminAuthEnabled,
} from "@/lib/admin/auth-config";

import {
  readAdministrativeAccess,
} from "@/lib/admin/admin-session-service";

import {
  authorizeAdminSession,
} from "@/lib/admin/admin-session-db";

import {parseRequest,parseJobsRequest} from "@/lib/admin/admin-retention-contract";
import {readRetention,readRetentionJobs} from "@/lib/admin/admin-retention-db";




const MAX_BODY_BYTES = 2048;

function respond(
  data: Record<string, unknown>,
  status: number
) {

  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store, private",
      "Pragma": "no-cache",
      "Expires": "0",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
    },
  });

}

async function readBody(
  request: Request
): Promise<unknown> {

  const contentType =
    request.headers.get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();

  if (contentType !== "application/json") {
    return null;
  }

  const length =
    request.headers.get("content-length");

  if (
    length !== null &&
    (
      !/^[0-9]+$/.test(length) ||
      Number(length) > MAX_BODY_BYTES
    )
  ) {
    return null;
  }

  const reader = request.body?.getReader();

  if (!reader) return null;

  const chunks: Uint8Array[] = [];
  let size = 0;

  try {

    while (true) {

      const { done, value } = await reader.read();

      if (done) break;

      size += value.byteLength;

      if (size > MAX_BODY_BYTES) {

        await reader.cancel();

        return null;

      }

      chunks.push(value);

    }

    return JSON.parse(
      new TextDecoder(
        "utf-8",
        { fatal: true }
      ).decode(
        Buffer.concat(chunks, size)
      )
    );

  } catch {

    return null;

  } finally {

    reader.releaseLock();

  }

}

export async function retentionPost(request: Request, kind: "read" | "jobs") {

  if (!isAdminAuthEnabled()) {
    return respond({ code: "AUTH_DISABLED" }, 404);
  }

  try {

    const config = getAdminAuthConfig();

    const origin = new URL(config.origin);

    const internalOrigin =
      new URL(request.url).origin;

    const localInternalOriginAllowed =
      process.env.NODE_ENV === "development" &&
      !process.env.VERCEL &&
      !process.env.VERCEL_ENV &&
      process.env.MBY_ADMIN_ENVIRONMENT === "test" &&
      config.origin === "http://127.0.0.1:3000" &&
      internalOrigin === "http://localhost:3000";

    const fetchSite =
      request.headers.get("sec-fetch-site");

    if (
      request.method !== "POST" ||
      request.headers.get("host") !== origin.host ||
      request.headers.get("origin") !== config.origin ||
      (
        internalOrigin !== config.origin &&
        !localInternalOriginAllowed
      ) ||
      (
        fetchSite !== null &&
        fetchSite !== "same-origin"
      )
    ) {

      return respond(
        { code: "REQUEST_REJECTED" },
        403
      );

    }

    const body = await readBody(request);
    const filters = kind === "read" ? parseRequest(body) : null;

    if (kind === "read" ? !filters : !parseJobsRequest(body)) {

      return respond(
        { code: "INVALID_REQUEST" },
        400
      );

    }

    // Separate authentication from business permission
    // denial, so an RBAC refusal is not treated as logout.

    const access =
      await readAdministrativeAccess(
        "dashboard.read"
      );

    if (
      access.result === "refresh_required" ||
      access.result === "busy"
    ) {

      return respond(
        { code: "SESSION_REVALIDATION_REQUIRED" },
        409
      );

    }

    if (access.result === "unavailable") {

      return respond(
        { code: "SERVICE_UNAVAILABLE" },
        503
      );

    }

    if (access.result !== "authorized") {

      return respond(
        { code: "SESSION_DENIED" },
        401
      );

    }

    if (
      !(await authorizeAdminSession(
        access.identity,
        "retention.read"
      ))
    ) {

      return respond(
        { code: "PERMISSION_DENIED" },
        403
      );

    }

    // Each SQL business function independently checks
    // the session and retention permission.

    const page = kind === "jobs" ? await readRetentionJobs(access.identity) : filters ? await readRetention(access.identity, filters) : null;
    if (!page) throw new Error("Invalid retention request");

    if (
      !(await authorizeAdminSession(
        access.identity,
        "retention.read"
      ))
    ) {

      return respond(
        { code: "SESSION_REVALIDATION_REQUIRED" },
        401
      );

    }

    return respond(
      {
        code: "RETENTION_READY",
        ...page,
      },
      200
    );

  } catch {

    return respond(
      { code: "SERVICE_UNAVAILABLE" },
      503
    );

  }

}
