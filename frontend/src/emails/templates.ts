import { content } from "@/content";
import { formatPhp } from "@/lib/currency";
import { formatDateLong, formatDateTime, formatTime12h } from "@/lib/dates";
import type { CancellationKind } from "@/lib/constants";
import { DOWN_PAYMENT_RATE } from "@/lib/pricing";
import { SITE_URL } from "@/lib/site";
import { renderEmail, type RenderedEmail, type SummaryRow } from "./layout";

/**
 * The emails the booking flow sends. Each takes plain booking details and returns the subject,
 * HTML and plain text, ready for any email service. They are queued by the database
 * (backend/supabase/migrations/…_email_outbox.sql) and sent by /src/app/api/emails/send (see
 * ./outbox.ts). Preview them all at Admin > Emails.
 */

const t = content.emails;

/** What the templates need to know about a booking. */
export interface EmailBooking {
  reference: string;
  customerName: string;
  /** The vehicle type, or the trip's name for a Tours & Transfers booking. */
  vehicleName: string;
  /** A Tours & Transfers booking: what its first row is called ("Transfer", "Tour", …) and the group size. */
  trip?: { label: string; passengers: string } | null;
  /** "With a Driver". With a driver, and on a trip, no documents are asked for. */
  withDriver?: boolean;
  pickup: { location: string; date: string; time: string };
  /** A car's return; a transfer's drop-off (no time); null for a tour or the van hire. */
  returnTrip: { location: string; date: string; time: string } | { location: string; date?: undefined; time?: undefined } | null;
  total: number;
  /** "Pay at pick-up" only, once paid. */
  downPayment?: number | null;
  /** What is still to be paid of the balance (0: nothing, or it was received). */
  balance?: number;
  /** ISO time the booking must be paid by (approved bookings). */
  paymentDeadline?: string | null;
  /** Why staff rejected the documents. */
  rejectionReason?: string | null;
  /** Bringing the car to the pick-up place and fetching it from the return place, when charged. */
  deliveryFee?: number;
  collectionFee?: number;
  /** Who cancelled the booking, and the customer's reason. */
  cancelledBy?: "customer" | "staff" | "system" | null;
  cancellationReason?: string | null;
  /** Why staff cancelled a booking that had a payment, and (company only) the reason they gave. */
  cancellationKind?: CancellationKind | null;
  staffReason?: string | null;
  /** Money sent back to the customer when the booking was declined. */
  refund?: number | null;
}

/** A payment receipt: what was paid, when and how, under a number of its own. */
export interface EmailReceipt {
  /** e.g. "RC-K7M2QA-1" (the booking's first payment), "-2" for the balance. */
  number: string;
  /** ISO time it was paid. */
  paidAt: string;
  method: string;
  amount: number;
  /** "Pay at pick-up": what is still due at pick-up after this payment. */
  balance?: number | null;
}

const money = (amount: number) => formatPhp(amount, { exact: true });
const when = (trip: EmailBooking["pickup"]) => `${formatDateLong(trip.date)}, ${formatTime12h(trip.time)}`;
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/**
 * Links in the emails. A real backend should add a signed, expiring token to the pay and
 * new-photos links, so the customer does not have to type their email to open them.
 */
export const emailLinks = {
  booking: (reference: string) => `${SITE_URL}/book/confirmation/${reference}`,
  pay: (reference: string) => `${SITE_URL}/book/pay/${reference}`,
  newPhotos: (reference: string) => `${SITE_URL}/book/documents/${reference}`,
  admin: (bookingId: string) => `${SITE_URL}/admin/bookings/${bookingId}`,
};

function summary(booking: EmailBooking, { paid = false }: { paid?: boolean } = {}): SummaryRow[] {
  const rows: SummaryRow[] = [
    { label: t.summary.reference, value: booking.reference },
    booking.trip
      ? { label: booking.trip.label, value: booking.vehicleName, detail: booking.trip.passengers }
      : { label: t.summary.vehicle, value: booking.vehicleName },
    { label: t.summary.pickup, value: when(booking.pickup), detail: booking.pickup.location },
  ];
  const back = booking.returnTrip;
  if (back?.date) rows.push({ label: t.summary.return, value: when(back), detail: back.location });
  else if (back) rows.push({ label: content.booking.summary.dropoff, value: back.location });
  if (booking.deliveryFee) rows.push({ label: t.summary.delivery, value: money(booking.deliveryFee) });
  if (booking.collectionFee) rows.push({ label: t.summary.collection, value: money(booking.collectionFee) });
  if (paid && booking.downPayment && booking.balance) {
    rows.push(
      { label: t.summary.downPayment, value: money(booking.downPayment) },
      { label: t.summary.balance, value: money(booking.balance) },
    );
  }
  rows.push({ label: t.summary.total, value: money(booking.total), emphasis: true });
  return rows;
}

/** Only a self-drive car booking sends documents; the words for the others leave them out. */
const asksDocuments = (booking: EmailBooking) => !booking.trip && !booking.withDriver;

const deadlineText = (booking: EmailBooking) => (booking.paymentDeadline ? formatDateTime(booking.paymentDeadline) : "");

/**
 * To the customer, once their booking request is paid (with the receipt), or once they say they paid it
 * by the company's QR code (no receipt: staff check the payment first).
 */
export function requestReceivedEmail(booking: EmailBooking, receipt?: EmailReceipt): RenderedEmail {
  const e = asksDocuments(booking) ? t.requestReceived : { ...t.requestReceived, ...t.requestReceived.noDocuments };
  return renderEmail({
    subject: e.subject(booking.reference),
    preheader: e.preheader,
    heading: e.heading,
    greeting: t.greeting(firstName(booking.customerName)),
    intro: [receipt ? e.intro : e.introReported],
    summary: summary(booking, { paid: Boolean(receipt) }),
    receipt: receipt ? receiptPart(receipt) : undefined,
    outro: [e.next],
    button: { label: e.button, url: emailLinks.booking(booking.reference) },
  });
}

/** To your team, when documents (or, with a driver, the booking itself) are waiting to be checked: a new request, or new photos. */
export function staffNewRequestEmail(
  booking: EmailBooking,
  { bookingId, resent = false }: { bookingId: string; resent?: boolean },
): RenderedEmail {
  const e = asksDocuments(booking) ? t.staffNewRequest : { ...t.staffNewRequest, ...t.staffNewRequest.noDocuments };
  return renderEmail({
    subject: resent ? e.subjectResent(booking.reference) : e.subject(booking.reference),
    preheader: e.preheader,
    heading: resent ? e.headingResent : e.heading,
    intro: [resent ? e.introResent(booking.customerName) : e.intro(booking.customerName)],
    summary: summary(booking),
    button: { label: e.button, url: emailLinks.admin(bookingId) },
  });
}

/** To the customer, when staff approve the documents: the link to pay. */
export function documentsApprovedEmail(booking: EmailBooking): RenderedEmail {
  const e = asksDocuments(booking) ? t.documentsApproved : { ...t.documentsApproved, ...t.documentsApproved.noDocuments };
  const deadline = deadlineText(booking);
  return renderEmail({
    subject: e.subject(booking.reference),
    preheader: e.preheader(deadline),
    heading: e.heading,
    greeting: t.greeting(firstName(booking.customerName)),
    intro: [e.intro(deadline)],
    summary: summary(booking),
    outro: [e.options(DOWN_PAYMENT_RATE * 100)],
    button: { label: e.button, url: emailLinks.pay(booking.reference) },
    footnote: e.deadlineNote,
  });
}

/** To the customer, when staff reject the documents: the reason, and the link to send new photos. */
export function documentsRejectedEmail(booking: EmailBooking): RenderedEmail {
  const e = t.documentsRejected;
  return renderEmail({
    subject: e.subject(booking.reference),
    preheader: e.preheader,
    heading: e.heading,
    greeting: t.greeting(firstName(booking.customerName)),
    intro: [e.intro],
    notice: booking.rejectionReason ? { title: e.reasonTitle, body: booking.rejectionReason } : undefined,
    button: { label: e.button, url: emailLinks.newPhotos(booking.reference) },
    footnote: e.tip,
  });
}

/** The receipt table under a payment email. */
function receiptPart(receipt: EmailReceipt) {
  const r = t.receipt;
  const rows: SummaryRow[] = [
    { label: r.number, value: receipt.number },
    { label: r.paidOn, value: formatDateTime(receipt.paidAt) },
    { label: r.method, value: receipt.method },
  ];
  if (receipt.balance) rows.push({ label: r.balance, value: money(receipt.balance) });
  rows.push({ label: r.amount, value: money(receipt.amount), emphasis: true });
  return { title: r.title, rows, note: r.note };
}

/** To the customer, once they have paid (in full, or the down payment), with the payment receipt. */
export function bookingConfirmedEmail(booking: EmailBooking, receipt?: EmailReceipt): RenderedEmail {
  const e = t.bookingConfirmed;
  return renderEmail({
    subject: e.subject(booking.reference),
    preheader: e.preheader,
    heading: e.heading,
    greeting: t.greeting(firstName(booking.customerName)),
    intro: [booking.balance ? e.introDownPayment(money(booking.balance)) : e.intro],
    summary: summary(booking, { paid: true }),
    receipt: receipt ? receiptPart(receipt) : undefined,
    outro: [asksDocuments(booking) ? e.bring : e.bringNoDocuments],
    button: { label: e.button, url: emailLinks.booking(booking.reference) },
  });
}

/** To the customer, when staff record the balance of a "Pay at pick-up" booking: the receipt. */
export function balanceReceivedEmail(booking: EmailBooking, receipt: EmailReceipt): RenderedEmail {
  const e = t.balanceReceived;
  return renderEmail({
    subject: e.subject(booking.reference),
    preheader: e.preheader(money(receipt.amount)),
    heading: e.heading,
    greeting: t.greeting(firstName(booking.customerName)),
    intro: [e.intro],
    summary: summary(booking),
    receipt: receiptPart(receipt),
    button: { label: e.button, url: emailLinks.booking(booking.reference) },
  });
}

/** To your team, when a customer says they paid by the company's QR code: check it arrived. */
export function staffPaymentReportedEmail(
  booking: EmailBooking,
  { bookingId, method, amount, receiptReference }: { bookingId: string; method: string; amount: number; receiptReference: string | null },
): RenderedEmail {
  const e = t.staffPaymentReported;
  return renderEmail({
    subject: e.subject(booking.reference),
    preheader: e.preheader,
    heading: e.heading,
    intro: [e.intro(booking.customerName, money(amount), method)],
    notice: receiptReference ? { title: e.referenceTitle, body: receiptReference } : undefined,
    summary: summary(booking),
    button: { label: e.button, url: emailLinks.admin(bookingId) },
  });
}

/** To the customer, when the booking is cancelled (by them, by staff, or for not paying in time). */
export function bookingCancelledEmail(booking: EmailBooking): RenderedEmail {
  const e = t.bookingCancelled;
  const kind = booking.cancellationKind;
  const intro =
    kind === "customer" && booking.refund
      ? e.introKind.customerRefund
      : kind && kind !== "company"
        ? e.introKind[kind]
        : booking.cancelledBy === "customer" ? e.introCustomer : booking.cancelledBy === "system" ? e.introOverdue : e.introStaff;
  const refund = booking.refund ? [e.refund(money(booking.refund))] : [];
  return renderEmail({
    subject: e.subject(booking.reference),
    preheader: intro,
    heading: e.heading,
    greeting: t.greeting(firstName(booking.customerName)),
    intro: [intro, ...refund],
    notice: booking.staffReason ? { title: e.reasonTitle, body: booking.staffReason } : undefined,
    summary: summary(booking),
    outro: [e.outro],
    button: { label: e.button, url: `${SITE_URL}/book/dates` },
  });
}

/** To your team, when a customer cancels their own booking, with their reason. */
export function staffBookingCancelledEmail(booking: EmailBooking, { bookingId }: { bookingId: string }): RenderedEmail {
  const e = t.staffBookingCancelled;
  return renderEmail({
    subject: e.subject(booking.reference),
    preheader: e.preheader,
    heading: e.heading,
    intro: [e.intro(booking.customerName)],
    notice: booking.cancellationReason ? { title: e.reasonTitle, body: booking.cancellationReason } : undefined,
    summary: summary(booking),
    button: { label: e.button, url: emailLinks.admin(bookingId) },
  });
}

// ---------------------------------------------------------------------------
// The contact form
// ---------------------------------------------------------------------------

/** A message sent with the contact form. */
export interface EmailMessage {
  name: string;
  email: string;
  phone: string;
  message: string;
}

/** To your team: a new contact-form message (it is also a new lead). */
export function staffNewMessageEmail(message: EmailMessage, { leadId }: { leadId: string }): RenderedEmail {
  const e = t.staffNewMessage;
  return renderEmail({
    subject: e.subject(message.name),
    preheader: message.message.slice(0, 90),
    heading: e.heading,
    intro: [e.intro(message.name)],
    notice: { title: e.messageTitle, body: message.message },
    summary: [
      { label: e.email, value: message.email || "—" },
      { label: e.phone, value: message.phone || "—" },
    ],
    button: { label: e.button, url: `${SITE_URL}/admin/leads/${leadId}` },
    footerNote: t.staffFooterNote,
  });
}

/** To the visitor: we got your message. */
export function messageReceivedEmail(message: EmailMessage): RenderedEmail {
  const e = t.messageReceived;
  return renderEmail({
    subject: e.subject,
    preheader: e.preheader,
    heading: e.heading,
    greeting: t.greeting(firstName(message.name)),
    intro: [e.intro],
    notice: { title: e.messageTitle, body: message.message },
    button: { label: e.button, url: `${SITE_URL}/vehicles` },
    footerNote: e.footerNote,
  });
}

// ---------------------------------------------------------------------------
// Account emails (sent by src/api/account-emails.ts, and for Supabase Auth by /src/app/api/auth/send-email)
// ---------------------------------------------------------------------------

/** To someone who signed up on the website: confirm the email address. */
export function confirmSignupEmail({ name, link }: { name: string; link: string }): RenderedEmail {
  const e = t.account.confirmSignup;
  return renderEmail({
    subject: e.subject,
    preheader: e.preheader,
    heading: e.heading,
    greeting: name ? t.greeting(firstName(name)) : undefined,
    intro: [e.intro],
    button: { label: e.button, url: link },
    footnote: e.footnote,
    footerNote: t.account.footerNote,
  });
}

/** The 6-digit code to log in (customers who choose "Email me a code"). */
export function loginCodeEmail({ code }: { code: string }): RenderedEmail {
  const e = t.account.loginCode;
  return renderEmail({
    subject: e.subject,
    preheader: e.preheader(code),
    heading: e.heading,
    intro: [e.intro],
    code: { label: e.codeLabel, value: code },
    footnote: e.footnote,
    footerNote: t.account.footerNote,
  });
}

/** To a new staff member the Owner added: choose a password. */
export function staffInviteEmail({ link }: { link: string }): RenderedEmail {
  const e = t.account.staffInvite;
  return renderEmail({
    subject: e.subject,
    preheader: e.preheader,
    heading: e.heading,
    intro: [e.intro],
    button: { label: e.button, url: link },
    footnote: e.footnote,
    footerNote: t.staffFooterNote,
  });
}

/** "Forgot password": a link to choose a new one. */
export function resetPasswordEmail({ link }: { link: string }): RenderedEmail {
  const e = t.account.resetPassword;
  return renderEmail({
    subject: e.subject,
    preheader: e.preheader,
    heading: e.heading,
    intro: [e.intro],
    button: { label: e.button, url: link },
    footnote: e.footnote,
    footerNote: t.account.footerNote,
  });
}

/** Changing your password while signed in (Admin → Your account): the 6-digit code that confirms it. */
export function passwordCodeEmail({ code }: { code: string }): RenderedEmail {
  const e = t.account.passwordCode;
  return renderEmail({
    subject: e.subject,
    preheader: e.preheader(code),
    heading: e.heading,
    intro: [e.intro],
    code: { label: e.codeLabel, value: code },
    footnote: e.footnote,
    footerNote: t.staffFooterNote,
  });
}

/** Changing the account's email address: confirm it (one email to the old address, one to the new). */
export function emailChangeEmail({ link, newEmail, toNewAddress }: { link: string; newEmail: string; toNewAddress: boolean }): RenderedEmail {
  const e = t.account.emailChange;
  return renderEmail({
    subject: e.subject,
    preheader: e.preheader(newEmail),
    heading: e.heading,
    intro: [toNewAddress ? e.introNew : e.introOld(newEmail)],
    button: { label: e.button, url: link },
    footnote: e.footnote,
    footerNote: t.account.footerNote,
  });
}

/** A code to confirm a sensitive change while signed in (e.g. a new password). */
export function reauthenticationEmail({ code }: { code: string }): RenderedEmail {
  const e = t.account.reauthentication;
  return renderEmail({
    subject: e.subject,
    preheader: e.preheader(code),
    heading: e.heading,
    intro: [e.intro],
    code: { label: e.codeLabel, value: code },
    footnote: e.footnote,
    footerNote: t.account.footerNote,
  });
}

/** To the customer, a few hours before the payment deadline if the booking is still unpaid. */
export function paymentReminderEmail(booking: EmailBooking): RenderedEmail {
  const e = t.paymentReminder;
  const deadline = deadlineText(booking);
  return renderEmail({
    subject: e.subject(booking.reference),
    preheader: e.preheader(deadline),
    heading: e.heading,
    greeting: t.greeting(firstName(booking.customerName)),
    intro: [e.intro(deadline)],
    summary: summary(booking),
    button: { label: e.button, url: emailLinks.pay(booking.reference) },
    footnote: t.documentsApproved.deadlineNote,
  });
}
