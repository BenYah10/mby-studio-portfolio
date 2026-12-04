"use client";

/**
 * MBY Consulting - Administrative presentation context.
 *
 * Shares session controls and language with AdminShell.
 * This context does not establish authorization.
 */

import {
  createContext,
  useContext,
} from "react";

export type AdminSessionPresentation = {
  language: "fr" | "en";
  setLanguage: (language: "fr" | "en") => void;
  busy: boolean;
  message: string;
  logout: () => void;
};

export const AdminSessionContext =
  createContext<AdminSessionPresentation | null>(null);

export function useAdminSessionPresentation() {
  return useContext(AdminSessionContext);
}
