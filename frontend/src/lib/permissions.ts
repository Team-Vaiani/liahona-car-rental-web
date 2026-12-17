import { STAFF_PERMISSIONS, type StaffPermission } from "./constants";

/**
 * What a signed-in staff member may open and do. Used by the admin frame, the sidebar and every screen's
 * buttons, so they always agree. The database applies the same permissions to the data
 * (backend/supabase/migrations/…_granular_permissions.sql); these checks only decide what the screens show.
 */

/** What a signed-in staff member's role allows. The Owner may do everything. */
export interface StaffAccess {
  isOwner: boolean;
  permissions: readonly StaffPermission[];
  /** Their role's rank: 0 = the Owner, 1 = the highest role below. Null = no role. */
  rolePosition: number | null;
}

/** Every permission of the Website editor's tabs. */
export const WEBSITE_PERMISSIONS = [
  "edit_website_pages",
  "manage_renter_photos",
  "manage_vehicles",
  "manage_featured_vehicles",
  "manage_trips",
  "manage_vlogs",
  "manage_delivery_fees",
] as const satisfies readonly StaffPermission[];

/** Every permission of the Users page. */
export const USERS_PERMISSIONS = [
  "manage_permissions",
  "manage_users",
  "add_users",
  "remove_users",
] as const satisfies readonly StaffPermission[];

/** What a page needs: at least one of these permissions. Null = every staff member (the Dashboard). */
export type PageAccess = readonly StaffPermission[] | null;

/** Longer paths first, so a booking's own page asks for more than the list. */
const ROUTES: readonly { path: string; access: readonly StaffPermission[] }[] = [
  { path: "/admin/customers", access: ["view_customers"] },
  { path: "/admin/leads", access: ["view_leads"] },
  { path: "/admin/pipeline", access: ["view_pipeline"] },
  { path: "/admin/tasks", access: ["view_tasks"] },
  { path: "/admin/bookings/", access: ["review_bookings"] },
  { path: "/admin/bookings", access: ["view_bookings"] },
  { path: "/admin/reports", access: ["view_reports"] },
  { path: "/admin/reviews", access: ["view_reviews"] },
  { path: "/admin/emails", access: ["view_emails"] },
  { path: "/admin/payment-options", access: ["manage_payment_options"] },
  { path: "/admin/website", access: WEBSITE_PERMISSIONS },
  { path: "/admin/users", access: USERS_PERMISSIONS },
];

/** What a path needs, e.g. /admin/customers/123 needs "view_customers". */
export function requiredAccess(pathname: string): PageAccess {
  const route = ROUTES.find((r) =>
    r.path.endsWith("/") ? pathname.startsWith(r.path) && pathname.length > r.path.length : pathname === r.path || pathname.startsWith(`${r.path}/`),
  );
  return route?.access ?? null;
}

/** The Owner and roles with "Administrator" have every permission. */
export function isAdministrator(access: StaffAccess | null | undefined): boolean {
  return access != null && (access.isOwner || access.permissions.includes("administrator"));
}

/** Every permission the role gives, counting what "Administrator" gives. */
export function effectivePermissions(access: StaffAccess | null | undefined): readonly StaffPermission[] {
  if (!access) return [];
  return isAdministrator(access) ? STAFF_PERMISSIONS : access.permissions;
}

/** Has at least one of these permissions (null = any signed-in staff member). */
export function hasAccess(access: StaffAccess | null | undefined, needed: PageAccess): boolean {
  if (needed === null) return access != null;
  if (!access) return false;
  if (isAdministrator(access)) return true;
  return needed.some((permission) => access.permissions.includes(permission));
}

export function canOpenPath(access: StaffAccess | null | undefined, pathname: string): boolean {
  return hasAccess(access, requiredAccess(pathname));
}

/**
 * Is the signed-in person ranked above a role (Discord's role hierarchy)? Null = no role, which every role
 * is above. Only roles and people ranked below your own role can be managed.
 */
export function outranks(access: StaffAccess | null | undefined, rolePosition: number | null): boolean {
  if (!access || access.rolePosition === null) return false;
  return rolePosition === null || access.rolePosition < rolePosition;
}
