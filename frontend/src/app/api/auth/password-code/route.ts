import { NextResponse } from "next/server";
import { AccountEmailError, sendPasswordChangeCode, sentPasswordEmailRecently } from "@/api/account-emails";
import { requestClient } from "@/api/server";

/**
 * Changing your own password while signed in (Admin → Your account): emails a 6-digit code to the
 * account's address. The page then checks the code and saves the new password, so the change needs
 * both the session and the inbox. At most one code a minute.
 */
export const dynamic = "force-dynamic";

const fail = (message: string, status: number, code: string) => NextResponse.json({ error: { message, code } }, { status });

export async function POST() {
  const supabase = await requestClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user?.email) return fail("Please sign in again", 401, "forbidden");
  const { data: staff } = await supabase.from("staff").select("active").eq("id", user.id).maybeSingle();
  if (!staff?.active) return fail("Only staff can change their password here", 403, "forbidden");
  if (sentPasswordEmailRecently(user)) return fail("Wait a minute before asking for another code", 429, "too_soon");

  try {
    await sendPasswordChangeCode(user.email);
  } catch (error) {
    const notSent = error instanceof AccountEmailError && error.code === "not_sent";
    console.error("Could not send a password code", error);
    return fail("Could not send the code", notSent ? 502 : 500, notSent ? "email_not_sent" : "unknown");
  }
  return NextResponse.json({ ok: true });
}
