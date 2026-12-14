/**
 * MBY Consulting - Primary authentication MFA transition
 *
 * ADM-UI.04 / D03.03-D02-C04-A
 *
 * Server-side only.
 * Verified AAL1 identity.
 * Administrative eligibility validation.
 * Encrypted intermediate session persistence.
 * Local TEST isolation.
 *
 * Does not authorize administrative dashboard access.
 */

import "server-only";

import { cookies } from "next/headers";

import {
  getAdminMfaCookieName,
  decryptIntermediateMfaSession,
} from "./mfa-session-crypto";

import {
  assertAdminAuthRequest,
} from "./auth-client";

import {
  verifyAdminIdentity,
} from "./auth-identity";

import {
  getAdminEligibility,
} from "./mfa-db";

import {
  createIntermediateAuthClient,
  writeIntermediateMfaCookie,
  clearIntermediateMfaCookie,
} from "./mfa-session";

// ============================================================
// 1. Primary MFA transition contract
// ============================================================

export type PrimaryMfaInput = Readonly<{
  email: string;
  password: string;
  captchaToken: string;
}>;

export type PrimaryMfaResult =
  | Readonly<{
      status: 200;
      code: "MFA_REQUIRED" | "MFA_FLOW_EXISTS";
    }>
  | Readonly<{
      status: 401;
      code: "AUTH_FAILED";
    }>
  | Readonly<{
      status: 429;
      code: "RATE_LIMITED";
    }>
  | Readonly<{
      status: 503;
      code: "SERVICE_UNAVAILABLE";
    }>;

// ============================================================
// 2. Establish a verified intermediate Auth session
// ============================================================

// Caller must validate the request body and enforce
// the existing PostgreSQL primary login rate limiter
// before calling this function.

export async function authenticateForMfa(
  input: PrimaryMfaInput
): Promise<PrimaryMfaResult> {

  let client:
    | ReturnType<typeof createIntermediateAuthClient>
    | undefined;

  // Reject replacement of an existing MFA flow.
  // This check occurs before creating another native session.

  try {

    await assertAdminAuthRequest();

    const store = await cookies();

    const existingCookies =
      store.getAll(getAdminMfaCookieName());

    if (existingCookies.length > 0) {

      let validEnvelope = false;

      if (existingCookies.length === 1) {

        try {

          decryptIntermediateMfaSession(
            existingCookies[0].value
          );

          validEnvelope = true;

        } catch {

          validEnvelope = false;

        }

      }

      if (validEnvelope) {

        // Preserve the existing encrypted flow.
        // Native authorization is still checked by
        // the MFA endpoints.

        return {
          status: 200,
          code: "MFA_FLOW_EXISTS",
        };

      }

      // An invalid or expired envelope cannot be
      // trusted for native session identification.
      // Clear only the local cookie.
      //
      // This does not claim to revoke the native
      // Auth session. SQL lifetime enforcement
      // and maintenance recovery remain mandatory.

      await clearIntermediateMfaCookie();

    }

  } catch {

    return {
      status: 503,
      code: "SERVICE_UNAVAILABLE",
    };

  }

  let nativeSessionCreated = false;

  let retainSession = false;

  let result: PrimaryMfaResult = {
    status: 503,
    code: "SERVICE_UNAVAILABLE",
  };

  try {

    await assertAdminAuthRequest();

    // Do not overwrite an existing intermediate flow
    // until its lifecycle has been handled.

    // No previous intermediate cookie is replaced here.

    client =
      createIntermediateAuthClient();

    const authentication =
      await client.auth.signInWithPassword({
        email: input.email,
        password: input.password,
        options: {
          captchaToken: input.captchaToken,
        },
      });

    nativeSessionCreated =
      Boolean(authentication.data.session);

    if (authentication.error) {

      if (authentication.error.status === 429) {

        result = {
          status: 429,
          code: "RATE_LIMITED",
        };

      } else if (
        authentication.error.status !== undefined &&
        authentication.error.status < 500
      ) {

        result = {
          status: 401,
          code: "AUTH_FAILED",
        };

      }

    } else if (
      authentication.data.session &&
      authentication.data.user
    ) {

      const identity =
        await verifyAdminIdentity(
          client,
          authentication.data.session.access_token,
          "aal1"
        );

      if (
        identity.userId !==
          authentication.data.user.id
      ) {
        throw new Error("Primary identity binding rejected.");
      }

      const eligibility =
        await getAdminEligibility(identity);

      if (eligibility === "denied") {

        result = {
          status: 401,
          code: "AUTH_FAILED",
        };

      } else {

        await writeIntermediateMfaCookie(
          authentication.data.session,
          identity
        );

        // Only a successfully persisted, verified
        // intermediate session may survive this request.

        retainSession = true;

        result = {
          status: 200,
          code: "MFA_REQUIRED",
        };

      }

    }

  } catch {

    result = {
      status: 503,
      code: "SERVICE_UNAVAILABLE",
    };

  } finally {

    if (!retainSession) {

      if (
        client &&
        nativeSessionCreated
      ) {

        try {

          const { error } =
            await client.auth.signOut({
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

      try {

        await clearIntermediateMfaCookie();

      } catch {

        result = {
          status: 503,
          code: "SERVICE_UNAVAILABLE",
        };

      }

    }

  }

  return result;

}
