import type { Metadata } from "next";
import { getSiteContent } from "@/api/site-content-cache";
import { content } from "@/content";
import { PayBooking } from "@/features/booking/components/pay-booking";
import { contactPhone } from "@/lib/site-content";

export const metadata: Metadata = { title: content.booking.pay.title };

/**
 * Paying for a booking request: right after it is sent, from the "Pay now" links we email, and where
 * PayMongo sends the customer back to (?session=<payment session>, plus &cancelled=1 if they gave up).
 */
export default async function PayPage({
  params,
  searchParams,
}: {
  params: Promise<{ reference: string }>;
  searchParams: Promise<{ session?: string; cancelled?: string }>;
}) {
  const { reference } = await params;
  const { session, cancelled } = await searchParams;
  const phone = contactPhone(await getSiteContent());
  return (
    <PayBooking reference={reference} returned={{ session: session ?? null, cancelled: cancelled === "1" }} phone={phone} />
  );
}
