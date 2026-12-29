import { z } from "zod";
import { content } from "@/content";
import { addDaysISO, addMonthsISO, todayISO, toTimestamp } from "./dates";
import { POINT_TEXT } from "./delivery";
import { buildQuote } from "./pricing";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** How far ahead a car can be booked. */
const MAX_DAYS_AHEAD = 730;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const time = z.string().regex(/^\d{2}:\d{2}$/);

/** A pin on the map, as "lat,lng" (src/lib/delivery.ts). Optional: a place can be typed without one. */
export const pointField = z.string().regex(POINT_TEXT).optional().or(z.literal("").transform(() => undefined));

export const rentalFields = z.object({
  pickupLocation: z.string().min(1, content.validation.required),
  pickupPoint: pointField,
  pickupDate: isoDate.refine((d) => d >= todayISO(), content.validation.dateInPast),
  pickupTime: time,
  returnDate: isoDate,
  returnTime: time,
});

/** The rule every rental must follow: the return comes after the pick-up. */
export const returnAfterPickup = {
  check: (v: { pickupDate: string; pickupTime: string; returnDate: string; returnTime: string }) =>
    toTimestamp(v.returnDate, v.returnTime) > toTimestamp(v.pickupDate, v.pickupTime),
  error: { path: ["returnDate"], message: content.validation.returnBeforePickup },
};

type Period = { pickupDate: string; pickupTime: string; returnDate: string; returnTime: string };

/**
 * Rental Terms 3.2: one month or longer, including exactly one month. It needs a security deposit and a
 * long-term agreement, so it is arranged with our team instead of booked and paid online.
 */
export function isLongTerm(v: Period): boolean {
  if (!v.pickupDate || !v.returnDate) return false;
  return toTimestamp(v.returnDate, v.returnTime) >= toTimestamp(addMonthsISO(v.pickupDate, 1), v.pickupTime);
}

/** The other limits the database checks (…_form_safeguards.sql, …_follow_rental_terms.sql), as schema rules. */
export function checkRentalLimits(
  v: Period,
  ctx: z.RefinementCtx,
) {
  const today = todayISO();
  const fail = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  if (v.pickupDate === today && toTimestamp(v.pickupDate, v.pickupTime) < Date.now()) fail("pickupDate", content.validation.pickupPassed);
  if (v.pickupDate > addDaysISO(today, MAX_DAYS_AHEAD)) fail("pickupDate", content.validation.tooFarAhead);
  else if (isLongTerm(v)) fail("returnDate", content.validation.longTerm);
}

/** Where and when: shared by the home quick search, the catalog and the booking flow. */
export const rentalSearchSchema = rentalFields
  .refine(returnAfterPickup.check, returnAfterPickup.error)
  .superRefine(checkRentalLimits);

export type RentalSearch = z.infer<typeof rentalSearchSchema>;

export const RENTAL_QUERY_KEYS = [
  "pickupLocation",
  "pickupPoint",
  "pickupDate",
  "pickupTime",
  "returnDate",
  "returnTime",
] as const;

export const DEFAULT_PICKUP_TIME = "10:00";
export const DEFAULT_RETURN_TIME = "10:00";
export const DEFAULT_RENTAL_LENGTH_DAYS = 3;

/** Default dates offered on the quick search: tomorrow, for 3 days. */
export function defaultRentalDates() {
  const pickupDate = addDaysISO(todayISO(), 1);
  return { pickupDate, returnDate: addDaysISO(pickupDate, DEFAULT_RENTAL_LENGTH_DAYS) };
}

/**
 * Reads rental details from a URL query. Returns null unless every field is
 * present and valid, so a half-filled or stale link is safely ignored.
 */
export function parseRentalSearch(
  params: Record<string, string | string[] | undefined> | URLSearchParams,
): RentalSearch | null {
  const get = (key: string) => {
    const raw = params instanceof URLSearchParams ? params.get(key) : params[key];
    return (Array.isArray(raw) ? raw[0] : raw) ?? undefined;
  };
  const candidate = Object.fromEntries(RENTAL_QUERY_KEYS.map((key) => [key, get(key)]));
  const result = rentalSearchSchema.safeParse(candidate);
  return result.success ? result.data : null;
}

export function rentalSearchToParams(search: RentalSearch): URLSearchParams {
  // The pin is optional: left out of the link when there is none.
  return new URLSearchParams(
    RENTAL_QUERY_KEYS.flatMap((key) => (search[key] === undefined ? [] : [[key, search[key]] as [string, string]])),
  );
}

/**
 * Business rule: rentals are charged in 24-hour blocks, rounded up, minimum 1.
 * e.g. Mon 10:00 to Wed 11:00 = 2 days and 1 hour = 3 days.
 */
export function countRentalDays(search: Pick<RentalSearch, "pickupDate" | "pickupTime" | "returnDate" | "returnTime">): number {
  const ms =
    toTimestamp(search.returnDate, search.returnTime) - toTimestamp(search.pickupDate, search.pickupTime);
  return Math.max(1, Math.ceil(ms / MS_PER_DAY));
}

/** The trip total: the flat daily rate (plus the driver's, for "With a driver") times the number of days. */
export function calcRentalTotal(pricePerDay: number, days: number, withDriver = false): number {
  return buildQuote({ dailyRate: pricePerDay, days, withDriver }).total;
}
