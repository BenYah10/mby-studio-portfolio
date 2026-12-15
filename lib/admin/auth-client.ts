/**
 * MBY Consulting - Administrative Auth client
 *
 * ADM-UI.04 / D03.03-C01
 *
 * Server-side only.
 * Request-scoped Supabase client.
 * Isolated administrative cookies.
 * Local TEST environment only.
 */

import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";

import {
  getAdminAuthConfig,
  isAdminAuthEnabled,
} from "./auth-config";

// ============================================================
// 1. Administrative request boundary
// ============================================================

export async function assertAdminAuthRequest() {
  if (!isAdminAuthEnabled()) {
    throw new Error("Administrative Auth disabled.");
  }

  const config = getAdminAuthConfig();
  const requestHeaders = await headers();

  const expectedHost = new URL(config.origin).host;
  const host = requestHeaders.get("host");
  const origin = requestHeaders.get("origin");

  if (
    host !== expectedHost ||
    origin !== config.origin
  ) {
    throw new Error("Administrative origin rejected.");
  }

  return config;
}

// ============================================================
// 2. Request-scoped mutable Auth client
// ============================================================

// Intended exclusively for Server Actions and Route Handlers.
// Never call this function from a Client Component.

export async function createAdminAuthClient() {
  const config = await assertAdminAuthRequest();
  const cookieStore = await cookies();

  return createServerClient(
    config.url,
    config.publishableKey,
    {
      cookieOptions: {
        name: config.cookieName,
        path: "/admin",
        httpOnly: true,
        sameSite: "strict",

        // Local HTTP development only.
        // Production must use HTTPS and Secure cookies.
        secure: config.secure,
      },

      cookies: {
        getAll() {
          return cookieStore.getAll().filter(
            ({ name }) =>
              name === config.cookieName ||
              name.startsWith(`${config.cookieName}.`)
          );
        },

        setAll(cookiesToSet) {
          for (const { name, value, options }
            of cookiesToSet) {

            if (
              name !== config.cookieName &&
              !name.startsWith(`${config.cookieName}.`)
            ) {
              throw new Error(
                "Unexpected administrative cookie."
              );
            }

            cookieStore.set(name, value, {
              ...options,
              path: "/admin",
              httpOnly: true,
              sameSite: "strict",
              secure: config.secure,
            });
          }
        },
      },
    }
  );
}
