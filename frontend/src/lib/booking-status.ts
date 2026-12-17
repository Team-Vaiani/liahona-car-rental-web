import type { BookingStatus } from "./constants";

/**
 * The statuses staff can move a booking to with the status buttons. "Approved" is reached only by
 * approving the customer's documents, and a booking never goes back to pending.
 */
export type NextBookingStatus = Exclude<BookingStatus, "pending" | "approved">;

/**
 * Which status a booking may move to next. Pending, approved and confirmed bookings can be
 * cancelled; once a rental is active it can only be completed. Completed and cancelled bookings
 * are final. A booking with documents reaches "confirmed" only when the customer pays (see
 * api/bookings.ts); staff confirm by hand only older bookings that have no documents.
 */
export const BOOKING_TRANSITIONS: Record<BookingStatus, readonly NextBookingStatus[]> = {
  pending: ["confirmed", "cancelled"],
  approved: ["cancelled"],
  confirmed: ["active", "cancelled"],
  active: ["completed"],
  completed: [],
  cancelled: [],
};

/**
 * A booking must be paid within this long of being requested (or of staff approving it, for one
 * approved before it was paid), or it is cancelled. The database has its own copy (settings).
 */
export const PAYMENT_DEADLINE_HOURS = 24;

type DeadlineFields = { approvedAt?: string | null; createdAt?: string | null };

/** When a booking must be paid by (ISO). */
export function paymentDeadline(booking: DeadlineFields): string | null {
  const from = booking.approvedAt ?? booking.createdAt;
  if (!from) return null;
  return new Date(new Date(from).getTime() + PAYMENT_DEADLINE_HOURS * 3_600_000).toISOString();
}

export function isPaymentOverdue(booking: DeadlineFields, now = new Date()): boolean {
  const deadline = paymentDeadline(booking);
  return deadline !== null && now.getTime() > new Date(deadline).getTime();
}

/** Waiting to be paid: before or after the document check, with nothing paid yet. */
export function isAwaitingPayment(booking: { status: BookingStatus; paymentId: string | null }): boolean {
  return (booking.status === "pending" || booking.status === "approved") && booking.paymentId === null;
}

/**
 * A paid booking request whose photos staff still have to approve or reject. (Unpaid requests are left
 * out: they reach staff once paid, or are cancelled at the payment deadline.)
 */
export function isWaitingForDocumentCheck(booking: { status: BookingStatus; documentsStatus?: string | null; paymentId: string | null }): boolean {
  return booking.status === "pending" && booking.documentsStatus === "pending" && booking.paymentId !== null;
}

/**
 * Customers may cancel a booking themselves only while nothing has been paid; once paid, only staff
 * can cancel it (and refund it).
 */
export function canCustomerCancel(booking: { status: BookingStatus; paymentId: string | null }): boolean {
  return (booking.status === "pending" || booking.status === "approved") && booking.paymentId === null;
}

export function canTransition(from: BookingStatus, to: BookingStatus): boolean {
  return (BOOKING_TRANSITIONS[from] as readonly BookingStatus[]).includes(to);
}
