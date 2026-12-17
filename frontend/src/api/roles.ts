import type { StaffPermission } from "@/lib/constants";
import type { Role } from "@/types";
import { requireStaff } from "./auth";
import { ApiError, check, toApiError, unwrap } from "./client";
import { toRole, type StaffRoleRow } from "./rows";
import { db } from "./supabase";

/**
 * Staff roles (Users screen). Every staff member may read them; people with "Manage permissions" change
 * the roles ranked below their own, giving only permissions they have, and the Owner role itself only
 * changes in Supabase. The database enforces all of that (backend/supabase/migrations/…_granular_permissions.sql);
 * these functions only translate its answers.
 */

/** A role and how many staff accounts have it. */
export interface RoleRow extends Role {
  userCount: number;
}

export interface RoleInput {
  name: string;
  description: string;
  permissions: StaffPermission[];
}

/** By rank: the Owner first, then the highest role down. */
export async function listRoles(): Promise<RoleRow[]> {
  await requireStaff();
  const rows = unwrap(
    await db().from("staff_roles").select("*, staff(count)").order("position").order("name"),
  ) as (StaffRoleRow & { staff: { count: number }[] })[];
  return rows.map((row) => ({ ...toRole(row), userCount: row.staff[0]?.count ?? 0 }));
}

const toColumns = (input: RoleInput) => ({
  name: input.name.trim(),
  description: input.description.trim(),
  permissions: input.permissions,
});

/** The only unique value on a role is its name. */
function roleError(error: Parameters<typeof toApiError>[0]): ApiError {
  if (error.code === "23505") return new ApiError("Another role has this name", 409, "duplicate_name");
  return toApiError(error);
}

export async function createRole(input: RoleInput): Promise<Role> {
  await requireStaff();
  const { data, error } = await db().from("staff_roles").insert(toColumns(input)).select("*").single();
  if (error) throw roleError(error);
  return toRole(data as StaffRoleRow);
}

/** Changes a role. People who have it get the new pages the next time they open or refresh a page. */
export async function updateRole(id: string, input: RoleInput): Promise<Role> {
  await requireStaff();
  const { data, error } = await db().from("staff_roles").update(toColumns(input)).eq("id", id).select("*").maybeSingle();
  if (error) throw roleError(error);
  if (!data) throw new ApiError("Role not found", 404, "not_found");
  return toRole(data as StaffRoleRow);
}

/** Deletes a role nobody has (the database refuses otherwise). */
export async function deleteRole(id: string): Promise<void> {
  await requireStaff();
  check(await db().from("staff_roles").delete().eq("id", id));
}

/**
 * Saves a new order for some roles (highest first). They share out the ranks they already had, so roles
 * that are not listed keep theirs.
 */
export async function reorderRoles(roleIds: string[]): Promise<void> {
  await requireStaff();
  const { error } = await db().rpc("reorder_staff_roles", { role_ids: roleIds });
  if (error) throw roleError(error);
}
