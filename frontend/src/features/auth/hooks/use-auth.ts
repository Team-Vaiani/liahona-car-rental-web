"use client";

import { useQuery } from "@tanstack/react-query";
import { getSession } from "@/api/auth";
import type { StaffPermission } from "@/lib/constants";
import { hasAccess, isAdministrator, outranks } from "@/lib/permissions";

export const sessionKey = ["session"] as const;

/**
 * Who is signed in and what their role lets them do. `can("add_customers")` is true when the role has
 * at least one of the permissions named (or is the Owner or an administrator). Use it to show or hide
 * pages and buttons; the database refuses the rest anyway.
 */
export function useAuth() {
  const query = useQuery({ queryKey: sessionKey, queryFn: getSession, staleTime: 60_000 });
  const session = query.data ?? null;
  return {
    session,
    isLoading: query.isPending,
    can: (...permissions: StaffPermission[]) => hasAccess(session, permissions),
    isAdministrator: isAdministrator(session),
    /** Is the signed-in person ranked above this role rank (null = no role)? */
    outranks: (rolePosition: number | null) => outranks(session, rolePosition),
  };
}
