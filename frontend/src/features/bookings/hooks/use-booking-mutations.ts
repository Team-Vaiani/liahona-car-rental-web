"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  changeBooking,
  changeBookingStatus,
  deleteBooking,
  markBookingPaid,
  markPaymentNotReceived,
  markPaymentReceived,
  receiveExtraPayment,
  refundBooking,
  reviewBookingDocuments,
  type ChangeBookingInput,
  type RefundInput,
} from "@/api/booking-admin";
import { ApiError } from "@/api/client";
import { useToast } from "@/components/ui";
import { content } from "@/content";
import { activityKeys } from "@/features/activities/hooks/use-activities";
import { bookingKeys, customerKeys } from "@/features/shared/query-keys";
import { needsDocuments, type BookingStatus, } from "@/lib/constants";
import type { PaidWith } from "../components/paid-with-field";

const t = content.admin.bookings;

/**
 * Move a booking to its next status, mark it paid, record that its payment arrived, decline and refund it,
 * or delete it.
 */
export function useBookingMutations() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: bookingKeys.all });
    queryClient.invalidateQueries({ queryKey: activityKeys.all });
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  };

  return {
    changeStatus: useMutation({
      mutationFn: ({ id, status }: { id: string; status: BookingStatus }) => changeBookingStatus(id, status),
      onSuccess: () => {
        refresh();
        toast({ title: t.detail.statusChanged, variant: "success" });
      },
      onError: (error) => {
        refresh();
        toast({
          title:
            error instanceof ApiError && error.code === "invalid_transition"
              ? t.detail.invalidMove
              : content.admin.common.saveError,
          variant: "danger",
        });
      },
    }),
    reviewDocuments: useMutation({
      mutationFn: ({ id, decision, reason }: { id: string; decision: "verified" | "rejected"; reason?: string }) =>
        reviewBookingDocuments(id, decision, reason),
      onSuccess: (booking, { decision }) => {
        refresh();
        // A booking with a driver, or a trip, has no documents: staff approved the booking itself.
        const title = needsDocuments(booking) ? t.detail.documents.saved[decision] : t.detail.bookingCheck.saved;
        toast({ title, variant: decision === "verified" ? "success" : "default" });
      },
      onError: () => {
        refresh();
        toast({ title: content.admin.common.saveError, variant: "danger" });
      },
    }),
    markBookingPaid: useMutation({
      mutationFn: ({ id, paidWith, downPaymentOnly }: { id: string; paidWith: PaidWith; downPaymentOnly: boolean }) =>
        markBookingPaid(id, paidWith.method, downPaymentOnly, paidWith.name),
      onSuccess: (_, { downPaymentOnly }) => {
        refresh();
        toast({ title: downPaymentOnly ? t.detail.markPaidInFull.downPaymentDone : t.detail.markPaidInFull.done, variant: "success" });
      },
      onError: (error) => {
        refresh();
        toast({
          title:
            error instanceof ApiError && error.code === "not_payable" ? t.detail.markPaidInFull.notPayable : content.admin.common.saveError,
          variant: "danger",
        });
      },
    }),
    paymentNotReceived: useMutation({
      mutationFn: markPaymentNotReceived,
      onSuccess: () => {
        refresh();
        toast({ title: t.detail.markPaidInFull.notReceivedDone, variant: "success" });
      },
      onError: (error) => {
        refresh();
        toast({
          title:
            error instanceof ApiError && error.code === "not_payable" ? t.detail.markPaidInFull.notPayable : content.admin.common.saveError,
          variant: "danger",
        });
      },
    }),
    /** Errors are shown in the refund dialog itself (e.g. PayMongo refused), so staff can refund by hand. */
    refund: useMutation({
      mutationFn: (input: RefundInput) => refundBooking(input),
      onSuccess: (_, { kind }) => {
        refresh();
        toast({ title: kind === "exception" || kind === "difference" ? t.detail.refund.exceptionDone : t.detail.refund.done, variant: "success" });
      },
    }),
    /** Errors are shown in the dialog itself. */
    change: useMutation({
      mutationFn: (input: ChangeBookingInput) => changeBooking(input),
      onSuccess: () => {
        refresh();
        toast({ title: t.detail.change.done, variant: "success" });
      },
    }),
    receiveExtra: useMutation({
      mutationFn: receiveExtraPayment,
      onSuccess: () => {
        refresh();
        toast({ title: t.detail.change.received, variant: "success" });
      },
      onError: () => {
        refresh();
        toast({ title: content.admin.common.saveError, variant: "danger" });
      },
    }),
    remove: useMutation({
      mutationFn: (id: string) => deleteBooking(id),
      onSuccess: () => {
        refresh();
        queryClient.invalidateQueries({ queryKey: customerKeys.all });
        toast({ title: t.detail.delete.done, variant: "success" });
      },
      onError: () => {
        refresh();
        toast({ title: content.admin.common.saveError, variant: "danger" });
      },
    }),
    markPaid: useMutation({
      mutationFn: markPaymentReceived,
      onSuccess: () => {
        refresh();
        toast({ title: t.detail.paymentReceived, variant: "success" });
      },
      onError: (error) => {
        refresh();
        toast({
          title: error instanceof ApiError && error.code === "not_payable" ? t.detail.balanceChanged : content.admin.common.saveError,
          variant: "danger",
        });
      },
    }),
  };
}
