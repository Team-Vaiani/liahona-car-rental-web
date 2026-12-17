"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { getMockCheckout, payMockCheckout } from "@/api/bookings";
import { Alert, Button, Card, Price, Skeleton } from "@/components/ui";
import { content } from "@/content";
import { formatCurrency } from "@/lib/currency";
import { StepHeading } from "./step-parts";

const t = content.booking.payment.mockCheckout;

/** Only back to this website: the return addresses come from the page's link. */
function sameSite(url: string): string {
  try {
    const parsed = new URL(url, window.location.origin);
    return parsed.origin === window.location.origin ? parsed.toString() : "/";
  } catch {
    return "/";
  }
}

/**
 * DEMO ONLY: the mock gateway's checkout page, standing in for PayMongo's. "Pay" records the payment the
 * way PayMongo's webhook would, then goes back to the pay page like PayMongo does.
 */
export function MockCheckout({ session, successUrl, cancelUrl }: { session: string; successUrl: string; cancelUrl: string }) {
  const checkout = useQuery({ queryKey: ["mock-checkout", session], queryFn: () => getMockCheckout(session), retry: false });
  const pay = useMutation({
    mutationFn: () => payMockCheckout(session),
    onSuccess: () => window.location.assign(sameSite(successUrl)),
  });

  if (checkout.isPending) {
    return (
      <div className="flex max-w-narrow flex-col gap-4" role="status" aria-label={content.ui.loading}>
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-40" />
      </div>
    );
  }

  return (
    <div className="flex max-w-narrow flex-col gap-6">
      <StepHeading title={t.title} description={t.description} />
      {checkout.isError || checkout.data.status !== "awaiting_payment" ? (
        <Alert variant="warning" title={t.notFound}>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => window.location.assign(sameSite(cancelUrl))}>
            {t.back}
          </Button>
        </Alert>
      ) : (
        <Card variant="raised" className="gap-5 p-5 md:p-6">
          <dl className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <dt className="text-sm text-muted">{t.amount}</dt>
              <dd>
                <Price amount={checkout.data.amount} size="lg" exact />
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-sm text-muted">{t.method}</dt>
              <dd className="font-medium">{checkout.data.method === "pay_at_pickup" ? t.downPayment : t.full}</dd>
            </div>
          </dl>
          {pay.isError && (
            <Alert variant="danger" title={content.booking.payment.errors.unknown.title}>
              {content.booking.payment.errors.unknown.body}
            </Alert>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="lg" variant="accent" loading={pay.isPending || pay.isSuccess} onClick={() => pay.mutate()}>
              {t.pay(formatCurrency(checkout.data.amount))}
            </Button>
            <Button
              size="lg"
              variant="outline"
              disabled={pay.isPending}
              onClick={() => window.location.assign(sameSite(cancelUrl))}
            >
              {t.cancel}
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
