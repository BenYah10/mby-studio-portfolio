/**
 * MBY Consulting - Administrative session lifecycle service.
 *
 * ADM-D03.04-B03-D04-C-D-E
 *
 * Server-side only.
 * Verified AAL2 identities.
 * Encrypted native credentials.
 * PostgreSQL-authoritative session deadlines and RBAC.
 * Explicit refresh reservation and fail-closed recovery.
 *
 * Not yet connected to the MFA HTTP flow.
 */

import "server-only";

import {
  assertVerifiedAdminIdentity,
  isAdminUuid,
  type VerifiedAdminIdentity,
} from "./auth-identity";

import {
  isAdminAuthEnabled,
} from "./auth-config";

import {
  createAdminSession,
  getAdminSession,
  touchAdminSession,
  revokeAdminSession,
  authorizeAdminSession,
  isAdminPermission,
  type AdminPermission,
  type AdminSessionState,
} from "./admin-session-db";

import {
  createAdminSessionHandle,
  hashAdminSessionHandle,
  encryptAdminCredentials,
  decryptAdminCredentials,
  type AdminSessionCredentials,
} from "./admin-session-crypto";

import {
  storeAdminCredentials,
  getAdminCredentials,
  reserveAdminRefresh,
  completeAdminRefresh,
  abortAdminRefresh,
  revokeAdminSessionByHandle,
  type AdminCredentialRecord,
} from "./admin-credentials-db";

import {
  readAdminSessionHandle,
  writeAdminSessionCookie,
  clearAdminSessionCookie,
} from "./admin-session-cookie";

import {
  verifyAdministrativeToken,
  getTokenExpirationHint,
  getStoredAuthenticationBinding,
  refreshAdministrativeTokens,
  signOutAdministrativeToken,
} from "./admin-session-auth";

const REFRESH_THRESHOLD_SECONDS = 120;

/**
 * Attempt handle-based administrative revocation.
 *
 * Do not disclose database errors.
 * A false result is not a positive revocation proof.
 */
async function revokeHandleSafely(
  handleHash: string
): Promise<boolean> {

  try {

    return await revokeAdminSessionByHandle(
      handleHash
    );

  } catch {

    return false;

  }

}

export type AdminSessionServiceCode =
  | "SESSION_CREATED"
  | "SESSION_DENIED"
  | "SESSION_ALREADY_EXISTS"
  | "SESSION_BUSY"
  | "SESSION_RESTART_REQUIRED"
  | "SESSION_REFRESH_REQUIRED"
  | "SESSION_SIGNED_OUT"
  | "SERVICE_UNAVAILABLE";

export type AdministrativeAccess =
  | Readonly<{
      result: "authorized";
      identity: VerifiedAdminIdentity;
      session: AdminSessionState;
    }>
  | Readonly<{
      result:
        | "denied"
        | "busy"
        | "refresh_required"
        | "restart_required"
        | "unavailable";
    }>;

/**
 * Require the exact native user and session.
 */
function assertIdentityBinding(
  identity: VerifiedAdminIdentity,
  expectedUserId: string,
  expectedAuthSessionId: string
): void {

  if (
    identity.userId !== expectedUserId ||
    identity.authSessionId !== expectedAuthSessionId
  ) {
    throw new Error("Administrative identity binding rejected");
  }

}

/**
 * Prevent unexpected identity changes during transition.
 */
function assertSameAuthentication(
  original: VerifiedAdminIdentity,
  current: VerifiedAdminIdentity
): void {

  assertIdentityBinding(
    current,
    original.userId,
    original.authSessionId
  );

  if (
    current.primaryAuthenticatedAt !==
      original.primaryAuthenticatedAt ||
    current.mfaAuthenticatedAt !==
      original.mfaAuthenticatedAt
  ) {
    throw new Error("Administrative authentication changed");
  }

}

/**
 * Best-effort administrative revocation.
 *
 * Do not expose internal database errors.
 */
async function revokeSafely(
  identity: VerifiedAdminIdentity
): Promise<boolean> {

  try {

    return await revokeAdminSession(
      identity,
      "security_policy"
    );

  } catch {

    return false;

  }

}

/**
 * Clear cookie only from an approved mutation route.
 */
async function clearCookieSafely(): Promise<boolean> {

  try {

    await clearAdminSessionCookie();

    return true;

  } catch {

    return false;

  }

}

/**
 * Establish an administrative session after regular MFA.
 *
 * The operation ID and credentials must originate from
 * the verified server-side MFA operation, never from
 * browser-supplied authentication claims.
 */
export async function establishAdministrativeSession(
  initialIdentity: VerifiedAdminIdentity,
  credentials: AdminSessionCredentials,
  operationId: string
): Promise<AdminSessionServiceCode> {

  let verified:
    | VerifiedAdminIdentity
    | undefined;

  let administrativeIdentity:
    | VerifiedAdminIdentity
    | undefined;

  let sessionCreated = false;
  let creationAttempted = false;
  let createdHandleHash: string | undefined;

  try {

    if (
      !isAdminAuthEnabled() ||
      !isAdminUuid(operationId)
    ) {
      return "SESSION_DENIED";
    }

    assertVerifiedAdminIdentity(
      initialIdentity,
      "aal2",
      "initial"
    );

    verified =
      await verifyAdministrativeToken(
        credentials.accessToken,
        "initial"
      );

    assertSameAuthentication(
      initialIdentity,
      verified
    );

    if (
      initialIdentity.issuedAt !== verified.issuedAt ||
      initialIdentity.expiresAt !== verified.expiresAt
    ) {
      throw new Error("Initial token binding rejected");
    }

    const handle = createAdminSessionHandle();

    const handleHash =
      hashAdminSessionHandle(handle);

    createdHandleHash = handleHash;

    const ciphertext =
      encryptAdminCredentials(
        credentials,
        {
          userId: verified.userId,
          authSessionId: verified.authSessionId,
          handleHash,
          version: 1,
        }
      );

    // Establish a separately verified administrative
    // identity without weakening the initial MFA guard.

    administrativeIdentity =
      await verifyAdministrativeToken(
        credentials.accessToken,
        "administrative"
      );

    assertSameAuthentication(
      verified,
      administrativeIdentity
    );

    creationAttempted = true;

    const result =
      await createAdminSession(
        verified,
        operationId
      );

    if (result !== "created") {

      creationAttempted = false;

      // Do not revoke a previously established session.
      if (result === "already_used") {

        return "SESSION_DENIED";

      }

      const nativeClosed =
        await signOutAdministrativeToken(
          credentials.accessToken
        );

      if (!nativeClosed) {
        return "SERVICE_UNAVAILABLE";
      }

      return result === "active_session_exists"
        ? "SESSION_ALREADY_EXISTS"
        : "SESSION_DENIED";

    }

    sessionCreated = true;

    const stored =
      await storeAdminCredentials(
        verified,
        handleHash,
        ciphertext
      );

    if (!stored) {
      throw new Error("Credential persistence rejected");
    }

    const state =
      await getAdminSession(
        administrativeIdentity
      );

    if (!state) {
      throw new Error("Administrative session unavailable");
    }

    const authorized =
      await authorizeAdminSession(
        administrativeIdentity,
        "dashboard.read"
      );

    if (!authorized) {
      throw new Error("Dashboard authorization rejected");
    }

    // The browser receives the opaque handle only
    // after registry and credential persistence succeed.

    await writeAdminSessionCookie(
      handle,
      state.expiresAt
    );

    return "SESSION_CREATED";

  } catch {

    if (sessionCreated) {

      let revoked = false;

      if (createdHandleHash) {

        revoked = await revokeHandleSafely(
          createdHandleHash
        );

      }

      if (
        !revoked &&
        (administrativeIdentity || verified)
      ) {

        await revokeSafely(
          administrativeIdentity ?? verified!
        );

      }

      if (verified) {

        await signOutAdministrativeToken(
          credentials.accessToken
        );

      }

      await clearCookieSafely();

    } else if (creationAttempted) {

      // A lost SQL response does not establish that
      // this invocation created the session.
      //
      // Do not revoke by native identity, sign out
      // or clear a possibly pre-existing valid cookie.
      //
      // A newly generated handle may safely be
      // revoked if it was persisted by this invocation.

      if (createdHandleHash) {

        await revokeHandleSafely(
          createdHandleHash
        );

      }

    }

    return "SERVICE_UNAVAILABLE";

  }

}

/**
 * Resolve an encrypted credential envelope.
 */
function decryptRecord(
  record: AdminCredentialRecord,
  handleHash: string
): AdminSessionCredentials {

  return decryptAdminCredentials(
    record.ciphertext,
    {
      userId: record.userId,
      authSessionId: record.authSessionId,
      handleHash,
      version: record.version,
    }
  );

}

/**
 * Check the registry identity and both deadlines.
 */
async function verifyRecord(
  record: AdminCredentialRecord,
  credentials: AdminSessionCredentials
): Promise<{
  identity: VerifiedAdminIdentity;
  session: AdminSessionState;
}> {

  const identity =
    await verifyAdministrativeToken(
      credentials.accessToken,
      "administrative"
    );

  assertIdentityBinding(
    identity,
    record.userId,
    record.authSessionId
  );

  const session =
    await getAdminSession(identity);

  if (
    !session ||
    session.sessionId !== record.sessionId ||
    session.expiresAt.getTime() !==
      record.expiresAt.getTime()
  ) {
    throw new Error("Administrative registry binding rejected");
  }

  return {
    identity,
    session,
  };

}

/**
 * Read and authorize the current administrative session.
 *
 * This function never performs native token refresh.
 * It never writes or deletes browser cookies.
 *
 * Call from protected server-side pages or read endpoints.
 */
export async function readAdministrativeAccess(
  permission: AdminPermission
): Promise<AdministrativeAccess> {

  try {

    if (
      !isAdminAuthEnabled() ||
      !isAdminPermission(permission)
    ) {
      return { result: "denied" };
    }

    const handle =
      await readAdminSessionHandle();

    if (!handle) {
      return { result: "denied" };
    }

    const hash =
      hashAdminSessionHandle(handle);

    const lookup =
      await getAdminCredentials(hash);

    if (lookup.result !== "available") {

      return { result: lookup.result };

    }

    const record =
      lookup.credentials;

    const credentials =
      decryptRecord(record, hash);

    const now =
      Math.floor(Date.now() / 1000);

    // Expiration is used only to decide whether
    // the explicit refresh endpoint is required.

    const expiration =
      getTokenExpirationHint(
        credentials.accessToken
      );

    if (
      expiration <=
      now + REFRESH_THRESHOLD_SECONDS
    ) {

      return { result: "refresh_required" };

    }

    const verified =
      await verifyRecord(
        record,
        credentials
      );

    const authorized =
      await authorizeAdminSession(
        verified.identity,
        permission
      );

    if (!authorized) {
      return { result: "denied" };
    }

    return Object.freeze({
      result: "authorized",
      identity: verified.identity,
      session: verified.session,
    });

  } catch {

    return { result: "unavailable" };

  }

}

/**
 * Explicit user activity.
 *
 * This must be called only from an approved
 * same-origin POST endpoint.
 *
 * Background polling must not renew inactivity.
 */
export async function recordAdministrativeActivity():
  Promise<boolean> {

  try {

    const access =
      await readAdministrativeAccess(
        "dashboard.read"
      );

    if (access.result !== "authorized") {
      return false;
    }

    return await touchAdminSession(
      access.identity
    );

  } catch {

    return false;

  }

}

/**
 * Refresh one administrative session.
 *
 * Call only from a validated same-origin POST route.
 * No automatic retry after reservation.
 *
 * Refresh never renews inactivity, absolute session
 * lifetime or recent-MFA timestamps.
 */
export async function refreshAdministrativeSession():
  Promise<AdminSessionServiceCode> {

  let handleHash: string | undefined;

  let record: AdminCredentialRecord | undefined;

  let reservationId: string | undefined;

  let previous:
    | AdminSessionCredentials
    | undefined;

  let next:
    | AdminSessionCredentials
    | undefined;

  let verifiedNext:
    | VerifiedAdminIdentity
    | undefined;

  try {

    if (!isAdminAuthEnabled()) {
      return "SESSION_DENIED";
    }

    const handle =
      await readAdminSessionHandle();

    if (!handle) {
      return "SESSION_DENIED";
    }

    handleHash =
      hashAdminSessionHandle(handle);

    const lookup =
      await getAdminCredentials(
        handleHash
      );

    if (lookup.result === "busy") {
      return "SESSION_BUSY";
    }

    if (lookup.result === "restart_required") {
      return "SESSION_RESTART_REQUIRED";
    }

    if (lookup.result !== "available") {
      return "SESSION_DENIED";
    }

    record = lookup.credentials;

    previous =
      decryptRecord(
        record,
        handleHash
      );

    const now =
      Math.floor(Date.now() / 1000);

    const expiration =
      getTokenExpirationHint(
        previous.accessToken
      );

    // Do not rotate unnecessarily.
    if (
      expiration >
      now + REFRESH_THRESHOLD_SECONDS
    ) {

      const current =
        await verifyRecord(
          record,
          previous
        );

      const allowed =
        await authorizeAdminSession(
          current.identity,
          "dashboard.read"
        );

      return allowed
        ? "SESSION_CREATED"
        : "SESSION_DENIED";

    }

    const originalAuthentication =
      getStoredAuthenticationBinding(
        previous.accessToken
      );

    if (
      originalAuthentication.userId !== record.userId ||
      originalAuthentication.authSessionId !== record.authSessionId
    ) {
      throw new Error("Stored authentication binding mismatch");
    }

    // Commit the SQL reservation before native Auth.

    let reservation:
      Awaited<ReturnType<typeof reserveAdminRefresh>>;

    try {

      reservation =
        await reserveAdminRefresh(
          handleHash,
          record.version
        );

    } catch {

      // The SQL operation may have committed despite
      // an interrupted response.
      //
      // Without the reservation identifier, never call
      // native refresh and never retry this operation.
      //
      // Do not abort or revoke a potentially concurrent
      // reservation owned by another request.
      //
      // PostgreSQL maintenance handles stale reservations.

      return "SERVICE_UNAVAILABLE";

    }

    if (
      reservation.result === "busy" ||
      reservation.result === "stale"
    ) {
      return "SESSION_BUSY";
    }

    if (
      reservation.result === "restart_required"
    ) {
      return "SESSION_RESTART_REQUIRED";
    }

    if (reservation.result !== "reserved") {
      return "SESSION_DENIED";
    }

    reservationId =
      reservation.refreshId;

    // Exactly one explicit native refresh call.

    next =
      await refreshAdministrativeTokens(
        previous
      );

    const candidateIdentity =
      await verifyAdministrativeToken(
        next.accessToken,
        "administrative"
      );

    assertIdentityBinding(
      candidateIdentity,
      record.userId,
      record.authSessionId
    );

    verifiedNext = candidateIdentity;

    if (
      verifiedNext.primaryAuthenticatedAt !==
        originalAuthentication.primaryAuthenticatedAt ||
      verifiedNext.mfaAuthenticatedAt !==
        originalAuthentication.mfaAuthenticatedAt
    ) {
      throw new Error("Authentication timestamps changed during refresh");
    }

    if (
      verifiedNext.expiresAt <=
      Math.floor(Date.now() / 1000) +
        REFRESH_THRESHOLD_SECONDS
    ) {
      throw new Error("Refreshed token lifetime rejected");
    }

    const ciphertext =
      encryptAdminCredentials(
        next,
        {
          userId: record.userId,
          authSessionId: record.authSessionId,
          handleHash,
          version: record.version + 1,
        }
      );

    const completed =
      await completeAdminRefresh(
        handleHash,
        reservationId,
        record.version,
        ciphertext
      );

    if (!completed) {
      throw new Error("Credential rotation rejected");
    }

    // Recheck database authorization after rotation.

    const updated =
      await getAdminCredentials(
        handleHash
      );

    if (
      updated.result !== "available" ||
      updated.credentials.sessionId !==
        record.sessionId ||
      updated.credentials.userId !==
        record.userId ||
      updated.credentials.authSessionId !==
        record.authSessionId ||
      updated.credentials.version !==
        record.version + 1 ||
      updated.credentials.ciphertext !==
        ciphertext ||
      updated.credentials.expiresAt.getTime() !==
        record.expiresAt.getTime()
    ) {
      throw new Error("Credential rotation confirmation failed");
    }

    const authorized =
      await authorizeAdminSession(
        verifiedNext,
        "dashboard.read"
      );

    if (!authorized) {
      throw new Error("Refreshed session authorization denied");
    }

    reservationId = undefined;

    // Existing cookie and its original deadline
    // remain unchanged.

    return "SESSION_CREATED";

  } catch {

    if (
      handleHash &&
      record &&
      reservationId
    ) {

      let aborted = false;

      try {

        aborted =
          await abortAdminRefresh(
            handleHash,
            reservationId,
            record.version
          );

      } catch {

        aborted = false;

      }

      // A rotation may have committed even if its
      // response was lost. Revoke using the newly
      // verified identity when available.

      if (!aborted) {

        // The rotation may already have committed.
        // Revocation by handle works even when no
        // currently valid access token is available.

        aborted = await revokeHandleSafely(
          handleHash
        );

      }

      if (!aborted && verifiedNext) {

        aborted = await revokeSafely(
          verifiedNext
        );

      }

      if (next && verifiedNext) {

        await signOutAdministrativeToken(
          next.accessToken
        );

      } else if (previous) {

        // Previous credentials were obtained from
        // the authenticated encrypted envelope.

        await signOutAdministrativeToken(
          previous.accessToken
        );

      }

      const cleared =
        await clearCookieSafely();

      return aborted && cleared
        ? "SESSION_RESTART_REQUIRED"
        : "SERVICE_UNAVAILABLE";

    }

    return "SERVICE_UNAVAILABLE";

  }

}

/**
 * Sign out the current administrative session.
 *
 * Revoke SQL authorization before native sign-out.
 * Always attempt to remove the browser cookie.
 */
export async function signOutAdministrativeSession():
  Promise<AdminSessionServiceCode> {

  let hash: string | undefined;

  let lookupKnown = false;

  let registryRevoked = false;

  let nativeToken: string | undefined;

  let nativeRevoked = false;

  try {

    if (!isAdminAuthEnabled()) {
      return "SESSION_DENIED";
    }

    const handle =
      await readAdminSessionHandle();

    if (!handle) {

      const cleared =
        await clearCookieSafely();

      return cleared
        ? "SESSION_SIGNED_OUT"
        : "SERVICE_UNAVAILABLE";

    }

    hash =
      hashAdminSessionHandle(handle);

    // Credential lookup is used only to obtain a
    // potential native logout token.
    //
    // Failure, expiration or a concurrent refresh
    // must not prevent administrative revocation.

    try {

      const lookup =
        await getAdminCredentials(hash);

      lookupKnown =
        lookup.result === "denied" ||
        lookup.result === "restart_required";

      if (lookup.result === "available") {

        const credentials =
          decryptRecord(
            lookup.credentials,
            hash
          );

        const identity =
          await verifyAdministrativeToken(
            credentials.accessToken,
            "administrative"
          );

        assertIdentityBinding(
          identity,
          lookup.credentials.userId,
          lookup.credentials.authSessionId
        );

        nativeToken =
          credentials.accessToken;

      }

    } catch {

      // Expired JWT, corrupted credentials or Auth
      // unavailability do not block handle revocation.

      nativeToken = undefined;

    }

    // Locks and credential clearing are enforced
    // atomically by the PostgreSQL revocation API.

    registryRevoked =
      await revokeAdminSessionByHandle(hash);

    if (
      !registryRevoked &&
      !lookupKnown
    ) {

      // A concurrent request might have revoked the
      // handle first. Independently confirm absence.

      try {

        const confirmation =
          await getAdminCredentials(hash);

        lookupKnown =
          confirmation.result === "denied" ||
          confirmation.result === "restart_required";

      } catch {

        lookupKnown = false;

      }

    }

    if (
      (registryRevoked || lookupKnown) &&
      nativeToken
    ) {

      nativeRevoked =
        await signOutAdministrativeToken(
          nativeToken
        );

    }

  } catch {

    // Even if the credential lookup or SQL response
    // failed, attempt compensation using the handle.

    if (hash) {

      registryRevoked =
        await revokeHandleSafely(hash);

    }

    if (registryRevoked && nativeToken) {

      nativeRevoked =
        await signOutAdministrativeToken(
          nativeToken
        );

    }

  }

  const cleared =
    await clearCookieSafely();

  if (
    !cleared ||
    (!registryRevoked && !lookupKnown)
  ) {
    return "SERVICE_UNAVAILABLE";
  }

  // Administrative access is closed.
  // Distinguish confirmed native logout from a
  // restart required after administrative revocation.

  return nativeRevoked
    ? "SESSION_SIGNED_OUT"
    : "SESSION_RESTART_REQUIRED";

}
