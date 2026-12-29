import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { toApiError, type ApiErrorCode } from "@/api/client";
import { refundGatewayPayment, refundMayHaveGoneThrough } from "@/api/payments";
import { requestClient } from "@/api/server";
import { CANCELLATION_KINDS } from "@/lib/constants";

/**
 * Cancels a booking that has a payment and refunds what the Rental Terms say (called by refundBooking in
 * src/api/booking-admin.ts, from the admin booking page). Runs as the signed-in staff member: the
 * database checks they have the Bookings permission before anything is refunded.
 *
 * 1. booking_refund_quote: what goes back for this reason (`kind`), and through which gateway. Nothing for a no-show.
 * 2. A payment taken online is refunded at the gateway (PayMongo) first. byHand skips that: staff send
 *    the money back themselves (a payment by the company's QR code, or a refund PayMongo refused).
 * 3. refund_booking records the refund and cancels the booking; the customer is emailed. For an exception
 *    after a no-show, refund_no_show records the `amount` staff chose. For the `difference` after a change
 *    made the booking cheaper, refund_difference records it and the booking goes on.
 *
 * The gateway refund uses the booking's id as its idempotency key (the change's id for a difference, since a
 * booking can change more than once), so a retry never refunds twice.
 */
export const dynamic = "force-dynamic";

const inputSchema = z
  .object({
    kind: z.enum([...CANCELLATION_KINDS, "exception", "difference"]),
    reason: z.string().trim().min(1).max(2000),
    byHand: z.boolean().default(false),
    amount: z.number().int().positive().optional(),
  })
  .refine((v) => (v.kind === "exception" || v.kind === "difference") === (v.amount !== undefined));

function fail(message: string, status: number, code: ApiErrorCode) {
  return NextResponse.json({ error: { message, code } }, { status });
}

interface RefundQuote {
  amount: number;
  method: string;
  gateway: "paymongo" | "mock" | null;
  payment_ref: string | null;
  online_amount: number;
  /** For a difference only: the change that made the booking cheaper. */
  change_id?: string;
}

export async function POST(request: NextRequest, ctx: RouteContext<"/api/bookings/[id]/refund">) {
  const { id } = await ctx.params;
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !z.uuid().safeParse(id).success) return fail("Invalid request", 400, "invalid_input");
  const { kind, reason, byHand } = parsed.data;

  const supabase = await requestClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return fail("Please sign in again", 401, "forbidden");

  const quoted = await supabase.rpc("booking_refund_quote", { booking_id: id, kind });
  if (quoted.error) {
    const error = toApiError(quoted.error);
    return fail(error.message, error.status, error.code);
  }
  const quote = quoted.data as RefundQuote;
  const amount = parsed.data.amount ?? quote.amount;
  if (amount > quote.amount) return fail("That is more than the customer paid", 400, "invalid_input");

  let refundRef: string | null = null;
  if (!byHand && amount > 0) {
    if (!quote.gateway || !quote.payment_ref || amount > quote.online_amount) {
      return fail("This was not all paid online. Refund it yourself, then record it.", 409, "refund_failed");
    }
    try {
      refundRef = await refundGatewayPayment({
        gateway: quote.gateway,
        paymentRef: quote.payment_ref,
        amount,
        notes: reason,
        idempotencyKey: kind === "difference" ? `refund-difference-${quote.change_id}` : `refund-${id}`,
      });
    } catch (error) {
      console.error("Gateway refund failed", { bookingId: id, error });
      const message = error instanceof Error ? error.message : "The refund was refused";
      return fail(message, 502, refundMayHaveGoneThrough(error) ? "refund_uncertain" : "refund_failed");
    }
  }

  const recorded =
    kind === "exception"
      ? await supabase.rpc("refund_no_show", { booking_id: id, amount, reason, refund_ref: refundRef })
      : kind === "difference"
        ? await supabase.rpc("refund_difference", { booking_id: id, amount, refund_ref: refundRef })
        : await supabase.rpc("refund_booking", { booking_id: id, reason, refund_ref: refundRef, kind });
  if (recorded.error) {
    // The money went back but the booking could not be updated: retrying is safe (same refund).
    console.error("Refunded but not recorded", { bookingId: id, refundRef, error: recorded.error });
    const error = toApiError(recorded.error);
    return fail(error.message, error.status, refundRef ? "refund_uncertain" : error.code);
  }
  // For a cancellation, "Booking cancelled", with the refund, follows (the database queues it).
  return NextResponse.json({ booking: recorded.data });
}
