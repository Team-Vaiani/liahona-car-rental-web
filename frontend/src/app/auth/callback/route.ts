import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { requestClient } from "@/api/server";
import { safeNextPath } from "@/lib/safe-path";

/**
 * Where Supabase Auth sends people back to: after "Continue with Google / Apple", and from the links
 * in the account emails (confirm sign-up, staff invitation, choose a new password; see
 * src/api/account-emails.ts). Starts the session, then goes to `next`.
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeNextPath(params.get("next"));
  const supabase = await requestClient();

  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = params.get("type") as EmailOtpType | null;

  const { error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : tokenHash && type
      ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
      : { error: new Error("Missing code") };

  // A link that has expired or was already used: back to the right login page, which says so.
  const loginPage = next.startsWith("/admin") ? "/admin/login" : "/login";
  const target = new URL(error ? `${loginPage}?error=link` : next, request.url);
  return NextResponse.redirect(target);
}
