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
 * This phase does not persist browser sessions
 * or grant administrative dashboard access.
 */

import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

import {
  getAdminAuthConfig,
  isAdminAuthEnabled,
} from "@/lib/admin/auth-config";

import {
  assertAdminAuthRequest,
} from "@/lib/admin/auth-client";

import {
  checkAdminLoginRateLimit,
  normalizeAdminEmail,
} from "@/lib/admin/login-rate-limit";

import { getAdminDb } from "@/lib/admin/admin-db";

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
  | "PRIMARY_AUTH_VERIFIED";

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
const AUTH_FETCH_TIMEOUT_MS = 10_000;

// Bound each network request and preserve cancellation signals.
const adminAuthFetch: typeof fetch = (input, init) => {
  const timeoutSignal =
    AbortSignal.timeout(AUTH_FETCH_TIMEOUT_MS);

  const existingSignal =
    init?.signal ??
    (input instanceof Request ? input.signal : undefined);

  const signal = existingSignal
    ? AbortSignal.any([existingSignal, timeoutSignal])
    : timeoutSignal;

  return fetch(input, {
    ...init,
    signal,
    cache: "no-store",
    redirect: "error",
  });
};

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

  // 3.4 - Request-scoped, non-persistent Auth client.
  // No browser cookies are created in this phase.

  try {

    const config = getAdminAuthConfig();

    const supabase = createClient(
      config.url,
      config.publishableKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
        global: {
          fetch: adminAuthFetch,
        },
      }
    );

    let result: {
      status: number;
      code: ResponseCode;
    } = {
      status: 503,
      code: "SERVICE_UNAVAILABLE",
    };

    let sessionCreated = false;

    try {

      // Supabase performs native CAPTCHA verification.
      // Do not call Cloudflare Siteverify separately.

      const { data, error } =
        await supabase.auth.signInWithPassword({
          email: input.email,
          password: input.password,
          options: {
            captchaToken: input.captchaToken,
          },
        });

      sessionCreated = Boolean(data.session);

      // Do not return early after the Auth request.
      // The final response must account for session cleanup.

      if (error) {

        if (error.status === 429) {

          result = {
            status: 429,
            code: "RATE_LIMITED",
          };

        } else if (
          error.status === undefined ||
          error.status >= 500
        ) {

          result = {
            status: 503,
            code: "SERVICE_UNAVAILABLE",
          };

        } else {

          result = {
            status: 401,
            code: "AUTH_FAILED",
          };

        }

      } else if (!data.user || !data.session) {

        result = {
          status: 503,
          code: "SERVICE_UNAVAILABLE",
        };

      } else {

        // Verify the identity with the Auth server.

        const verified =
          await supabase.auth.getUser(
            data.session.access_token
          );

        if (verified.error) {

          result = {
            status: 503,
            code: "SERVICE_UNAVAILABLE",
          };

        } else if (
          !verified.data.user ||
          verified.data.user.id !== data.user.id
        ) {

          result = {
            status: 401,
            code: "AUTH_FAILED",
          };

        } else {

          // Use only the server-verified Auth identity.

          const db = getAdminDb();

          const [row] = await db<{
            eligibility: string;
          }[]>`
            SELECT
              mby_admin.get_identity_eligibility(
                ${verified.data.user.id}::uuid
              ) AS eligibility
          `;

          if (
            row?.eligibility === "active" ||
            row?.eligibility === "pending_mfa"
          ) {

            // Primary authentication only.
            // No browser session or dashboard access.

            result = {
              status: 200,
              code: "PRIMARY_AUTH_VERIFIED",
            };

          } else if (
            row?.eligibility === "denied"
          ) {

            result = {
              status: 401,
              code: "AUTH_FAILED",
            };

          }
        }
      }

    } catch {

      result = {
        status: 503,
        code: "SERVICE_UNAVAILABLE",
      };

    } finally {

      // Revoke this temporary Auth session.
      // Do not revoke unrelated user sessions.

      if (sessionCreated) {

        try {

          const { error } =
            await supabase.auth.signOut({
              scope: "local",
            });

          if (error) {

            result = {
              status: 503,
              code: "SERVICE_UNAVAILABLE",
            };

          }

        } catch {

          result = {
            status: 503,
            code: "SERVICE_UNAVAILABLE",
          };

        }
      }
    }

    return respond(result.status, result.code);

  } catch {

    // Never disclose credentials, tokens, UUIDs,
    // database errors or internal configuration.

    return respond(
      503,
      "SERVICE_UNAVAILABLE"
    );

  }
}
