import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { findAuthUser, sendPasswordResetLink, sentPasswordEmailRecently } from "@/api/account-emails";
import { adminClient } from "@/api/server";

/**
 * "Forgot Your Password?" on the customer log in page (/forgot-password). Emails the account a link to
 * choose a new password (src/api/account-emails.ts), which lands on /reset-password signed in. A staff
 * member's address gets the staff set-password page instead. The answer is the same whether or not the
 * address has an account, so the page never tells a stranger who has one. At most one email a minute.
 */
export const dynamic = "force-dynamic";

const schema = z.object({ email: z.string().trim().toLowerCase().pipe(z.email()) });

export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: { message: "Invalid email", code: "invalid_input" } }, { status: 400 });
  const { email } = parsed.data;

  try {
    const user = await findAuthUser(email);
    if (user?.email && !sentPasswordEmailRecently(user)) {
      const { data: staff } = await adminClient().from("staff").select("active").eq("id", user.id).maybeSingle();
      const next = staff?.active ? "/admin/set-password?reason=reset" : "/reset-password";
      await sendPasswordResetLink({ origin: request.nextUrl.origin, email: user.email, next });
    }
  } catch (error) {
    // Logged for the developer; the person sees the same answer either way.
    console.error("Could not send a customer password link", error);
  }
  return NextResponse.json({ ok: true });
}
