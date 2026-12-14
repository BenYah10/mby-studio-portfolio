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

import { getAdminDatabaseUrl } from "./admin-environment";

function createAdminDb() {
  const connectionUrl = getAdminDatabaseUrl();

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
  getAdminDatabaseUrl();

  if (!adminDb) {
    adminDb = createAdminDb();
  }

  return adminDb;
}
