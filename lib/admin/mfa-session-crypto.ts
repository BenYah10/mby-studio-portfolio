/**
 * MBY Consulting - Intermediate MFA session encryption
 *
 * ADM-UI.04 / D03.03-D02-C01
 *
 * Server-side only.
 * AES-256-GCM authenticated encryption.
 * Unique random initialization vector per encryption.
 * Absolute five-minute application lifetime.
 *
 * Encryption does not replace JWT verification
 * or native Auth session validation.
 */

import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";

import {
  getAdminAuthConfig,
  isAdminAuthEnabled,
} from "./auth-config";

// ============================================================
// 1. Intermediate session contract
// ============================================================

import { getAdminCookieName } from "./admin-environment";

export function getAdminMfaCookieName(): string { return getAdminCookieName("mfa"); }

export const ADMIN_MFA_MAX_AGE_SECONDS = 300;

const ALGORITHM = "aes-256-gcm";

const IV_BYTES = 12;
const TAG_BYTES = 16;

const VERSION = "v1";

const MAX_TOKEN_LENGTH = 16384;
const MAX_REFRESH_TOKEN_LENGTH = 2048;

const MAX_COOKIE_VALUE_LENGTH = 3800;

export type IntermediateMfaSession = Readonly<{
  accessToken: string;
  refreshToken: string;
  createdAt: number;
  expiresAt: number;
}>;

// ============================================================
// 2. Local TEST configuration
// ============================================================

function getEncryptionKey(): Buffer {

  if (!isAdminAuthEnabled()) {
    throw new Error("Administrative Auth disabled.");
  }

  getAdminAuthConfig();

  const key =
    process.env.MBY_ADMIN_MFA_COOKIE_ENCRYPTION_KEY;

  if (
    !key ||
    !/^[0-9a-f]{64}$/.test(key) ||
    key === process.env.MBY_ADMIN_RATE_LIMIT_HMAC_SECRET
  ) {
    throw new Error("MFA encryption configuration invalid.");
  }

  return Buffer.from(key, "hex");

}

function getAssociatedData(): Buffer {

  const config = getAdminAuthConfig();

  return Buffer.from(
    [
      "mby:admin:mfa",
      VERSION,
      config.url,
      config.origin,
      getAdminMfaCookieName(),
    ].join("|"),
    "utf8"
  );

}

// ============================================================
// 3. Validate intermediate session boundaries
// ============================================================

function validateSession(
  value: unknown
): IntermediateMfaSession {

  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    throw new Error("Invalid intermediate session.");
  }

  const data = value as Record<string, unknown>;

  const now = Math.floor(Date.now() / 1000);

  if (
    Object.keys(data).length !== 4 ||

    typeof data.accessToken !== "string" ||
    data.accessToken.length === 0 ||
    data.accessToken.length > MAX_TOKEN_LENGTH ||
    data.accessToken.split(".").length !== 3 ||

    typeof data.refreshToken !== "string" ||
    data.refreshToken.length === 0 ||
    data.refreshToken.length > MAX_REFRESH_TOKEN_LENGTH ||
    /\s/.test(data.refreshToken) ||

    typeof data.createdAt !== "number" ||
    typeof data.expiresAt !== "number" ||
    !Number.isSafeInteger(data.createdAt) ||
    !Number.isSafeInteger(data.expiresAt) ||

    data.createdAt > now ||
    data.expiresAt <= now ||
    data.expiresAt <= data.createdAt ||

    data.expiresAt - data.createdAt >
      ADMIN_MFA_MAX_AGE_SECONDS
  ) {
    throw new Error("Intermediate session rejected.");
  }

  return Object.freeze({
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    createdAt: data.createdAt,
    expiresAt: data.expiresAt,
  });

}

// ============================================================
// 4. Create an absolute-lifetime session
// ============================================================

export function createIntermediateMfaSession(
  accessToken: string,
  refreshToken: string
): IntermediateMfaSession {

  getEncryptionKey();

  const now = Math.floor(Date.now() / 1000);

  return validateSession({
    accessToken,
    refreshToken,
    createdAt: now,
    expiresAt:
      now + ADMIN_MFA_MAX_AGE_SECONDS,
  });

}

// ============================================================
// 5. Encrypt intermediate session
// ============================================================

export function encryptIntermediateMfaSession(
  session: IntermediateMfaSession
): string {

  const key = getEncryptionKey();

  const validated = validateSession(session);

  const iv = randomBytes(IV_BYTES);

  const cipher = createCipheriv(
    ALGORITHM,
    key,
    iv,
    {
      authTagLength: TAG_BYTES,
    }
  );

  cipher.setAAD(getAssociatedData());

  const ciphertext = Buffer.concat([
    cipher.update(
      JSON.stringify(validated),
      "utf8"
    ),
    cipher.final(),
  ]);

  const tag = cipher.getAuthTag();

  const encoded = [
    VERSION,
    iv.toString("base64url"),
    ciphertext.toString("base64url"),
    tag.toString("base64url"),
  ].join(".");

  // Reject oversized cookies rather than silently
  // truncating or splitting authentication material.

  if (encoded.length > MAX_COOKIE_VALUE_LENGTH) {
    throw new Error("Intermediate session exceeds cookie capacity.");
  }

  return encoded;

}

// ============================================================
// 6. Strict Base64URL decoding
// ============================================================

function decodeBase64Url(
  value: string
): Buffer {

  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error("Invalid session encoding.");
  }

  const decoded = Buffer.from(
    value,
    "base64url"
  );

  if (
    decoded.toString("base64url") !== value
  ) {
    throw new Error("Non-canonical session encoding.");
  }

  return decoded;

}

// ============================================================
// 7. Decrypt and authenticate intermediate session
// ============================================================

export function decryptIntermediateMfaSession(
  encoded: string
): IntermediateMfaSession {

  const key = getEncryptionKey();

  if (
    typeof encoded !== "string" ||
    encoded.length === 0 ||
    encoded.length > MAX_COOKIE_VALUE_LENGTH
  ) {
    throw new Error("Invalid encrypted session.");
  }

  const parts = encoded.split(".");

  if (
    parts.length !== 4 ||
    parts[0] !== VERSION
  ) {
    throw new Error("Unsupported session encoding.");
  }

  const iv = decodeBase64Url(parts[1]);

  const ciphertext = decodeBase64Url(parts[2]);

  const tag = decodeBase64Url(parts[3]);

  if (
    iv.length !== IV_BYTES ||
    tag.length !== TAG_BYTES ||
    ciphertext.length === 0
  ) {
    throw new Error("Invalid encrypted session structure.");
  }

  const decipher = createDecipheriv(
    ALGORITHM,
    key,
    iv,
    {
      authTagLength: TAG_BYTES,
    }
  );

  decipher.setAAD(getAssociatedData());

  decipher.setAuthTag(tag);

  const plaintext = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);

  const decoded: unknown = JSON.parse(
    plaintext.toString("utf8")
  );

  return validateSession(decoded);

}
