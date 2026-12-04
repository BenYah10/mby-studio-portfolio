/**
 * MBY Consulting - Administrative session HTTP boundary.
 *
 * Local TEST only.
 * Same-origin POST requests.
 * Bounded JSON requests.
 * Explicit response codes.
 * No credentials or identity claims exposed.
 */

import "server-only";

import { NextResponse } from "next/server";

import {
  isAdminAuthEnabled,
  getAdminAuthConfig,
} from "./auth-config";

import {
  refreshAdministrativeSession,
  recordAdministrativeActivity,
  signOutAdministrativeSession,
} from "./admin-session-service";

export type AdminSessionEndpoint =
  | "refresh"
  | "activity"
  | "logout";

const MAX_BODY_BYTES = 128;

function respond(
  code: string,
  status: number
) {

  return NextResponse.json(
    { code },
    {
      status,
      headers: {
        "Cache-Control": "no-store, private",
        "Pragma": "no-cache",
        "Expires": "0",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex, nofollow",
        "Referrer-Policy": "no-referrer",
      },
    }
  );

}

/**
 * Accept an empty JSON object only.
 * No identity, session, token or permission input.
 */
async function hasValidBody(
  request: Request
): Promise<boolean> {

  const contentType =
    request.headers
      .get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();

  if (contentType !== "application/json") {
    return false;
  }

  const length =
    request.headers.get("content-length");

  if (
    length !== null &&
    (
      !/^\d+$/.test(length) ||
      Number(length) > MAX_BODY_BYTES
    )
  ) {
    return false;
  }

  const reader = request.body?.getReader();

  if (!reader) {
    return false;
  }

  const chunks: Uint8Array[] = [];

  let size = 0;

  try {

    while (true) {

      const { done, value } =
        await reader.read();

      if (done) {
        break;
      }

      size += value.byteLength;

      if (size > MAX_BODY_BYTES) {

        await reader.cancel();

        return false;

      }

      chunks.push(value);

    }

    const value: unknown = JSON.parse(
      new TextDecoder(
        "utf-8",
        { fatal: true }
      ).decode(
        Buffer.concat(chunks, size)
      )
    );

    return (
      value !== null &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).length === 0
    );

  } catch {

    return false;

  } finally {

    reader.releaseLock();

  }

}

export async function handleAdminSessionEndpoint(
  request: Request,
  endpoint: AdminSessionEndpoint
) {

  if (!isAdminAuthEnabled()) {
    return respond("AUTH_DISABLED", 404);
  }

  try {

    const config = getAdminAuthConfig();

    const origin =
      new URL(config.origin);

    // Next.js may reconstruct the internal request URL
    // using localhost instead of the public loopback host.
    //
    // This exception applies exclusively to local TEST.
    // Host and Origin headers must still match the
    // configured public origin exactly.

    const internalOrigin =
      new URL(request.url).origin;

    const localInternalOriginAllowed =
      process.env.NODE_ENV === "development" &&
      !process.env.VERCEL &&
      !process.env.VERCEL_ENV &&
      process.env.MBY_ADMIN_ENVIRONMENT === "test" &&
      config.origin === "http://127.0.0.1:3000" &&
      internalOrigin === "http://localhost:3000";

    const requestUrlOriginAllowed =
      internalOrigin === config.origin ||
      localInternalOriginAllowed;

    if (
      request.method !== "POST" ||
      request.headers.get("host") !== origin.host ||
      request.headers.get("origin") !== config.origin ||
      !requestUrlOriginAllowed
    ) {

      return respond("REQUEST_REJECTED", 403);

    }

    const fetchSite =
      request.headers.get("sec-fetch-site");

    if (
      fetchSite !== null &&
      fetchSite !== "same-origin"
    ) {

      return respond("REQUEST_REJECTED", 403);

    }

    if (!(await hasValidBody(request))) {
      return respond("INVALID_REQUEST", 400);
    }

    if (endpoint === "activity") {

      const touched =
        await recordAdministrativeActivity();

      return touched
        ? respond("ACTIVITY_RECORDED", 200)
        : respond("SESSION_REVALIDATION_REQUIRED", 401);

    }

    if (endpoint === "refresh") {

      const result =
        await refreshAdministrativeSession();

      switch (result) {

        case "SESSION_CREATED":

          return respond("SESSION_READY", 200);

        case "SESSION_BUSY":

          return respond("SESSION_BUSY", 409);

        case "SESSION_DENIED":
        case "SESSION_RESTART_REQUIRED":

          return respond(
            "SESSION_RESTART_REQUIRED",
            401
          );

        default:

          return respond(
            "SERVICE_UNAVAILABLE",
            503
          );

      }

    }

    if (endpoint === "logout") {

      const result =
        await signOutAdministrativeSession();

      switch (result) {

        case "SESSION_SIGNED_OUT":

          return respond(
            "SESSION_SIGNED_OUT",
            200
          );

        case "SESSION_RESTART_REQUIRED":

          // Administrative access has been closed.
          // Native sign-out may not be confirmed.

          return respond(
            "ADMINISTRATIVE_SESSION_CLOSED",
            200
          );

        default:

          return respond(
            "SERVICE_UNAVAILABLE",
            503
          );

      }

    }

    return respond("REQUEST_REJECTED", 403);

  } catch {

    return respond(
      "SERVICE_UNAVAILABLE",
      503
    );

  }

}
