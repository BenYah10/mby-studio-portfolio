/**
 * MBY Consulting - Administrative primary authentication
 *
 * ADM-UI.04 / D03.03-C05-E05-E06
 *
 * Local TEST environment only.
 * Strict request boundary.
 * Atomic PostgreSQL rate limiting.
 * Supabase native CAPTCHA validation.
 * Verified administrative identity.
 *
 * This phase persists only an encrypted intermediate MFA session
 * and never grants administrative dashboard access.
 */

import {
  authenticateForMfa,
} from "@/lib/admin/mfa-primary-auth";
import { NextResponse } from "next/server";

import {

  isAdminAuthEnabled,
} from "@/lib/admin/auth-config";

import {
  assertAdminAuthRequest,
} from "@/lib/admin/auth-client";

import {
  checkAdminLoginRateLimit,
  normalizeAdminEmail,
} from "@/lib/admin/login-rate-limit";



export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ============================================================
// 1. Response contract
// ============================================================

type ResponseCode =
  | "AUTH_DISABLED"
  | "REQUEST_REJECTED"
  | "INVALID_REQUEST"
  | "AUTH_FAILED"
  | "RATE_LIMITED"
  | "SERVICE_UNAVAILABLE"
  | "MFA_REQUIRED"
  | "MFA_FLOW_EXISTS";

function respond(
  status: number,
  code: ResponseCode
) {
  return NextResponse.json(
    { code },
    {
      status,
      headers: {
        "Cache-Control": "no-store, private",
        "Pragma": "no-cache",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex, nofollow",
      },
    }
  );
}

// ============================================================
// 2. Bounded request validation
// ============================================================

const MAX_BODY_BYTES = 8192;
type LoginInput = {
  email: string;
  password: string;
  captchaToken: string;
};

async function readLoginInput(
  request: Request
): Promise<LoginInput | null> {

  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();

  if (contentType !== "application/json") {
    return null;
  }

  const contentLength =
    request.headers.get("content-length");

  if (
    contentLength !== null &&
    (
      !/^\d+$/.test(contentLength) ||
      Number(contentLength) > MAX_BODY_BYTES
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

      const { done, value } = await reader.read();

      if (done) break;

      total += value.byteLength;

      if (total > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }

      chunks.push(value);
    }

    const raw = Buffer.concat(chunks, total);

    const body: unknown = JSON.parse(
      new TextDecoder("utf-8", {
        fatal: true,
      }).decode(raw)
    );

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return null;
    }

    const input = body as Record<string, unknown>;

    if (
      Object.keys(input).length !== 3 ||
      typeof input.email !== "string" ||
      typeof input.password !== "string" ||
      typeof input.captchaToken !== "string"
    ) {
      return null;
    }

    if (
      input.email.length > 254 ||
      input.password.length === 0 ||
      Buffer.byteLength(input.password, "utf8") > 1024 ||
      input.captchaToken.length === 0 ||
      input.captchaToken.length > 2048 ||
      /\s/.test(input.captchaToken)
    ) {
      return null;
    }

    return {
      email: normalizeAdminEmail(input.email),

      // Never trim or transform passwords.
      password: input.password,

      captchaToken: input.captchaToken,
    };

  } catch {

    return null;

  } finally {

    reader.releaseLock();

  }
}

// ============================================================
// 3. Primary authentication endpoint
// ============================================================

export async function POST(request: Request) {

  // 3.1 - Fail closed outside the authorized TEST mode.

  if (!isAdminAuthEnabled()) {
    return respond(404, "AUTH_DISABLED");
  }

  try {

    await assertAdminAuthRequest();

  } catch {

    return respond(403, "REQUEST_REJECTED");

  }

  // 3.2 - Validate the request before database access.

  const input = await readLoginInput(request);

  if (!input) {
    return respond(400, "INVALID_REQUEST");
  }

  // 3.3 - Atomic administrative rate limiting.

  const rateLimit =
    await checkAdminLoginRateLimit(input.email);

  if (rateLimit === "denied") {
    return respond(429, "RATE_LIMITED");
  }

  if (rateLimit !== "allowed") {
    return respond(503, "SERVICE_UNAVAILABLE");
  }

  // 3.4 - Establish a verified intermediate MFA session.
  // The dashboard remains inaccessible.

  try {

    const result =
      await authenticateForMfa(input);

    return respond(
      result.status,
      result.code
    );

  } catch {

    return respond(
      503,
      "SERVICE_UNAVAILABLE"
    );

  }

}
