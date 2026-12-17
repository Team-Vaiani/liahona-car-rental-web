import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { ApiError } from "@/api/client";
import { findOwnBooking, sessionStatus } from "@/api/payment-sessions";
import { adminClient } from "@/api/server";

/**
 * Where an online payment stands (called by checkPayment in src/api/bookings.ts every few seconds once
 * the customer is back from the checkout page). Only the booking's owner (reference + email) may ask.
 * Answers { status } and, once paid, the booking.
 */
export const dynamic = "force-dynamic";

const inputSchema = z.object({ reference: z.string().min(1), email: z.string().min(1) });

export async function POST(request: NextRequest, ctx: RouteContext<"/api/payments/sessions/[id]">) {
  const { id } = await ctx.params;
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !z.uuid().safeParse(id).success) {
    return NextResponse.json({ error: { message: "Invalid request", code: "invalid_input" } }, { status: 400 });
  }
  const supabase = adminClient();
  try {
    const booking = await findOwnBooking(supabase, parsed.data.reference, parsed.data.email);
    const status = await sessionStatus(supabase, booking.id, id);
    if (status !== "paid") return NextResponse.json({ status });
    // The booking as the website shows it, now paid.
    const details = await supabase.rpc("get_own_booking", parsed.data);
    return NextResponse.json({ status, booking: details.data });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return NextResponse.json({ error: { message: error.message, code: error.code } }, { status: error.status });
  }
}
