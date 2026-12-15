/**
 * MBY Consulting - Recommendation detail database API.
 *
 * Restricted administrative database connection.
 * Verified administrative AAL2 identity required.
 */

import "server-only";
import { getAdminEnvironment } from "./admin-environment";


import { getAdminDb } from "./admin-db";

import {
  assertVerifiedAdminIdentity,
  isAdminUuid,
  type VerifiedAdminIdentity,
} from "./auth-identity";

import {
  parseRecommendationDetail,
  type RecommendationDetail,
} from "./admin-recommendation-detail-contract";

export async function getRecommendationDetail(
  identity: VerifiedAdminIdentity,
  submissionId: string
): Promise<RecommendationDetail | null> {

  assertVerifiedAdminIdentity(
    identity,
    "aal2",
    "administrative"
  );

  if (!isAdminUuid(submissionId)) {
    throw new Error("Invalid submission identifier");
  }

  const sql = getAdminDb();

  const rows = await sql`
    SELECT
      mby_admin.api_get_recommendation_detail(
        ${identity.userId}::uuid,
        ${identity.authSessionId}::uuid,
        ${submissionId}::uuid
      ) AS detail
  `;

  if (rows.length !== 1) {
    throw new Error("Invalid detail response");
  }

  if (rows[0].detail === null) {
    return null;
  }

  const result =
    parseRecommendationDetail(
      rows[0].detail, getAdminEnvironment().environment
    );

  if (
    result.submission.id.toLowerCase() !==
      submissionId.toLowerCase()
  ) {
    throw new Error("Submission identity mismatch");
  }

  return result;

}
