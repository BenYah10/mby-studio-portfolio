/**
 * MBY Consulting - Administrative session cryptography.
 *
 * Encrypts native authentication credentials on the server.
 * Browser cookies contain only an opaque random handle.
 *
 * Environment: isolated administrative TEST environment.
 */

import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes
} from "node:crypto";

import {
  isAdminAuthEnabled
} from "./auth-config";

const PROJECT_URL =
  "https://qnunowufhniuehjbgwsi.supabase.co";

const ADMIN_ORIGIN =
  "http://127.0.0.1:3000";

const ENVELOPE_VERSION = "v1";

const MAX_ACCESS_TOKEN_LENGTH = 16384;
const MAX_REFRESH_TOKEN_LENGTH = 4096;
const MAX_ENVELOPE_LENGTH = 65536;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const HANDLE_HASH_PATTERN =
  /^[0-9a-f]{64}$/;

const HEX_KEY_PATTERN =
  /^[0-9a-f]{64}$/i;

export type AdminCredentialBinding = Readonly<{
  userId: string;
  authSessionId: string;
  handleHash: string;
  version: number;
}>;

export type AdminSessionCredentials = Readonly<{
  accessToken: string;
  refreshToken: string;
}>;

/**
 * Obtain a dedicated encryption key.
 *
 * Never reuse the intermediate MFA or rate limiting key.
 */
function getEncryptionKey(): Buffer {

  if (!isAdminAuthEnabled()) {
    throw new Error("Administrative cryptography unavailable");
  }

  const raw =
    process.env.MBY_ADMIN_SESSION_ENCRYPTION_KEY;

  const mfaKey =
    process.env.MBY_ADMIN_MFA_COOKIE_ENCRYPTION_KEY;

  const rateKey =
    process.env.MBY_ADMIN_RATE_LIMIT_HMAC_SECRET;

  if (
    !raw ||
    !HEX_KEY_PATTERN.test(raw) ||
    !mfaKey ||
    !HEX_KEY_PATTERN.test(mfaKey) ||
    !rateKey ||
    !HEX_KEY_PATTERN.test(rateKey) ||
    raw.toLowerCase() === mfaKey.toLowerCase() ||
    raw.toLowerCase() === rateKey.toLowerCase() ||
    mfaKey.toLowerCase() === rateKey.toLowerCase()
  ) {
    throw new Error("Invalid administrative encryption configuration");
  }

  return Buffer.from(raw, "hex");

}

/**
 * Strict Base64URL decoding.
 */
function decodeCanonical(
  value: string,
  expectedLength?: number
): Buffer {

  if (
    typeof value !== "string" ||
    !/^[A-Za-z0-9_-]+$/.test(value)
  ) {
    throw new Error("Invalid credential encoding");
  }

  const decoded =
    Buffer.from(value, "base64url");

  if (
    decoded.length === 0 ||
    decoded.toString("base64url") !== value ||
    (
      expectedLength !== undefined &&
      decoded.length !== expectedLength
    )
  ) {
    throw new Error("Invalid credential encoding");
  }

  return decoded;

}

/**
 * Create a 256-bit opaque browser session handle.
 */
export function createAdminSessionHandle(): string {

  if (!isAdminAuthEnabled()) {
    throw new Error("Administrative authentication unavailable");
  }

  return randomBytes(32).toString("base64url");

}

/**
 * Verify canonical 256-bit session handle format.
 */
export function isAdminSessionHandle(
  value: unknown
): value is string {

  if (
    typeof value !== "string" ||
    value.length !== 43
  ) {
    return false;
  }

  try {

    decodeCanonical(value, 32);

    return true;

  } catch {

    return false;

  }

}

/**
 * Hash the opaque cookie handle before database use.
 */
export function hashAdminSessionHandle(
  handle: string
): string {

  if (!isAdminSessionHandle(handle)) {
    throw new Error("Invalid administrative session handle");
  }

  return createHash("sha256")
    .update("mby:admin:test:session-handle:v1:")
    .update(handle, "utf8")
    .digest("hex");

}

/**
 * Bind encrypted credentials to an exact environment,
 * native identity, opaque handle and credential version.
 */
function createAssociatedData(
  binding: AdminCredentialBinding
): Buffer {

  if (
    !binding ||
    typeof binding.userId !== "string" ||
    !UUID_PATTERN.test(binding.userId) ||
    typeof binding.authSessionId !== "string" ||
    !UUID_PATTERN.test(binding.authSessionId) ||
    typeof binding.handleHash !== "string" ||
    !HANDLE_HASH_PATTERN.test(binding.handleHash) ||
    !Number.isSafeInteger(binding.version) ||
    binding.version < 1 ||
    binding.version > 2147483647
  ) {
    throw new Error("Invalid credential binding");
  }

  return Buffer.from(
    JSON.stringify([
      "mby-admin-session-credentials",
      ENVELOPE_VERSION,
      PROJECT_URL,
      ADMIN_ORIGIN,
      binding.userId.toLowerCase(),
      binding.authSessionId.toLowerCase(),
      binding.handleHash,
      binding.version
    ]),
    "utf8"
  );

}

/**
 * Accept only the exact credential payload.
 *
 * JWT signatures and native session ownership are
 * validated separately by the authentication layer.
 */
function validateCredentials(
  value: unknown
): AdminSessionCredentials {

  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    throw new Error("Invalid credential payload");
  }

  const record =
    value as Record<string, unknown>;

  if (
    Object.keys(record).length !== 2 ||
    typeof record.accessToken !== "string" ||
    typeof record.refreshToken !== "string" ||
    record.accessToken.length === 0 ||
    record.accessToken.length > MAX_ACCESS_TOKEN_LENGTH ||
    record.refreshToken.length === 0 ||
    record.refreshToken.length > MAX_REFRESH_TOKEN_LENGTH ||
    /\s/.test(record.accessToken) ||
    /\s/.test(record.refreshToken) ||
    !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
      .test(record.accessToken) ||
    !/^[A-Za-z0-9_-]+$/.test(record.refreshToken)
  ) {
    throw new Error("Invalid credential payload");
  }

  return Object.freeze({
    accessToken: record.accessToken,
    refreshToken: record.refreshToken
  });

}

/**
 * Encrypt a native access token and refresh token.
 *
 * Every encryption operation uses a fresh 96-bit IV.
 * Authentication tag size: 128 bits.
 */
export function encryptAdminCredentials(
  credentials: AdminSessionCredentials,
  binding: AdminCredentialBinding
): string {

  const payload =
    validateCredentials(credentials);

  const aad =
    createAssociatedData(binding);

  const key =
    getEncryptionKey();

  const plaintext =
    Buffer.from(JSON.stringify(payload), "utf8");

  try {

    const iv = randomBytes(12);

    const cipher = createCipheriv(
      "aes-256-gcm",
      key,
      iv,
      { authTagLength: 16 }
    );

    cipher.setAAD(aad);

    const encrypted = Buffer.concat([
      cipher.update(plaintext),
      cipher.final()
    ]);

    const tag = cipher.getAuthTag();

    const envelope = [
      ENVELOPE_VERSION,
      iv.toString("base64url"),
      encrypted.toString("base64url"),
      tag.toString("base64url")
    ].join(".");

    if (envelope.length > MAX_ENVELOPE_LENGTH) {
      throw new Error("Credential envelope exceeds limit");
    }

    return envelope;

  } finally {

    key.fill(0);
    plaintext.fill(0);

  }

}

/**
 * Decrypt an authenticated credential envelope.
 *
 * Any alteration or binding mismatch is rejected.
 * Do not expose crypto errors or plaintext in logs.
 */
export function decryptAdminCredentials(
  envelope: string,
  binding: AdminCredentialBinding
): AdminSessionCredentials {

  const aad =
    createAssociatedData(binding);

  const key =
    getEncryptionKey();

  let plaintext: Buffer | undefined;

  try {

    if (
      typeof envelope !== "string" ||
      envelope.length < 45 ||
      envelope.length > MAX_ENVELOPE_LENGTH
    ) {
      throw new Error("Invalid envelope");
    }

    const parts = envelope.split(".");

    if (
      parts.length !== 4 ||
      parts[0] !== ENVELOPE_VERSION
    ) {
      throw new Error("Invalid envelope version");
    }

    const iv =
      decodeCanonical(parts[1], 12);

    const encrypted =
      decodeCanonical(parts[2]);

    const tag =
      decodeCanonical(parts[3], 16);

    const decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      iv,
      { authTagLength: 16 }
    );

    decipher.setAAD(aad);
    decipher.setAuthTag(tag);

    plaintext = Buffer.concat([
      decipher.update(encrypted),
      decipher.final()
    ]);

    return validateCredentials(
      JSON.parse(plaintext.toString("utf8"))
    );

  } catch {

    throw new Error("Administrative credential decryption failed");

  } finally {

    key.fill(0);
    plaintext?.fill(0);

  }

}
