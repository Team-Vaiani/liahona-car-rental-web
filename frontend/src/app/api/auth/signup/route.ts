import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { AccountEmailError, createCustomerAccount } from "@/api/account-emails";
import { safeNextPath } from "@/lib/safe-path";

/**
 * Creating a customer account (the Sign up page). When Supabase asks for emails to be confirmed, the
 * website emails the "Confirm your email" link itself (src/api/account-emails.ts), so it arrives in the
 * website's design rather than Supabase's; the person is signed in once they follow it. Otherwise the
 * account is ready straight away and the page signs them in.
 */
export const dynamic = "force-dynamic";

const schema = z.object({
  name: z.string().trim().min(2).max(200),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(8).max(72),
  next: z.string().max(500).optional(),
});

const fail = (message: string, status: number, code: string) => NextResponse.json({ error: { message, code } }, { status });

export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Invalid sign-up", 400, "invalid_input");
  const { name, email, password, next } = parsed.data;

  let needsConfirming: boolean;
  try {
    ({ needsConfirming } = await createCustomerAccount({ origin: request.nextUrl.origin, name, email, password, next: safeNextPath(next) }));
  } catch (error) {
    if (error instanceof AccountEmailError && error.code === "email_exists") {
      return fail("An account with this email already exists", 409, "duplicate_email");
    }
    console.error("Could not sign up", error);
    return fail("We could not create the account. Please try again.", 500, "unknown");
  }
  return NextResponse.json({ status: needsConfirming ? "confirm_email" : "created" });
}
