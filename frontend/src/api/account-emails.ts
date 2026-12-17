import type { User } from "@supabase/supabase-js";
import { sendEmail } from "./email";
import { getSiteContent } from "./site-content-cache";
import { adminClient } from "./server";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./supabase";
import {
  confirmSignupEmail,
  passwordCodeEmail,
  resetPasswordEmail,
  setEmailPhone,
  staffInviteEmail,
} from "@/emails";

/**
 * SERVER ONLY. The account emails the website sends itself, with its own templates (src/emails), for
 * sign-up, staff invitations and passwords.
 *
 * Supabase Auth is asked only for the one-time token (auth.admin.generateLink, which never sends an
 * email itself), so these emails no longer depend on Supabase's own templates or on its Send Email
 * Hook being switched on. The link goes straight to the website's /auth/callback with the token
 * (?token_hash=…&type=…), which signs the person in on the server and goes on to `next`.
 */

export type AccountLinkType = "signup" | "invite" | "recovery";

/** The link in an account email: /auth/callback on this site, then `next`. */
export function accountLink(origin: string, tokenHash: string, type: AccountLinkType, next: string): string {
  const link = new URL("/auth/callback", origin);
  link.searchParams.set("token_hash", tokenHash);
  link.searchParams.set("type", type);
  link.searchParams.set("next", next);
  return link.toString();
}

/** The business phone in the email footer, as staff set it in the Website editor. */
async function withPhone() {
  setEmailPhone((await getSiteContent()).general.phone);
}

/** How long before another password email may go to the same account (like Supabase's own limit). */
export const PASSWORD_EMAIL_INTERVAL_MS = 60_000;

/** True when a password email (link or code) went to this account less than a minute ago. */
export function sentPasswordEmailRecently(user: Pick<User, "recovery_sent_at">): boolean {
  const sent = user.recovery_sent_at ? Date.parse(user.recovery_sent_at) : NaN;
  return Number.isFinite(sent) && Date.now() - sent < PASSWORD_EMAIL_INTERVAL_MS;
}

/** A sign-in account by email, or null. */
export async function findAuthUser(email: string): Promise<User | null> {
  const admin = adminClient().auth.admin;
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.listUsers({ page, perPage: 200 });
    if (error) return null;
    const match = data.users.find((user) => user.email?.toLowerCase() === email);
    if (match) return match;
    if (data.users.length < 200) return null;
  }
  return null;
}

export class AccountEmailError extends Error {
  constructor(
    message: string,
    readonly code: "email_exists" | "not_sent" | "unknown",
  ) {
    super(message);
  }
}

/** Supabase Auth's public settings: whether sign-up is on, and whether new emails need confirming. */
async function authSettings(): Promise<{ disable_signup?: boolean; mailer_autoconfirm?: boolean }> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_ANON_KEY }, cache: "no-store" });
  if (!response.ok) throw new AccountEmailError(`Could not read the sign-in settings (${response.status})`, "unknown");
  return response.json();
}

/**
 * A new customer account. When Supabase asks for emails to be confirmed (Authentication → Sign In /
 * Providers → Email → "Confirm email"), the account is made unconfirmed and the website emails the
 * "Confirm your email" link; otherwise it is ready straight away. Returns whether the email went out.
 * Throws AccountEmailError("email_exists") when the address already has a confirmed account.
 */
export async function createCustomerAccount(input: {
  origin: string;
  name: string;
  email: string;
  password: string;
  next: string;
}): Promise<{ needsConfirming: boolean }> {
  const settings = await authSettings();
  if (settings.disable_signup) throw new AccountEmailError("Sign-up is switched off", "unknown");
  const admin = adminClient().auth.admin;

  if (settings.mailer_autoconfirm) {
    const { error } = await admin.createUser({
      email: input.email,
      password: input.password,
      email_confirm: true,
      user_metadata: { name: input.name },
    });
    if (error) throw toAccountError(error, "Could not create the account");
    return { needsConfirming: false };
  }

  const { data, error } = await admin.generateLink({
    type: "signup",
    email: input.email,
    password: input.password,
    options: { data: { name: input.name } },
  });
  if (error || !data.properties?.hashed_token) throw toAccountError(error, "Could not create the account");
  await withPhone();
  const link = accountLink(input.origin, data.properties.hashed_token, "signup", input.next);
  await send(input.email, confirmSignupEmail({ name: input.name, link }), `signup-${data.properties.hashed_token}`);
  return { needsConfirming: true };
}

function toAccountError(error: { code?: string; message: string } | null, fallback: string): AccountEmailError {
  if (error?.code === "email_exists" || error?.code === "user_already_exists") {
    return new AccountEmailError("An account with this email already exists", "email_exists");
  }
  return new AccountEmailError(error?.message ?? fallback, "unknown");
}

/**
 * A staff invitation: "Choose my password". A new address gets a new sign-in account (an invite); an
 * address that already has one (a customer account, or someone invited before who already chose a
 * password) gets a password link for it instead. Returns the sign-in account's id.
 */
export async function sendStaffInvite(input: { origin: string; name: string; email: string }): Promise<string> {
  const admin = adminClient().auth.admin;
  let link = await admin.generateLink({ type: "invite", email: input.email, options: { data: { name: input.name } } });
  let type: AccountLinkType = "invite";
  if (link.error) {
    link = await admin.generateLink({ type: "recovery", email: input.email });
    type = "recovery";
  }
  const { data, error } = link;
  if (error || !data.user || !data.properties?.hashed_token) {
    throw new AccountEmailError(error?.message ?? "Could not invite this person", "unknown");
  }
  await withPhone();
  const url = accountLink(input.origin, data.properties.hashed_token, type, "/admin/set-password");
  await send(input.email, staffInviteEmail({ link: url }), `invite-${data.properties.hashed_token}`);
  return data.user.id;
}

/** "Forgot your password?": a link to choose a new one, landing on `next` (signed in). */
export async function sendPasswordResetLink(input: { origin: string; email: string; next: string }) {
  const { data, error } = await adminClient().auth.admin.generateLink({ type: "recovery", email: input.email });
  if (error || !data.properties?.hashed_token) {
    throw new AccountEmailError(error?.message ?? "Could not make the link", "unknown");
  }
  await withPhone();
  const link = accountLink(input.origin, data.properties.hashed_token, "recovery", input.next);
  await send(input.email, resetPasswordEmail({ link }), `recovery-${data.properties.hashed_token}`);
}

/**
 * Changing the password while signed in: a 6-digit code to the account's email, which the person types
 * on the website with their new password (verified as a "recovery" code, so only the inbox's owner can
 * change it).
 */
export async function sendPasswordChangeCode(email: string) {
  const { data, error } = await adminClient().auth.admin.generateLink({ type: "recovery", email });
  const code = data.properties?.email_otp;
  if (error || !code) throw new AccountEmailError(error?.message ?? "Could not make the code", "unknown");
  await withPhone();
  await send(email, passwordCodeEmail({ code }), `password-code-${data.properties.hashed_token}`);
}

async function send(to: string, email: Parameters<typeof sendEmail>[0]["email"], idempotencyKey: string) {
  try {
    await sendEmail({ to, email, idempotencyKey });
  } catch (error) {
    console.error("Could not send an account email", error);
    throw new AccountEmailError("We could not send the email. Please try again in a moment.", "not_sent");
  }
}
