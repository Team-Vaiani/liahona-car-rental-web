import type { SupabaseClient } from "@supabase/supabase-js";
import { content } from "@/content";
import {
  balanceReceivedEmail,
  bookingCancelledEmail,
  bookingConfirmedEmail,
  documentsApprovedEmail,
  documentsRejectedEmail,
  messageReceivedEmail,
  paymentReminderEmail,
  requestReceivedEmail,
  staffBookingCancelledEmail,
  staffNewMessageEmail,
  staffNewRequestEmail,
  staffPaymentReportedEmail,
  toEmailBooking,
  type EmailBooking,
  type EmailReceipt,
  type RenderedEmail,
  setEmailPhone,
} from "@/emails";
import { balanceDue } from "@/lib/pricing";
import type { BookingDetails } from "./bookings";
import { fromJson, type BookingDetailsJson } from "./bookings";
import { toApiError } from "./client";
import { getSiteContent } from "./site-content-cache";
import { sendEmail, staffInbox } from "./email";

/**
 * SERVER ONLY. Sends the emails the database queued in its outbox
 * (backend/supabase/migrations/…_email_outbox.sql): each row names a template (`event`) and the booking
 * or contact-form message it is about. Used by /src/app/api/emails/send with the service-role client.
 */

export interface OutboxRow {
  id: string;
  event: string;
  booking_id: string | null;
  lead_id: string | null;
  payload: Record<string, unknown>;
  created_at: string;
  attempts: number;
}

/** Who gets an email, and what it says. */
interface Outgoing {
  to: string;
  email: RenderedEmail;
}

const methodName = (method: string) => content.enums.paymentMethod[method as keyof typeof content.enums.paymentMethod] ?? method;

/** The receipt for the booking's first payment: in full, or the "Pay at pick-up" down payment. */
function firstReceipt(
  booking: BookingDetails["booking"],
  payment: NonNullable<BookingDetails["payment"]>,
  row: OutboxRow,
): EmailReceipt {
  return {
    number: `${booking.reference}-1`,
    paidAt: payment.createdAt ?? row.created_at,
    method: methodName(payment.downPayment?.method ?? payment.method),
    amount: payment.downPayment?.amount ?? payment.amount,
    balance: balanceDue(booking, payment) || null,
  };
}

/** The booking emails: who each one goes to, and how it is rendered. */
const BOOKING_EMAILS: Record<
  string,
  { to: "customer" | "staff"; render: (booking: EmailBooking, details: BookingDetails, row: OutboxRow) => RenderedEmail }
> = {
  request_received: {
    to: "customer",
    // With the receipt once the money has arrived; none while staff check a payment by QR code.
    render: (b, { booking, payment }, row) =>
      requestReceivedEmail(b, payment && payment.status !== "processing" ? firstReceipt(booking, payment, row) : undefined),
  },
  staff_new_request: { to: "staff", render: (b, d) => staffNewRequestEmail(b, { bookingId: d.booking.id }) },
  staff_photos_resent: { to: "staff", render: (b, d) => staffNewRequestEmail(b, { bookingId: d.booking.id, resent: true }) },
  documents_approved: { to: "customer", render: (b) => documentsApprovedEmail(b) },
  documents_rejected: {
    to: "customer",
    // The reason at the time of rejecting (the booking's own is cleared once new photos are sent).
    render: (b, _d, row) => documentsRejectedEmail({ ...b, rejectionReason: (row.payload.reason as string | undefined) ?? b.rejectionReason }),
  },
  booking_confirmed: {
    to: "customer",
    render: (b, { booking, payment }, row) => bookingConfirmedEmail(b, payment ? firstReceipt(booking, payment, row) : undefined),
  },
  balance_received: {
    to: "customer",
    render: (b, { booking, payment }, row) =>
      balanceReceivedEmail(b, {
        number: `${booking.reference}-2`,
        paidAt: row.created_at,
        method: methodName("pay_at_pickup"),
        amount: booking.total - (payment?.downPayment?.amount ?? 0),
      }),
  },
  staff_payment_reported: {
    to: "staff",
    render: (b, { booking, payment }) =>
      staffPaymentReportedEmail(b, {
        bookingId: booking.id,
        method: methodName(payment?.downPayment?.method ?? payment?.method ?? ""),
        amount: payment?.downPayment?.amount ?? payment?.amount ?? booking.total,
        receiptReference: payment?.providerRef ?? null,
      }),
  },
  payment_reminder: { to: "customer", render: (b) => paymentReminderEmail(b) },
  booking_cancelled: {
    to: "customer",
    render: (b, _d, row) =>
      bookingCancelledEmail({
        ...b,
        cancelledBy: (row.payload.by as EmailBooking["cancelledBy"]) ?? "staff",
        refund: (row.payload.refund as number | null | undefined) ?? null,
        cancellationKind: (row.payload.kind as EmailBooking["cancellationKind"]) ?? null,
        staffReason: (row.payload.reason as string | null | undefined) ?? null,
      }),
  },
  staff_booking_cancelled: { to: "staff", render: (b, d) => staffBookingCancelledEmail(b, { bookingId: d.booking.id }) },
};

/** The emails about a contact-form message (a lead). */
const MESSAGE_EMAILS: Record<string, "staff" | "visitor"> = {
  staff_new_message: "staff",
  message_received: "visitor",
};

/** Works out one queued email. Null when there is no one to send it to (e.g. no customer email). */
export async function renderOutboxEmail(supabase: SupabaseClient, row: OutboxRow): Promise<Outgoing | null> {
  if (row.booking_id) {
    const spec = BOOKING_EMAILS[row.event];
    if (!spec) throw new Error(`Unknown booking email "${row.event}"`);
    const { data, error } = await supabase.rpc("booking_details", { booking_id: row.booking_id, include_contact: true });
    if (error) throw toApiError(error);
    if (!data) return null;
    const details = fromJson(data as BookingDetailsJson);
    const to = spec.to === "staff" ? staffInbox() : details.customer.email;
    if (!to) return null;
    return { to, email: spec.render(toEmailBooking(details), details, row) };
  }

  const recipient = MESSAGE_EMAILS[row.event];
  if (!recipient || !row.lead_id) throw new Error(`Unknown email "${row.event}"`);
  const { data: lead, error } = await supabase
    .from("leads")
    .select("id, name, email, phone, message")
    .eq("id", row.lead_id)
    .maybeSingle();
  if (error) throw toApiError(error);
  if (!lead) return null;
  if (recipient === "staff") return { to: staffInbox(), email: staffNewMessageEmail(lead, { leadId: lead.id }) };
  return lead.email ? { to: lead.email, email: messageReceivedEmail(lead) } : null;
}

export interface SendRunResult {
  sent: number;
  skipped: number;
  failed: number;
}

/**
 * Claims the pending emails and sends them, recording each result. One email failing never stops the
 * others; it is retried on a later run (up to 5 tries in all).
 */
export async function sendPendingEmails(supabase: SupabaseClient, batchSize = 20): Promise<SendRunResult> {
  const result: SendRunResult = { sent: 0, skipped: 0, failed: 0 };
  setEmailPhone((await getSiteContent()).general.phone);
  const { data, error } = await supabase.rpc("claim_pending_emails", { max_count: batchSize });
  if (error) throw toApiError(error);

  for (const row of (data ?? []) as OutboxRow[]) {
    try {
      const outgoing = await renderOutboxEmail(supabase, row);
      const providerId = outgoing
        ? await sendEmail({ ...outgoing, idempotencyKey: `outbox-${row.id}` })
        : "skipped: no recipient";
      await supabase
        .from("email_outbox")
        .update({ sent_at: new Date().toISOString(), provider_id: providerId, last_error: null })
        .eq("id", row.id);
      if (outgoing) result.sent++;
      else result.skipped++;
    } catch (sendError) {
      const message = sendError instanceof Error ? sendError.message : String(sendError);
      console.error("Could not send an email", { id: row.id, event: row.event, attempt: row.attempts, message });
      await supabase.from("email_outbox").update({ last_error: message.slice(0, 1000) }).eq("id", row.id);
      result.failed++;
    }
  }
  return result;
}
