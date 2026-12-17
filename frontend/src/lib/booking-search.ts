import { z } from "zod";
import type { Booking, Paginated } from "@/types";
import { isWaitingForDocumentCheck } from "./booking-status";
import { BOOKING_STATUSES, type PaymentStatus } from "./constants";
import { matchesSearch, paginate, readParam, type SortDirection } from "./list-params";

export const BOOKING_SORTS = ["pickup", "total", "status"] as const;

/** "to_check" = requests whose photos staff still have to approve or reject. */
export const BOOKING_DOCUMENT_FILTERS = ["to_check"] as const;

/** The two lists on Admin → Sales: car bookings, and Tours & Transfers bookings. */
export const BOOKING_LISTS = ["bookings", "tours"] as const;
export type BookingListKind = (typeof BOOKING_LISTS)[number];

/** Booking list settings, kept in the URL (?list=tours&status=pending&docs=to_check&q=juan&sort=total). */
export const bookingListSchema = z.object({
  list: z.enum(BOOKING_LISTS).catch("bookings"),
  q: z.string().catch(""),
  status: z.enum(BOOKING_STATUSES).optional().catch(undefined),
  docs: z.enum(BOOKING_DOCUMENT_FILTERS).optional().catch(undefined),
  sort: z.enum(BOOKING_SORTS).catch("pickup"),
  dir: z.enum(["asc", "desc"]).catch("desc"),
  page: z.coerce.number().int().min(1).catch(1),
});

export type BookingListParams = z.infer<typeof bookingListSchema>;

export const BOOKING_NATURAL_DIRECTION: Record<(typeof BOOKING_SORTS)[number], SortDirection> = {
  pickup: "desc",
  total: "desc",
  status: "asc",
};

const KEYS = ["list", "q", "status", "docs", "sort", "dir", "page"] as const;

export function parseBookingListParams(params: URLSearchParams): BookingListParams {
  return bookingListSchema.parse(Object.fromEntries(KEYS.map((key) => [key, readParam(params, key)])));
}

export function applyBookingListParams(base: URLSearchParams, value: BookingListParams): URLSearchParams {
  const next = new URLSearchParams(base);
  KEYS.forEach((key) => next.delete(key));
  if (value.list !== "bookings") next.set("list", value.list);
  if (value.q) next.set("q", value.q);
  if (value.status) next.set("status", value.status);
  if (value.docs) next.set("docs", value.docs);
  if (value.sort !== "pickup" || value.dir !== "desc") {
    next.set("sort", value.sort);
    next.set("dir", value.dir);
  }
  if (value.page > 1) next.set("page", String(value.page));
  return next;
}

/** `vehicleName` is the trip's name for a Tours & Transfers booking. */
export type BookingRow = Booking & { customerName: string; vehicleName: string; paymentStatus: PaymentStatus | null };

/** One page of a list, and how many requests in each list wait for a document check (shown on the tabs). */
export type BookingListResult = Paginated<BookingRow> & { toCheck: Record<BookingListKind, number> };

/** Search, filter, sort and paginate bookings. A real API would do this on the server. */
export function searchBookings(rows: BookingRow[], params: BookingListParams): BookingListResult {
  const factor = params.dir === "asc" ? 1 : -1;
  const compare: Record<BookingListParams["sort"], (a: BookingRow, b: BookingRow) => number> = {
    pickup: (a, b) => a.pickupDate.localeCompare(b.pickupDate) || a.pickupTime.localeCompare(b.pickupTime),
    total: (a, b) => a.total - b.total,
    status: (a, b) => BOOKING_STATUSES.indexOf(a.status) - BOOKING_STATUSES.indexOf(b.status),
  };

  const matches = rows
    .filter((row) => (params.list === "tours") === (row.trip !== null))
    .filter((row) => !params.status || row.status === params.status)
    .filter((row) => !params.docs || isWaitingForDocumentCheck(row))
    .filter((row) => matchesSearch([row.reference, row.customerName, row.vehicleName], params.q))
    .sort((a, b) => factor * compare[params.sort](a, b) || b.createdAt.localeCompare(a.createdAt));

  const toCheck = (list: BookingListKind) =>
    rows.filter((row) => (list === "tours") === (row.trip !== null) && isWaitingForDocumentCheck(row)).length;
  return { ...paginate(matches, params.page), toCheck: { bookings: toCheck("bookings"), tours: toCheck("tours") } };
}
