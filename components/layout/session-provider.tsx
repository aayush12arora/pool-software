"use client";
import { createContext, useContext } from "react";
import type { Role, Permission } from "@/lib/auth/permissions";
import { can } from "@/lib/auth/permissions";

export interface ClientSession {
  userId: string;
  email: string | null;
  fullName: string;
  role: Role;
  club: { name: string; logoUrl: string | null; timezone: string; staffCanVerifyUpi: boolean; staffMaxDiscount: number };
}

const Ctx = createContext<ClientSession | null>(null);

export function SessionProvider({ value, children }: { value: ClientSession; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession must be used inside SessionProvider");
  return v;
}

/** UI-only permission check (server enforces the same matrix). */
export function useCan(permission: Permission) {
  return can(useSession().role, permission);
}
