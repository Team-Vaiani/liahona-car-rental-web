"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { listDeliveryZones, updateDeliveryFees } from "@/api/delivery";
import { useToast } from "@/components/ui";
import { content } from "@/content";

const zonesKey = ["delivery-zones"] as const;

export function useDeliveryZones() {
  return useQuery({ queryKey: zonesKey, queryFn: listDeliveryZones });
}

/** Changes an area's fees, then refreshes the fees the booking form shows. */
export function useUpdateDeliveryFees() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: ({ id, deliveryFee, collectionFee }: { id: string; deliveryFee: number; collectionFee: number }) =>
      updateDeliveryFees(id, deliveryFee, collectionFee),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: zonesKey });
      queryClient.invalidateQueries({ queryKey: ["delivery-quote"] });
      toast({ title: content.admin.website.delivery.saved, variant: "success" });
    },
  });
}
