"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Controller } from "react-hook-form";
import { Alert, Button, Checkbox, DatePicker, FormField, TimeSelect } from "@/components/ui";
import { content } from "@/content";
import { PlaceInput } from "@/features/shared/place-input";
import { todayISO } from "@/lib/dates";
import {
  DEFAULT_PICKUP_TIME,
  DEFAULT_RETURN_TIME,
  defaultRentalDates,
  isLongTerm,
  parseRentalSearch,
} from "@/lib/rental";
import { useBookingFlow } from "../hooks/use-booking-flow";
import { useDatesStep } from "../hooks/use-dates-step";
import type { DatesFormValues } from "../schemas";
import { DeliveryFeeNote } from "./delivery-fee-note";
import { StepActions, StepHeading, StepSkeleton } from "./step-parts";

const t = content.booking.dates;
const longTermText = content.booking.submit.errors.long_term;

/** Works out what the form starts with: dates from the link, else saved answers, else defaults. */
function useInitialValues(): { initial: DatesFormValues; vehicleFromUrl: string | null } | null {
  const { state, hydrated } = useBookingFlow();
  const searchParams = useSearchParams();
  if (!hydrated) return null;

  const fromUrl = parseRentalSearch(searchParams);
  const saved = state.rental;
  const defaults = defaultRentalDates();

  // The return location starts empty when it is the same as pick-up, so choosing
  // "a different location" makes the visitor actually type one.
  const initial: DatesFormValues = fromUrl
    ? { ...fromUrl, returnLocation: "", returnPoint: undefined, sameReturn: true }
    : saved
      ? {
          ...saved,
          sameReturn: saved.returnLocation === saved.pickupLocation,
          returnLocation: saved.returnLocation === saved.pickupLocation ? "" : saved.returnLocation,
          returnPoint: saved.returnLocation === saved.pickupLocation ? undefined : saved.returnPoint,
        }
      : {
          pickupLocation: "",
          returnLocation: "",
          sameReturn: true,
          pickupDate: defaults.pickupDate,
          pickupTime: DEFAULT_PICKUP_TIME,
          returnDate: defaults.returnDate,
          returnTime: DEFAULT_RETURN_TIME,
        };

  return { initial, vehicleFromUrl: searchParams.get("vehicle") };
}

export function DatesStep() {
  const start = useInitialValues();
  if (!start) return <StepSkeleton />;
  return <DatesForm initial={start.initial} vehicleFromUrl={start.vehicleFromUrl} />;
}

function DatesForm({ initial, vehicleFromUrl }: { initial: DatesFormValues; vehicleFromUrl: string | null }) {
  const { form, onSubmit, changePickupDate } = useDatesStep(initial, vehicleFromUrl);
  const { control, register, watch, setValue, formState } = form;
  const { errors } = formState;
  const pickupDate = watch("pickupDate");
  const longTerm = isLongTerm(watch());
  const sameReturn = watch("sameReturn");
  const pickupPoint = watch("pickupPoint");
  const returnPoint = watch("returnPoint");

  return (
    <form onSubmit={onSubmit} noValidate className="flex max-w-narrow flex-col gap-6">
      <StepHeading title={t.title} description={t.description} />

      <FormField label={t.pickupLocation} required error={errors.pickupLocation?.message} hint={t.locationHint}>
        <PlaceInput
          {...register("pickupLocation")}
          mapLabel={content.places.pickupMap}
          initialPoint={initial.pickupPoint}
          onPointChange={(point) => setValue("pickupPoint", point)}
          placeholder={t.locationPlaceholder}
        />
      </FormField>
      <DeliveryFeeNote point={pickupPoint} kind={sameReturn ? "both" : "delivery"} />

      {/* The form stores "same location"; the checkbox asks the opposite question. */}
      <Controller
        control={control}
        name="sameReturn"
        render={({ field }) => (
          <Checkbox
            label={t.differentReturn}
            checked={!field.value}
            onChange={(e) => field.onChange(!e.target.checked)}
          />
        )}
      />

      {!sameReturn && (
        <>
          <FormField label={t.returnLocation} required error={errors.returnLocation?.message} hint={t.locationHint}>
            <PlaceInput
              {...register("returnLocation")}
              mapLabel={content.places.returnMap}
              initialPoint={initial.returnPoint}
              onPointChange={(point) => setValue("returnPoint", point)}
              placeholder={t.locationPlaceholder}
            />
          </FormField>
          <DeliveryFeeNote point={returnPoint} kind="collection" />
        </>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={t.pickupDate} required error={errors.pickupDate?.message}>
          <Controller
            control={control}
            name="pickupDate"
            render={({ field }) => <DatePicker value={field.value} onChange={changePickupDate} min={todayISO()} />}
          />
        </FormField>
        <FormField label={t.pickupTime} required>
          <Controller
            control={control}
            name="pickupTime"
            render={({ field }) => <TimeSelect value={field.value} onChange={field.onChange} />}
          />
        </FormField>
        <FormField label={t.returnDate} required error={errors.returnDate?.message}>
          <Controller
            control={control}
            name="returnDate"
            render={({ field }) => (
              <DatePicker value={field.value} onChange={field.onChange} min={pickupDate || todayISO()} />
            )}
          />
        </FormField>
        <FormField label={t.returnTime} required>
          <Controller
            control={control}
            name="returnTime"
            render={({ field }) => <TimeSelect value={field.value} onChange={field.onChange} />}
          />
        </FormField>
      </div>

      {/* Shown as soon as the dates are a month apart: these are not booked online (Rental Terms 3.2). */}
      {longTerm && (
        <Alert variant="info" title={longTermText.title}>
          {longTermText.body}
          <p className="mt-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/contact">{longTermText.action}</Link>
            </Button>
          </p>
        </Alert>
      )}

      <StepActions>
        <Button type="submit" size="lg" variant="accent" arrow>
          {content.booking.common.continue}
        </Button>
      </StepActions>
    </form>
  );
}
