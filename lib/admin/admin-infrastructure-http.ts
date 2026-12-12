import "server-only";

import { NextResponse } from "next/server";

import {
  getAdminAuthConfig,
  isAdminAuthEnabled
} from "./auth-config";

import {
  readAdministrativeAccess
} from "./admin-session-service";

import {
  authorizeAdminSession
} from "./admin-session-db";

import {
  parseRequest,
  type Kind
} from "./admin-infrastructure-contract";

import {
  executeInfrastructure
} from "./admin-infrastructure-db";

const MAX_BODY_BYTES = 8192;

function respond(data: Record<string, unknown>, status: number) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store, private",
      "Pragma": "no-cache",
      "Expires": "0",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer"
    }
  });
}

async function readBody(request: Request): Promise<unknown> {

  const type = request.headers.get("content-type")
    ?.split(";")[0].trim().toLowerCase();

  if (type !== "application/json") return null;

  const length = request.headers.get("content-length");

  if (length !== null &&
      (!/^\d+$/.test(length) ||
       Number(length) > MAX_BODY_BYTES)) {
    return null;
  }

  const reader = request.body?.getReader();
  if (!reader) return null;

  const chunks: Uint8Array[] = [];
  let size = 0;

  try {

    while (true) {
      const {done, value} = await reader.read();
      if (done) break;

      size += value.byteLength;

      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }

      chunks.push(value);
    }

    return JSON.parse(
      new TextDecoder("utf-8", {fatal: true})
        .decode(Buffer.concat(chunks, size))
    );

  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function infrastructurePost(
  request: Request,
  kind: Kind
) {

  const write = kind !== "read" && kind !== "detail";

  if (!isAdminAuthEnabled()) {
    return respond({code:"AUTH_DISABLED"}, 404);
  }

  try {

    const config = getAdminAuthConfig();
    const origin = new URL(config.origin);
    const internalOrigin = new URL(request.url).origin;

    const localException =
      process.env.NODE_ENV === "development" &&
      !process.env.VERCEL &&
      !process.env.VERCEL_ENV &&
      process.env.MBY_ADMIN_ENVIRONMENT === "test" &&
      config.origin === "http://127.0.0.1:3000" &&
      internalOrigin === "http://localhost:3000";

    const fetchSite = request.headers.get("sec-fetch-site");

    if (
      request.method !== "POST" ||
      request.headers.get("host") !== origin.host ||
      request.headers.get("origin") !== config.origin ||
      (internalOrigin !== config.origin && !localException) ||
      (fetchSite !== null && fetchSite !== "same-origin")
    ) {
      return respond({code:"REQUEST_REJECTED"}, 403);
    }

    const body = parseRequest(kind, await readBody(request));

    if (!body) {
      return respond({code:"INVALID_REQUEST"}, 400);
    }

    const access = await readAdministrativeAccess("dashboard.read");

    if (access.result === "refresh_required" ||
        access.result === "busy") {
      return respond({
        code:"SESSION_REVALIDATION_REQUIRED"
      }, 409);
    }

    if (access.result === "unavailable") {
      return respond({code:"SERVICE_UNAVAILABLE"}, 503);
    }

    if (access.result !== "authorized") {
      return respond({code:"SESSION_DENIED"}, 401);
    }

    if (!await authorizeAdminSession(
      access.identity, "infrastructure.read"
    )) {
      return respond({code:"PERMISSION_DENIED"}, 403);
    }

    const age = Date.now() - access.session.lastMfaAt.getTime();

    const recentMfa = age >= 0 && age < 300000;

    if (write) {

      if (!recentMfa) {
        return respond({code:"RECENT_MFA_REQUIRED"}, 403);
      }

      if (!await authorizeAdminSession(
        access.identity, "budget.manage"
      )) {
        return respond({code:"PERMISSION_DENIED"}, 403);
      }
    }

    const result = await executeInfrastructure(
      access.identity, kind, body
    );

    if (result === null) {
      return respond({code:"RECORD_NOT_FOUND"}, 404);
    }

    if (!write) {

      if (!await authorizeAdminSession(
        access.identity, "infrastructure.read"
      )) {
        return respond({code:"PERMISSION_DENIED"}, 403);
      }

      const currentAge =
        Date.now() - access.session.lastMfaAt.getTime();

      const canManage =
        currentAge >= 0 &&
        currentAge < 300000 &&
        await authorizeAdminSession(
          access.identity, "budget.manage"
        );

      return respond({
        code:"INFRASTRUCTURE_READY",
        data:result,
        canManage
      }, 200);
    }

    return respond({
      code:"INFRASTRUCTURE_OPERATION_COMPLETED",
      data:result
    }, 200);

  } catch (error) {

    const code =
      error && typeof error === "object" && "code" in error
        ? error.code : null;

    if (code === "42501") {
      return respond({
        code:"AUTHORIZATION_REVALIDATION_REQUIRED"
      }, 403);
    }

    if (code === "40001" || code === "55P03") {
      return respond({code:"STALE_CHARGE"}, 409);
    }

    if (code === "23505") {
      return respond({code:"DUPLICATE_RECORD"}, 409);
    }

    if (code === "22023" ||
        code === "23514" ||
        code === "23502") {
      return respond({code:"BUSINESS_RULE_REJECTED"}, 400);
    }

    console.warn(
      "[ADM-14] Infrastructure request failed",
      typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)
        ? code : "UNCLASSIFIED_ERROR"
    );

    return respond({
      code:write
        ? "OPERATION_RESULT_UNCERTAIN"
        : "SERVICE_UNAVAILABLE"
    }, 503);
  }
}