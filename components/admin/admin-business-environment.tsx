"use client";
import { createContext, useContext, type ReactNode } from "react";
import type { AdminEnvironment } from "@/lib/admin/admin-environment-policy";
const Context = createContext<AdminEnvironment | null>(null);
export function AdminBusinessEnvironment({environment,children}:{environment:AdminEnvironment;children:ReactNode}) {
 return <Context.Provider value={environment}>{children}</Context.Provider>;
}
export function useAdminBusinessEnvironment():AdminEnvironment {
 const value=useContext(Context);
 if(value===null) throw new Error("Missing administrative environment context");
 return value;
}
