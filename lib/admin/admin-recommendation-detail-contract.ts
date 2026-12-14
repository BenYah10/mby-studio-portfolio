import type { AdminEnvironment } from "./admin-environment-policy";
/**
 * MBY Consulting - Recommendation detail contract.
 *
 * Shared server/client response validation.
 * Read-only business data.
 * No administrative credentials.
 */

type DataObject = Record<string, unknown>;

function object(value: unknown): DataObject {

  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    throw new Error("Invalid detail object");
  }

  return value as DataObject;

}

function text(value: unknown): string {

  if (typeof value !== "string") {
    throw new Error("Invalid detail text");
  }

  return value;

}

function optionalText(value: unknown): string | null {

  return value === null
    ? null
    : text(value);

}

function uuid(value: unknown): string {

  const result = text(value);

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      .test(result)
  ) {
    throw new Error("Invalid detail identifier");
  }

  return result;

}

function optionalUuid(
  value: unknown
): string | null {

  return value === null
    ? null
    : uuid(value);

}

function timestamp(value: unknown): string {

  const result = text(value);

  if (!Number.isFinite(Date.parse(result))) {
    throw new Error("Invalid detail timestamp");
  }

  return result;

}

function optionalTimestamp(
  value: unknown
): string | null {

  return value === null
    ? null
    : timestamp(value);

}

function boolean(value: unknown): boolean {

  if (typeof value !== "boolean") {
    throw new Error("Invalid detail boolean");
  }

  return value;

}

function positiveInteger(value: unknown): number {

  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 1
  ) {
    throw new Error("Invalid detail number");
  }

  return value;

}

function locale(value: unknown): "fr" | "en" {

  if (value !== "fr" && value !== "en") {
    throw new Error("Invalid detail language");
  }

  return value;

}

function status(value: unknown) {

  if (
    value !== "pending" &&
    value !== "under_review" &&
    value !== "approved" &&
    value !== "published" &&
    value !== "rejected" &&
    value !== "withdrawn"
  ) {
    throw new Error("Invalid submission status");
  }

  return value;

}

function list<T>(
  value: unknown,
  parse: (item: DataObject) => T
): T[] {

  if (!Array.isArray(value)) {
    throw new Error("Invalid detail collection");
  }

  return value.map(item =>
    parse(object(item))
  );

}

export function parseRecommendationDetail(
  value: unknown, expectedEnvironment: AdminEnvironment
) {

  const root = object(value);

  const s = object(root.submission);
  const r = object(root.retention);

  if (s.isTest !== (expectedEnvironment === "test")) {
    throw new Error("Cross-environment detail prohibited");
  }

  return {

    submission: {
      id: uuid(s.id),
      authorName: text(s.authorName),
      professionalRole: text(s.professionalRole),
      organizationName:
        optionalText(s.organizationName),
      industrySector:
        optionalText(s.industrySector),
      professionalRelationship:
        text(s.professionalRelationship),
      linkedinUrl:
        optionalText(s.linkedinUrl),
      language: locale(s.language),
      status: status(s.status),
      createdAt: timestamp(s.createdAt),
      updatedAt: timestamp(s.updatedAt),
      isTest: expectedEnvironment === "test",
    },

    retention: {
      retentionDueAt:
        optionalTimestamp(r.retentionDueAt),
      reviewDueAt:
        optionalTimestamp(r.reviewDueAt),
      legalHold:
        boolean(r.legalHold),
      rejectedAt:
        optionalTimestamp(r.rejectedAt),
      withdrawnAt:
        optionalTimestamp(r.withdrawnAt),
    },

    versions: list(root.versions, v => ({
      id: uuid(v.id),
      versionNumber:
        positiveInteger(v.versionNumber),
      versionType: text(v.versionType),
      language: locale(v.language),
      content: text(v.content),
      sourceVersionId:
        optionalUuid(v.sourceVersionId),
      createdAt: timestamp(v.createdAt),
    })),

    consents: list(root.consents, c => ({
      id: uuid(c.id),
      type: text(c.type),
      versionId:
        optionalUuid(c.versionId),
      consentVersion:
        text(c.consentVersion),
      notice: text(c.notice),
      granted: boolean(c.granted),
      approvedValue:
        optionalText(c.approvedValue),
      evidenceSource:
        text(c.evidenceSource),
      recordedAt:
        timestamp(c.recordedAt),
    })),

    reviews: list(root.reviews, item => ({
      id: uuid(item.id),
      action: text(item.action),
      previousStatus:
        optionalText(item.previousStatus),
      newStatus:
        optionalText(item.newStatus),
      reviewedBy:
        optionalText(item.reviewedBy),
      reviewedAt:
        timestamp(item.reviewedAt),
      reasonCode:
        optionalText(item.reasonCode),
    })),

    publications: list(root.publications, p => ({
      id: uuid(p.id),
      originalVersionId:
        uuid(p.originalVersionId),
      translationVersionId:
        optionalUuid(p.translationVersionId),
      displayName: text(p.displayName),
      displayRole:
        optionalText(p.displayRole),
      displayOrganization:
        optionalText(p.displayOrganization),
      displayIndustrySector:
        optionalText(p.displayIndustrySector),
      displayRelationshipFr:
        optionalText(p.displayRelationshipFr),
      displayRelationshipEn:
        optionalText(p.displayRelationshipEn),
      language: locale(p.language),
      linkedinUrl:
        optionalText(p.linkedinUrl),
      status: text(p.status),
      publishedAt:
        optionalTimestamp(p.publishedAt),
      unpublishedAt:
        optionalTimestamp(p.unpublishedAt),
    })),

  };

}

export type RecommendationDetail =
  ReturnType<typeof parseRecommendationDetail>;
