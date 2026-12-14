/**
 * MBY Consulting - Administrative MFA orchestration
 *
 * ADM-UI.04 / D03.03-D02-C02-A
 *
 * Server-side only.
 * PostgreSQL-controlled MFA verification.
 * Native Supabase TOTP validation.
 * Fail-closed handling of uncertain outcomes.
 *
 * No Owner activation.
 * Administrative session creation after regular MFA.
 * Dashboard access remains controlled separately.
 */

import "server-only";

import { getAdminEnvironment } from "./admin-environment";

import {
  establishAdministrativeSession,
} from "./admin-session-service";

import {
  ADMIN_MFA_MAX_SVG_BYTES,
  ADMIN_MFA_QR_PREFIX,
  isAdminMfaEnrollmentPayload,
} from "./mfa-enrollment-contract";

import {
  verifyAdminIdentity,
  isAdminUuid,
} from "./auth-identity";

import {
  beginAdminMfaSession,
  reserveAdminMfaEnrollment,
  registerAdminMfaFactor,
  getAdminEligibility,
  getAdminMfaSession,
  reserveAdminMfaVerification,
  bindAdminMfaChallenge,
  completeAdminMfaVerification,
  failAdminMfaVerification,
  cancelAdminMfaSession,
} from "./mfa-db";

import {
  readIntermediateMfaContext,
  clearIntermediateMfaCookie,
  type IntermediateMfaContext,
} from "./mfa-session";

// ============================================================
// 1. Safe result contracts
// ============================================================

export type MfaServiceCode =
  | "ENROLLMENT_REQUIRED"
  | "ENROLLMENT_READY"
  | "MFA_READY"
  | "MFA_VERIFIED"
  | "ENROLLMENT_VERIFIED"
  | "INVALID_REQUEST"
  | "MFA_DENIED"
  | "MFA_BUSY"
  | "MFA_EXPIRED"
  | "MFA_RATE_LIMITED"
  | "MFA_INVALID_CODE"
  | "MFA_RESTART_REQUIRED"
  | "MFA_CANCELLED"
  | "SERVICE_UNAVAILABLE";

// ============================================================
// 2. Verify the absolute application deadline
// ============================================================

function assertContextLifetime(
  context: IntermediateMfaContext
): void {

  if (
    Math.floor(Date.now() / 1000) >=
      context.expiresAt
  ) {
    throw new Error("Intermediate MFA deadline exceeded.");
  }

}

// ============================================================
// 3. Secure termination
// ============================================================

async function terminateMfaFlow(
  context?: IntermediateMfaContext
): Promise<boolean> {

  let success = true;

  if (context) {

    // Revoke the application MFA session before
    // deleting the native Auth session.

    try {

      const cancelled =
        await cancelAdminMfaSession(
          context.identity
        );

      if (!cancelled) {

        // A false result can also mean that the
        // intermediate SQL session was never opened.
        // Do not claim confirmed SQL cancellation
        // when its outcome cannot be established.

        success = false;

      }

    } catch {

      success = false;

    }

    try {

      const { error } =
        await context.client.auth.signOut({
          scope: "local",
        });

      if (error) {
        success = false;
      }

    } catch {

      success = false;

    }

  }

  try {

    await clearIntermediateMfaCookie();

  } catch {

    success = false;

  }

  return success;

}

// ============================================================
// 4. Initialize authorized MFA flow
// ============================================================

export async function initializeMfaFlow(
  authorization?: string
): Promise<MfaServiceCode> {

  let context:
    | IntermediateMfaContext
    | undefined;

  try {

    context =
      await readIntermediateMfaContext();

    assertContextLifetime(context);

    const eligibility =
      await getAdminEligibility(
        context.identity
      );

    if (eligibility === "denied") {

      const closed =
        await terminateMfaFlow(context);

      return closed
        ? "MFA_DENIED"
        : "SERVICE_UNAVAILABLE";

    }

    if (
      eligibility === "pending_mfa" &&
      authorization === undefined
    ) {
      return "ENROLLMENT_REQUIRED";
    }

    if (
      authorization !== undefined &&
      !/^[0-9a-f]{64}$/.test(authorization)
    ) {
      return "INVALID_REQUEST";
    }

    const result =
      await beginAdminMfaSession(
        context.identity,
        authorization
      );

    assertContextLifetime(context);

    if (result === "initial_enrollment") {
      return "ENROLLMENT_READY";
    }

    if (result === "authentication") {
      return "MFA_READY";
    }

    if (result === "rate_limited") {

      const closed =
        await terminateMfaFlow(context);

      return closed
        ? "MFA_RATE_LIMITED"
        : "SERVICE_UNAVAILABLE";

    }

    return "MFA_DENIED";

  } catch {

    await terminateMfaFlow(context);

    return "SERVICE_UNAVAILABLE";

  }

}

// ============================================================
// 5. Read restricted MFA status
// ============================================================

export async function getMfaFlowStatus() {

  const context =
    await readIntermediateMfaContext();

  assertContextLifetime(context);

  const eligibility =
    await getAdminEligibility(
      context.identity
    );

  const state =
    await getAdminMfaSession(
      context.identity
    );

  assertContextLifetime(context);

  const deadline =
    context.expiresAt * 1000;

  return {
    eligibility,
    session: state
      ? {
          purpose: state.purpose,
          status: state.status,
          attemptsRemaining:
            state.attemptsRemaining,
          expiresAt: new Date(
            Math.min(
              deadline,
              state.expiresAt.getTime()
            )
          ).toISOString(),
        }
      : null,
    intermediateExpiresAt:
      new Date(deadline).toISOString(),
  };

}

// ============================================================
// 6. Verify a six-digit TOTP code
// ============================================================

export async function verifyMfaCode(
  code: string
): Promise<MfaServiceCode> {

  if (
    typeof code !== "string" ||
    !/^[0-9]{6}$/.test(code)
  ) {
    return "INVALID_REQUEST";
  }

  let context:
    | IntermediateMfaContext
    | undefined;

  let operationId:
    | string
    | undefined;

  try {

    context =
      await readIntermediateMfaContext();

    assertContextLifetime(context);

    const state =
      await getAdminMfaSession(
        context.identity
      );

    if (
      !state ||
      state.status !== "open"
    ) {

      const closed =
        await terminateMfaFlow(context);

      return closed
        ? "MFA_EXPIRED"
        : "SERVICE_UNAVAILABLE";

    }

    // Reservation must commit before Auth is called.

    const reservation =
      await reserveAdminMfaVerification(
        context.identity
      );

    if (reservation.code !== "allowed") {

      if (reservation.code === "busy") {
        return "MFA_BUSY";
      }

      const closed =
        await terminateMfaFlow(context);

      if (!closed) {
        return "SERVICE_UNAVAILABLE";
      }

      switch (reservation.code) {

        case "rate_limited":
          return "MFA_RATE_LIMITED";

        case "expired":
          return "MFA_EXPIRED";

        case "restart_required":
          return "MFA_RESTART_REQUIRED";

        default:
          return "MFA_DENIED";

      }

    }

    operationId =
      reservation.operationId;

    assertContextLifetime(context);

    // Factor ID is resolved by PostgreSQL.
    // Never accept a factor ID from browser input.

    const challenge =
      await context.client.auth.mfa.challenge({
        factorId: reservation.factorId,
      });

    if (
      challenge.error ||
      !isAdminUuid(challenge.data?.id)
    ) {
      throw new Error("Native MFA challenge failed.");
    }

    assertContextLifetime(context);

    const bound =
      await bindAdminMfaChallenge(
        context.identity,
        operationId,
        challenge.data.id
      );

    if (!bound) {
      throw new Error("MFA challenge binding failed.");
    }

    assertContextLifetime(context);

    const verificationStartedAt =
      Math.floor(Date.now() / 1000);

    const verification =
      await context.client.auth.mfa.verify({
        factorId: reservation.factorId,
        challengeId: challenge.data.id,
        code,
      });

    // Only a specific documented wrong-code response
    // can allow another attempt.
    // All other failures are treated as uncertain.

    if (verification.error) {

      if (
        verification.error.code ===
          "mfa_verification_failed"
      ) {

        const closed =
          await failAdminMfaVerification(
            context.identity,
            operationId,
            false
          );

        if (!closed) {
          throw new Error("MFA failure closure rejected.");
        }

        operationId = undefined;

        const nextState =
          await getAdminMfaSession(
            context.identity
          );

        if (
          nextState?.status === "open"
        ) {

          assertContextLifetime(context);

          return "MFA_INVALID_CODE";

        }

        const terminated =
          await terminateMfaFlow(context);

        return terminated
          ? "MFA_RESTART_REQUIRED"
          : "SERVICE_UNAVAILABLE";

      }

      throw new Error("Uncertain native MFA outcome.");

    }

    if (
      !verification.data?.access_token
    ) {
      throw new Error("Verified MFA token unavailable.");
    }

    assertContextLifetime(context);

    // Verify the JWT returned by this exact server call.

    const elevatedIdentity =
      await verifyAdminIdentity(
        context.client,
        verification.data.access_token,
        "aal2"
      );

    assertContextLifetime(context);

    if (
      elevatedIdentity.mfaAuthenticatedAt === null ||
      elevatedIdentity.mfaAuthenticatedAt <
        verificationStartedAt - 5 ||
      elevatedIdentity.mfaAuthenticatedAt >
        Math.floor(Date.now() / 1000) + 5
    ) {
      throw new Error("MFA authentication freshness rejected.");
    }

    const completed =
      await completeAdminMfaVerification(
        context.identity,
        elevatedIdentity,
        operationId
      );

    if (!completed) {
      throw new Error("MFA completion rejected.");
    }

    const completedOperationId = operationId;

    operationId = undefined;

    // Initial enrollment and regular authentication
    // remain separate security transitions.

    if (state.purpose === "initial_enrollment") {

      // Initial enrollment does not grant dashboard
      // access and must not persist AAL2 credentials.

      const { error: signOutError } =
        await context.client.auth.signOut({
          scope: "local",
        });

      await clearIntermediateMfaCookie();

      return signOutError
        ? "SERVICE_UNAVAILABLE"
        : "ENROLLMENT_VERIFIED";

    }

    if (state.purpose !== "authentication") {

      throw new Error(
        "Unexpected completed MFA purpose"
      );

    }

    const accessToken =
      verification.data.access_token;

    const refreshToken =
      verification.data.refresh_token;

    if (
      typeof accessToken !== "string" ||
      accessToken.length === 0 ||
      typeof refreshToken !== "string" ||
      refreshToken.length === 0 ||
      !isAdminUuid(completedOperationId)
    ) {

      throw new Error(
        "Administrative session credentials unavailable"
      );

    }

    // End the intermediate browser authentication
    // context before issuing the administrative cookie.
    //
    // Do not sign out the native session here:
    // it is required by the AAL2 administrative registry.

    await clearIntermediateMfaCookie();

    // The lifecycle service owns compensating recovery
    // after this transition.
    //
    // Do not invoke terminateMfaFlow on an uncertain
    // administrative creation result: it might close
    // a valid session established by another request.

    let established:
      Awaited<
        ReturnType<
          typeof establishAdministrativeSession
        >
      >;

    try {

      established =
        await establishAdministrativeSession(
          elevatedIdentity,
          {
            accessToken,
            refreshToken,
          },
          completedOperationId
        );

    } catch {

      return "SERVICE_UNAVAILABLE";

    }

    switch (established) {

      case "SESSION_CREATED":

        return "MFA_VERIFIED";

      case "SESSION_ALREADY_EXISTS":

        return "MFA_BUSY";

      case "SESSION_DENIED":

        return "MFA_DENIED";

      default:

        return "SERVICE_UNAVAILABLE";

    }

  } catch {

    if (context && operationId) {

      try {

        await failAdminMfaVerification(
          context.identity,
          operationId,
          true
        );

      } catch {

        // Do not expose SQL errors.
        // Continue to native session termination.

      }

    }

    await terminateMfaFlow(context);

    return "SERVICE_UNAVAILABLE";

  }

}

// ============================================================
// 7. Explicit MFA cancellation
// ============================================================

export async function cancelMfaFlow():
  Promise<MfaServiceCode> {

  try {

    const context =
      await readIntermediateMfaContext();

    const closed =
      await terminateMfaFlow(context);

    return closed
      ? "MFA_CANCELLED"
      : "SERVICE_UNAVAILABLE";

  } catch {

    await terminateMfaFlow();

    return "SERVICE_UNAVAILABLE";

  }

}


// ============================================================
// 8. Initial TOTP enrollment
// ============================================================

export type MfaEnrollmentResult =
  | Readonly<{
      code: "ENROLLMENT_CREATED";
      qrCode: string;
      manualSetupKey: string;
    }>
  | Readonly<{
      code:
        | "MFA_DENIED"
        | "MFA_EXPIRED"
        | "MFA_BUSY"
        | "MFA_RESTART_REQUIRED"
        | "SERVICE_UNAVAILABLE";
    }>;

/**
 * Convert the native SVG QR code into a restricted image URL.
 *
 * The client must display this using an image element.
 * Never inject the SVG into HTML or use dangerouslySetInnerHTML.
 */
function prepareEnrollmentQrCode(
  value: unknown
): string {

  const maxSvgBytes = ADMIN_MFA_MAX_SVG_BYTES;
  const maxInputLength = 2 * 1024 * 1024;

  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > maxInputLength
  ) {
    throw new Error("QR_INPUT_INVALID");
  }

  const rawPrefix = "data:image/svg+xml;utf-8,";
  const charsetPrefix = "data:image/svg+xml;charset=utf-8,";
  const plainPrefix = "data:image/svg+xml,";
  const base64Prefix = ADMIN_MFA_QR_PREFIX;

  let svg: string;

  if (value.startsWith(base64Prefix)) {

    const content = value.slice(base64Prefix.length);

    if (
      !/^[A-Za-z0-9+/]+={0,2}$/.test(content) ||
      content.length % 4 !== 0
    ) {
      throw new Error("QR_BASE64_INVALID");
    }

    const decoded = Buffer.from(content, "base64");

    if (decoded.toString("base64") !== content) {
      throw new Error("QR_BASE64_INVALID");
    }

    svg = new TextDecoder(
      "utf-8",
      { fatal: true }
    ).decode(decoded);

  } else {

    const prefix = [
      rawPrefix,
      charsetPrefix,
      plainPrefix,
    ].find(candidate =>
      value.startsWith(candidate)
    );

    if (prefix) {

      const content =
        value.slice(prefix.length);

      svg = content.trimStart().startsWith("<")
        ? content
        : decodeURIComponent(content);

    } else {

      svg = value;

    }

  }

  if (
    Buffer.byteLength(svg, "utf8") >
      maxSvgBytes
  ) {
    throw new Error("QR_SIZE_INVALID");
  }

  // Normalize XML serialization metadata without
  // changing the actual QR code geometry.

  svg = svg
    .replace(/^\uFEFF/, "")
    .trim();

  svg = svg.replace(
    /^<\?xml\s+[^?]*\?>\s*/i,
    ""
  );

  // Remove leading XML comments.

  while (svg.startsWith("<!--")) {

    const commentEnd = svg.indexOf("-->");

    if (commentEnd < 0) {
      throw new Error("QR_XML_INVALID");
    }

    svg = svg
      .slice(commentEnd + 3)
      .trimStart();

  }

  // Reject DTDs, entities, processing instructions
  // and unexpected active SVG content.
  // The SVG is never injected into HTML.

  if (
    /<!DOCTYPE|<!ENTITY|<\?/i.test(svg) ||
    /<(?:script|foreignObject|iframe|object|embed|image|use|style|animate|set)\b/i.test(svg) ||
    /\bon[a-z]+\s*=/i.test(svg) ||
    /\b(?:xlink:)?href\s*=/i.test(svg) ||
    /url\s*\(/i.test(svg)
  ) {
    throw new Error("QR_UNSUPPORTED_CONTENT");
  }

  if (
    !/^<svg(?:\s|>)/i.test(svg) ||
    !/<\/svg>\s*$/i.test(svg)
  ) {
    throw new Error("QR_ROOT_INVALID");
  }

  return (
    ADMIN_MFA_QR_PREFIX +
    Buffer.from(svg, "utf8").toString("base64")
  );

}

export async function enrollAdminTotpFactor():
  Promise<MfaEnrollmentResult> {

  let context:
    | IntermediateMfaContext
    | undefined;

  let reservationGranted = false;

  let enrollmentStage:
    | "context"
    | "reservation"
    | "native_enrollment"
    | "registration"
    | "qr_normalization"
    | "manual_key_validation"
    | "response" = "context";

  try {

    context =
      await readIntermediateMfaContext();

    assertContextLifetime(context);

    const eligibility =
      await getAdminEligibility(
        context.identity
      );

    const state =
      await getAdminMfaSession(
        context.identity
      );

    if (
      eligibility !== "pending_mfa" ||
      !state ||
      state.purpose !== "initial_enrollment"
    ) {
      return { code: "MFA_DENIED" };
    }

    if (
      state.status !== "open" ||
      state.expiresAt.getTime() <= Date.now()
    ) {
      return { code: "MFA_EXPIRED" };
    }

    // Commit the single-use database reservation before
    // making any native Auth enrollment request.

    enrollmentStage = "reservation";

    const reservation =
      await reserveAdminMfaEnrollment(
        context.identity
      );

    if (reservation === "already_reserved") {

      // A second request must never create another factor.
      // Do not cancel a possibly concurrent valid enrollment.

      return { code: "MFA_BUSY" };

    }

    if (reservation === "expired") {
      return { code: "MFA_EXPIRED" };
    }

    if (reservation !== "allowed") {
      return { code: "MFA_DENIED" };
    }

    reservationGranted = true;

    assertContextLifetime(context);

    // Create exactly one native TOTP factor.
    // Do not automatically retry an uncertain response.

    enrollmentStage = "native_enrollment";

    const enrollment =
      await context.client.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "MBY Consulting Admin",
        issuer: getAdminEnvironment().environment === "production" ? "MBY Consulting PROD" : "MBY Consulting TEST",
      });

    if (
      enrollment.error ||
      !enrollment.data ||
      enrollment.data.type !== "totp" ||
      !isAdminUuid(enrollment.data.id)
    ) {
      throw new Error("Native TOTP enrollment failed.");
    }

    assertContextLifetime(context);

    enrollmentStage = "registration";

    const registered =
      await registerAdminMfaFactor(
        context.identity,
        enrollment.data.id
      );

    if (!registered) {
      throw new Error("Native factor registration rejected.");
    }

    assertContextLifetime(context);

    enrollmentStage = "qr_normalization";

    const qrCode = prepareEnrollmentQrCode(
      enrollment.data.totp.qr_code
    );

    enrollmentStage = "manual_key_validation";

    const manualSetupKey =
      enrollment.data.totp.secret;

    if (
      !isAdminMfaEnrollmentPayload({
        qrCode,
        manualSetupKey,
      })
    ) {
      throw new Error("Invalid native enrollment payload.");
    }

    assertContextLifetime(context);

    // The QR code and setup key are returned only
    // to the authorized enrollment interface.
    //
    // They must never be logged, cached or persisted.

    enrollmentStage = "response";

    return {
      code: "ENROLLMENT_CREATED",
      qrCode,
      manualSetupKey,
    };

  } catch {

    // Fixed technical stage only.
    // Never log the exception, QR code, setup key,
    // tokens, identity or native Auth response.

    console.warn(
      "[MBY Admin MFA] Enrollment failed:",
      enrollmentStage
    );

    if (context && reservationGranted) {

      // Do not automatically delete a native factor:
      // the result of enrollment may be uncertain.
      //
      // Maintenance recovery is required.

      const closed =
        await terminateMfaFlow(context);

      return {
        code: closed
          ? "MFA_RESTART_REQUIRED"
          : "SERVICE_UNAVAILABLE",
      };

    }

    return {
      code: "SERVICE_UNAVAILABLE",
    };

  }

}
