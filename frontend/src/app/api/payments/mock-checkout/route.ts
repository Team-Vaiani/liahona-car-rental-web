import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { ApiError } from "@/api/client";
import { applyGatewayEvent, mockSession } from "@/api/payment-sessions";
import { PAYMENT_GATEWAY } from "@/api/payments";
import { adminClient } from "@/api/server";
import { SHOW_MOCK_CONTROLS } from "@/lib/site";

/**
 * DEMO ONLY: the mock gateway's checkout page (/book/pay/<reference>/mock-checkout) stands in for
 * PayMongo's. GET describes the session; POST acts as the customer paying, and applies the same event
 * the gateway's webhook would send. Does not exist when the demo controls are hidden, and only works on
 * sessions of the mock gateway.
 */
export const dynamic = "force-dynamic";

const enabled = () => SHOW_MOCK_CONTROLS && PAYMENT_GATEWAY === "mock";
const sessionRef = z.string().regex(/^MOCK-CS-[0-9A-F]+$/);

export async function GET(request: NextRequest) {
  if (!enabled()) return new NextResponse(null, { status: 404 });
  const parsed = sessionRef.safeParse(request.nextUrl.searchParams.get("session"));
  if (!parsed.success)
    return NextResponse.json({ error: { message: "Invalid request", code: "invalid_input" } }, { status: 400 });
  try {
    return NextResponse.json(await mockSession(adminClient(), parsed.data));
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return NextResponse.json({ error: { message: error.message, code: error.code } }, { status: error.status });
  }
}

export async function POST(request: NextRequest) {
  if (!enabled()) return new NextResponse(null, { status: 404 });
  const parsed = z.object({ session: sessionRef }).safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: { message: "Invalid request", code: "invalid_input" } }, { status: 400 });
  const supabase = adminClient();
  try {
    await mockSession(supabase, parsed.data.session);
    await applyGatewayEvent(supabase, {
      providerRef: parsed.data.session,
      outcome: "paid",
      paymentRef: `MOCK-PAY-${parsed.data.session.slice("MOCK-CS-".length)}`,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return NextResponse.json({ error: { message: error.message, code: error.code } }, { status: error.status });
  }
}
