import { content } from "@/content";
import type { RenderedEmail } from "@/emails";

/**
 * SERVER ONLY (route handlers under src/app/api). Sends one rendered email (src/emails) through:
 *
 *   EMAIL_TRANSPORT=resend   Resend's API, with RESEND_API_KEY. For the live site.
 *   EMAIL_TRANSPORT=mailpit  The local Supabase stack's Mailpit (http://127.0.0.1:54324), to read every
 *                            email while developing. Nothing leaves the computer.
 *   anything else (default)  Only logged. Vercel previews and local development never email anyone.
 *
 * The sender is EMAIL_FROM (an address on the domain verified in Resend), and replies go to
 * EMAIL_REPLY_TO. See EMAILS.md.
 */

export type EmailTransport = "resend" | "mailpit" | "log";

export function emailTransport(): EmailTransport {
  const transport = process.env.EMAIL_TRANSPORT;
  return transport === "resend" || transport === "mailpit" ? transport : "log";
}

/** Where your team's notifications go (new requests, cancellations, contact-form messages). */
export function staffInbox(): string {
  return process.env.EMAIL_STAFF_INBOX || content.site.email;
}

// The sending address must be on a domain verified with the email service (a Gmail address cannot send),
// so it only has a stand-in here; replies go to Liahona's inbox (EMAIL_REPLY_TO, or the site's email).
const sender = () => process.env.EMAIL_FROM || `${content.site.name} <bookings@example.com>`;

export interface SendEmailInput {
  to: string;
  email: RenderedEmail;
  /**
   * The same key never sends twice (Resend keeps it for 24 hours): a retried webhook, or a send run
   * that crashed after sending but before saving that it did.
   */
  idempotencyKey?: string;
}

/** Sends the email. Returns the email service's id for it; throws if it could not be sent. */
export async function sendEmail({ to, email, idempotencyKey }: SendEmailInput): Promise<string> {
  const transport = emailTransport();
  const replyTo = process.env.EMAIL_REPLY_TO || content.site.email;

  if (transport === "resend") {
    const key = process.env.RESEND_API_KEY;
    if (!key) throw new Error("EMAIL_TRANSPORT=resend needs RESEND_API_KEY");
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: sender(),
        to: [to],
        reply_to: replyTo,
        subject: email.subject,
        html: email.html,
        text: email.text,
      }),
    });
    const body = (await response.json().catch(() => null)) as { id?: string; message?: string } | null;
    if (!response.ok || !body?.id) throw new Error(`Resend refused the email (${response.status}): ${body?.message ?? "no reason given"}`);
    return body.id;
  }

  if (transport === "mailpit") {
    const url = process.env.MAILPIT_URL || "http://127.0.0.1:54324";
    const from = /^(.*?)\s*<(.+)>$/.exec(sender());
    const response = await fetch(`${url}/api/v1/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        From: from ? { Name: from[1], Email: from[2] } : { Email: sender() },
        To: [{ Email: to }],
        ReplyTo: replyTo ? [{ Email: replyTo }] : [],
        Subject: email.subject,
        HTML: email.html,
        Text: email.text,
      }),
    });
    const body = (await response.json().catch(() => null)) as { ID?: string } | null;
    if (!response.ok || !body?.ID) throw new Error(`Mailpit refused the email (${response.status})`);
    return body.ID;
  }

  console.info(`[email not sent: EMAIL_TRANSPORT is not set] To ${to}: ${email.subject}`);
  return `log-${idempotencyKey ?? Date.now()}`;
}
