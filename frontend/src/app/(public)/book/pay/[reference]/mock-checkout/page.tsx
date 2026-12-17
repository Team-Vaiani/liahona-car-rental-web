import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { content } from "@/content";
import { MockCheckout } from "@/features/booking/components/mock-checkout";
import { SHOW_MOCK_CONTROLS } from "@/lib/site";

export const metadata: Metadata = { title: content.booking.payment.mockCheckout.title, robots: { index: false } };

/**
 * DEMO ONLY: stands in for PayMongo's checkout page while PAYMENT_GATEWAY is "mock" (src/api/payments.ts).
 * Only exists while the demo controls are shown.
 */
export default async function MockCheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ session?: string; success?: string; cancel?: string }>;
}) {
  if (!SHOW_MOCK_CONTROLS) notFound();
  const { session, success, cancel } = await searchParams;
  if (!session || !success || !cancel) notFound();
  return <MockCheckout session={session} successUrl={success} cancelUrl={cancel} />;
}
