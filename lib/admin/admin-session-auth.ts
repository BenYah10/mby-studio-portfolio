/**
 * MBY Consulting - Administrative session Auth transport.
 *
 * ADM-D03.04-B03-D04-B
 *
 * Server-side only.
 * Explicit single-request refresh transport.
 * No automatic refresh or browser session persistence.
 * Restricted Supabase TEST destination.
 */

import "server-only";

import {
  getAdminAuthConfig,
  isAdminAuthEnabled,
} from "./auth-config";

import {
  createIntermediateAuthClient,
} from "./mfa-session";

import {
  verifyAdminIdentity,
  type AdminIdentityContext,
  type VerifiedAdminIdentity,
} from "./auth-identity";

import type {
  AdminSessionCredentials,
} from "./admin-session-crypto";

const AUTH_TIMEOUT_MS = 8_000;

const MAX_RESPONSE_BYTES = 128 * 1024;

const ACCESS_TOKEN_PATTERN =
  /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

const REFRESH_TOKEN_PATTERN =
  /^[A-Za-z0-9_-]+$/;

/**
 * Validate credential structure without trusting JWT claims.
 */
function validateTokenPair(
  value: unknown
): AdminSessionCredentials {

  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    throw new Error("Invalid native credential response");
  }

  const record =
    value as Record<string, unknown>;

  const accessToken = record.accessToken;
  const refreshToken = record.refreshToken;

  if (
    typeof accessToken !== "string" ||
    accessToken.length > 16384 ||
    !ACCESS_TOKEN_PATTERN.test(accessToken) ||
    typeof refreshToken !== "string" ||
    refreshToken.length > 4096 ||
    !REFRESH_TOKEN_PATTERN.test(refreshToken)
  ) {
    throw new Error("Invalid native credential format");
  }

  return Object.freeze({
    accessToken,
    refreshToken,
  });

}

/**
 * Verify an exact access token without restoring SDK state.
 *
 * The existing restricted client explicitly forbids
 * native refresh requests.
 */
export async function verifyAdministrativeToken(
  accessToken: string,
  context: AdminIdentityContext = "administrative"
): Promise<VerifiedAdminIdentity> {

  if (!isAdminAuthEnabled()) {
    throw new Error("Administrative Auth unavailable");
  }

  const client =
    createIntermediateAuthClient();

  return verifyAdminIdentity(
    client,
    accessToken,
    "aal2",
    context
  );

}

/**
 * Read unverified expiration only as a scheduling hint.
 *
 * This function must NEVER authorize access or establish
 * identity. All returned tokens still require full
 * cryptographic verification.
 */
export function getTokenExpirationHint(
  accessToken: string
): number {

  if (
    typeof accessToken !== "string" ||
    accessToken.length > 16384 ||
    !ACCESS_TOKEN_PATTERN.test(accessToken)
  ) {
    throw new Error("Invalid token format");
  }

  const encoded = accessToken.split(".")[1];

  const decoded =
    Buffer.from(encoded, "base64url");

  if (
    decoded.toString("base64url") !== encoded
  ) {
    throw new Error("Invalid token payload encoding");
  }

  const claims: unknown = JSON.parse(
    decoded.toString("utf8")
  );

  if (
    !claims ||
    typeof claims !== "object" ||
    Array.isArray(claims)
  ) {
    throw new Error("Invalid token payload");
  }

  const expiration =
    (claims as Record<string, unknown>).exp;

  if (
    typeof expiration !== "number" ||
    !Number.isSafeInteger(expiration) ||
    expiration <= 0
  ) {
    throw new Error("Invalid token expiration");
  }

  return expiration;

}

/**
 * Read an Auth response with a strict memory bound.
 */
async function readBoundedJson(
  response: Response
): Promise<Record<string, unknown>> {

  const declaredLength =
    response.headers.get("content-length");

  if (
    declaredLength !== null &&
    (
      !/^\d+$/.test(declaredLength) ||
      Number(declaredLength) > MAX_RESPONSE_BYTES
    )
  ) {
    throw new Error("Auth response exceeds limit");
  }

  const reader = response.body?.getReader();

  if (!reader) {
    throw new Error("Missing Auth response body");
  }

  const chunks: Uint8Array[] = [];

  let total = 0;

  try {

    while (true) {

      const { done, value } =
        await reader.read();

      if (done) {
        break;
      }

      total += value.byteLength;

      if (total > MAX_RESPONSE_BYTES) {

        await reader.cancel();

        throw new Error("Auth response exceeds limit");

      }

      chunks.push(value);

    }

    const decoded: unknown = JSON.parse(
      new TextDecoder("utf-8", {
        fatal: true,
      }).decode(
        Buffer.concat(chunks, total)
      )
    );

    if (
      !decoded ||
      typeof decoded !== "object" ||
      Array.isArray(decoded)
    ) {
      throw new Error("Invalid Auth response");
    }

    return decoded as Record<string, unknown>;

  } finally {

    reader.releaseLock();

  }

}

/**
 * Perform exactly one explicit native refresh request.
 *
 * The caller MUST hold the exclusive PostgreSQL
 * refresh reservation before invoking this function.
 *
 * Never retry an uncertain native refresh outcome.
 */
export async function refreshAdministrativeTokens(
  previous: AdminSessionCredentials
): Promise<AdminSessionCredentials> {

  if (!isAdminAuthEnabled()) {
    throw new Error("Administrative Auth unavailable");
  }

  const credentials =
    validateTokenPair(previous);

  const config = getAdminAuthConfig();

  const url = new URL(
    "/auth/v1/token",
    config.url
  );

  url.searchParams.set(
    "grant_type",
    "refresh_token"
  );

  const signal =
    AbortSignal.timeout(AUTH_TIMEOUT_MS);

  const response = await fetch(url, {

    method: "POST",

    headers: {
      apikey: config.publishableKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    },

    body: JSON.stringify({
      refresh_token: credentials.refreshToken,
    }),

    redirect: "error",
    cache: "no-store",
    signal,

  });

  if (!response.ok) {

    await response.body?.cancel();

    throw new Error("Native credential refresh failed");

  }

  const body = await readBoundedJson(response);

  const next = validateTokenPair({

    accessToken: body.access_token,

    refreshToken: body.refresh_token,

  });

  if (
    next.accessToken === credentials.accessToken ||
    next.refreshToken === credentials.refreshToken
  ) {
    throw new Error("Unexpected native refresh result");
  }

  return next;

}

/**
 * Best-effort native sign-out for one exact session.
 *
 * Does not refresh expired tokens.
 * Does not revoke other sessions belonging to the user.
 */
export async function signOutAdministrativeToken(
  accessToken: string
): Promise<boolean> {

  try {

    if (
      !isAdminAuthEnabled() ||
      typeof accessToken !== "string" ||
      accessToken.length > 16384 ||
      !ACCESS_TOKEN_PATTERN.test(accessToken)
    ) {
      return false;
    }

    const config = getAdminAuthConfig();

    const url = new URL(
      "/auth/v1/logout",
      config.url
    );

    url.searchParams.set("scope", "local");

    const response = await fetch(url, {

      method: "POST",

      headers: {

        apikey: config.publishableKey,

        Authorization: `Bearer ${accessToken}`,

      },

      redirect: "error",

      cache: "no-store",

      signal: AbortSignal.timeout(AUTH_TIMEOUT_MS),

    });

    await response.body?.cancel();

    return response.ok;

  } catch {

    return false;

  }

}

/**
 * Authentication continuity expectations derived from
 * an access token in an authenticated encrypted envelope.
 *
 * The original envelope must have been created only
 * after independent cryptographic AAL2 verification.
 *
 * These decoded claims MUST NOT be used to authorize
 * a request or create a verified identity.
 */
export type StoredAuthenticationBinding = Readonly<{
  userId: string;
  authSessionId: string;
  primaryAuthenticatedAt: number;
  mfaAuthenticatedAt: number;
}>;

export function getStoredAuthenticationBinding(
  accessToken: string
): StoredAuthenticationBinding {

  if (
    typeof accessToken !== "string" ||
    accessToken.length > 16384 ||
    !ACCESS_TOKEN_PATTERN.test(accessToken)
  ) {
    throw new Error("Invalid stored token format");
  }

  const encoded = accessToken.split(".")[1];

  const decoded = Buffer.from(
    encoded,
    "base64url"
  );

  if (
    decoded.toString("base64url") !== encoded
  ) {
    throw new Error("Invalid stored token encoding");
  }

  const parsed: unknown = JSON.parse(
    decoded.toString("utf8")
  );

  if (
    !parsed ||
    typeof parsed !== "object" ||
    Array.isArray(parsed)
  ) {
    throw new Error("Invalid stored authentication claims");
  }

  const claims =
    parsed as Record<string, unknown>;

  const config = getAdminAuthConfig();

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const audienceValid =
    claims.aud === "authenticated" ||
    (
      Array.isArray(claims.aud) &&
      claims.aud.length === 1 &&
      claims.aud[0] === "authenticated"
    );

  const now = Math.floor(Date.now() / 1000);

  if (
    claims.iss !== config.url + "/auth/v1" ||
    !audienceValid ||
    claims.role !== "authenticated" ||
    claims.aal !== "aal2" ||
    typeof claims.sub !== "string" ||
    !uuidPattern.test(claims.sub) ||
    typeof claims.session_id !== "string" ||
    !uuidPattern.test(claims.session_id) ||
    typeof claims.iat !== "number" ||
    !Number.isSafeInteger(claims.iat) ||
    claims.iat <= 0 ||
    claims.iat > now + 5 ||
    !Array.isArray(claims.amr) ||
    claims.amr.length === 0 ||
    claims.amr.length > 16
  ) {
    throw new Error("Stored authentication binding rejected");
  }

  const password: number[] = [];
  const totp: number[] = [];

  for (const entry of claims.amr) {

    if (
      !entry ||
      typeof entry !== "object" ||
      Array.isArray(entry) ||
      typeof entry.method !== "string" ||
      typeof entry.timestamp !== "number" ||
      !Number.isSafeInteger(entry.timestamp) ||
      entry.timestamp <= 0 ||
      entry.timestamp > now + 5 ||
      entry.timestamp > claims.iat + 5
    ) {
      throw new Error("Invalid stored authentication method");
    }

    if (entry.method === "password") {
      password.push(entry.timestamp);
    }

    if (entry.method === "totp") {
      totp.push(entry.timestamp);
    }

  }

  if (
    password.length !== 1 ||
    totp.length !== 1 ||
    totp[0] < password[0] ||
    now >= totp[0] + 8 * 60 * 60
  ) {
    throw new Error("Stored authentication continuity rejected");
  }

  return Object.freeze({
    userId: claims.sub,
    authSessionId: claims.session_id,
    primaryAuthenticatedAt: password[0],
    mfaAuthenticatedAt: totp[0],
  });

}
