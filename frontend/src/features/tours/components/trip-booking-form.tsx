"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { createTripBooking } from "@/api/bookings";
import { ApiError } from "@/api/client";
import { Alert, Button, DatePicker, FormField, Input, Select, Textarea, TimeSelect } from "@/components/ui";
import { content } from "@/content";
import { accountKey, ownBookingsKey } from "@/features/account/hooks/use-account";
import { BookingSummary } from "@/features/booking/components/booking-summary";
import { TermsCheckbox } from "@/features/booking/components/payment-form";
import { rememberBookingEmail } from "@/features/booking/remembered-email";
import { detailsFormSchema } from "@/features/booking/schemas";
import type { SummaryData } from "@/features/booking/summary";
import { PlaceInput } from "@/features/shared/place-input";
import { PrivacyNote } from "@/features/shared/privacy-note";
import { todayISO, addDaysISO } from "@/lib/dates";
import { DEFAULT_PICKUP_TIME, pointField } from "@/lib/rental";
import { MAX_HIRE_DAYS, MAX_PASSENGERS, tripTotal } from "@/lib/trip-booking";
import type { TourKind } from "@/types";

const t = content.tripBooking;

/** The trip being booked, as its page has it. */
export interface BookableTrip {
  slug: string;
  name: string;
  kind: TourKind;
  price: number;
  /** e.g. "Up to 15 passengers". */
  capacity: string;
}

const schema = (kind: TourKind) =>
  detailsFormSchema
    .extend({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => d >= todayISO(), content.validation.dateInPast),
      pickupTime: z.string().regex(/^\d{2}:\d{2}$/),
      days: z.coerce.number().int().min(1).max(MAX_HIRE_DAYS),
      passengers: z.coerce
        .number({ message: content.validation.required })
        .int(content.validation.required)
        .min(1, content.validation.required)
        .max(MAX_PASSENGERS, content.validation.required),
      pickupLocation: z.string().trim().min(1, content.validation.required),
      pickupPoint: pointField,
      dropoffLocation: z.string().trim(),
    })
    .refine((v) => kind !== "transfers" || v.dropoffLocation !== "", {
      path: ["dropoffLocation"],
      message: content.validation.required,
    });

type FormInput = z.input<ReturnType<typeof schema>>;
type FormValues = z.output<ReturnType<typeof schema>>;

/**
 * Booking a Tours & Transfers trip: when and where the van picks the group up, and who is booking, in one
 * form beside the price. No documents are asked for: our driver drives. Sending it saves the request
 * (nothing is charged yet) and opens the pay page, the same one car bookings use; staff check the booking
 * once it is paid.
 */
export function TripBookingForm({ trip }: { trip: BookableTrip }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [accepted, setAccepted] = useState(false);
  const [showTermsError, setShowTermsError] = useState(false);

  const form = useForm<FormInput, unknown, FormValues>({
    resolver: zodResolver(schema(trip.kind)),
    defaultValues: {
      date: addDaysISO(todayISO(), 1),
      pickupTime: DEFAULT_PICKUP_TIME,
      days: 1,
      passengers: "" as unknown as number,
      pickupLocation: "",
      pickupPoint: undefined,
      dropoffLocation: "",
      name: "",
      email: "",
      phone: "",
      notes: "",
    },
  });
  const { register, control, setValue, watch, formState } = form;
  const { errors } = formState;

  const mutation = useMutation({
    mutationFn: createTripBooking,
    onSuccess: (details, input) => {
      queryClient.setQueryData(["booking", details.booking.reference], details);
      rememberBookingEmail(details.booking.reference, input.customer.email);
      queryClient.invalidateQueries({ queryKey: accountKey });
      queryClient.invalidateQueries({ queryKey: ownBookingsKey });
      router.push(`/book/pay/${details.booking.reference}`);
    },
    // A changed price shows on reload: the page is built from the trip as it is now.
    onError: (error) => {
      if (error instanceof ApiError && error.code === "price_changed") router.refresh();
    },
  });

  const days = trip.kind === "hire" ? Number(watch("days")) || 1 : 1;
  const total = tripTotal(trip.kind, trip.price, days);
  const passengers = Number(watch("passengers")) || null;
  const date = watch("date");
  const pickupTime = watch("pickupTime");
  const pickupLocation = watch("pickupLocation");
  const dropoffLocation = watch("dropoffLocation");

  const summary: SummaryData = {
    vehicle: { name: trip.name, meta: passengers ? content.booking.summary.passengers(passengers) : trip.capacity },
    trip: {
      label: content.booking.summary.tripKind[trip.kind],
      line: content.booking.summary.tripLine[trip.kind],
      returnLabel: content.booking.summary.dropoff,
    },
    pickup: pickupLocation.trim() ? { location: pickupLocation, date, time: pickupTime } : null,
    returnTrip: trip.kind === "transfers" && dropoffLocation.trim() ? { location: dropoffLocation } : null,
    days: trip.kind === "hire" ? days : null,
    option: null,
    dailyRate: trip.price,
    vehicleTotal: total,
    driverRate: null,
    driverTotal: null,
    delivery: null,
    collection: null,
    deliveryNote: null,
    total,
    downPayment: null,
    renter: null,
    payment: null,
  };

  const onSubmit = form.handleSubmit((values) => {
    if (!accepted) {
      setShowTermsError(true);
      return;
    }
    mutation.mutate({
      tripSlug: trip.slug,
      pickupLocation: values.pickupLocation,
      dropoffLocation: values.dropoffLocation,
      pickupPoint: values.pickupPoint,
      date: values.date,
      pickupTime: values.pickupTime,
      days: trip.kind === "hire" ? values.days : 1,
      passengers: values.passengers,
      customer: { name: values.name, email: values.email, phone: values.phone, notes: values.notes },
      expectedTotal: total,
    });
  }, () => {
    if (!accepted) setShowTermsError(true);
  });

  const errorKey = mutation.error
    ? mutation.error instanceof ApiError && mutation.error.code in t.errors
      ? (mutation.error.code as keyof typeof t.errors)
      : "unknown"
    : null;
  const busy = mutation.isPending || mutation.isSuccess;

  return (
    <div className="grid gap-8 lg:grid-cols-3">
      <form onSubmit={onSubmit} noValidate className="flex min-w-0 flex-col gap-8 lg:col-span-2">
        <section aria-labelledby="trip-heading" className="flex flex-col gap-4">
          <h2 id="trip-heading" className="text-xl">
            {t.tripTitle}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t.date} required error={errors.date?.message}>
              <Controller
                control={control}
                name="date"
                render={({ field }) => <DatePicker value={field.value} onChange={field.onChange} min={todayISO()} />}
              />
            </FormField>
            <FormField label={t.pickupTime} required>
              <Controller
                control={control}
                name="pickupTime"
                render={({ field }) => <TimeSelect value={field.value} onChange={field.onChange} />}
              />
            </FormField>
            {trip.kind === "hire" && (
              <FormField label={t.days} required error={errors.days?.message}>
                <Select {...register("days")}>
                  {Array.from({ length: MAX_HIRE_DAYS }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {t.daysOption(n)}
                    </option>
                  ))}
                </Select>
              </FormField>
            )}
            <FormField label={t.passengers} required hint={t.passengersHint(trip.capacity)} error={errors.passengers?.message}>
              <Input {...register("passengers")} type="number" inputMode="numeric" min={1} max={MAX_PASSENGERS} />
            </FormField>
          </div>

          <FormField label={t.pickupPlace} required hint={t.pickupPlaceHint} error={errors.pickupLocation?.message}>
            <PlaceInput
              {...register("pickupLocation")}
              mapLabel={content.places.pickupMap}
              onPointChange={(point) => setValue("pickupPoint", point)}
              placeholder={content.booking.dates.locationPlaceholder}
            />
          </FormField>
          {trip.kind === "transfers" && (
            <FormField label={t.dropoffPlace} required hint={t.dropoffPlaceHint} error={errors.dropoffLocation?.message}>
              <PlaceInput
                {...register("dropoffLocation")}
                mapLabel={content.places.returnMap}
                placeholder={content.booking.dates.locationPlaceholder}
              />
            </FormField>
          )}
        </section>

        <section aria-labelledby="details-heading" className="flex flex-col gap-4">
          <h2 id="details-heading" className="text-xl">
            {t.detailsTitle}
          </h2>
          <FormField label={content.booking.details.name} required error={errors.name?.message}>
            <Input {...register("name")} autoComplete="name" />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={content.booking.details.email} required error={errors.email?.message}>
              <Input {...register("email")} type="email" autoComplete="email" />
            </FormField>
            <FormField
              label={content.booking.details.phone}
              required
              hint={content.booking.details.phoneHint}
              error={errors.phone?.message}
            >
              <Input {...register("phone")} type="tel" autoComplete="tel" />
            </FormField>
          </div>
          <FormField label={t.notes} hint={t.notesHint}>
            <Textarea {...register("notes")} />
          </FormField>
        </section>

        <section aria-labelledby="next-heading" className="flex flex-col gap-2">
          <h2 id="next-heading" className="text-xl">
            {t.stepsTitle}
          </h2>
          <ol className="ledger">
            {t.steps.map((step, index) => (
              <li key={step} className="flex items-baseline gap-4 py-3">
                <span
                  aria-hidden="true"
                  className="w-6 shrink-0 font-heading text-2xl leading-none font-extrabold tracking-display text-foreground/20 tabular-nums"
                >
                  {index + 1}
                </span>
                <span className="text-muted">{step}</span>
              </li>
            ))}
          </ol>
        </section>

        <div className="flex flex-col gap-4">
          <TermsCheckbox
            accepted={accepted}
            showError={showTermsError}
            onChange={(value) => {
              setAccepted(value);
              setShowTermsError(false);
            }}
          />
          <PrivacyNote />
        </div>

        {errorKey && (
          <Alert variant="danger" title={t.errors[errorKey].title}>
            {t.errors[errorKey].body}
          </Alert>
        )}

        <div className="flex justify-end">
          <Button type="submit" size="lg" variant="accent" arrow loading={busy}>
            {t.submit}
          </Button>
        </div>
      </form>

      <aside className="order-first min-w-0 lg:order-none lg:col-span-1">
        <BookingSummary data={summary} collapsible className="lg:sticky lg:top-24" />
      </aside>
    </div>
  );
}
