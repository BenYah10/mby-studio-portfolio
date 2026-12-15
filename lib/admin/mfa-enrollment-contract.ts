/**
 * MBY Consulting - Shared MFA enrollment contract
 *
 * ADM-UI.04 / D03.03-D02-F05-R05
 *
 * Browser-safe and server-safe validation.
 * No secrets, storage or infrastructure dependencies.
 * The server remains responsible for SVG sanitization.
 */

export const ADMIN_MFA_MAX_SVG_BYTES =
  512 * 1024;

export const ADMIN_MFA_QR_PREFIX =
  "data:image/svg+xml;base64,";

export const ADMIN_MFA_MAX_QR_LENGTH =
  ADMIN_MFA_QR_PREFIX.length +
  4 * Math.ceil(ADMIN_MFA_MAX_SVG_BYTES / 3);

export function isAdminMfaSetupKey(
  value: unknown
): value is string {

  return (
    typeof value === "string" &&
    value.length >= 16 &&
    value.length <= 128 &&
    /^[A-Z2-7]+={0,6}$/i.test(value)
  );

}

export function isAdminMfaQrCode(
  value: unknown
): value is string {

  if (
    typeof value !== "string" ||
    value.length > ADMIN_MFA_MAX_QR_LENGTH ||
    !value.startsWith(ADMIN_MFA_QR_PREFIX)
  ) {
    return false;
  }

  const encoded = value.slice(
    ADMIN_MFA_QR_PREFIX.length
  );

  if (
    encoded.length === 0 ||
    encoded.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)
  ) {
    return false;
  }

  const padding =
    encoded.endsWith("==")
      ? 2
      : encoded.endsWith("=")
        ? 1
        : 0;

  const decodedBytes =
    (encoded.length / 4) * 3 - padding;

  return (
    decodedBytes > 0 &&
    decodedBytes <= ADMIN_MFA_MAX_SVG_BYTES
  );

}

export type AdminMfaEnrollmentPayload = {
  qrCode: string;
  manualSetupKey: string;
};

export function isAdminMfaEnrollmentPayload(
  value: unknown
): value is AdminMfaEnrollmentPayload {

  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    return false;
  }

  const payload =
    value as Record<string, unknown>;

  return (
    isAdminMfaQrCode(payload.qrCode) &&
    isAdminMfaSetupKey(payload.manualSetupKey)
  );

}
