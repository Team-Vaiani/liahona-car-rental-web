"use client";

import { Controller } from "react-hook-form";
import { Button, DatePicker, FormField, TimeSelect } from "@/components/ui";
import { content } from "@/content";
import { PlaceInput } from "@/features/shared/place-input";
import { todayISO } from "@/lib/dates";
import { useQuickSearch } from "./use-quick-search";

export type QuickSearchLayout = "bar" | "panel";

/**
 * Pick-up place, pick-up and return date/time.
 *
 * "panel" (the home hero): a booking card that stands beside the headline, with its own heading. Fields run down
 * in one column, pick-up and return each a date and time pair, and the search button closes the card full width.
 * "bar": the wide form, the place across the top and the dates row ending in the search button.
 * Either way it is raised above the page (shadow-float) because it is the first thing to do here.
 */
export function QuickSearch({ layout = "bar" }: { layout?: QuickSearchLayout }) {
  const panel = layout === "panel";
  const t = content.quickSearch;
  const { form, onSubmit, changePickupDate, isSubmitting } = useQuickSearch();
  const { control, register, watch, setValue, formState } = form;
  const { errors } = formState;
  const pickupDate = watch("pickupDate");

  return (
    <section
      aria-labelledby="quick-search-heading"
      className={
        panel
          ? "relative overflow-hidden rounded-xl border border-border bg-card p-5 shadow-float sm:p-7"
          : "rounded-lg border border-border bg-card p-4 shadow-float sm:p-5"
      }
    >
      {panel ? (
        <>
          {/* A gold rule across the card's top edge: the logo's sun, set as a line. */}
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-accent" />
          <div className="mb-5 flex flex-col gap-1">
            <p className="eyebrow text-price">{t.panelEyebrow}</p>
            <h2 id="quick-search-heading" className="text-2xl">
              {t.panelTitle}
            </h2>
          </div>
        </>
      ) : (
        <h2 id="quick-search-heading" className="sr-only">
          {t.title}
        </h2>
      )}
      <form
        onSubmit={onSubmit}
        noValidate
        className={
          panel
            ? "grid gap-y-4 sm:grid-cols-2 sm:gap-x-3 lg:grid-cols-1"
            : "grid gap-x-3 gap-y-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto] lg:gap-x-4"
        }
      >
        <FormField
          label={t.pickupLocation}
          required
          error={errors.pickupLocation?.message}
          hint={t.locationHint}
          className={panel ? "sm:col-span-2 lg:col-span-1" : "sm:col-span-2 lg:col-span-3"}
        >
          <PlaceInput
            {...register("pickupLocation")}
            mapLabel={content.places.pickupMap}
            onPointChange={(point) => setValue("pickupPoint", point)}
            placeholder={t.locationPlaceholder}
          />
        </FormField>

        <div className="grid grid-cols-2 gap-2">
          <FormField label={t.pickupDate} required error={errors.pickupDate?.message}>
            <Controller
              control={control}
              name="pickupDate"
              render={({ field }) => (
                <DatePicker value={field.value} onChange={changePickupDate} min={todayISO()} />
              )}
            />
          </FormField>
          <FormField label={t.pickupTime} required>
            <Controller
              control={control}
              name="pickupTime"
              render={({ field }) => <TimeSelect value={field.value} onChange={field.onChange} />}
            />
          </FormField>
        </div>

        <div className="grid grid-cols-2 gap-2">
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

        {/* On wide screens the button closes the dates row, lined up with the inputs below their labels. */}
        <div className={panel ? "pt-1 sm:col-span-2 lg:col-span-1" : "sm:col-span-2 lg:col-span-1 lg:pt-7"}>
          <Button type="submit" size="lg" variant="accent" arrow className="w-full lg:px-7" loading={isSubmitting}>
            {t.submit}
          </Button>
        </div>
      </form>
    </section>
  );
}
