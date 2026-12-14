/** Centralized server-only administrative configuration. */
import "server-only";
import { getAdminEnvironment, isAdminEnvironmentEnabled } from "./admin-environment";

export function getAdminAuthConfig() { return getAdminEnvironment(); }
export function isAdminAuthEnabled(): boolean { return isAdminEnvironmentEnabled(); }
