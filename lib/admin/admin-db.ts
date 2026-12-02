/**
 * MBY Consulting - Administrative database connection
 *
 * ADM-UI.04 / D03.02-M07-B02
 *
 * Server-side only.
 * Dedicated restricted PostgreSQL identity.
 * Strict TEST environment isolation.
 * TLS certificate and hostname verification.
 * Lazy connection initialization.
 */

import "server-only";

import postgres from "postgres";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// ============================================================
// 1. Authorized database identity - TEST ONLY
// ============================================================

const TEST_PROJECT_REF = "qnunowufhniuehjbgwsi";

const POOLER_HOST =
  "aws-0-ca-central-1.pooler.supabase.com";

const ADMIN_ROLE = "mby_admin_login";

// ============================================================
// 2. Local environment gate
// ============================================================

function assertAdminDatabaseEnvironment() {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.VERCEL ||
    process.env.VERCEL_ENV ||
    process.env.MBY_ADMIN_ENVIRONMENT !== "test" ||
    process.env.MBY_ADMIN_ENABLED !== "1" ||
    process.env.MBY_ADMIN_LOCAL_DEMO !== "0"
  ) {
    throw new Error("Administrative database access disabled.");
  }
}

// ============================================================
// 3. Secure database connection
// ============================================================

function createAdminDb() {
  assertAdminDatabaseEnvironment();

  const databaseUrl = process.env.MBY_ADMIN_DATABASE_URL;

  if (!databaseUrl) {
    throw new Error("Administrative database configuration missing.");
  }

  const connectionUrl = new URL(databaseUrl);

  const expectedUsername =
    `${ADMIN_ROLE}.${TEST_PROJECT_REF}`;

  if (
    connectionUrl.protocol !== "postgresql:" ||
    connectionUrl.hostname !== POOLER_HOST ||
    connectionUrl.port !== "5432" ||
    connectionUrl.pathname !== "/postgres" ||
    decodeURIComponent(connectionUrl.username) !==
      expectedUsername ||
    !connectionUrl.password
  ) {
    throw new Error("Invalid administrative database identity.");
  }

  // Prevent external connection option overrides.
  connectionUrl.search = "";
  connectionUrl.hash = "";

  const supabaseCa = readFileSync(
    join(
      process.cwd(),
      "certificates",
      "supabase-root-2021.crt"
    ),
    "utf8"
  );

  return postgres(connectionUrl.toString(), {
    ssl: {
      ca: supabaseCa,
      rejectUnauthorized: true,
      servername: connectionUrl.hostname,
      minVersion: "TLSv1.2",
    },
    prepare: false,
    max: 1,
    idle_timeout: 20,
    connect_timeout: 10,
  });
}

// ============================================================
// 4. Lazy initialization
// ============================================================

let adminDb:
  | ReturnType<typeof createAdminDb>
  | undefined;

export function getAdminDb() {
  assertAdminDatabaseEnvironment();

  if (!adminDb) {
    adminDb = createAdminDb();
  }

  return adminDb;
}
