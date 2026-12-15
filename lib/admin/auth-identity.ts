/**
 * MBY Consulting - Verified administrative Auth identity
 *
 * ADM-UI.04 / D03.03-D02-B01
 *
 * Server-side only.
 * Cryptographically verified Supabase JWT claims.
 * Explicit user and session binding.
 * Local TEST environment isolation.
 *
 * Identity verification alone does not authorize
 * administrative dashboard access.
 */

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  getAdminAuthConfig,
  isAdminAuthEnabled,
} from "./auth-config";

// ============================================================
// 1. Identity contract
// ============================================================

export type AdminAssuranceLevel = "aal1" | "aal2";

export type AdminIdentityContext =
  | "initial"
  | "administrative";

const verifiedIdentityBrand: unique symbol =
  Symbol("VerifiedAdminIdentity");

export type VerifiedAdminIdentity = Readonly<{
  userId: string;
  authSessionId: string;
  aal: AdminAssuranceLevel;
  validationContext: AdminIdentityContext;
  issuedAt: number;
  primaryAuthenticatedAt: number;
  mfaAuthenticatedAt: number | null;
  expiresAt: number;
  [verifiedIdentityBrand]: true;
}>;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_PRIMARY_AUTH_AGE_SECONDS = 300;

const MAX_ADMIN_AUTH_AGE_SECONDS =
  8 * 60 * 60;

function isAuthenticationAgeValid(
  primaryAuthenticatedAt: number,
  mfaAuthenticatedAt: number | null,
  aal: AdminAssuranceLevel,
  validationContext: AdminIdentityContext,
  now: number
): boolean {

  if (
    !Number.isSafeInteger(primaryAuthenticatedAt) ||
    primaryAuthenticatedAt <= 0 ||
    primaryAuthenticatedAt > now + 5
  ) {
    return false;
  }

  if (validationContext === "initial") {

    return (
      now <
        primaryAuthenticatedAt +
        MAX_PRIMARY_AUTH_AGE_SECONDS
    );

  }

  if (validationContext !== "administrative") {
    return false;
  }

  if (
    aal !== "aal2" ||
    mfaAuthenticatedAt === null ||
    !Number.isSafeInteger(mfaAuthenticatedAt) ||
    mfaAuthenticatedAt < primaryAuthenticatedAt ||
    mfaAuthenticatedAt > now + 5
  ) {
    return false;
  }

  // Administrative identity age is an additional
  // restriction, not the authoritative session lifetime.
  // PostgreSQL must also validate absolute expiration,
  // inactivity, approved factor and native session binding.

  return (
    now <
      mfaAuthenticatedAt +
      MAX_ADMIN_AUTH_AGE_SECONDS
  );

}

/**
 * Resolve a unique, verified authentication method timestamp.
 *
 * Only call this helper with cryptographically verified claims.
 * Duplicate authentication methods are rejected.
 */
function getAuthenticationMethodTimestamp(
  amr: unknown,
  method: "password" | "totp",
  now: number,
  issuedAt: number
): number | null {

  if (
    !Array.isArray(amr) ||
    amr.length === 0 ||
    amr.length > 16
  ) {
    throw new Error("Invalid authentication method claims.");
  }

  const matches: number[] = [];

  for (const item of amr) {

    if (
      !item ||
      typeof item !== "object" ||
      Array.isArray(item)
    ) {
      throw new Error("Invalid authentication method.");
    }

    const entry =
      item as Record<string, unknown>;

    if (
      typeof entry.method !== "string" ||
      typeof entry.timestamp !== "number" ||
      !Number.isSafeInteger(entry.timestamp) ||
      entry.timestamp <= 0 ||
      entry.timestamp > now + 5 ||
      entry.timestamp > issuedAt + 5
    ) {
      throw new Error("Invalid authentication timestamp.");
    }

    if (entry.method === method) {
      matches.push(entry.timestamp);
    }

  }

  if (matches.length > 1) {
    throw new Error("Ambiguous authentication method.");
  }

  return matches[0] ?? null;

}

export function isAdminUuid(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    UUID_PATTERN.test(value)
  );
}

// ============================================================
// 2. Verified identity guard
// ============================================================

export function assertVerifiedAdminIdentity(
  identity: VerifiedAdminIdentity,
  expectedAal?: AdminAssuranceLevel,
  expectedContext: AdminIdentityContext = "initial"
): void {

  if (!isAdminAuthEnabled()) {
    throw new Error("Administrative Auth disabled.");
  }

  const now = Math.floor(Date.now() / 1000);

  if (
    !identity ||
    identity[verifiedIdentityBrand] !== true ||
    !isAdminUuid(identity.userId) ||
    !isAdminUuid(identity.authSessionId) ||
    !["aal1", "aal2"].includes(identity.aal) ||
    !Number.isSafeInteger(identity.issuedAt) ||
    !Number.isSafeInteger(identity.expiresAt) ||
    identity.issuedAt > now + 5 ||
    identity.expiresAt <= now ||
    identity.expiresAt <= identity.issuedAt ||
    !Number.isSafeInteger(
      identity.primaryAuthenticatedAt
    ) ||
    identity.primaryAuthenticatedAt > now + 5 ||
    identity.primaryAuthenticatedAt >
      identity.issuedAt + 5 ||
    identity.validationContext !== expectedContext ||
    !isAuthenticationAgeValid(
      identity.primaryAuthenticatedAt,
      identity.mfaAuthenticatedAt,
      identity.aal,
      identity.validationContext,
      now
    ) ||
    (
      identity.aal === "aal1" &&
      identity.mfaAuthenticatedAt !== null
    ) ||
    (
      identity.aal === "aal2" &&
      (
        identity.mfaAuthenticatedAt === null ||
        !Number.isSafeInteger(
          identity.mfaAuthenticatedAt
        ) ||
        identity.mfaAuthenticatedAt <
          identity.primaryAuthenticatedAt ||
        identity.mfaAuthenticatedAt > now + 5 ||
        identity.mfaAuthenticatedAt >
          identity.issuedAt + 5
      )
    ) ||
    (
      expectedAal !== undefined &&
      identity.aal !== expectedAal
    )
  ) {
    throw new Error("Administrative identity rejected.");
  }

}

// ============================================================
// 3. JWT verification and Auth identity binding
// ============================================================

export async function verifyAdminIdentity(
  supabase: SupabaseClient,
  accessToken: string,
  expectedAal: AdminAssuranceLevel,
  validationContext: AdminIdentityContext = "initial"
): Promise<VerifiedAdminIdentity> {

  if (!isAdminAuthEnabled()) {
    throw new Error("Administrative Auth disabled.");
  }

  const config = getAdminAuthConfig();

  if (
    typeof accessToken !== "string" ||
    accessToken.length === 0 ||
    accessToken.length > 16384 ||
    accessToken.split(".").length !== 3
  ) {
    throw new Error("Administrative token rejected.");
  }

  // Validate the JWT signature using the Supabase SDK.
  // Never authorize from an unverified decoded JWT.

  const claimsResult =
    await supabase.auth.getClaims(accessToken);

  if (
    claimsResult.error ||
    !claimsResult.data?.claims
  ) {
    throw new Error("Administrative token verification failed.");
  }

  const claims =
    claimsResult.data.claims as Record<string, unknown>;

  const now = Math.floor(Date.now() / 1000);

  const audienceValid =
    claims.aud === "authenticated" ||
    (
      Array.isArray(claims.aud) &&
      claims.aud.length === 1 &&
      claims.aud[0] === "authenticated"
    );

  if (
    claims.iss !== `${config.url}/auth/v1` ||
    !audienceValid ||
    claims.role !== "authenticated" ||
    !isAdminUuid(claims.sub) ||
    !isAdminUuid(claims.session_id) ||
    claims.aal !== expectedAal ||
    typeof claims.iat !== "number" ||
    typeof claims.exp !== "number" ||
    !Number.isSafeInteger(claims.iat) ||
    !Number.isSafeInteger(claims.exp) ||
    claims.iat > now + 5 ||
    claims.exp <= now ||
    claims.exp <= claims.iat ||
    (
      claims.nbf !== undefined &&
      (
        typeof claims.nbf !== "number" ||
        !Number.isSafeInteger(claims.nbf) ||
        claims.nbf > now
      )
    )
  ) {
    throw new Error("Administrative claims rejected.");
  }

  // Resolve authentication timestamps only after
  // cryptographic JWT validation.

  const primaryAuthenticatedAt =
    getAuthenticationMethodTimestamp(
      claims.amr,
      "password",
      now,
      claims.iat
    );

  const mfaAuthenticatedAt =
    getAuthenticationMethodTimestamp(
      claims.amr,
      "totp",
      now,
      claims.iat
    );

  if (
    primaryAuthenticatedAt === null ||
    !isAuthenticationAgeValid(
      primaryAuthenticatedAt,
      mfaAuthenticatedAt,
      expectedAal,
      validationContext,
      now
    ) ||
    (
      expectedAal === "aal1" &&
      mfaAuthenticatedAt !== null
    ) ||
    (
      expectedAal === "aal2" &&
      (
        mfaAuthenticatedAt === null ||
        mfaAuthenticatedAt <
          primaryAuthenticatedAt
      )
    )
  ) {
    throw new Error("Administrative authentication methods rejected.");
  }

  // Independently confirm the identity with Auth.

  const userResult =
    await supabase.auth.getUser(accessToken);

  if (
    userResult.error ||
    !userResult.data.user ||
    userResult.data.user.id !== claims.sub
  ) {
    throw new Error("Administrative user verification failed.");
  }

  const identity: VerifiedAdminIdentity = Object.freeze({
    userId: claims.sub,
    authSessionId: claims.session_id,
    aal: expectedAal,
    validationContext,
    issuedAt: claims.iat,
    primaryAuthenticatedAt,
    mfaAuthenticatedAt,
    expiresAt: claims.exp,
    [verifiedIdentityBrand]: true as const,
  });

  assertVerifiedAdminIdentity(
    identity,
    expectedAal,
    validationContext
  );

  return identity;

}
