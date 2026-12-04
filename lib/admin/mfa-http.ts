/**
 * MBY Consulting - Administrative MFA HTTP boundary
 *
 * ADM-UI.04 / D03.03-D02-C03
 *
 * Server-side only.
 * Strict local TEST request validation.
 * Bounded JSON request bodies.
 * Explicit response contracts.
 * No caching of authentication responses.
 */

import "server-only";

import { NextResponse } from "next/server";

import {
  isAdminAuthEnabled,
} from "./auth-config";

import {
  assertAdminAuthRequest,
} from "./auth-client";

import {
  initializeMfaFlow,
  getMfaFlowStatus,
  enrollAdminTotpFactor,
  verifyMfaCode,
  cancelMfaFlow,
  type MfaServiceCode,
  type MfaEnrollmentResult,
} from "./mfa-service";

// ============================================================
// 1. Endpoint contracts
// ============================================================

export type MfaEndpoint =
  | "status"
  | "begin"
  | "enroll"
  | "verify"
  | "cancel";

type MfaHttpCode =
  | MfaServiceCode
  | MfaEnrollmentResult["code"]
  | "AUTH_DISABLED"
  | "REQUEST_REJECTED"
  | "MFA_STATUS_AVAILABLE";

const MAX_BODY_BYTES = 1024;

const statusByCode: Record<MfaHttpCode, number> = {

  AUTH_DISABLED: 404,

  REQUEST_REJECTED: 403,

  INVALID_REQUEST: 400,

  ENROLLMENT_REQUIRED: 200,

  ENROLLMENT_READY: 200,

  ENROLLMENT_CREATED: 200,

  ENROLLMENT_VERIFIED: 200,

  MFA_READY: 200,

  MFA_VERIFIED: 200,

  MFA_STATUS_AVAILABLE: 200,

  MFA_CANCELLED: 200,

  MFA_DENIED: 403,

  MFA_BUSY: 409,

  MFA_EXPIRED: 401,

  MFA_RATE_LIMITED: 429,

  MFA_INVALID_CODE: 401,

  MFA_RESTART_REQUIRED: 401,

  SERVICE_UNAVAILABLE: 503,

};

// ============================================================
// 2. Restricted JSON response
// ============================================================

function respond(
  code: MfaHttpCode,
  payload?: Record<string, unknown>
) {

  return NextResponse.json(
    {
      ...payload,
      code,
    },
    {
      status: statusByCode[code],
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

// ============================================================
// 3. Read a bounded JSON object
// ============================================================

async function readBody(
  request: Request
): Promise<Record<string, unknown> | null> {

  const contentType = request.headers
    .get("content-type")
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
      !/^\d+$/.test(length) ||
      Number(length) > MAX_BODY_BYTES
    )
  ) {
    return null;
  }

  const reader = request.body?.getReader();

  if (!reader) {
    return null;
  }

  const chunks: Uint8Array[] = [];

  let total = 0;

  try {

    while (true) {

      const { done, value } =
        await reader.read();

      if (done) {
        break;
      }

      total += value.byteLength;

      if (total > MAX_BODY_BYTES) {

        await reader.cancel();

        return null;

      }

      chunks.push(value);

    }

    const raw = Buffer.concat(
      chunks,
      total
    );

    const decoded: unknown = JSON.parse(
      new TextDecoder("utf-8", {
        fatal: true,
      }).decode(raw)
    );

    if (
      !decoded ||
      typeof decoded !== "object" ||
      Array.isArray(decoded)
    ) {
      return null;
    }

    return decoded as Record<string, unknown>;

  } catch {

    return null;

  } finally {

    reader.releaseLock();

  }

}

// ============================================================
// 4. Validate exact endpoint-specific input
// ============================================================

function validateInput(
  endpoint: MfaEndpoint,
  input: Record<string, unknown>
): boolean {

  const keys = Object.keys(input);

  switch (endpoint) {

    case "begin":

      return (
        keys.length === 0 ||

        (
          keys.length === 1 &&
          keys[0] === "authorization" &&
          typeof input.authorization === "string" &&
          /^[0-9a-f]{64}$/.test(
            input.authorization
          )
        )
      );

    case "verify":

      return (
        keys.length === 1 &&
        keys[0] === "code" &&
        typeof input.code === "string" &&
        /^[0-9]{6}$/.test(input.code)
      );

    case "status":
    case "enroll":
    case "cancel":

      return keys.length === 0;

  }

}

// ============================================================
// 5. Shared administrative MFA endpoint
// ============================================================

export async function handleMfaEndpoint(
  request: Request,
  endpoint: MfaEndpoint
) {

  // No endpoint access outside the isolated Test mode.

  if (!isAdminAuthEnabled()) {
    return respond("AUTH_DISABLED");
  }

  try {

    await assertAdminAuthRequest();

  } catch {

    return respond("REQUEST_REJECTED");

  }

  const input = await readBody(request);

  if (
    !input ||
    !validateInput(endpoint, input)
  ) {
    return respond("INVALID_REQUEST");
  }

  try {

    switch (endpoint) {

      case "status": {

        const result =
          await getMfaFlowStatus();

        if (result.eligibility === "denied") {
          return respond("MFA_DENIED");
        }

        return respond(
          "MFA_STATUS_AVAILABLE",
          {
            eligibility: result.eligibility,

            session: result.session,

            intermediateExpiresAt:
              result.intermediateExpiresAt,
          }
        );

      }

      case "begin": {

        const authorization =
          typeof input.authorization === "string"
            ? input.authorization
            : undefined;

        return respond(
          await initializeMfaFlow(authorization)
        );

      }

      case "enroll": {

        const result =
          await enrollAdminTotpFactor();

        if (result.code === "ENROLLMENT_CREATED") {

          // Explicitly allow only the required enrollment
          // information. Never serialize native Auth data.

          return respond(
            result.code,
            {
              qrCode: result.qrCode,

              manualSetupKey:
                result.manualSetupKey,
            }
          );

        }

        return respond(result.code);

      }

      case "verify": {

        if (typeof input.code !== "string") {
          return respond("INVALID_REQUEST");
        }

        return respond(
          await verifyMfaCode(input.code)
        );

      }

      case "cancel": {

        return respond(
          await cancelMfaFlow()
        );

      }

    }

  } catch {

    // Never disclose tokens, UUIDs, SQL errors,
    // TOTP secrets or infrastructure details.

    return respond("SERVICE_UNAVAILABLE");

  }

}
