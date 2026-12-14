/**
 * MBY Consulting - Administrative login rate limiter
 *
 * ADM-UI.04 / D03.03-C05-E02-E03
 *
 * Server-side only.
 * Dedicated HMAC-SHA256 fingerprints.
 * Atomic PostgreSQL rate limiting.
 * Strict local TEST isolation.
 * Fail-closed on infrastructure failure.
 */

import "server-only";

import { createHmac } from "node:crypto";

import { assertAdminAuthRequest } from "./auth-client";
import { getAdminAuthConfig } from "./auth-config";
import { getAdminDb } from "./admin-db";

// ============================================================
// 1. Rate limiter result contract
// ============================================================

export type AdminLoginRateLimitResult =
  | "allowed"
  | "denied"
  | "unavailable";

// ============================================================
// 2. Dedicated server-side HMAC secret
// ============================================================

function getRateLimitSecret(): Buffer {
  const secret =
    process.env.MBY_ADMIN_RATE_LIMIT_HMAC_SECRET;

  if (!secret || !/^[0-9a-f]{64}$/.test(secret)) {
    throw new Error(
      "Administrative rate limit configuration invalid."
    );
  }

  return Buffer.from(secret, "hex");
}

// ============================================================
// 3. Identity normalization
// ============================================================

export function normalizeAdminEmail(
  email: string
): string {
  const normalized = email.trim().toLowerCase();

  if (
    normalized.length === 0 ||
    normalized.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)
  ) {
    throw new Error("Invalid administrative identity.");
  }

  return normalized;
}

// ============================================================
// 4. Domain-separated HMAC fingerprints
// ============================================================

function fingerprint(
  scope: "identity" | "network",
  value: string,
  secret: Buffer
): string {
  return createHmac("sha256", secret)
    .update(`mby:admin:${getAdminAuthConfig().environment}:v1:${scope}:`, "utf8")
    .update(value, "utf8")
    .digest("hex");
}

// ============================================================
// 5. Atomic PostgreSQL rate limiting
// ============================================================

export async function checkAdminLoginRateLimit(
  email: string
): Promise<AdminLoginRateLimitResult> {
  try {
    // Require the authorized local authentication boundary.
    await assertAdminAuthRequest();

    const normalizedEmail =
      normalizeAdminEmail(email);

    const secret = getRateLimitSecret();

    const identityHash = fingerprint(
      "identity",
      normalizedEmail,
      secret
    );

    // Local TEST environment:
    // Do not trust client-controlled proxy headers.
    // Production network resolution requires a separate audit.

    const networkHash = fingerprint(
      "network",
      "local-development",
      secret
    );

    const db = getAdminDb();

    const [row] = await db<{ status: string }[]>`
      SELECT
        mby_admin.check_login_attempt(
          ${identityHash},
          ${networkHash}
        ) AS status
    `;

    if (row?.status === "allowed") {
      return "allowed";
    }

    if (row?.status === "denied") {
      return "denied";
    }

    return "unavailable";

  } catch {
    // Never expose credentials, fingerprints,
    // SQL errors or connection information.

    return "unavailable";
  }
}
