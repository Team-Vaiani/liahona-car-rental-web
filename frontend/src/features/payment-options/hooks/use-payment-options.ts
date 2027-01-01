"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/api/client";
import {
  addOwnQrCode,
  deleteOwnQrCode,
  listPaymentOptions,
  removePaymentQr,
  renameOwnQrCode,
  setPaymentInstructions,
  setPaymentOptionEnabled,
  uploadPaymentQr,
} from "@/api/payment-options";
import { useToast } from "@/components/ui";
import { content } from "@/content";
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
    const code = error instanceof ApiError ? error.code : null;
    toast({
      title: code === "forbidden" ? t.errors.forbidden : code === "duplicate_name" ? t.own.nameTaken : content.admin.common.saveError,
      variant: "danger",
    });
  };

  return {
    setEnabled: useMutation({
      mutationFn: ({ option, enabled }: { option: PaymentOption; enabled: boolean }) => setPaymentOptionEnabled(option, enabled),
      onSuccess: (option) => onSuccess(option.enabled ? t.shownToast(optionLabel(option)) : t.hiddenToast(optionLabel(option)))(),
      onError,
    }),
    setInstructions: useMutation({
      mutationFn: ({ option, instructions }: { option: PaymentOption; instructions: string }) =>
        setPaymentInstructions(option, instructions),
      onSuccess: onSuccess(t.instructionsSaved),
      onError,
    }),
    uploadQr: useMutation({
      mutationFn: ({ option, file }: { option: PaymentOption; file: File }) => uploadPaymentQr(option, file),
      onSuccess: onSuccess(t.qr.uploaded),
      onError,
    }),
    removeQr: useMutation({
      mutationFn: (option: PaymentOption) => removePaymentQr(option),
      onSuccess: onSuccess(t.qr.removed),
      onError,
    }),
    addOwn: useMutation({
      mutationFn: addOwnQrCode,
      onSuccess: (option) => onSuccess(t.own.added(option.name))(),
      onError,
    }),
    renameOwn: useMutation({
      mutationFn: ({ option, name }: { option: PaymentOption; name: string }) => renameOwnQrCode(option, name),
      onSuccess: onSuccess(t.own.renamed),
      onError,
    }),
    deleteOwn: useMutation({
      mutationFn: (option: PaymentOption) => deleteOwnQrCode(option),
      onSuccess: onSuccess(t.own.deleted),
      onError,
    }),
  };
}

/** The admin name of a payment option: the down payment, or the name of a QR code. */
export function optionLabel(option: PaymentOption): string {
  return option.method === "pay_at_pickup" ? content.admin.paymentOptions.labels.pay_at_pickup : option.name;
}
