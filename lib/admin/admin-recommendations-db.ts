/**
 * MBY Consulting - Administrative recommendation read API.
 *
 * TEST ONLY through the restricted administrative connector.
 * Verified AAL2 identity required.
 * SQL functions enforce recommendation permissions.
 */

import "server-only";

import { getAdminDb } from "./admin-db";

import {
  assertVerifiedAdminIdentity,
  isAdminUuid,
  type VerifiedAdminIdentity,
} from "./auth-identity";

export const RECOMMENDATION_STATUSES = [
  "pending",
  "under_review",
  "approved",
  "published",
  "rejected",
  "withdrawn",
] as const;

export type RecommendationStatus =
  typeof RECOMMENDATION_STATUSES[number];

export type RecommendationFilters = {
  search: string;
  status: RecommendationStatus | "all";
  language: "all" | "fr" | "en";
  limit: number;
  offset: number;
};

export type RecommendationSummary = {
  total: number;
  pending: number;
  underReview: number;
  approved: number;
  published: number;
  rejected: number;
  withdrawn: number;
};

export type RecommendationListItem = {
  id: string;
  authorName: string;
  professionalRole: string;
  organizationName: string | null;
  industrySector: string | null;
  language: "fr" | "en";
  status: RecommendationStatus;
  createdAt: string;
  updatedAt: string;
  isPublished: boolean;
  publishedAt: string | null;
};

function countValue(value: unknown): number {

  if (
    typeof value !== "number" &&
    typeof value !== "bigint" &&
    typeof value !== "string"
  ) {
    throw new Error("Invalid recommendation count");
  }

  if (
    typeof value === "string" &&
    !/^[0-9]+$/.test(value)
  ) {
    throw new Error("Invalid recommendation count");
  }

  const result = Number(value);

  if (
    !Number.isSafeInteger(result) ||
    result < 0
  ) {
    throw new Error("Invalid recommendation count");
  }

  return result;

}

function textValue(
  value: unknown,
  max: number
): string {

  if (
    typeof value !== "string" ||
    Array.from(value).length > max
  ) {
    throw new Error("Invalid recommendation text");
  }

  return value;

}

function nullableText(
  value: unknown,
  max: number
): string | null {

  return value === null
    ? null
    : textValue(value, max);

}

function dateValue(value: unknown): string {

  const date =
    value instanceof Date
      ? value
      : typeof value === "string"
        ? new Date(value)
        : new Date(NaN);

  if (!Number.isFinite(date.getTime())) {
    throw new Error("Invalid recommendation timestamp");
  }

  return date.toISOString();

}

function isStatus(
  value: unknown
): value is RecommendationStatus {

  return RECOMMENDATION_STATUSES.some(
    status => status === value
  );

}

export function parseRecommendationFilters(
  value: unknown
): RecommendationFilters | null {

  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    return null;
  }

  const input = value as Record<string, unknown>;

  const allowed = [
    "search", "status", "language", "limit", "offset"
  ];

  if (
    Object.keys(input).some(
      key => !allowed.includes(key)
    )
  ) {
    return null;
  }

  const {
    search,
    status,
    language,
    limit,
    offset,
  } = input;

  if (
    typeof search !== "string" ||
    Array.from(search).length > 120 ||
    search.includes(String.fromCharCode(0)) ||

    (status !== "all" && !isStatus(status)) ||

    (
      language !== "all" &&
      language !== "fr" &&
      language !== "en"
    ) ||

    typeof limit !== "number" ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||

    typeof offset !== "number" ||
    !Number.isInteger(offset) ||
    offset < 0 ||
    offset > 100000
  ) {
    return null;
  }

  return {
    search: search.trim(),
    status,
    language,
    limit,
    offset,
  };

}

export async function getRecommendationSummary(
  identity: VerifiedAdminIdentity
): Promise<RecommendationSummary> {

  assertVerifiedAdminIdentity(
    identity,
    "aal2",
    "administrative"
  );

  const sql = getAdminDb();

  const rows = await sql`
    SELECT *
    FROM mby_admin.api_recommendation_summary(
      ${identity.userId}::uuid,
      ${identity.authSessionId}::uuid
    )
  `;

  if (rows.length !== 1) {
    throw new Error("Invalid recommendation summary");
  }

  const row = rows[0];

  return {
    total: countValue(row.total_count),
    pending: countValue(row.pending_count),
    underReview: countValue(row.under_review_count),
    approved: countValue(row.approved_count),
    published: countValue(row.published_count),
    rejected: countValue(row.rejected_count),
    withdrawn: countValue(row.withdrawn_count),
  };

}

export async function listRecommendations(
  identity: VerifiedAdminIdentity,
  filters: RecommendationFilters
): Promise<{
  items: RecommendationListItem[];
  totalMatches: number | null;
}> {

  assertVerifiedAdminIdentity(
    identity,
    "aal2",
    "administrative"
  );

  const parsed = parseRecommendationFilters(filters);

  if (!parsed) {
    throw new Error("Invalid recommendation filters");
  }

  const sql = getAdminDb();

  const rows = await sql`
    SELECT *
    FROM mby_admin.api_list_recommendations(
      ${identity.userId}::uuid,
      ${identity.authSessionId}::uuid,
      ${parsed.search}::text,
      ${parsed.status}::text,
      ${parsed.language}::text,
      ${parsed.limit}::integer,
      ${parsed.offset}::integer
    )
  `;

  if (rows.length > parsed.limit) {
    throw new Error("Invalid recommendation page size");
  }

  const items: RecommendationListItem[] =
    rows.map(row => {

      const id: unknown = row.submission_id;
      const status: unknown = row.submission_status;
      const language: unknown = row.original_language;

      if (
        !isAdminUuid(id) ||
        !isStatus(status) ||
        (language !== "fr" && language !== "en") ||
        typeof row.is_published !== "boolean"
      ) {
        throw new Error("Invalid recommendation record");
      }

      return {
        id,
        authorName: textValue(row.author_name, 120),
        professionalRole: textValue(
          row.professional_role, 150
        ),
        organizationName: nullableText(
          row.organization_name, 180
        ),
        industrySector: nullableText(
          row.industry_sector, 120
        ),
        language,
        status,
        createdAt: dateValue(row.created_at),
        updatedAt: dateValue(row.updated_at),
        isPublished: row.is_published,
        publishedAt:
          row.published_at === null
            ? null
            : dateValue(row.published_at),
      };

    });

  // COUNT OVER returns no row when an offset is empty.
  // Do not invent a total for an out-of-range page.

  const totalMatches =
    rows.length > 0
      ? countValue(rows[0].total_matches)
      : parsed.offset === 0
        ? 0
        : null;

  if (
    totalMatches !== null &&
    rows.some(
      row => countValue(row.total_matches) !== totalMatches
    )
  ) {
    throw new Error("Inconsistent recommendation count");
  }

  return { items, totalMatches };

}
