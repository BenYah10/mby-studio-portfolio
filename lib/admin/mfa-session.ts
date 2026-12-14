/**
 * MBY Consulting - Intermediate MFA HTTP session
 *
 * ADM-UI.04 / D03.03-D02-C01-C
 *
 * Server-side only.
 * Encrypted HttpOnly cookie.
 * Absolute five-minute lifetime.
 * Native Auth token refresh explicitly forbidden.
 * Request-scoped Supabase Auth client.
 *
 * No administrative dashboard authorization.
 */

import "server-only";

import {
  createClient,
  type Session,
} from "@supabase/supabase-js";

import { cookies } from "next/headers";

import {
  assertAdminAuthRequest,
} from "./auth-client";

import {
  getAdminAuthConfig,
} from "./auth-config";

import {
  verifyAdminIdentity,
  assertVerifiedAdminIdentity,
  type VerifiedAdminIdentity,
} from "./auth-identity";

import {
  getAdminMfaCookieName,
  ADMIN_MFA_MAX_AGE_SECONDS,
  createIntermediateMfaSession,
  encryptIntermediateMfaSession,
  decryptIntermediateMfaSession,
} from "./mfa-session-crypto";

// ============================================================
// 1. Network security boundary
// ============================================================

const AUTH_FETCH_TIMEOUT_MS = 10_000;

export function createIntermediateAuthClient() {

  const config = getAdminAuthConfig();

  const expectedOrigin =
    new URL(config.url).origin;

  const guardedFetch: typeof fetch = (
    input,
    init
  ) => {

    const url = new URL(
      input instanceof Request
        ? input.url
        : String(input)
    );

    if (
      url.origin !== expectedOrigin ||
      !url.pathname.startsWith("/auth/v1/")
    ) {
      throw new Error("Administrative Auth destination rejected.");
    }

    // Supabase may otherwise refresh a session
    // even with autoRefreshToken disabled.

    if (
      url.pathname === "/auth/v1/token" &&
      url.searchParams.get("grant_type") === "refresh_token"
    ) {
      throw new Error("Intermediate Auth refresh forbidden.");
    }

    const timeout =
      AbortSignal.timeout(AUTH_FETCH_TIMEOUT_MS);

    const existingSignal =
      init?.signal ??
      (
        input instanceof Request
          ? input.signal
          : undefined
      );

    const signal = existingSignal
      ? AbortSignal.any([
          existingSignal,
          timeout,
        ])
      : timeout;

    return fetch(input, {
      ...init,
      signal,
      redirect: "error",
      cache: "no-store",
    });

  };

  return createClient(
    config.url,
    config.publishableKey,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: {
        fetch: guardedFetch,
      },
    }
  );

}

// ============================================================
// 2. Intermediate cookie attributes
// ============================================================

function cookieOptions(maxAge: number) {

  return {
    path: "/admin",
    httpOnly: true,
    sameSite: "strict" as const,

    // Strictly limited to local HTTP development.
    // HTTPS deployment requires Secure cookies.

    secure: getAdminAuthConfig().secure,
    maxAge,
  };

}

// ============================================================
// 3. Persist a verified primary Auth session
// ============================================================

export async function writeIntermediateMfaCookie(
  session: Session,
  identity: VerifiedAdminIdentity
): Promise<void> {

  await assertAdminAuthRequest();

  assertVerifiedAdminIdentity(
    identity,
    "aal1"
  );

  // Bind the exact token to the verified identity.
  // Never persist a session based on browser claims.

  const client =
    createIntermediateAuthClient();

  const verified =
    await verifyAdminIdentity(
      client,
      session.access_token,
      "aal1"
    );

  if (
    verified.userId !== identity.userId ||
    verified.authSessionId !==
      identity.authSessionId ||
    verified.issuedAt !== identity.issuedAt ||
    verified.primaryAuthenticatedAt !==
      identity.primaryAuthenticatedAt ||
    session.user.id !== identity.userId
  ) {
    throw new Error("Intermediate session binding rejected.");
  }

  const intermediate =
    createIntermediateMfaSession(
      session.access_token,
      session.refresh_token
    );

  // Anchor expiration to the original JWT issuance.
  // Writing a cookie must not extend the AAL1 lifetime.

  const expiresAt = Math.min(
    intermediate.expiresAt,
    identity.primaryAuthenticatedAt +
      ADMIN_MFA_MAX_AGE_SECONDS,
    identity.issuedAt +
      ADMIN_MFA_MAX_AGE_SECONDS,
    identity.expiresAt
  );

  const encrypted =
    encryptIntermediateMfaSession({
      ...intermediate,
      expiresAt,
    });

  const now =
    Math.floor(Date.now() / 1000);

  const remaining = expiresAt - now;

  if (
    remaining <= 0 ||
    remaining > ADMIN_MFA_MAX_AGE_SECONDS
  ) {
    throw new Error("Intermediate session expired.");
  }

  const store = await cookies();

  store.set(
    getAdminMfaCookieName(),
    encrypted,
    cookieOptions(remaining)
  );

}

// ============================================================
// 4. Restore a verified intermediate Auth session
// ============================================================

export async function readIntermediateMfaContext() {

  await assertAdminAuthRequest();

  const store = await cookies();

  const matches = store.getAll(
    getAdminMfaCookieName()
  );

  // Reject ambiguous or duplicate cookies.

  if (matches.length !== 1) {
    throw new Error("Intermediate session unavailable.");
  }

  const intermediate =
    decryptIntermediateMfaSession(
      matches[0].value
    );

  const client =
    createIntermediateAuthClient();

  // Verify the token before restoring SDK state.

  const identity =
    await verifyAdminIdentity(
      client,
      intermediate.accessToken,
      "aal1"
    );

  const now =
    Math.floor(Date.now() / 1000);

  if (
    now >= intermediate.expiresAt ||
    now >= identity.primaryAuthenticatedAt +
      ADMIN_MFA_MAX_AGE_SECONDS ||
    now >= identity.issuedAt +
      ADMIN_MFA_MAX_AGE_SECONDS ||
    intermediate.expiresAt >
      identity.primaryAuthenticatedAt +
        ADMIN_MFA_MAX_AGE_SECONDS ||
    intermediate.expiresAt >
      identity.issuedAt +
        ADMIN_MFA_MAX_AGE_SECONDS
  ) {
    throw new Error("Intermediate session expired.");
  }

  const restored =
    await client.auth.setSession({
      access_token:
        intermediate.accessToken,
      refresh_token:
        intermediate.refreshToken,
    });

  if (
    restored.error ||
    !restored.data.session ||
    restored.data.user?.id !== identity.userId ||
    restored.data.session.access_token !==
      intermediate.accessToken ||
    restored.data.session.refresh_token !==
      intermediate.refreshToken
  ) {
    throw new Error("Intermediate Auth restoration failed.");
  }

  if (
    Math.floor(Date.now() / 1000) >=
      intermediate.expiresAt
  ) {
    throw new Error("Intermediate session expired.");
  }

  return {
    client,
    identity,
    expiresAt: intermediate.expiresAt,
  };

}

export type IntermediateMfaContext =
  Awaited<
    ReturnType<typeof readIntermediateMfaContext>
  >;

// ============================================================
// 5. Delete the exact intermediate cookie
// ============================================================

export async function clearIntermediateMfaCookie():
  Promise<void> {

  await assertAdminAuthRequest();

  const store = await cookies();

  store.set(
    getAdminMfaCookieName(),
    "",
    {
      ...cookieOptions(0),
      expires: new Date(0),
    }
  );

}
