/**
 * MBY Consulting - Administrative page access boundary.
 *
 * Server-side authorization.
 * Request-scoped validation.
 * No background activity renewal.
 * No automatic token refresh.
 */

import "server-only";

import { redirect } from "next/navigation";

import {
  isAdminAuthEnabled,
} from "./auth-config";

import {
  readAdministrativeAccess,
} from "./admin-session-service";

import type {
  AdminPermission,
} from "./admin-session-db";

export async function requireAdminPageAccess(
  permission: AdminPermission,
  language: "fr" | "en" = "fr"
) {

  const lang =
    language === "en" ? "en" : "fr";

  if (!isAdminAuthEnabled()) {

    redirect(
      "/admin/login/?lang=" + lang
    );

  }

  const access =
    await readAdministrativeAccess(
      permission
    );

  switch (access.result) {

    case "authorized":

      return access;

    case "refresh_required":
    case "busy":

      redirect(
        "/admin/session/recover/?lang=" + lang
      );

    case "unavailable":

      redirect(
        "/admin/login/?lang=" +
        lang +
        "&reason=unavailable"
      );

    default:

      redirect(
        "/admin/login/?lang=" +
        lang +
        "&reason=session"
      );

  }

}
