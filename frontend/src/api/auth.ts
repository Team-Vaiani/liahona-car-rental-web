import { knownPermissions } from "@/lib/constants";
import type { StaffAccess } from "@/lib/permissions";
import { ApiError, toApiError, isWrongPassword } from "./client";
import { db } from "./supabase";

/**
 * STAFF sign-in, with Supabase Auth. A staff member is an auth user with an active row in the staff
 * table (customers sign in through /src/api/account.ts). The database checks who is signed in on every
 * request (row-level security), so these functions only decide what the screens show.
 */

/** The signed-in staff member and what their role lets them open and do (see src/lib/permissions.ts). */
export interface Session extends StaffAccess {
  userId: string;
  name: string;
  email: string;
  /** Their role's name, or null when they have none yet (Dashboard only). */
  roleName: string | null;
}

/** The staff row and its role, as the sign-in screens read it. */
const STAFF_SELECT = "name, email, active, role:staff_roles(name, is_owner, position, permissions)";

interface StaffWithRole {
  name: string;
  email: string;
  active: boolean;
  role: { name: string; is_owner: boolean; position: number; permissions: string[] } | null;
}

function toSession(userId: string, email: string, staff: StaffWithRole): Session {
  return {
    userId,
    name: staff.name,
    email: staff.email ?? email,
    roleName: staff.role?.name ?? null,
    isOwner: staff.role?.is_owner ?? false,
    permissions: knownPermissions(staff.role?.permissions),
    rolePosition: staff.role?.position ?? null,
  };
}

async function staffSession(userId: string, email: string): Promise<Session | null> {
  const { data } = await db().from("staff").select(STAFF_SELECT).eq("id", userId).maybeSingle<StaffWithRole>();
  if (!data?.active) return null;
  return toSession(userId, email, data);
}

export async function login(email: string, password: string): Promise<Session> {
  const supabase = db();
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  if (!isWrongPassword(error)) throw new ApiError("Could not sign in", 503, "unknown");
  if (error || !data.user) throw new ApiError("Wrong email or password", 401, "invalid_credentials");

  const { data: staff, error: staffError } = await supabase
    .from("staff")
    .select(STAFF_SELECT)
    .eq("id", data.user.id)
    .maybeSingle<StaffWithRole>();
  // The account could not be checked: not the same as a wrong password.
  if (staffError) {
    await supabase.auth.signOut();
    throw toApiError(staffError);
  }
  if (!staff || !staff.active) {
    // A website customer's account, or a deactivated staff member: don't stay signed in.
    await supabase.auth.signOut();
    if (!staff) throw new ApiError("Wrong email or password", 401, "invalid_credentials");
    throw new ApiError("This account is deactivated", 403, "account_inactive");
  }
  return toSession(data.user.id, data.user.email ?? email, staff);
}

/** Who is signed in right now, if it is an active staff member; otherwise null. */
export async function getSession(): Promise<Session | null> {
  const { data } = await db().auth.getUser();
  if (!data.user) return null;
  return staffSession(data.user.id, data.user.email ?? "");
}

export async function logout(): Promise<void> {
  await db().auth.signOut();
}

/**
 * The signed-in user's id, for the staff screens (e.g. as the author of a note). The database refuses
 * anything they are not allowed to do, so this only catches a session that has expired.
 */
export async function requireStaff(): Promise<{ userId: string }> {
  const { data } = await db().auth.getSession();
  if (!data.session) throw new ApiError("Please sign in again", 401, "forbidden");
  return { userId: data.session.user.id };
}
