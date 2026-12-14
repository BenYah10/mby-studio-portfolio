import "server-only";
import { getAdminEnvironment } from "./admin-environment";


import { getAdminDb } from "./admin-db";

import {
  assertVerifiedAdminIdentity,
  type VerifiedAdminIdentity
} from "./auth-identity";

import {
  parseRequest,
  record,
  type Kind
} from "./admin-infrastructure-contract";

export async function executeInfrastructure(
  identity: VerifiedAdminIdentity,
  kind: Kind,
  raw: unknown
) {
  assertVerifiedAdminIdentity(
    identity, "aal2", "administrative"
  );

  const v = parseRequest(kind, raw);

  if (!v) {
    throw new Error("Invalid infrastructure request");
  }

  const sql = getAdminDb();

  const user = identity.userId;
  const session = identity.authSessionId;

  const s = (key: string): string | null => {
    const value = v[key];
    if (value === null) return null;
    if (typeof value !== "string") {
      throw new Error("Invalid string parameter");
    }
    return value;
  };

  const n = (key: string): number => {
    const value = v[key];
    if (typeof value !== "number" ||
        !Number.isFinite(value)) {
      throw new Error("Invalid numeric parameter");
    }
    return value;
  };

  let rows: readonly {result: unknown}[];

  switch (kind) {

    case "read":
      rows = await sql`
        SELECT mby_admin.api_get_admin_infrastructure(
          ${user}::uuid,
          ${session}::uuid,
          ${s("search")}::text,
          ${s("category")}::text,
          ${s("status")}::text,
          ${n("limit")}::integer,
          ${n("offset")}::integer
        ) AS result`;
      break;

    case "detail":
      rows = await sql`
        SELECT mby_admin.api_get_admin_infrastructure_detail(
          ${user}::uuid,
          ${session}::uuid,
          ${s("serviceId")}::uuid
        ) AS result`;
      break;

    case "save":
      rows = await sql`
        SELECT mby_admin.api_save_admin_infrastructure_charge(
          ${user}::uuid,
          ${session}::uuid,
          ${s("serviceId")}::uuid,
          ${s("expectedUpdatedAt")}::timestamptz,
          ${s("name")}::text,
          ${s("category")}::text,
          ${s("provider")}::text,
          ${s("environment")}::text,
          ${n("amount")}::numeric,
          ${s("frequency")}::text,
          ${s("nature")}::text,
          ${s("startedOn")}::date,
          ${s("renewalOn")}::date,
          ${s("notes")}::text
        ) AS result`;
      break;

    case "pricing":
      rows = await sql`
        SELECT mby_admin.api_update_admin_infrastructure_pricing(
          ${user}::uuid,
          ${session}::uuid,
          ${s("serviceId")}::uuid,
          ${s("expectedUpdatedAt")}::timestamptz,
          ${n("amount")}::numeric,
          ${s("frequency")}::text,
          ${s("nature")}::text,
          ${s("renewalOn")}::date,
          ${s("reason")}::text,
          ${s("comment")}::text
        ) AS result`;
      break;

    case "status":
      rows = await sql`
        SELECT mby_admin.api_set_admin_infrastructure_status(
          ${user}::uuid,
          ${session}::uuid,
          ${s("serviceId")}::uuid,
          ${s("expectedUpdatedAt")}::timestamptz,
          ${s("status")}::text
        ) AS result`;
      break;

    case "expense":
      rows = await sql`
        SELECT mby_admin.api_record_admin_infrastructure_expense(
          ${user}::uuid,
          ${session}::uuid,
          ${s("serviceId")}::uuid,
          ${s("expectedUpdatedAt")}::timestamptz,
          ${s("expenseId")}::uuid,
          ${n("amount")}::numeric,
          ${s("paidOn")}::date,
          ${s("periodStart")}::date,
          ${s("periodEnd")}::date,
          ${s("invoiceReference")}::text,
          ${s("notes")}::text
        ) AS result`;
      break;
  }

  if (rows.length !== 1) {
    throw new Error("Invalid database response");
  }

  const result = rows[0].result;

  if (kind === "detail" && result === null) {
    return null;
  }

  if (!record(result) || result.environment !== getAdminEnvironment().environment) {
    throw new Error("Invalid environment response");
  }

  if (kind === "read") {
    if (!record(result.summary) ||
        !Array.isArray(result.items) ||
        typeof result.totalMatches !== "number" ||
        result.limit !== v.limit ||
        result.offset !== v.offset) {
      throw new Error("Invalid registry response");
    }
  } else if (kind === "detail") {
    if (!record(result.service) ||
        result.service.id !== v.serviceId ||
        !Array.isArray(result.costHistory) ||
        !Array.isArray(result.expenseHistory)) {
      throw new Error("Invalid detail response");
    }
  } else if (result.ok !== true) {
    throw new Error("Unconfirmed financial mutation");
  }

  return result;
}