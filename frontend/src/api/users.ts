import type { User } from "@/types";
import { requireStaff } from "./auth";
import { ApiError, toApiError, unwrap, type ApiErrorCode } from "./client";
import { toUser, type StaffRow } from "./rows";
import { db } from "./supabase";

/**
 * Staff accounts. Every staff member may read them; only the Owner may change them (the Users page).
 * Reading and switching accounts on or off happen directly in the database, which also refuses to
 * deactivate yourself, the last active account or an Owner, and to give anyone the Owner role. Adding
 * someone (an email invitation) and changing a sign-in email need the service-role key, so they go
 * through the server (src/app/api/staff/route.ts).
 */

/** Staff list, used for "assigned to" pickers and to show who wrote an activity. */
export async function listUsers(): Promise<User[]> {
  await requireStaff();
  return (unwrap(await db().from("staff").select("*")) as StaffRow[]).map(toUser);
}

/* ---------- Staff accounts (Users screen) ---------- */

export async function listStaff(): Promise<User[]> {
  await requireStaff();
  return (unwrap(await db().from("staff").select("*").order("name")) as StaffRow[]).map(toUser);
}

export interface UserInput {
  name: string;
  email: string;
  active: boolean;
  /** Null = no role (Dashboard only). Never the Owner role: that is given in Supabase. */
  roleId: string | null;
}

async function callStaffRoute(method: "POST" | "PATCH" | "PUT", body: object): Promise<{ user: User; invited?: boolean }> {
  const response = await fetch("/api/staff", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = (await response.json().catch(() => null)) as
    | { user: StaffRow; invited?: boolean }
    | { error: { message: string; code: ApiErrorCode } }
    | null;
  if (!result || "error" in result) {
    throw new ApiError(result?.error.message ?? "Could not save the user", response.status, result?.error.code ?? "unknown");
  }
  return { user: toUser(result.user), invited: result.invited };
}

/**
 * Adds a staff member and emails them an invitation to choose their password. `invited` is false when
 * the person was saved but the email could not be sent (resendInvite tries again).
 */
export async function createUser(input: UserInput): Promise<{ user: User; invited: boolean }> {
  const { user, invited } = await callStaffRoute("POST", input);
  return { user, invited: invited !== false };
}

export async function updateUser(id: string, input: UserInput): Promise<User> {
  return (await callStaffRoute("PATCH", { id, ...input })).user;
}

/** Emails a staff member their "Choose my password" invitation again, with a new link. */
export async function resendInvite(id: string): Promise<void> {
  await callStaffRoute("PUT", { id });
}

/** Turns an account off or back on. Deactivated people cannot sign in; their records stay. */
export async function setUserActive(id: string, active: boolean): Promise<User> {
  await requireStaff();
  const { data, error } = await db().from("staff").update({ active }).eq("id", id).select("*").maybeSingle();
  if (error) throw toApiError(error);
  if (!data) throw new ApiError("User not found", 404, "not_found");
  return toUser(data as StaffRow);
}
