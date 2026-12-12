export const categories = [
  "database", "hosting", "domain", "software",
  "artificial_intelligence", "security", "insurance",
  "accounting", "legal", "marketing", "hardware", "other"
] as const;

export const environments = [
  "test", "preview", "production", "shared", "not_applicable"
] as const;

export const frequencies = [
  "monthly", "annual", "one_time"
] as const;

export const natures = ["fixed", "variable"] as const;

export const statuses = [
  "active", "inactive", "planned", "completed"
] as const;

export const reasons = [
  "discount", "upgrade", "downgrade",
  "provider_increase", "promotion_ended",
  "correction", "other"
] as const;

export type Kind =
  "read" | "detail" | "save" |
  "status" | "expense" | "pricing";

export type RecordValue = Record<string, unknown>;

export function record(v: unknown): v is RecordValue {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function member(v: unknown, values: readonly string[]) {
  return typeof v === "string" && values.includes(v);
}

function text(v: unknown, max: number, min = 0) {
  return typeof v === "string" &&
    v.length <= max &&
    v.trim().length >= min;
}

function optionalText(v: unknown, max: number) {
  return v === null || text(v, max);
}

export function uuid(v: unknown): v is string {
  return typeof v === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

function timestamp(v: unknown) {
  return typeof v === "string" &&
    v.length <= 64 &&
    /^\d{4}-\d{2}-\d{2}T/.test(v) &&
    Number.isFinite(Date.parse(v));
}

function day(v: unknown) {
  if (typeof v !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;

  const d = new Date(v + "T00:00:00Z");

  return Number.isFinite(d.getTime()) &&
    d.toISOString().slice(0, 10) === v &&
    d.getUTCFullYear() >= 1900 &&
    d.getUTCFullYear() <= 9998;
}

function optionalDay(v: unknown) {
  return v === null || day(v);
}

function money(v: unknown, min = 0) {
  return typeof v === "number" &&
    Number.isFinite(v) &&
    v >= min &&
    v <= 100000000 &&
    Math.abs(v * 100 - Math.round(v * 100)) < 0.00001;
}

function integer(v: unknown, min: number, max: number) {
  return typeof v === "number" &&
    Number.isSafeInteger(v) && v >= min && v <= max;
}

function exact(v: RecordValue, keys: string[]) {
  return Object.keys(v).length === keys.length &&
    keys.every(k => Object.prototype.hasOwnProperty.call(v, k));
}

function version(v: RecordValue) {
  return uuid(v.serviceId) && timestamp(v.expectedUpdatedAt);
}

function financial(v: RecordValue) {
  return money(v.amount) &&
    member(v.frequency, frequencies) &&
    member(v.nature, natures) &&
    optionalDay(v.renewalOn) &&
    !(v.frequency === "one_time" && v.renewalOn !== null);
}

export function parseRequest(kind: Kind, raw: unknown): RecordValue | null {
  if (!record(raw)) return null;

  const v = raw;

  switch (kind) {

    case "read":
      return exact(v, ["search","category","status","limit","offset"]) &&
        text(v.search, 150) &&
        member(v.category, ["all", ...categories]) &&
        member(v.status, ["all", ...statuses]) &&
        integer(v.limit, 1, 100) &&
        integer(v.offset, 0, 100000)
        ? v : null;

    case "detail":
      return exact(v, ["serviceId"]) &&
        uuid(v.serviceId) ? v : null;

    case "save":
      return exact(v, [
        "serviceId","expectedUpdatedAt","name","category",
        "provider","environment","amount","frequency",
        "nature","startedOn","renewalOn","notes"
      ]) &&
        (
          (v.serviceId === null && v.expectedUpdatedAt === null) ||
          version(v)
        ) &&
        text(v.name, 150, 1) &&
        member(v.category, categories) &&
        optionalText(v.provider, 150) &&
        member(v.environment, environments) &&
        financial(v) &&
        day(v.startedOn) &&
        optionalText(v.notes, 1000)
        ? v : null;

    case "pricing":
      return exact(v, [
        "serviceId","expectedUpdatedAt","amount","frequency",
        "nature","renewalOn","reason","comment"
      ]) &&
        version(v) &&
        financial(v) &&
        member(v.reason, reasons) &&
        optionalText(v.comment, 1000) &&
        (
          v.reason !== "other" ||
          text(v.comment, 1000, 10)
        )
        ? v : null;

    case "status":
      return exact(v, [
        "serviceId","expectedUpdatedAt","status"
      ]) &&
        version(v) &&
        member(v.status, ["active","inactive"])
        ? v : null;

    case "expense":
      return exact(v, [
        "serviceId","expectedUpdatedAt","expenseId",
        "amount","paidOn","periodStart","periodEnd",
        "invoiceReference","notes"
      ]) &&
        version(v) &&
        uuid(v.expenseId) &&
        money(v.amount, 0.01) &&
        day(v.paidOn) &&
        optionalDay(v.periodStart) &&
        optionalDay(v.periodEnd) &&
        ((v.periodStart === null) === (v.periodEnd === null)) &&
        optionalText(v.invoiceReference, 150) &&
        optionalText(v.notes, 1000)
        ? v : null;
  }
}