"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { getBookingById, getRefundQuote, listBookingChanges, listBookings, type RefundKind } from "@/api/booking-admin";
import { bookingKeys } from "@/features/shared/query-keys";
import { useUrlParams } from "@/features/shared/use-url-params";
import {
  applyBookingListParams,
  BOOKING_NATURAL_DIRECTION,
  parseBookingListParams,
} from "@/lib/booking-search";
import { nextSort } from "@/lib/list-params";

/** The booking table: search, status filter, sort and page all live in the URL. */
export function useBookingList() {
  const [params, update] = useUrlParams(parseBookingListParams, applyBookingListParams);
  const query = useQuery({
    queryKey: bookingKeys.list(params),
    queryFn: () => listBookings(params),
    placeholderData: keepPreviousData,
  });

  return {
    params,
    result: query.data,
    isFetching: query.isFetching,
    isError: query.isError,
    refetch: query.refetch,
    /** Switching between the car and the tour bookings starts the other list afresh. */
    setList: (list: typeof params.list) => update({ list, q: "", status: undefined, docs: undefined, page: 1 }),
    search: (q: string) => update({ q, page: 1 }),
    setStatus: (status: typeof params.status) => update({ status, page: 1 }),
    setDocs: (docs: typeof params.docs) => update({ docs, page: 1 }),
    sortBy: (key: typeof params.sort) => update({ ...nextSort(params, key, BOOKING_NATURAL_DIRECTION), page: 1 }),
    setPage: (page: number) => update({ page }),
    clear: () => update({ q: "", status: undefined, docs: undefined, page: 1 }),
  };
}

export function useBooking(id: string) {
  return useQuery({ queryKey: bookingKeys.detail(id), queryFn: () => getBookingById(id) });
}

/** A booking's approved changes and extensions. */
export function useBookingChanges(id: string) {
  return useQuery({ queryKey: [...bookingKeys.detail(id), "changes"], queryFn: () => listBookingChanges(id) });
}

/** What goes back to the customer for this reason; asked once a reason is chosen, and always fresh. */
export function useRefundQuote(id: string, kind: RefundKind | null) {
  return useQuery({
    queryKey: [...bookingKeys.detail(id), "refund", kind],
    queryFn: () => getRefundQuote(id, kind!),
    enabled: kind !== null,
    gcTime: 0,
  });
}
