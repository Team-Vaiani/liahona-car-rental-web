import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { paymentDeadline } from "@/lib/booking-status";
import type { PaymentPlan } from "@/lib/constants";
import { splitDownPayment } from "@/lib/pricing";
import { ApiError, toApiError } from "./client";
import { createCheckout, expireCheckout, fetchCheckoutPayment, type GatewayEvent, type PaymentSessionStatus } from "./payments";

/**
 * SERVER ONLY (route handlers under src/app/api/payments), with the service-role client from
 * ./server. Online payments: start one (save the gateway's checkout page), check on it when the customer
 * comes back, and apply what the gateway's webhook reports. The database re-checks every rule
 * (backend/supabase/migrations/…_pay_before_review.sql).
 */

/** The booking fields the payment routes need, from get_own_booking. */
export interface PayableBooking {
  id: string;
  reference: string;
  status: string;
  total: number;
  created_at: string;
  approved_at: string | null;
  /** A payment is already saved: paid, or paid by QR code and waiting for staff to check it. */
  has_payment: boolean;
  customer: { name: string; email: string; phone: string };
}

/** The visitor's own booking (reference + email), or the reason they cannot see it. */
export async function findOwnBooking(supabase: SupabaseClient, reference: string, email: string): Promise<PayableBooking> {
  const found = await supabase.rpc("get_own_booking", { reference, email });
  if (found.error) throw toApiError(found.error);
  const { name, email: customerEmail, phone } = found.data.customer;
  return {
    ...found.data.booking,
    has_payment: found.data.payment !== null,
    customer: { name, email: customerEmail, phone: phone ?? "" },
  } as PayableBooking;
}

/** Whether the booking can be paid now: waiting for payment (before or after the document check), not overdue. */
export function isPayable(booking: PayableBooking): boolean {
  if (booking.has_payment || (booking.status !== "pending" && booking.status !== "approved")) return false;
  const deadline = paymentDeadline({ approvedAt: booking.approved_at, createdAt: booking.created_at });
  return deadline === null || Date.now() <= new Date(deadline).getTime();
}

interface SessionRow {
  id: string;
  booking_id: string;
  provider: string;
  provider_ref: string;
  status: PaymentSessionStatus;
  expires_at: string;
}

/**
 * Makes a checkout page at the gateway for the full total, or for the down payment, and saves it. Any earlier checkout for the booking stops counting as the current one.
 * Returns where to send the customer. `returnTo` is the pay page; the gateway sends the customer back
 * there with the session's id.
 */
export async function startCheckoutPayment(
  supabase: SupabaseClient,
  booking: PayableBooking,
  plan: PaymentPlan,
  returnTo: string,
): Promise<{ checkoutUrl: string }> {
  const downPayment = plan === "down_payment";
  const amount = downPayment ? splitDownPayment(booking.total).downPayment : booking.total;
  // The checkout can be paid until the booking's payment deadline.
  const expiresAt = paymentDeadline({ approvedAt: booking.approved_at, createdAt: booking.created_at })!;
  const sessionId = randomUUID();
  const back = (extra: string) => `${returnTo}?session=${sessionId}${extra}`;

  // The checkout this one replaces, to expire at the gateway once the new one is saved.
  const { data: previous } = await supabase
    .from("payment_sessions")
    .select("provider, provider_ref")
    .eq("booking_id", booking.id)
    .eq("status", "awaiting_payment")
    .maybeSingle();

  const checkout = await createCheckout({
    amount,
    reference: booking.reference,
    downPayment,
    customer: booking.customer,
    successUrl: back(""),
    cancelUrl: back("&cancelled=1"),
  });
  const saved = await supabase.rpc("start_payment_session", {
    session_id: sessionId,
    booking_id: booking.id,
    // The customer picks card, GCash or Maya on the checkout page. Saved as card until the gateway says
    // how they paid (complete_payment_session's paid_with).
    method: downPayment ? "pay_at_pickup" : "card",
    wallet_method: "card",
    amount,
    provider: checkout.provider,
    provider_ref: checkout.providerRef,
    checkout_url: checkout.checkoutUrl,
    expires_at: expiresAt,
  });
  if (saved.error) {
    await expireCheckout(checkout.provider, checkout.providerRef);
    throw toApiError(saved.error);
  }
  if (previous) await expireCheckout(previous.provider, previous.provider_ref);
  return { checkoutUrl: checkout.checkoutUrl };
}

/** How often a waiting page may make us ask the gateway directly (per session, per server instance). */
const GATEWAY_CHECK_MS = 5_000;
const lastGatewayCheck = new Map<string, number>();

/**
 * Where a payment stands, for the pay page the customer came back to. Normally the webhook has already
 * recorded the payment; this also asks the gateway (at most every 5 seconds), in case the webhook is
 * late or lost.
 */
export async function sessionStatus(supabase: SupabaseClient, bookingId: string, sessionId: string): Promise<PaymentSessionStatus> {
  const read = async () => {
    const { data, error } = await supabase
      .from("payment_sessions")
      .select("status, expires_at, provider, provider_ref")
      .eq("id", sessionId)
      .eq("booking_id", bookingId)
      .maybeSingle();
    if (error) throw toApiError(error);
    if (!data) throw new ApiError("Payment not found", 404, "not_found");
    return data as Pick<SessionRow, "status" | "expires_at" | "provider" | "provider_ref">;
  };

  let row = await read();
  if (row.status === "awaiting_payment" && Date.now() - (lastGatewayCheck.get(sessionId) ?? 0) > GATEWAY_CHECK_MS) {
    lastGatewayCheck.set(sessionId, Date.now());
    const paid = await fetchCheckoutPayment(row.provider, row.provider_ref).catch((error) => {
      console.warn("Could not ask the gateway about a payment", { sessionId, error });
      return null;
    });
    if (paid) {
      await applyGatewayEvent(supabase, paid);
      row = await read();
    }
  }
  if (row.status !== "awaiting_payment") lastGatewayCheck.delete(sessionId);
  if (row.status === "awaiting_payment" && new Date(row.expires_at).getTime() < Date.now()) return "expired";
  return row.status;
}

/** MOCK ONLY: a session of the mock gateway, by its provider reference (for its stand-in checkout page). */
export async function mockSession(
  supabase: SupabaseClient,
  providerRef: string,
): Promise<{ amount: number; method: string; walletMethod: string; status: PaymentSessionStatus }> {
  const { data, error } = await supabase
    .from("payment_sessions")
    .select("amount, method, wallet_method, status, provider")
    .eq("provider_ref", providerRef)
    .maybeSingle();
  if (error) throw toApiError(error);
  if (!data || data.provider !== "mock") throw new ApiError("Payment not found", 404, "not_found");
  return { amount: data.amount, method: data.method, walletMethod: data.wallet_method, status: data.status };
}

/**
 * Applies a verified gateway event. "paid" records the payment (safe to repeat); "failed" and "expired"
 * close the session if it was still open. Throws when the gateway should retry later.
 */
export async function applyGatewayEvent(supabase: SupabaseClient, event: GatewayEvent): Promise<void> {
  if (event.outcome !== "paid") {
    const closed = await supabase.rpc("close_payment_session", { provider_ref: event.providerRef, status: event.outcome });
    if (closed.error && toApiError(closed.error).code !== "not_found") throw toApiError(closed.error);
    return;
  }

  const args = { provider_ref: event.providerRef, payment_ref: event.paymentRef ?? null };
  let completed = await supabase.rpc("complete_payment_session", { ...args, paid_with: event.paidWith ?? null });
  // A database without …_down_payment_or_full.sql yet has no paid_with: record the payment anyway.
  if (completed.error?.code === "PGRST202") completed = await supabase.rpc("complete_payment_session", args);
  // The "Request received" or "Booking confirmed" emails follow (the database queues them).
  if (!completed.error) return;
  const error = toApiError(completed.error);
  if (error.code === "not_found") {
    // Not one of our checkouts (e.g. a payment link made by hand on the same PayMongo account).
    console.warn("Gateway event for an unknown payment, ignored", { providerRef: event.providerRef });
    return;
  }
  throw error;
}
