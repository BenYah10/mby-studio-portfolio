import "server-only";

import { getAdminAuthConfig, isAdminAuthEnabled } from "./auth-config";
import { getAdminDb } from "./admin-db";
import { isAdminInvoiceReleaseEnabled } from "./admin-invoice-release";
import { record, uuid } from "./admin-infrastructure-contract";
import { MAX_INVOICE_PDF_BYTES, readInvoicePdf } from "./admin-invoice-pdf";
import { readAdministrativeAccess } from "./admin-session-service";
import { authorizeAdminSession } from "./admin-session-db";
import { assertVerifiedAdminIdentity } from "./auth-identity";

const privateHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  "Pragma": "no-cache",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
};

function reply(code: string, status: number, data?: unknown) {
  return Response.json({ code, data }, { status, headers: privateHeaders });
}

export async function invoicePost(request: Request) {
  if (!isAdminAuthEnabled()) return reply("DISABLED", 404);

  try {
    const config = getAdminAuthConfig();
    if (!isAdminInvoiceReleaseEnabled(config.environment)) return reply("DISABLED", 404);

    const internalOrigin = new URL(request.url).origin;
    const localOrigin = config.environment === "test" && config.origin === "http://127.0.0.1:3000" &&
      internalOrigin === "http://localhost:3000";
    const fetchSite = request.headers.get("sec-fetch-site");
    if (request.method !== "POST" ||
        request.headers.get("origin") !== config.origin ||
        request.headers.get("host") !== new URL(config.origin).host ||
        (internalOrigin !== config.origin && !localOrigin) ||
        (fetchSite !== null && fetchSite !== "same-origin")) {
      return reply("DENIED", 403);
    }

    const header = (name: string) => request.headers.get("x-invoice-" + name) ?? "";
    const action = header("action");
    const serviceId = header("service");
    const invoiceId = header("id");
    const binary = action === "view" || action === "download";
    const upload = action === "upload";
    const rawOffset = header("offset") || "0";
    const offset = Number(rawOffset);
    if ((!upload && !binary && action !== "list") || !uuid(serviceId) ||
        (binary && !uuid(invoiceId)) || !/^\d{1,7}$/.test(rawOffset) ||
        offset > 1_000_000) return reply("INVALID", 400);

    const access = await readAdministrativeAccess("dashboard.read");
    if (access.result === "refresh_required" || access.result === "busy") {
      return reply("REVALIDATE", 409);
    }
    if (access.result === "unavailable") return reply("UNAVAILABLE", 503);
    if (access.result !== "authorized") return reply("SESSION_DENIED", 401);

    const identity = access.identity;
    assertVerifiedAdminIdentity(identity, "aal2", "administrative");
    if (!await authorizeAdminSession(identity, "infrastructure.read")) return reply("DENIED", 403);

    let issuedOn: string | null = null;
    let reference: string | null = null;
    let originalPdf: Buffer | null = null;
    if (upload) {
      const age = Date.now() - access.session.lastMfaAt.getTime();
      if (!(age >= 0 && age < 300_000)) return reply("RECENT_MFA_REQUIRED", 403);
      if (!await authorizeAdminSession(identity, "budget.manage")) return reply("DENIED", 403);

      issuedOn = header("date");
      try {
        reference = decodeURIComponent(header("reference")).trim() || null;
      } catch {
        return reply("INVALID", 400);
      }
      if (!/^(19\d\d|[2-9]\d{3})-\d\d-\d\d$/.test(issuedOn) ||
          !Number.isFinite(Date.parse(issuedOn)) ||
          new Date(issuedOn).toISOString().slice(0, 10) !== issuedOn ||
          (reference && (reference.length > 150 || /[\p{Cc}\p{Cf}]/u.test(reference)))) {
        return reply("INVALID", 400);
      }

      originalPdf = await readInvoicePdf(request);
      if (!originalPdf) return reply("INVALID_PDF", 400);
    }

    const sql = getAdminDb();
    const [row] = await sql<{ result: unknown }[]>`
      SELECT mby_admin.api_infrastructure_invoice(
        ${identity.userId}::uuid, ${identity.authSessionId}::uuid,
        ${serviceId}::uuid, ${action}::text, ${binary ? invoiceId : null}::uuid,
        ${issuedOn}::date, ${reference}::text, ${originalPdf}::bytea, ${offset}::integer
      ) AS result`;

    const result = row?.result;
    if (result === null) return reply("NOT_FOUND", 404);
    if (!record(result) || result.environment !== config.environment) {
      return reply("UNAVAILABLE", 503);
    }

    if (upload) {
      return uuid(result.id) ? reply("OK", 200, { id: result.id }) : reply("UNAVAILABLE", 503);
    }

    if (!await authorizeAdminSession(identity, "infrastructure.read")) return reply("DENIED", 403);
    if (!binary) {
      if (!Array.isArray(result.items) || result.items.length > 11 || typeof result.manager !== "boolean") {
        return reply("UNAVAILABLE", 503);
      }
      return reply("OK", 200, { items: result.items, manager: result.manager });
    }

    if (typeof result.pdf !== "string") return reply("UNAVAILABLE", 503);
    const bytes = Buffer.from(result.pdf, "base64");
    if (bytes.length < 16 || bytes.length > MAX_INVOICE_PDF_BYTES ||
        bytes.subarray(0, 5).toString("ascii") !== "%PDF-") return reply("UNAVAILABLE", 503);

    return new Response(new Uint8Array(bytes), {
      headers: {
        ...privateHeaders,
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="invoice-' + invoiceId + '.pdf"',
      },
    });
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : null;
    if (code === "42501") return reply("DENIED", 403);
    if (code === "23505") return reply("DUPLICATE", 409);
    if (code === "22023" || code === "23514") return reply("INVALID", 400);
    return reply("UNAVAILABLE", 503);
  }
}
