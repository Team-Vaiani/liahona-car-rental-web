import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { toApiError, type ApiErrorCode } from "@/api/client";
import { findAuthUser, sendStaffInvite } from "@/api/account-emails";
import { adminClient, currentStaffAllowed, requestClient } from "@/api/server";

/**
 * Adding staff and changing their details and role (used by createUser / updateUser in
 * src/api/users.ts). Needs the Add users or Manage users permission. Sign-in accounts live in Supabase
 * Auth, which only the service-role key can manage; the staff row itself is written as the signed-in
 * person, so the database rules (only people and roles ranked below yours, no deactivating yourself, at
 * least one active account, the Owner role is given in Supabase only) still apply.
 */
export const dynamic = "force-dynamic";

const userSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  active: z.boolean(),
  roleId: z.guid().nullable(),
});

function fail(message: string, status: number, code: ApiErrorCode) {
  return NextResponse.json({ error: { message, code } }, { status });
}

/** Refuses anyone whose role has none of these permissions (the Owner and administrators have them all). */
async function allowed(permissions: string[]): Promise<NextResponse | null> {
  const ok = await currentStaffAllowed(permissions);
  if (ok === undefined) return fail("Please sign in again", 401, "forbidden");
  if (!ok) return fail("You are not allowed to manage users", 403, "forbidden");
  return null;
}

/** The staff columns for the form's values. */
const toColumns = (input: z.infer<typeof userSchema>) => ({
  name: input.name,
  email: input.email,
  active: input.active,
  role_id: input.roleId,
});

/**
 * Adds a staff member: makes their sign-in account (or uses the one they already have, e.g. a customer
 * account), saves the staff row, then emails them the invitation to choose their password.
 */
export async function POST(request: NextRequest) {
  const denied = await allowed(["add_users"]);
  if (denied) return denied;
  const parsed = userSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Invalid user", 400, "invalid_input");
  const input = parsed.data;

  const supabase = await requestClient();
  const { data: taken } = await supabase.from("staff").select("id").eq("email", input.email).maybeSingle();
  if (taken) return fail("Another user already has this email", 409, "duplicate_email");

  // The sign-in account first (the staff row points at it); the invitation goes out once the row is saved.
  const admin = adminClient().auth.admin;
  const existing = await findAuthUser(input.email);
  let userId = existing?.id;
  if (!userId) {
    const created = await admin.createUser({ email: input.email, user_metadata: { name: input.name } });
    if (created.error || !created.data.user) return fail(created.error?.message ?? "Could not add this person", 500, "unknown");
    userId = created.data.user.id;
  }

  const { data, error } = await supabase
    .from("staff")
    .insert({ id: userId, ...toColumns(input) })
    .select("*")
    .single();
  if (error) {
    const apiError = toApiError(error);
    return fail(apiError.message, apiError.status, apiError.code);
  }
  const invited = await invite(request, input.email, input.name);
  return NextResponse.json({ user: data, invited });
}

/** Emails the "Choose my password" invitation; false if it could not be sent (the Owner can resend it). */
async function invite(request: NextRequest, email: string, name: string): Promise<boolean> {
  try {
    await sendStaffInvite({ origin: request.nextUrl.origin, email, name });
    return true;
  } catch (error) {
    console.error("Could not send a staff invitation", error);
    return false;
  }
}

/** Saves a staff member's name, email, role and active state. A new email also changes their sign-in email. */
export async function PATCH(request: NextRequest) {
  const denied = await allowed(["manage_users", "remove_users"]);
  if (denied) return denied;
  const parsed = userSchema.extend({ id: z.guid() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Invalid user", 400, "invalid_input");
  const { id, ...input } = parsed.data;

  const supabase = await requestClient();
  const { data: existing } = await supabase.from("staff").select("email").eq("id", id).maybeSingle();
  if (!existing) return fail("User not found", 404, "not_found");

  if (existing.email !== input.email) {
    // The sign-in email changes before the staff row, so check the rank rules here first.
    const { data: mayChange } = await supabase.rpc("can_manage_staff_member", { target: id });
    if (mayChange !== true) return fail("You can only change users ranked below you", 403, "outranked");
    const { data: taken } = await supabase.from("staff").select("id").eq("email", input.email).maybeSingle();
    if (taken) return fail("Another user already has this email", 409, "duplicate_email");
    const { error } = await adminClient().auth.admin.updateUserById(id, { email: input.email, email_confirm: true });
    if (error) {
      const code: ApiErrorCode = error.code === "email_exists" ? "duplicate_email" : "unknown";
      return fail(error.message, code === "duplicate_email" ? 409 : 500, code);
    }
  }

  const { data, error } = await supabase.from("staff").update(toColumns(input)).eq("id", id).select("*").single();
  if (error) {
    const apiError = toApiError(error);
    return fail(apiError.message, apiError.status, apiError.code);
  }
  return NextResponse.json({ user: data });
}

/** Sends a staff member's invitation again (a new link; the old one stops working). */
export async function PUT(request: NextRequest) {
  const denied = await allowed(["add_users"]);
  if (denied) return denied;
  const parsed = z.object({ id: z.guid() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Invalid user", 400, "invalid_input");

  const supabase = await requestClient();
  const { data: staff } = await supabase.from("staff").select("*").eq("id", parsed.data.id).maybeSingle();
  if (!staff) return fail("User not found", 404, "not_found");
  // The Owner may invite anyone; everyone else only people ranked below them.
  const { data: outranks } = await supabase.rpc("outranks_role", { target: staff.role_id });
  const { data: isOwner } = await supabase.rpc("is_owner");
  if (outranks !== true && isOwner !== true) return fail("You can only invite users ranked below you", 403, "outranked");
  if (!(await invite(request, staff.email, staff.name))) return fail("Could not send the invitation", 502, "email_not_sent");
  return NextResponse.json({ user: staff });
}
