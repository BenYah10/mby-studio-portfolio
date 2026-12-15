/**
 * MBY Consulting - Administrative session cookie.
 *
 * Stores only a canonical random 256-bit handle.
 * Never stores native access or refresh tokens.
 *
 * HTTP is permitted exclusively in isolated local TEST.
 */

import "server-only";

import {
  cookies,
  headers
} from "next/headers";

import {
  getAdminAuthConfig
} from "./auth-config";

import {
  isAdminSessionHandle
} from "./admin-session-crypto";

import { getAdminCookieName } from "./admin-environment";

const MAX_SESSION_MS = 8 * 60 * 60 * 1000;

/**
 * Cookie reads require the exact configured local host.
 *
 * GET requests do not necessarily include Origin.
 * An explicitly supplied foreign Origin is rejected.
 */
async function assertReadRequest(): Promise<void> {

  const config = getAdminAuthConfig();

  const requestHeaders = await headers();

  if (
    requestHeaders.get("host") !== new URL(config.origin).host
  ) {
    throw new Error("Invalid administrative request host");
  }

  const origin = requestHeaders.get("origin");

  if (
    origin !== null &&
    origin !== config.origin
  ) {
    throw new Error("Invalid administrative request origin");
  }

}

/**
 * Cookie mutations require the exact same-origin context.
 *
 * Call from approved POST route handlers only.
 */
async function assertMutationRequest(): Promise<void> {

  const config = getAdminAuthConfig();

  const requestHeaders = await headers();

  if (
    requestHeaders.get("host") !== new URL(config.origin).host ||
    requestHeaders.get("origin") !== config.origin
  ) {
    throw new Error("Invalid administrative mutation origin");
  }

}

/**
 * Read exactly one opaque administrative cookie.
 *
 * Duplicate or malformed cookies fail closed.
 * Presence of a cookie is not proof of authentication.
 */
export async function readAdminSessionHandle():
  Promise<string | null> {

  await assertReadRequest();

  // Validate the original Cookie header before relying
  // on the framework's normalized cookie collection.

  const rawHeaders = await headers();

  const rawCookie =
    rawHeaders.get("cookie") ?? "";

  const matchingCookies = rawCookie
    .split(";")
    .filter(part => {

      const separator = part.indexOf("=");

      const name = (
        separator === -1
          ? part
          : part.slice(0, separator)
      ).trim();

      return name === getAdminCookieName("session");

    });

  if (matchingCookies.length !== 1) {
    return null;
  }

  const store = await cookies();

  const values = store.getAll(
    getAdminCookieName("session")
  );

  if (values.length !== 1) {
    return null;
  }

  const handle = values[0].value;

  return isAdminSessionHandle(handle)
    ? handle
    : null;

}

/**
 * Set the opaque cookie after successful AAL2 verification
 * and successful encrypted credential persistence.
 *
 * The caller must supply the authoritative SQL deadline.
 */
export async function writeAdminSessionCookie(
  handle: string,
  expiresAt: Date
): Promise<void> {

  await assertMutationRequest();

  if (!isAdminSessionHandle(handle)) {
    throw new Error("Invalid administrative cookie handle");
  }

  if (!(expiresAt instanceof Date)) {
    throw new Error("Invalid administrative cookie expiration");
  }

  const deadline = expiresAt.getTime();

  const now = Date.now();

  if (
    !Number.isFinite(deadline) ||
    deadline <= now ||
    deadline > now + MAX_SESSION_MS
  ) {
    throw new Error("Invalid administrative cookie expiration");
  }

  const store = await cookies();

  store.set(
    getAdminCookieName("session"),
    handle,
    {
      httpOnly: true,
      sameSite: "strict",
      secure: getAdminAuthConfig().secure,
      path: "/admin",
      expires: new Date(deadline)
    }
  );

}

/**
 * Expire the administrative cookie.
 *
 * Database and native session revocation must be handled
 * separately by the session lifecycle service.
 */
export async function clearAdminSessionCookie():
  Promise<void> {

  await assertMutationRequest();

  const store = await cookies();

  store.set(
    getAdminCookieName("session"),
    "",
    {
      httpOnly: true,
      sameSite: "strict",
      secure: getAdminAuthConfig().secure,
      path: "/admin",
      expires: new Date(0),
      maxAge: 0
    }
  );

}
