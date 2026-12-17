import { ApiError, type ApiErrorCode } from "./client";
import { db } from "./supabase";

/**
 * Staff passwords. The emails (invitation, "Forgot your password?" link, and the code to change it)
 * are sent by the server (src/api/account-emails.ts) in the website's design.
 */

/** Supabase's reasons for refusing a new password, in our words. */
function passwordError(error: { code?: string; message: string }): ApiError {
  if (error.code === "same_password") return new ApiError(error.message, 422, "same_password");
  if (error.code === "weak_password") return new ApiError(error.message, 422, "weak_password");
  return new ApiError(error.message, 400, "unknown");
}

/** Sets the signed-in person's password (after following a staff invitation or a password link, staff or customer). */
export async function setOwnPassword(password: string): Promise<void> {
  const { error } = await db().auth.updateUser({ password });
  if (error) throw passwordError(error);
}

async function post(path: string, body?: object): Promise<void> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.ok) return;
  const result = (await response.json().catch(() => null)) as { error?: { message: string; code: ApiErrorCode } } | null;
  throw new ApiError(result?.error?.message ?? "Something went wrong", response.status, result?.error?.code ?? "unknown");
}

/** "Forgot your password?" (staff login): emails a link to choose a new one, if the address is a staff member's. */
export async function requestPasswordReset(email: string): Promise<void> {
  await post("/api/auth/password-reset", { email: email.trim().toLowerCase() });
}

/** "Forgot Your Password?" (customer log in): emails a link to choose a new one, if the address has an account. */
export async function requestCustomerPasswordReset(email: string): Promise<void> {
  await post("/api/auth/customer-password-reset", { email: email.trim().toLowerCase() });
}

/** Step 1 of changing your password while signed in: emails you a 6-digit code. */
export async function requestPasswordCode(): Promise<void> {
  await post("/api/auth/password-code");
}

/** Step 2: the code from the email, and the new password. */
export async function changePasswordWithCode(code: string, password: string): Promise<void> {
  const { data } = await db().auth.getUser();
  const email = data.user?.email;
  if (!email) throw new ApiError("Please sign in again", 401, "forbidden");
  const verified = await db().auth.verifyOtp({ email, token: code.trim(), type: "recovery" });
  if (verified.error) throw new ApiError("That code is not right", 401, "invalid_code");
  await setOwnPassword(password);
}
