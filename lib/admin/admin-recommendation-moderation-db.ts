/**
 * MBY Consulting - Restricted moderation database interface.
 *
 * Business operations remain atomic inside PostgreSQL.
 */

import "server-only";

import { getAdminDb } from "./admin-db";

import {
  assertVerifiedAdminIdentity,
  type VerifiedAdminIdentity,
} from "./auth-identity";

import {
  isModerationUuid,
  parseModerationRequest,
  parsePublicationPreview,
  type ModerationRequest,
} from "./admin-recommendation-moderation-contract";

export async function previewRecommendation(
  identity: VerifiedAdminIdentity,
  submissionId: string
) {

  assertVerifiedAdminIdentity(
    identity,
    "aal2",
    "administrative"
  );

  if (!isModerationUuid(submissionId)) {
    throw new Error("Invalid submission identifier");
  }

  const sql = getAdminDb();

  const rows = await sql`
    SELECT mby_admin.api_preview_recommendation(
      ${identity.userId}::uuid,
      ${identity.authSessionId}::uuid,
      ${submissionId}::uuid
    ) AS result
  `;

  if (rows.length !== 1) {
    throw new Error("Unexpected preview response");
  }

  const preview = parsePublicationPreview(
    rows[0].result
  );

  if (
    preview.submissionId.toLowerCase() !==
    submissionId.toLowerCase()
  ) {
    throw new Error("Preview identity mismatch");
  }

  return preview;

}

export async function moderateRecommendation(
  identity: VerifiedAdminIdentity,
  input: ModerationRequest
) {

  assertVerifiedAdminIdentity(
    identity,
    "aal2",
    "administrative"
  );

  const r = parseModerationRequest(input);

  if (!r) {
    throw new Error("Invalid moderation request");
  }

  const sql = getAdminDb();

  const rows = await sql`
    SELECT mby_admin.api_moderate_recommendation(
      ${identity.userId}::uuid,
      ${identity.authSessionId}::uuid,
      ${r.submissionId}::uuid,
      ${r.action}::text,
      ${r.expectedStatus}::text,
      ${r.expectedUpdatedAt}::timestamptz,
      ${r.confirmed}::boolean,
      ${sql.json(r.checks)}::jsonb,
      ${r.reason}::text,
      ${r.previewFingerprint}::text
    ) AS result
  `;

  if (rows.length !== 1) {
    throw new Error("Unexpected moderation response");
  }

  const result: unknown = rows[0].result;

  if (
    !result ||
    typeof result !== "object" ||
    !("result" in result) ||
    !("submissionId" in result) ||
    result.submissionId !== r.submissionId
  ) {
    throw new Error("Invalid moderation response");
  }

  if (
    result.result === "conflict" ||
    result.result === "preview_changed"
  ) {
    return { result: result.result };
  }

  const expected = {
    start_review: "under_review",
    approve: "approved",
    reject: "rejected",
    publish: "published",
    withdraw: "withdrawn",
  } as const;

  if (
    result.result !== "success" ||
    !("action" in result) ||
    result.action !== r.action ||
    !("status" in result) ||
    result.status !== expected[r.action]
  ) {
    throw new Error("Unexpected moderation state");
  }

  return {
    result: "success" as const,
    status: expected[r.action],
  };

}
