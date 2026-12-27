"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { AdminEnvironment } from "@/lib/admin/admin-environment-policy";

type BusinessEnvironment = {
  environment: AdminEnvironment;
  invoicesEnabled: boolean;
};

const AdminBusinessContext = createContext<BusinessEnvironment | null>(null);

export function AdminBusinessEnvironment({
  environment,
  invoicesEnabled = false,
  children,
}: {
  environment: AdminEnvironment;
  invoicesEnabled?: boolean;
  children: ReactNode;
}) {
  return (
    <AdminBusinessContext.Provider value={{ environment, invoicesEnabled }}>
      {children}
    </AdminBusinessContext.Provider>
  );
}

function useAdminBusinessContext() {
  const context = useContext(AdminBusinessContext);
  if (!context) throw new Error("Missing administrative environment context");
  return context;
}

export function useAdminBusinessEnvironment() {
  return useAdminBusinessContext().environment;
}

export function useAdminInvoicesEnabled() {
  return useAdminBusinessContext().invoicesEnabled;
}
