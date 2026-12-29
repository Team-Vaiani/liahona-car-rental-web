import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { getOwnBooking, type BookingDetails } from "@/api/bookings";
import { ApiError } from "@/api/client";
import { Alert, Button, FormField, Input } from "@/components/ui";
import { content } from "@/content";
import { useAccount } from "@/features/account/hooks/use-account";
import { recallBookingEmail, rememberBookingEmail } from "../remembered-email";
import { StepHeading } from "./step-parts";

const t = content.booking.access;

/**
 * Asks for the email the booking was made with before showing it, so a forwarded or guessed link
 * is not enough to pay for or change someone's booking. Then renders `children` with the booking.
 * Right after booking (and back from the payment page) the email is remembered in this tab, so the
 * booking opens straight away.
 */
export function BookingAccess({
  reference,
  title,
  description,
  children,
}: {
  reference: string;
  title: string;
  description: string;
  children: (access: { details: BookingDetails; email: string }) => React.ReactNode;
}) {
  const { data: account } = useAccount();
  // Signed-in customers have their email filled in; they still confirm with Continue.
  const [typed, setTyped] = useState<string | null>(null);
  const email = typed ?? account?.email ?? "";
  const setEmail = setTyped;
  const [showRequired, setShowRequired] = useState(false);
  const lookup = useMutation({
    mutationFn: (withEmail: string) => getOwnBooking(reference, withEmail),
    // Remembered for this tab, e.g. for coming back from the payment page.
    onSuccess: (_, withEmail) => rememberBookingEmail(reference, withEmail),
  });

  const notFound = lookup.error instanceof ApiError && lookup.error.code === "not_found";

  // The email this tab just booked with: open the booking without asking.
  useEffect(() => {
    const known = recallBookingEmail(reference);
    if (known) lookup.mutate(known);
    // Once, when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reference]);

  if (lookup.data) return <>{children({ details: lookup.data, email: lookup.variables ?? email })}</>;
  // Opening with the remembered email: no form in between.
  if (lookup.isPending && typed === null) {
    return (
      <p role="status" className="text-muted">
        {content.ui.loading}
      </p>
    );
  }

  return (
    <form
      noValidate
      className="flex max-w-narrow flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!email.trim()) {
          setShowRequired(true);
          return;
        }
        lookup.mutate(email);
      }}
    >
      <StepHeading title={title} description={description} />
      <FormField
        label={t.email}
        required
        hint={t.hint}
        error={showRequired && !email.trim() ? content.validation.required : undefined}
      >
        <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </FormField>
      {lookup.isError && (
        // Only "not found" is about what was typed; anything else is the connection or our server.
        <Alert variant="danger" title={notFound ? t.notFoundTitle : content.states.errorTitle}>
          {notFound ? t.notFound : content.states.errorDescription}
        </Alert>
      )}
      <div>
        <Button type="submit" size="lg" variant="accent" loading={lookup.isPending} arrow>
          {t.continue}
        </Button>
      </div>
    </form>
  );
}
