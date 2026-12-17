"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/api/client";
import {
  listPaymentOptions,
  removePaymentQr,
  setPaymentInstructions,
  setPaymentOptionEnabled,
  uploadPaymentQr,
} from "@/api/payment-options";
import { useToast } from "@/components/ui";
import { content } from "@/content";
import type { PaymentMethod } from "@/lib/constants";
import type { PaymentOption } from "@/types";

export const paymentOptionsKey = ["payment-options"] as const;

/** Every payment method and how it is offered. The pay page and the admin page both use it. */
export function usePaymentOptions() {
  return useQuery({ queryKey: paymentOptionsKey, queryFn: () => listPaymentOptions() });
}

/** The changes on the admin Payment options page. Each one refreshes the list and says how it went. */
export function usePaymentOptionMutations() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const t = content.admin.paymentOptions;

  const onSuccess = (title: string) => () => {
    queryClient.invalidateQueries({ queryKey: paymentOptionsKey });
    toast({ title, variant: "success" });
  };
  const onError = (error: Error) => {
    queryClient.invalidateQueries({ queryKey: paymentOptionsKey });
    toast({
      title: error instanceof ApiError && error.code === "forbidden" ? t.errors.forbidden : content.admin.common.saveError,
      variant: "danger",
    });
  };

  return {
    setEnabled: useMutation({
      mutationFn: ({ method, enabled }: { method: PaymentMethod; enabled: boolean }) => setPaymentOptionEnabled(method, enabled),
      onSuccess: (option) => onSuccess(option.enabled ? t.shownToast(optionLabel(option.method)) : t.hiddenToast(optionLabel(option.method)))(),
      onError,
    }),
    setInstructions: useMutation({
      mutationFn: ({ method, instructions }: { method: PaymentMethod; instructions: string }) =>
        setPaymentInstructions(method, instructions),
      onSuccess: onSuccess(t.instructionsSaved),
      onError,
    }),
    uploadQr: useMutation({
      mutationFn: ({ method, file }: { method: PaymentMethod; file: File }) => uploadPaymentQr(method, file),
      onSuccess: onSuccess(t.qr.uploaded),
      onError,
    }),
    removeQr: useMutation({
      mutationFn: (method: PaymentMethod) => removePaymentQr(method),
      onSuccess: onSuccess(t.qr.removed),
      onError,
    }),
  };
}

/** The admin name of a payment option: the down payment, or the method of a QR code. */
export function optionLabel(method: PaymentOption["method"]): string {
  return method === "pay_at_pickup" ? content.admin.paymentOptions.labels.pay_at_pickup : content.enums.paymentMethod[method];
}
