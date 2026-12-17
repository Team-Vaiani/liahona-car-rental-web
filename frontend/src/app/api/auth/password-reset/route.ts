import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { sendPasswordResetLink, sentPasswordEmailRecently } from "@/api/account-emails";
import { adminClient } from "@/api/server";

/**
 * "Forgot your password?" on the staff login page. Emails an active staff member a link to choose a new
 * password (src/api/account-emails.ts). The answer is the same whether or not the address belongs to
 * someone, so the page never tells a stranger who works here. At most one email a minute per account.
 */
export const dynamic = "force-dynamic";

const schema = z.object({ email: z.string().trim().toLowerCase().pipe(z.email()) });

export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: { message: "Invalid email", code: "invalid_input" } }, { status: 400 });
  const { email } = parsed.data;

  try {
    const admin = adminClient();
    const { data: staff } = await admin.from("staff").select("id, active").eq("email", email).maybeSingle();
    if (staff?.active) {
      const { data } = await admin.auth.admin.getUserById(staff.id);
      if (data.user?.email && !sentPasswordEmailRecently(data.user)) {
        await sendPasswordResetLink({ origin: request.nextUrl.origin, email: data.user.email, next: "/admin/set-password?reason=reset" });
      }
    }
  } catch (error) {
    // Logged for the developer; the person sees the same answer either way.
    console.error("Could not send a password link", error);
  }
  return NextResponse.json({ ok: true });
}
