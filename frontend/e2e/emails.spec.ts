import { createHmac } from "node:crypto";
import { expect, test, type Page } from "./test";
import { content } from "../src/content";
import { E2E_EMAIL_ENV } from "../playwright.config";
import { addApprovedBooking, expectNoA11yViolations, loginAs, visit } from "./helpers";
import { latestEmail } from "./mail";

/**
 * Emails: the database queues them (…_email_outbox.sql), POST /api/emails/send sends them, and the
 * account emails come through Supabase's Send Email Hook (/api/auth/send-email). The site under test
 * sends to the local stack's Mailpit (playwright.config.ts, E2E_EMAIL_ENV), where these tests read them.
 */

const e = content.emails;
const STAFF = E2E_EMAIL_ENV.EMAIL_STAFF_INBOX;

/** What the database does after queuing emails: asks the website to send them. */
async function sendQueued(page: Page) {
  const response = await page.request.post("/api/emails/send", {
    headers: { Authorization: `Bearer ${E2E_EMAIL_ENV.EMAIL_SEND_SECRET}` },
  });
  expect(response.status()).toBe(200);
  return (await response.json()) as { sent: number; skipped: number; failed: number };
}

/** A call signed like Supabase's Send Email Hook signs it. */
function signedHook(body: object, secret = E2E_EMAIL_ENV.SEND_EMAIL_HOOK_SECRET) {
  const raw = JSON.stringify(body);
  const id = `msg_${Date.now()}`;
  const timestamp = String(Math.floor(Date.now() / 1000));
  const key = Buffer.from(secret.replace("v1,whsec_", ""), "base64");
  const signature = createHmac("sha256", key).update(`${id}.${timestamp}.${raw}`).digest("base64");
  return {
    data: raw,
    headers: {
      "Content-Type": "application/json",
      "webhook-id": id,
      "webhook-timestamp": timestamp,
      "webhook-signature": `v1,${signature}`,
    },
  };
}

const hookBody = (email: string, data: Record<string, string>) => ({
  user: { email, user_metadata: { name: "Carla Reyes" } },
  email_data: {
    token: "",
    token_hash: "",
    redirect_to: "http://localhost:3100/auth/callback?next=/my-bookings",
    site_url: "http://localhost:3100",
    token_new: "",
    token_hash_new: "",
    ...data,
  },
});

test("the contact form emails the team and the visitor", async ({ page }) => {
  const t = content.contact.form;
  const after = new Date();
  await visit(page, "/contact");
  await page.getByLabel(t.name).fill("Rosalinda Fuentes");
  await page.getByLabel(t.email).fill("rosalinda.fuentes@example.com");
  await page.getByLabel(t.phone).fill("0918 555 0177");
  await page.getByRole("textbox", { name: /^Message/ }).fill("Is a van with a driver free on 14 December?");
  await page.getByLabel(t.consent).check();
  await page.getByRole("button", { name: t.submit }).click();
  await expect(page.getByRole("status").filter({ hasText: t.successTitle })).toBeVisible();

  expect(await sendQueued(page)).toEqual({ sent: 2, skipped: 0, failed: 0 });
  const staff = await latestEmail(STAFF, after);
  expect(staff.text).toContain(e.staffNewMessage.heading);
  expect(staff.text).toContain("Is a van with a driver free on 14 December?");
  const visitor = await latestEmail("rosalinda.fuentes@example.com", after);
  expect(visitor.text).toContain(e.messageReceived.heading);

  // Sending again sends nothing: each email goes once.
  expect(await sendQueued(page)).toEqual({ sent: 0, skipped: 0, failed: 0 });
});

test("staff marking a booking paid emails the customer a receipt, and the log shows it", async ({ page }) => {
  const { reference, email } = await addApprovedBooking(page);
  const d = content.admin.bookings.detail;
  const after = new Date();
  await loginAs(page);
  await visit(page, `/admin/bookings?q=${reference}`);
  await page.getByRole("link", { name: reference }).click();
  await page.getByRole("region", { name: d.status, exact: true }).getByRole("button", { name: d.markPaidInFull.button }).click();
  await page.getByRole("dialog").getByRole("button", { name: d.markPaidInFull.confirm }).click();
  await expect(page.getByRole("region", { name: d.status, exact: true }).getByText(content.enums.bookingStatus.confirmed, { exact: true })).toBeVisible();

  expect((await sendQueued(page)).sent).toBe(1);
  const receipt = await latestEmail(email, after);
  expect(receipt.text).toContain(e.bookingConfirmed.heading);
  expect(receipt.text).toContain(e.receipt.title);
  expect(receipt.text).toContain(`${reference}-1`);

  await visit(page, "/admin/emails");
  const log = page.getByRole("region", { name: content.admin.emails.log.title });
  await expect(log.getByRole("row", { name: new RegExp(reference) })).toContainText(content.admin.emails.log.status.sent);
  // Only the log: the scanner cannot run inside the email preview, whose frame blocks scripts.
  await expectNoA11yViolations(page, [], "table");
});

test("only the database (with the secret) can ask for emails to be sent", async ({ page }) => {
  expect((await page.request.post("/api/emails/send")).status()).toBe(401);
  expect((await page.request.post("/api/emails/send", { headers: { Authorization: "Bearer wrong" } })).status()).toBe(401);
});

test("the Send Email Hook sends account emails with the website's design", async ({ page }) => {
  const after = new Date();

  // The login code.
  let response = await page.request.post("/api/auth/send-email", signedHook(hookBody("carla.reyes@example.com", { email_action_type: "magiclink", token: "482913" })));
  expect(response.status()).toBe(200);
  const code = await latestEmail("carla.reyes@example.com", after);
  expect(code.text).toContain(e.account.loginCode.heading);
  expect(code.text).toContain("482913");

  // Confirming a sign-up: the link goes through the website's /auth/callback.
  response = await page.request.post(
    "/api/auth/send-email",
    signedHook(hookBody("new.customer@example.com", { email_action_type: "signup", token_hash: "abc123" })),
  );
  expect(response.status()).toBe(200);
  const signup = await latestEmail("new.customer@example.com", after);
  expect(signup.text).toContain(e.account.confirmSignup.heading);
  expect(signup.text).toContain("http://localhost:3100/auth/callback?next=%2Fmy-bookings&token_hash=abc123&type=signup");

  // Changing the email: one email to the old address, one to the new.
  const change = hookBody("old.address@example.com", {
    email_action_type: "email_change",
    token_hash: "for-new",
    token_hash_new: "for-old",
  });
  response = await page.request.post("/api/auth/send-email", signedHook({ ...change, user: { ...change.user, new_email: "new.address@example.com" } }));
  expect(response.status()).toBe(200);
  expect((await latestEmail("old.address@example.com", after)).text).toContain("token_hash=for-old");
  expect((await latestEmail("new.address@example.com", after)).text).toContain("token_hash=for-new");

  // A call that is not from Supabase is refused.
  const forged = signedHook(hookBody("victim@example.com", { email_action_type: "magiclink", token: "000000" }), "v1,whsec_d3Jvbmc=");
  expect((await page.request.post("/api/auth/send-email", forged)).status()).toBe(401);
});
