"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { type BookingDetails } from "@/api/bookings";
import { Alert, Button } from "@/components/ui";
import { content } from "@/content";
import { isPaymentOverdue, paymentDeadline } from "@/lib/booking-status";
import { needsDocuments } from "@/lib/constants";
import { formatDateTime } from "@/lib/dates";
import { ONLINE_PAYMENTS, SHOW_MOCK_CONTROLS } from "@/lib/site";
import { useBookingFlow } from "../hooks/use-booking-flow";
import { usePayBooking } from "../hooks/use-pay-booking";
import { confirmationPath } from "../steps";
import { summaryFromBooking } from "../summary";
import { BookingAccess } from "./booking-access";
import { BookingSummary } from "./booking-summary";
import { PaymentForm } from "./payment-form";
import { StepHeading } from "./step-parts";

const t = content.booking.pay;

/** Where returning from the payment page leaves the customer: PayMongo adds ?session=…(&cancelled=1). */
export interface PaymentReturn {
  session: string | null;
  cancelled: boolean;
}

/**
 * The pay page: right after the booking request is sent, from the "Pay now" links we email, and where
 * PayMongo sends the customer back to (`returned`).
 */
export function PayBooking({ reference, returned, phone }: { reference: string; returned: PaymentReturn; phone: string }) {
  const { reset } = useBookingFlow();
  // The request is saved, so the draft is no longer needed.
  useEffect(() => {
    reset();
  }, [reset]);

  return (
    <BookingAccess reference={reference} title={t.title} description={t.accessDescription(reference.toUpperCase())}>
      {({ details, email }) => <PayOrExplain details={details} email={email} returned={returned} phone={phone} />}
    </BookingAccess>
  );
}

function PayOrExplain({
  details,
  email,
  returned,
  phone,
}: {
  details: BookingDetails;
  email: string;
  returned: PaymentReturn;
  phone: string;
}) {
  const { booking, payment } = details;
  const router = useRouter();
  const waiting = (booking.status === "pending" || booking.status === "approved") && payment === null;

  // Back from PayMongo and the payment is already recorded (the webhook was quicker): show the booking.
  const alreadyPaid = returned.session !== null && payment !== null;
  useEffect(() => {
    if (alreadyPaid) router.replace(confirmationPath(booking.reference));
  }, [alreadyPaid, booking.reference, router]);

  // Paid by the company's QR code, and staff have not checked it yet.
  if (payment?.status === "processing" && booking.status !== "cancelled") return <PaymentReported booking={booking} />;

  if (waiting && !isPaymentOverdue(booking)) {
    return <PayNow details={details} email={email} returned={returned} phone={phone} />;
  }

  const notice = waiting
    ? { title: t.overdueTitle, body: t.overdueBody }
    : booking.status === "cancelled"
      ? { title: t.cancelledTitle, body: "" }
      : booking.status === "pending"
        ? { title: needsDocuments(booking) ? t.pendingTitle : t.noDocuments.pendingTitle, body: t.pendingBody }
        : { title: t.paidTitle, body: "" };

  return (
    <div className="flex max-w-narrow flex-col gap-6">
      <StepHeading title={notice.title} description={notice.body || undefined} />
      <div>
        <Button asChild variant="outline">
          <Link href={confirmationPath(booking.reference)}>{t.viewBooking}</Link>
        </Button>
      </div>
    </div>
  );
}

/** After paying by the company's QR code: staff confirm the booking once they see the money. */
function PaymentReported({ booking }: { booking: BookingDetails["booking"] }) {
  return (
    <div className="flex max-w-narrow flex-col gap-6">
      <StepHeading title={t.reportedTitle} description={needsDocuments(booking) ? t.reportedBody : t.noDocuments.reportedBody} />
      <div>
        <Button asChild variant="outline">
          <Link href={confirmationPath(booking.reference)}>{t.viewBooking}</Link>
        </Button>
      </div>
    </div>
  );
}

function PayNow({
  details,
  email,
  returned,
  phone,
}: {
  details: BookingDetails;
  email: string;
  returned: PaymentReturn;
  phone: string;
}) {
  const { booking } = details;
  const payment = usePayBooking(booking.reference, email, returned);
  const deadline = paymentDeadline(booking);

  if (payment.reported) return <PaymentReported booking={booking} />;

  // Online payments off and no QR code: there is nothing to choose, only how to reach us.
  const words = ONLINE_PAYMENTS || payment.showQrFallback ? content.booking.payment : content.booking.payment.offline;
  const paymentDescription = needsDocuments(booking) ? words.description : words.descriptionNoDocuments;

  return (
    <div className="grid gap-8 lg:grid-cols-3">
      <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
        <StepHeading
          title={content.booking.payment.title}
          description={
            SHOW_MOCK_CONTROLS && !payment.showQrFallback
              ? `${paymentDescription} ${content.booking.payment.demoNote}`
              : paymentDescription
          }
        />
        {deadline && (
          <Alert variant="warning" title={content.booking.payment.deadlineTitle(formatDateTime(deadline))}>
            {content.booking.payment.deadlineBody}
          </Alert>
        )}
        <PaymentForm total={booking.total} payment={payment} phone={phone} />
      </div>

      <aside className="order-first min-w-0 lg:order-none lg:col-span-1">
        <BookingSummary
          data={summaryFromBooking(details, { payAtPickup: payment.plan === "down_payment" })}
          collapsible
          className="lg:sticky lg:top-24"
        />
      </aside>
    </div>
  );
}
