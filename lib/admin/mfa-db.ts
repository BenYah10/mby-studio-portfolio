/**
 * MBY Consulting - Administrative MFA database interface
 *
 * ADM-UI.04 / D03.03-D02-B02
 *
 * Server-side only.
 * Restricted PostgreSQL application functions.
 * Parameterized queries and validated result contracts.
 * No direct access to private tables.
 *
 * Native Auth and browser session management belong
 * to the administrative MFA service.
 */

import "server-only";

import { createHash } from "node:crypto";

import { getAdminDb } from "./admin-db";

import {
  assertVerifiedAdminIdentity,
  isAdminUuid,
  type VerifiedAdminIdentity,
} from "./auth-identity";

// ============================================================
// 1. Database result contracts
// ============================================================

export type AdminEligibility =
  | "active"
  | "pending_mfa"
  | "denied";

export type MfaPurpose =
  | "initial_enrollment"
  | "authentication";

export type MfaBeginResult =
  | MfaPurpose
  | "denied"
  | "rate_limited";

export type MfaSessionStatus =
  | "open"
  | "expired"
  | "revoked"
  | "completed"
  | "denied";

export type MfaSessionState = Readonly<{
  purpose: MfaPurpose;
  status: MfaSessionStatus;
  attemptsRemaining: number;
  expiresAt: Date;
}>;

export type MfaReservation =
  | Readonly<{
      code: "allowed";
      operationId: string;
      factorId: string;
    }>
  | Readonly<{
      code:
        | "denied"
        | "busy"
        | "expired"
        | "rate_limited"
        | "restart_required";
    }>;

// ============================================================
// 2. Strict database response validation
// ============================================================

function requireSingleRow<T>(
  rows: readonly T[]
): T {

  if (rows.length !== 1) {
    throw new Error("Unexpected administrative database response.");
  }

  return rows[0];

}

function requireBoolean(
  value: unknown
): boolean {

  if (typeof value !== "boolean") {
    throw new Error("Unexpected administrative boolean response.");
  }

  return value;

}

function requireUuid(
  value: unknown
): string {

  if (!isAdminUuid(value)) {
    throw new Error("Invalid administrative identifier.");
  }

  return value;

}

// ============================================================
// 3. Enrollment authorization hashing
// ============================================================

// Authorization format:
// 32 cryptographically random bytes encoded as 64 lowercase
// hexadecimal characters.
//
// Maintenance issuance must use the same SHA-256 contract.
// Never log or store the original authorization.

function hashEnrollmentAuthorization(
  authorization: string
): string {

  if (!/^[0-9a-f]{64}$/.test(authorization)) {
    throw new Error("Invalid enrollment authorization.");
  }

  return createHash("sha256")
    .update(authorization, "utf8")
    .digest("hex");

}

// ============================================================
// 4. Administrative eligibility
// ============================================================

export async function getAdminEligibility(
  identity: VerifiedAdminIdentity
): Promise<AdminEligibility> {

  assertVerifiedAdminIdentity(identity);

  const db = getAdminDb();

  const row = requireSingleRow(
    await db<{ result: unknown }[]>`
      SELECT mby_admin.get_identity_eligibility(
        ${identity.userId}::uuid
      ) AS result
    `
  );

  if (
    row.result !== "active" &&
    row.result !== "pending_mfa" &&
    row.result !== "denied"
  ) {
    throw new Error("Unexpected administrative eligibility.");
  }

  return row.result;

}

// ============================================================
// 5. Open the authorized intermediate MFA session
// ============================================================

export async function beginAdminMfaSession(
  identity: VerifiedAdminIdentity,
  authorization?: string
): Promise<MfaBeginResult> {

  assertVerifiedAdminIdentity(identity, "aal1");

  const authorizationHash =
    authorization === undefined
      ? null
      : hashEnrollmentAuthorization(authorization);

  const db = getAdminDb();

  const row = requireSingleRow(
    await db<{ result: unknown }[]>`
      SELECT mby_admin.api_begin_mfa_session(
        ${identity.userId}::uuid,
        ${identity.authSessionId}::uuid,
        ${authorizationHash}::text
      ) AS result
    `
  );

  if (
    row.result !== "initial_enrollment" &&
    row.result !== "authentication" &&
    row.result !== "denied" &&
    row.result !== "rate_limited"
  ) {
    throw new Error("Unexpected MFA initialization response.");
  }

  return row.result;

}

// ============================================================
// 6. Read the intermediate MFA session
// ============================================================

export async function getAdminMfaSession(
  identity: VerifiedAdminIdentity
): Promise<MfaSessionState | null> {

  assertVerifiedAdminIdentity(identity, "aal1");

  const db = getAdminDb();

  const rows = await db<{
    purpose: unknown;
    session_status: unknown;
    attempts_remaining: unknown;
    expires_at: unknown;
  }[]>`
    SELECT *
    FROM mby_admin.api_get_mfa_session(
      ${identity.userId}::uuid,
      ${identity.authSessionId}::uuid
    )
  `;

  if (rows.length === 0) {
    return null;
  }

  const row = requireSingleRow(rows);

  if (
    (
      row.purpose !== "initial_enrollment" &&
      row.purpose !== "authentication"
    ) ||
    (
      row.session_status !== "open" &&
      row.session_status !== "expired" &&
      row.session_status !== "revoked" &&
      row.session_status !== "completed" &&
      row.session_status !== "denied"
    ) ||
    typeof row.attempts_remaining !== "number" ||
    !Number.isInteger(row.attempts_remaining) ||
    row.attempts_remaining < 0 ||
    row.attempts_remaining > 5
  ) {
    throw new Error("Unexpected MFA session metadata.");
  }

  const expiresAt =
    row.expires_at instanceof Date
      ? new Date(row.expires_at.getTime())
      : typeof row.expires_at === "string"
        ? new Date(row.expires_at)
        : new Date(NaN);

  if (!Number.isFinite(expiresAt.getTime())) {
    throw new Error("Invalid MFA expiration date.");
  }

  const status =
    row.session_status === "open" &&
    expiresAt.getTime() <= Date.now()
      ? "expired"
      : row.session_status;

  return {
    purpose: row.purpose,
    status,
    attemptsRemaining:
      status === "open"
        ? row.attempts_remaining
        : 0,
    expiresAt,
  };

}

// ============================================================
// 7. Register a factor returned by Supabase Auth
// ============================================================

export async function registerAdminMfaFactor(
  identity: VerifiedAdminIdentity,
  factorId: string
): Promise<boolean> {

  assertVerifiedAdminIdentity(identity, "aal1");

  requireUuid(factorId);

  const db = getAdminDb();

  const row = requireSingleRow(
    await db<{ result: unknown }[]>`
      SELECT mby_admin.api_register_mfa_factor(
        ${identity.userId}::uuid,
        ${identity.authSessionId}::uuid,
        ${factorId}::uuid
      ) AS result
    `
  );

  return requireBoolean(row.result);

}

// ============================================================
// 8. Resolve the authorized native factor
// ============================================================

export async function getExpectedAdminMfaFactor(
  identity: VerifiedAdminIdentity
): Promise<string | null> {

  assertVerifiedAdminIdentity(identity, "aal1");

  const db = getAdminDb();

  const row = requireSingleRow(
    await db<{ result: unknown }[]>`
      SELECT mby_admin.api_get_expected_mfa_factor(
        ${identity.userId}::uuid,
        ${identity.authSessionId}::uuid
      ) AS result
    `
  );

  return row.result === null
    ? null
    : requireUuid(row.result);

}

// ============================================================
// 9. Reserve and consume one verification attempt
// ============================================================

export async function reserveAdminMfaVerification(
  identity: VerifiedAdminIdentity
): Promise<MfaReservation> {

  assertVerifiedAdminIdentity(identity, "aal1");

  const db = getAdminDb();

  const row = requireSingleRow(
    await db<{
      result_code: unknown;
      operation_id: unknown;
      expected_factor_id: unknown;
    }[]>`
      SELECT *
      FROM mby_admin.api_reserve_mfa_verification(
        ${identity.userId}::uuid,
        ${identity.authSessionId}::uuid
      )
    `
  );

  if (row.result_code === "allowed") {

    return {
      code: "allowed",
      operationId: requireUuid(row.operation_id),
      factorId: requireUuid(row.expected_factor_id),
    };

  }

  if (
    (
      row.result_code === "denied" ||
      row.result_code === "busy" ||
      row.result_code === "expired" ||
      row.result_code === "rate_limited" ||
      row.result_code === "restart_required"
    ) &&
    row.operation_id === null &&
    row.expected_factor_id === null
  ) {
    return { code: row.result_code };
  }

  throw new Error("Unexpected MFA reservation response.");

}

// ============================================================
// 10. Bind a server-created Auth challenge
// ============================================================

export async function bindAdminMfaChallenge(
  identity: VerifiedAdminIdentity,
  operationId: string,
  challengeId: string
): Promise<boolean> {

  assertVerifiedAdminIdentity(identity, "aal1");

  requireUuid(operationId);
  requireUuid(challengeId);

  const db = getAdminDb();

  const row = requireSingleRow(
    await db<{ result: unknown }[]>`
      SELECT mby_admin.api_bind_mfa_challenge(
        ${identity.userId}::uuid,
        ${identity.authSessionId}::uuid,
        ${operationId}::uuid,
        ${challengeId}::uuid
      ) AS result
    `
  );

  return requireBoolean(row.result);

}

// ============================================================
// 11. Complete a verified MFA operation
// ============================================================

// Call only after successful server-side MFA verification.
// Both identities must originate from the same server flow.

export async function completeAdminMfaVerification(
  previousIdentity: VerifiedAdminIdentity,
  verifiedIdentity: VerifiedAdminIdentity,
  operationId: string
): Promise<boolean> {

  assertVerifiedAdminIdentity(
    previousIdentity,
    "aal1"
  );

  assertVerifiedAdminIdentity(
    verifiedIdentity,
    "aal2"
  );

  if (
    previousIdentity.userId !== verifiedIdentity.userId ||
    previousIdentity.authSessionId !==
      verifiedIdentity.authSessionId ||
    previousIdentity.primaryAuthenticatedAt !==
      verifiedIdentity.primaryAuthenticatedAt ||
    verifiedIdentity.mfaAuthenticatedAt === null ||
    verifiedIdentity.mfaAuthenticatedAt <
      previousIdentity.primaryAuthenticatedAt
  ) {
    throw new Error("MFA session binding rejected.");
  }

  requireUuid(operationId);

  const db = getAdminDb();

  const row = requireSingleRow(
    await db<{ result: unknown }[]>`
      SELECT mby_admin.api_complete_mfa_verification(
        ${verifiedIdentity.userId}::uuid,
        ${verifiedIdentity.authSessionId}::uuid,
        ${operationId}::uuid
      ) AS result
    `
  );

  return requireBoolean(row.result);

}

// ============================================================
// 12. Close a failed verification operation
// ============================================================

export async function failAdminMfaVerification(
  identity: VerifiedAdminIdentity,
  operationId: string,
  uncertain = true
): Promise<boolean> {

  assertVerifiedAdminIdentity(identity);

  requireUuid(operationId);

  if (typeof uncertain !== "boolean") {
    throw new Error("Invalid verification outcome.");
  }

  const db = getAdminDb();

  const row = requireSingleRow(
    await db<{ result: unknown }[]>`
      SELECT mby_admin.api_fail_mfa_verification(
        ${identity.userId}::uuid,
        ${identity.authSessionId}::uuid,
        ${operationId}::uuid,
        ${uncertain}::boolean
      ) AS result
    `
  );

  return requireBoolean(row.result);

}

// ============================================================
// 13. Cancel the intermediate MFA session
// ============================================================

export async function cancelAdminMfaSession(
  identity: VerifiedAdminIdentity
): Promise<boolean> {

  assertVerifiedAdminIdentity(identity);

  const db = getAdminDb();

  const row = requireSingleRow(
    await db<{ result: unknown }[]>`
      SELECT mby_admin.api_cancel_mfa_session(
        ${identity.userId}::uuid,
        ${identity.authSessionId}::uuid
      ) AS result
    `
  );

  return requireBoolean(row.result);

}


// ============================================================
// 14. Reserve initial native TOTP enrollment
// ============================================================

export type MfaEnrollmentReservation =
  | "allowed"
  | "denied"
  | "expired"
  | "already_reserved";

export async function reserveAdminMfaEnrollment(
  identity: VerifiedAdminIdentity
): Promise<MfaEnrollmentReservation> {

  assertVerifiedAdminIdentity(identity, "aal1");

  const db = getAdminDb();

  const row = requireSingleRow(
    await db<{ result: unknown }[]>`
      SELECT mby_admin.api_reserve_mfa_enrollment(
        ${identity.userId}::uuid,
        ${identity.authSessionId}::uuid
      ) AS result
    `
  );

  if (
    row.result !== "allowed" &&
    row.result !== "denied" &&
    row.result !== "expired" &&
    row.result !== "already_reserved"
  ) {
    throw new Error("Unexpected enrollment reservation response.");
  }

  return row.result;

}
