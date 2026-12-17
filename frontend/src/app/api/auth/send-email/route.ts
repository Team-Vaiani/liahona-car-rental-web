import { NextResponse, type NextRequest } from "next/server";
import { sendEmail } from "@/api/email";
import { getSiteContent } from "@/api/site-content-cache";
import { verifyHook } from "@/api/standard-webhooks";
import {
  confirmSignupEmail,
  emailChangeEmail,
  loginCodeEmail,
  reauthenticationEmail,
  resetPasswordEmail,
  staffInviteEmail,
  type RenderedEmail,
  setEmailPhone,
} from "@/emails";
import { SITE_URL } from "@/lib/site";

/**
 * Supabase Auth's "Send Email Hook": instead of sending its own emails, Supabase calls this route for
 * every account email (sign-up confirmation, login code, staff invitation, password reset, email
 * change), and the website sends it with its own design through Resend (src/api/email.ts).
 *
 * Set up in Supabase → Authentication → Hooks → Send Email (HTTPS):
 *   URL     https://<your site>/api/auth/send-email
 *   Secret  generated there ("v1,whsec_…"); put the same in SEND_EMAIL_HOOK_SECRET.
 * Every call is signed (Standard Webhooks); unsigned or stale calls are refused.
 */
export const dynamic = "force-dynamic";

interface HookPayload {
  user: { email: string; new_email?: string; user_metadata?: { name?: string; full_name?: string } };
  email_data: {
    token: string;
    token_hash: string;
    redirect_to: string;
    email_action_type: string;
    site_url: string;
    token_new: string;
    token_hash_new: string;
  };
}

/**
 * The link in the email: the website's /auth/callback, which checks the token and signs the person in,
 * then goes on to the page Supabase was asked to return to (e.g. /admin/set-password).
 */
function callbackLink(redirectTo: string, tokenHash: string, type: string): string {
  let target: URL;
  try {
    target = new URL(redirectTo || SITE_URL);
  } catch {
    target = new URL(SITE_URL);
  }
  const link =
    target.pathname === "/auth/callback"
      ? target
      : new URL(`/auth/callback?next=${encodeURIComponent(target.pathname + target.search)}`, target.origin);
  link.searchParams.set("token_hash", tokenHash);
  link.searchParams.set("type", type);
  return link.toString();
}

/** The email(s) for one hook call: who gets what. */
function emailsFor({ user, email_data: data }: HookPayload): { to: string; email: RenderedEmail }[] {
  const link = (tokenHash: string, type: string) => callbackLink(data.redirect_to, tokenHash, type);
  const name = user.user_metadata?.name ?? user.user_metadata?.full_name ?? "";
  switch (data.email_action_type) {
    case "signup":
      return [{ to: user.email, email: confirmSignupEmail({ name, link: link(data.token_hash, "signup") }) }];
    case "magiclink":
    case "email":
      return [{ to: user.email, email: loginCodeEmail({ code: data.token }) }];
    case "invite":
      return [{ to: user.email, email: staffInviteEmail({ link: link(data.token_hash, "invite") }) }];
    case "recovery":
      return [{ to: user.email, email: resetPasswordEmail({ link: link(data.token_hash, "recovery") }) }];
    case "reauthentication":
      return [{ to: user.email, email: reauthenticationEmail({ code: data.token }) }];
    case "email_change": {
      const newEmail = user.new_email ?? "";
      // Supabase's names are crossed: token_hash_new goes to the CURRENT address, token_hash to the new one.
      const emails = [];
      if (data.token_hash_new) {
        emails.push({ to: user.email, email: emailChangeEmail({ link: link(data.token_hash_new, "email_change"), newEmail, toNewAddress: false }) });
      }
      if (data.token_hash && newEmail) {
        emails.push({ to: newEmail, email: emailChangeEmail({ link: link(data.token_hash, "email_change"), newEmail, toNewAddress: true }) });
      }
      return emails;
    }
    default:
      throw new Error(`Unknown account email "${data.email_action_type}"`);
  }
}

const failure = (status: number, message: string) =>
  NextResponse.json({ error: { http_code: status, message } }, { status });

export async function POST(request: NextRequest) {
  const secret = process.env.SEND_EMAIL_HOOK_SECRET;
  if (!secret) return failure(500, "SEND_EMAIL_HOOK_SECRET is not set");
  const body = await request.text();
  if (!verifyHook(body, request.headers, secret)) return failure(401, "Invalid signature");
  setEmailPhone((await getSiteContent()).general.phone);

  let payload: HookPayload;
  try {
    payload = JSON.parse(body) as HookPayload;
  } catch {
    return failure(400, "Invalid body");
  }

  try {
    const webhookId = request.headers.get("webhook-id") ?? "";
    // Shown to the person by Supabase if it fails, so they know to try again.
    for (const [index, { to, email }] of emailsFor(payload).entries()) {
      await sendEmail({ to, email, idempotencyKey: `auth-${webhookId}-${index}` });
    }
  } catch (error) {
    console.error("Could not send an account email", error);
    return failure(500, "We could not send the email. Please try again in a moment.");
  }
  return NextResponse.json({});
}
