/**
 * MBY Consulting - Recommendation moderation contract.
 *
 * Strict shared input validation.
 * No authorization from browser-provided values.
 */

export const MODERATION_ACTIONS = [
  "start_review",
  "approve",
  "reject",
  "publish",
  "withdraw",
] as const;

export type ModerationAction =
  typeof MODERATION_ACTIONS[number];

export const REJECTION_REASONS = [
  "identity_not_verified",
  "linkedin_not_verified",
  "relationship_not_verified",
  "content_not_accepted",
  "publication_consent_missing",
  "duplicate_submission",
  "other",
] as const;

export type RejectionReason =
  typeof REJECTION_REASONS[number];

export const MODERATION_STATUSES = [
  "pending",
  "under_review",
  "approved",
  "published",
  "rejected",
  "withdrawn",
] as const;

export type ModerationStatus =
  typeof MODERATION_STATUSES[number];

export const ACTION_PERMISSIONS = {
  start_review: "recommendations.review",
  approve: "recommendations.approve",
  reject: "recommendations.reject",
  publish: "recommendations.publish",
  withdraw: "recommendations.withdraw",
} as const;

export type ModerationRequest = {
  submissionId: string;
  action: ModerationAction;
  expectedStatus: ModerationStatus;
  expectedUpdatedAt: string;
  confirmed: true;
  checks: Record<string, boolean>;
  reason: RejectionReason | null;
  previewFingerprint: string | null;
};

export function isModerationUuid(
  value: unknown
): value is string {

  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      .test(value);

}

function record(
  value: unknown
): Record<string, unknown> | null {

  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) return null;

  return value as Record<string, unknown>;

}

function isAction(
  value: unknown
): value is ModerationAction {

  return MODERATION_ACTIONS.some(
    action => action === value
  );

}

function isStatus(
  value: unknown
): value is ModerationStatus {

  return MODERATION_STATUSES.some(
    status => status === value
  );

}

function isReason(
  value: unknown
): value is RejectionReason {

  return REJECTION_REASONS.some(
    reason => reason === value
  );

}

export function parseModerationRequest(
  value: unknown
): ModerationRequest | null {

  const r = record(value);

  if (!r) return null;

  const keys = [
    "submissionId",
    "action",
    "expectedStatus",
    "expectedUpdatedAt",
    "confirmed",
    "checks",
    "reason",
    "previewFingerprint",
  ];

  if (
    Object.keys(r).length !== keys.length ||
    Object.keys(r).some(key => !keys.includes(key)) ||
    !isModerationUuid(r.submissionId) ||
    !isAction(r.action) ||
    !isStatus(r.expectedStatus) ||
    typeof r.expectedUpdatedAt !== "string" ||
    r.expectedUpdatedAt.length > 64 ||
    !Number.isFinite(Date.parse(r.expectedUpdatedAt)) ||
    r.confirmed !== true
  ) return null;

  const checks = record(r.checks);

  if (!checks) return null;

  let validatedChecks: Record<string, boolean> = {};

  if (r.action === "approve") {

    if (
      Object.keys(checks).length !== 3 ||
      checks.identityVerified !== true ||
      checks.linkedinVerified !== true ||
      checks.contentReviewed !== true
    ) return null;

    validatedChecks = {
      identityVerified: true,
      linkedinVerified: true,
      contentReviewed: true,
    };

  } else if (Object.keys(checks).length !== 0) {
    return null;
  }

  let reason: RejectionReason | null = null;

  if (r.action === "reject") {

    if (!isReason(r.reason)) return null;
    reason = r.reason;

  } else if (r.reason !== null) {
    return null;
  }

  let previewFingerprint: string | null = null;

  if (r.action === "publish") {

    if (
      typeof r.previewFingerprint !== "string" ||
      !/^[0-9a-f]{64}$/.test(r.previewFingerprint)
    ) return null;

    previewFingerprint = r.previewFingerprint;

  } else if (r.previewFingerprint !== null) {
    return null;
  }

  const allowed: Record<
    ModerationAction,
    ModerationStatus[]
  > = {
    start_review: ["pending"],
    approve: ["under_review"],
    reject: ["under_review"],
    publish: ["approved"],
    withdraw: [
      "pending",
      "under_review",
      "approved",
      "published",
    ],
  };

  if (!allowed[r.action].includes(r.expectedStatus)) {
    return null;
  }

  return {
    submissionId: r.submissionId,
    action: r.action,
    expectedStatus: r.expectedStatus,
    // Preserve PostgreSQL timestamp precision.
    expectedUpdatedAt: r.expectedUpdatedAt,
    confirmed: true,
    checks: validatedChecks,
    reason,
    previewFingerprint,
  };

}

function requiredText(value: unknown): string {

  if (typeof value !== "string" || !value.trim()) {
    throw new Error("Invalid publication value");
  }

  return value;

}

function optionalText(value: unknown): string | null {

  return value === null
    ? null
    : requiredText(value);

}

export function parsePublicationPreview(value: unknown) {

  const p = record(value);

  if (
    !p ||
    !isModerationUuid(p.submissionId) ||
    !isModerationUuid(p.originalVersionId) ||
    (p.language !== "fr" && p.language !== "en") ||
    typeof p.updatedAt !== "string" ||
    !Number.isFinite(Date.parse(p.updatedAt)) ||
    typeof p.previewFingerprint !== "string" ||
    !/^[0-9a-f]{64}$/.test(p.previewFingerprint)
  ) {
    throw new Error("Invalid publication preview");
  }

  const linkedinUrl = requiredText(p.linkedinUrl);

  if (
    !/^https:\/\/www\.linkedin\.com\/in\/[A-Za-z0-9][A-Za-z0-9._-]{1,99}$/
      .test(linkedinUrl)
  ) {
    throw new Error("Invalid publication profile");
  }

  return {
    submissionId: p.submissionId,
    originalVersionId: p.originalVersionId,
    updatedAt: p.updatedAt,
    language: p.language,
    displayName: requiredText(p.displayName),
    displayRole: requiredText(p.displayRole),
    displayOrganization:
      optionalText(p.displayOrganization),
    displayIndustrySector:
      optionalText(p.displayIndustrySector),
    displayRelationshipFr:
      optionalText(p.displayRelationshipFr),
    displayRelationshipEn:
      optionalText(p.displayRelationshipEn),
    linkedinUrl,
    quote: requiredText(p.quote),
    previewFingerprint: p.previewFingerprint,
  };

}

export type PublicationPreview =
  ReturnType<typeof parsePublicationPreview>;
