/**
 * MBY Consulting - Administrative credential database interface.
 *
 * Provides controlled access to encrypted credential envelopes.
 * No direct table access and no plaintext token persistence.
 */

import "server-only";

import { getAdminDb } from "./admin-db";

import {
  isAdminAuthEnabled
} from "./auth-config";

import {
  assertVerifiedAdminIdentity,
  isAdminUuid,
  type VerifiedAdminIdentity
} from "./auth-identity";

const HASH_PATTERN = /^[0-9a-f]{64}$/;

const ENVELOPE_PATTERN =
  /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

const MAX_VERSION = 2147483647;
const MAX_SESSION_MS = 8 * 60 * 60 * 1000;

type DatabaseRow = Record<string, unknown>;

export type AdminCredentialRecord = Readonly<{
  userId: string;
  authSessionId: string;
  sessionId: string;
  ciphertext: string;
  version: number;
  expiresAt: Date;
  idleExpiresAt: Date;
}>;

export type AdminCredentialLookup =
  | {
      result: "available";
      credentials: AdminCredentialRecord;
    }
  | {
      result: "denied" | "busy" | "restart_required";
    };

export type AdminRefreshReservation =
  | {
      result: "reserved";
      refreshId: string;
    }
  | {
      result:
        | "denied"
        | "busy"
        | "stale"
        | "restart_required";
    };

/**
 * Local TEST environment guard.
 */
function assertEnabled(): void {

  if (!isAdminAuthEnabled()) {
    throw new Error("Administrative credential access unavailable");
  }

}

/**
 * Strict input and database response validation.
 */
function requireHash(value: unknown): string {

  if (
    typeof value !== "string" ||
    !HASH_PATTERN.test(value)
  ) {
    throw new Error("Invalid credential handle hash");
  }

  return value;

}

function requireUuid(value: unknown): string {

  if (
    typeof value !== "string" ||
    !isAdminUuid(value)
  ) {
    throw new Error("Invalid credential identifier");
  }

  return value;

}

function requireCiphertext(value: unknown): string {

  if (
    typeof value !== "string" ||
    value.length < 45 ||
    value.length > 65536 ||
    !ENVELOPE_PATTERN.test(value)
  ) {
    throw new Error("Invalid encrypted credential envelope");
  }

  return value;

}

function requireVersion(
  value: unknown,
  rotation = false
): number {

  let parsed: number;

  if (typeof value === "number") {

    parsed = value;

  } else if (
    typeof value === "string" &&
    /^[1-9][0-9]{0,9}$/.test(value)
  ) {

    parsed = Number(value);

  } else if (
    typeof value === "bigint" &&
    value >= BigInt(1) &&
    value <= BigInt(MAX_VERSION)
  ) {

    parsed = Number(value);

  } else {

    throw new Error("Invalid credential version");

  }

  if (
    !Number.isSafeInteger(parsed) ||
    parsed < 1 ||
    parsed > MAX_VERSION ||
    (rotation && parsed >= MAX_VERSION)
  ) {
    throw new Error("Invalid credential version");
  }

  return parsed;

}

function requireDate(value: unknown): Date {

  const date =
    value instanceof Date
      ? new Date(value.getTime())
      : typeof value === "string"
        ? new Date(value)
        : new Date(Number.NaN);

  if (!Number.isFinite(date.getTime())) {
    throw new Error("Invalid credential expiration");
  }

  return date;

}

function requireSingleRow(
  rows: readonly DatabaseRow[]
): DatabaseRow {

  if (
    !Array.isArray(rows) ||
    rows.length !== 1 ||
    !rows[0] ||
    typeof rows[0] !== "object" ||
    Array.isArray(rows[0])
  ) {
    throw new Error("Invalid credential database response");
  }

  return rows[0];

}

function requireBoolean(value: unknown): boolean {

  if (typeof value !== "boolean") {
    throw new Error("Invalid credential operation response");
  }

  return value;

}

/**
 * Persist the initial encrypted credential envelope.
 *
 * Requires a fresh verified AAL2 identity.
 * The SQL function independently checks successful MFA.
 */
export async function storeAdminCredentials(
  identity: VerifiedAdminIdentity,
  handleHash: string,
  ciphertext: string
): Promise<boolean> {

  assertEnabled();

  assertVerifiedAdminIdentity(
    identity,
    "aal2",
    "initial"
  );

  const hash = requireHash(handleHash);
  const envelope = requireCiphertext(ciphertext);

  const sql = getAdminDb();

  const rows = await sql`
    SELECT mby_admin.api_store_admin_credentials(
      ${identity.userId}::uuid,
      ${identity.authSessionId}::uuid,
      ${hash}::text,
      ${envelope}::text
    ) AS result
  `;

  return requireBoolean(
    requireSingleRow(rows).result
  );

}

/**
 * Retrieve credentials by the hash of an opaque cookie.
 *
 * This function returns encrypted material only.
 * The calling service must decrypt it and independently
 * verify the native Supabase identity before authorization.
 */
export async function getAdminCredentials(
  handleHash: string
): Promise<AdminCredentialLookup> {

  assertEnabled();

  const hash = requireHash(handleHash);

  const sql = getAdminDb();

  const rows = await sql`
    SELECT *
    FROM mby_admin.api_get_admin_credentials(
      ${hash}::text
    )
  `;

  const row = requireSingleRow(rows);

  const result = row.result_code;

  if (
    result === "denied" ||
    result === "busy" ||
    result === "restart_required"
  ) {

    const privateFields = [
      "admin_user_id",
      "auth_session_id",
      "session_id",
      "credential_ciphertext",
      "credential_version",
      "expires_at",
      "idle_expires_at"
    ];

    if (
      privateFields.some(
        field => row[field] !== null
      )
    ) {
      throw new Error("Unexpected denied credential response");
    }

    return { result };

  }

  if (result !== "available") {
    throw new Error("Unknown credential lookup result");
  }

  const userId = requireUuid(row.admin_user_id);

  const authSessionId =
    requireUuid(row.auth_session_id);

  const sessionId = requireUuid(row.session_id);

  const ciphertext =
    requireCiphertext(row.credential_ciphertext);

  const version =
    requireVersion(row.credential_version);

  const expiresAt =
    requireDate(row.expires_at);

  const idleExpiresAt =
    requireDate(row.idle_expires_at);

  const now = Date.now();

  if (
    idleExpiresAt.getTime() > expiresAt.getTime() ||
    expiresAt.getTime() > now + MAX_SESSION_MS
  ) {
    throw new Error("Invalid credential lifetime");
  }

  if (
    expiresAt.getTime() <= now ||
    idleExpiresAt.getTime() <= now
  ) {
    // The SQL response was available, but its deadline
    // elapsed before application processing.
    //
    // Never represent this as confirmed SQL revocation.
    // Access fails closed; explicit logout must still
    // attempt handle-based revocation.

    throw new Error(
      "Credential deadline elapsed during retrieval"
    );
  }

  return {
    result: "available",
    credentials: Object.freeze({
      userId,
      authSessionId,
      sessionId,
      ciphertext,
      version,
      expiresAt,
      idleExpiresAt
    })
  };

}

/**
 * Reserve a single refresh operation.
 *
 * The database performs concurrency control.
 */
export async function reserveAdminRefresh(
  handleHash: string,
  expectedVersion: number
): Promise<AdminRefreshReservation> {

  assertEnabled();

  const hash = requireHash(handleHash);

  const version =
    requireVersion(expectedVersion, true);

  const sql = getAdminDb();

  const rows = await sql`
    SELECT *
    FROM mby_admin.api_reserve_admin_refresh(
      ${hash}::text,
      ${version}::bigint
    )
  `;

  const row = requireSingleRow(rows);

  const result = row.result_code;

  if (result === "reserved") {

    return {
      result,
      refreshId: requireUuid(row.refresh_id)
    };

  }

  if (
    result === "denied" ||
    result === "busy" ||
    result === "stale" ||
    result === "restart_required"
  ) {

    if (row.refresh_id !== null) {
      throw new Error("Unexpected refresh identifier");
    }

    return { result };

  }

  throw new Error("Unknown refresh reservation result");

}

/**
 * Atomically replace a credential envelope.
 *
 * Call only after independently verifying the new
 * native AAL2 identity and encrypting the new tokens.
 */
export async function completeAdminRefresh(
  handleHash: string,
  refreshId: string,
  expectedVersion: number,
  ciphertext: string
): Promise<boolean> {

  assertEnabled();

  const hash = requireHash(handleHash);
  const id = requireUuid(refreshId);

  const version =
    requireVersion(expectedVersion, true);

  const envelope = requireCiphertext(ciphertext);

  const sql = getAdminDb();

  const rows = await sql`
    SELECT mby_admin.api_complete_admin_refresh(
      ${hash}::text,
      ${id}::uuid,
      ${version}::bigint,
      ${envelope}::text
    ) AS result
  `;

  return requireBoolean(
    requireSingleRow(rows).result
  );

}

/**
 * Abort an uncertain refresh.
 *
 * The SQL function revokes the administrative session
 * and clears the stored credential envelope.
 */
export async function abortAdminRefresh(
  handleHash: string,
  refreshId: string,
  expectedVersion: number
): Promise<boolean> {

  assertEnabled();

  const hash = requireHash(handleHash);
  const id = requireUuid(refreshId);

  const version =
    requireVersion(expectedVersion);

  const sql = getAdminDb();

  const rows = await sql`
    SELECT mby_admin.api_abort_admin_refresh(
      ${hash}::text,
      ${id}::uuid,
      ${version}::bigint
    ) AS result
  `;

  return requireBoolean(
    requireSingleRow(rows).result
  );

}

/**
 * Revoke the administrative session bound to an opaque
 * cookie handle hash, independently of JWT validity.
 *
 * PostgreSQL serializes revocation against refresh
 * operations and clears all stored credentials.
 *
 * False means no matching unrevoked handle was found.
 * It must not be interpreted as confirmed revocation.
 */
export async function revokeAdminSessionByHandle(
  handleHash: string
): Promise<boolean> {

  assertEnabled();

  const hash = requireHash(handleHash);

  const sql = getAdminDb();

  const rows = await sql`
    SELECT mby_admin.api_revoke_admin_session_by_handle(
      ${hash}::text
    ) AS result
  `;

  return requireBoolean(
    requireSingleRow(rows).result
  );

}
