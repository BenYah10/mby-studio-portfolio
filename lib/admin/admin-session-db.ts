/**
 * MBY Consulting - Administrative session database interface
 *
 * ADM-UI.04 / D03.04-B03-A
 * Version 1.1
 *
 * Server-side only.
 * Restricted PostgreSQL session API.
 * Verified AAL2 identities.
 * Parameterized queries.
 * Explicit response contracts.
 *
 * This module never grants access from browser-provided
 * identity claims and never accesses private tables directly.
 */

import "server-only";

import { getAdminDb } from "./admin-db";

import {
  assertVerifiedAdminIdentity,
  isAdminUuid,
  type VerifiedAdminIdentity,
} from "./auth-identity";

// ============================================================
// 1. Administrative permission contract
// ============================================================

export const ADMIN_PERMISSIONS = [
  "dashboard.read",
  "recommendations.read",
  "recommendations.review",
  "recommendations.approve",
  "recommendations.reject",
  "recommendations.publish",
  "recommendations.withdraw",
  "contacts.read",
  "contacts.manage",
  "contacts.reply",
  "infrastructure.read",
  "budget.manage",
  "history.read",
  "retention.read",
  "retention.manage",
  "security.manage",
  "administrators.manage",
  "preferences.manage_self",
] as const;

export type AdminPermission =
  typeof ADMIN_PERMISSIONS[number];

export function isAdminPermission(
  value: unknown
): value is AdminPermission {

  return (
    typeof value === "string" &&
    ADMIN_PERMISSIONS.some(
      permission => permission === value
    )
  );

}

// ============================================================
// 2. Session result contracts
// ============================================================

export type AdminSessionCreationResult =
  | "created"
  | "denied"
  | "already_used"
  | "active_session_exists";

export const ADMIN_SESSION_REVOCATION_REASONS = [
  "logout",
  "expired",
  "idle_timeout",
  "auth_session_invalid",
  "security_policy",
] as const;

export type AdminSessionRevocationReason =
  typeof ADMIN_SESSION_REVOCATION_REASONS[number];

export function isAdminSessionRevocationReason(
  value: unknown
): value is AdminSessionRevocationReason {

  return (
    typeof value === "string" &&
    ADMIN_SESSION_REVOCATION_REASONS.some(
      reason => reason === value
    )
  );

}

export type AdminSessionState = Readonly<{
  sessionId: string;
  createdAt: Date;
  expiresAt: Date;
  idleExpiresAt: Date;
  lastMfaAt: Date;
}>;

const ABSOLUTE_SESSION_MS =
  8 * 60 * 60 * 1000;

// ============================================================
// 3. Strict database response validation
// ============================================================

function requireSingleRow<T>(
  rows: readonly T[]
): T {

  if (rows.length !== 1) {
    throw new Error(
      "Unexpected administrative session response."
    );
  }

  return rows[0];

}

function requireBoolean(
  value: unknown
): boolean {

  if (typeof value !== "boolean") {
    throw new Error(
      "Invalid administrative boolean response."
    );
  }

  return value;

}

function requireUuid(
  value: unknown
): string {

  if (!isAdminUuid(value)) {
    throw new Error(
      "Invalid administrative identifier."
    );
  }

  return value;

}

function requireDate(
  value: unknown
): Date {

  const date =
    value instanceof Date
      ? new Date(value.getTime())
      : typeof value === "string"
        ? new Date(value)
        : new Date(NaN);

  if (!Number.isFinite(date.getTime())) {
    throw new Error(
      "Invalid administrative timestamp."
    );
  }

  return date;

}

// ============================================================
// 4. Create an administrative session
// ============================================================

// The operation must originate from a successful,
// server-controlled regular MFA authentication.
//
// Never accept an MFA operation ID from browser input.

export async function createAdminSession(
  identity: VerifiedAdminIdentity,
  operationId: string
): Promise<AdminSessionCreationResult> {

  assertVerifiedAdminIdentity(
    identity,
    "aal2",
    "initial"
  );

  requireUuid(operationId);

  const db = getAdminDb();

  const row = requireSingleRow(
    await db<{ result: unknown }[]>`
      SELECT mby_admin.api_create_admin_session(
        ${identity.userId}::uuid,
        ${identity.authSessionId}::uuid,
        ${operationId}::uuid
      ) AS result
    `
  );

  if (
    row.result !== "created" &&
    row.result !== "denied" &&
    row.result !== "already_used" &&
    row.result !== "active_session_exists"
  ) {
    throw new Error(
      "Unexpected session creation response."
    );
  }

  return row.result;

}

// ============================================================
// 5. Read valid administrative session metadata
// ============================================================

export async function getAdminSession(
  identity: VerifiedAdminIdentity
): Promise<AdminSessionState | null> {

  assertVerifiedAdminIdentity(
    identity,
    "aal2",
    "administrative"
  );

  const db = getAdminDb();

  const rows = await db<{
    session_id: unknown;
    created_at: unknown;
    expires_at: unknown;
    idle_expires_at: unknown;
    last_mfa_at: unknown;
  }[]>`
    SELECT *
    FROM mby_admin.api_get_admin_session(
      ${identity.userId}::uuid,
      ${identity.authSessionId}::uuid
    )
  `;

  if (rows.length === 0) {
    return null;
  }

  const row = requireSingleRow(rows);

  const sessionId = requireUuid(row.session_id);

  const createdAt = requireDate(row.created_at);

  const expiresAt = requireDate(row.expires_at);

  const idleExpiresAt =
    requireDate(row.idle_expires_at);

  const lastMfaAt = requireDate(row.last_mfa_at);

  const now = Date.now();

  const created = createdAt.getTime();
  const expires = expiresAt.getTime();
  const idleExpires = idleExpiresAt.getTime();
  const lastMfa = lastMfaAt.getTime();

  if (
    created > now + 5000 ||
    expires <= created ||
    expires - created > ABSOLUTE_SESSION_MS ||
    idleExpires <= created ||
    idleExpires > expires ||
    lastMfa < created ||
    lastMfa > now + 5000 ||
    lastMfa >= expires
  ) {
    throw new Error(
      "Invalid administrative session metadata."
    );
  }

  // Never return a session that expired while
  // the database response was in transit.

  if (
    expires <= now ||
    idleExpires <= now
  ) {
    return null;
  }

  return Object.freeze({
    sessionId,
    createdAt,
    expiresAt,
    idleExpiresAt,
    lastMfaAt,
  });

}

// ============================================================
// 6. Renew administrative activity
// ============================================================

// Call only after explicit authenticated user activity.
// Background polling must not keep a session alive.

export async function touchAdminSession(
  identity: VerifiedAdminIdentity
): Promise<boolean> {

  assertVerifiedAdminIdentity(
    identity,
    "aal2",
    "administrative"
  );

  const db = getAdminDb();

  const row = requireSingleRow(
    await db<{ result: unknown }[]>`
      SELECT mby_admin.api_touch_admin_session(
        ${identity.userId}::uuid,
        ${identity.authSessionId}::uuid
      ) AS result
    `
  );

  return requireBoolean(row.result);

}

// ============================================================
// 7. Revoke an administrative session
// ============================================================

export async function revokeAdminSession(
  identity: VerifiedAdminIdentity,
  reason: AdminSessionRevocationReason
): Promise<boolean> {

  assertVerifiedAdminIdentity(
    identity,
    "aal2",
    identity.validationContext
  );

  if (!isAdminSessionRevocationReason(reason)) {
    throw new Error(
      "Invalid administrative revocation reason."
    );
  }

  const db = getAdminDb();

  const row = requireSingleRow(
    await db<{ result: unknown }[]>`
      SELECT mby_admin.api_revoke_admin_session(
        ${identity.userId}::uuid,
        ${identity.authSessionId}::uuid,
        ${reason}::text
      ) AS result
    `
  );

  return requireBoolean(row.result);

}

// ============================================================
// 8. Authorize an administrative permission
// ============================================================

// PostgreSQL remains authoritative for RBAC and
// recent MFA requirements.
//
// Never authorize from UI state or client-side roles.

export async function authorizeAdminSession(
  identity: VerifiedAdminIdentity,
  permission: AdminPermission
): Promise<boolean> {

  assertVerifiedAdminIdentity(
    identity,
    "aal2",
    "administrative"
  );

  if (!isAdminPermission(permission)) {
    return false;
  }

  const db = getAdminDb();

  const row = requireSingleRow(
    await db<{ result: unknown }[]>`
      SELECT mby_admin.api_authorize_admin_session(
        ${identity.userId}::uuid,
        ${identity.authSessionId}::uuid,
        ${permission}::text
      ) AS result
    `
  );

  return requireBoolean(row.result);

}
