"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/api/client";
import { deleteVehicle, listAdminVehicles, reorderVehicles, saveVehicle, setFeaturedVehicles } from "@/api/vehicle-editor";
import { useToast } from "@/components/ui";
import { content } from "@/content";
import { deleteVehicleTag, listVehicleTags, reorderVehicleTags, saveVehicleTag } from "@/api/vehicle-tags";
import { adminVehicleKeys, vehicleTagKeys } from "@/features/shared/query-keys";
import { vehicleKeys } from "@/features/vehicles/hooks/use-vehicles";
import type { VehicleTagInput } from "@/lib/vehicle-tags";
import type { VehicleInput } from "@/lib/vehicles";

const t = content.admin.website.vehicles;

/** Every vehicle type, inactive ones too, for the Website editor. */
export function useAdminVehicles() {
  return useQuery({ queryKey: adminVehicleKeys.all, queryFn: listAdminVehicles });
}

/** Saving, reordering and deleting vehicle types. Each refreshes the list and the website's data. */
export function useVehicleMutations() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: adminVehicleKeys.all });
    queryClient.invalidateQueries({ queryKey: vehicleKeys.all });
  };
  const onSuccess = (title: string) => () => {
    refresh();
    toast({ title, variant: "success" });
  };
  const onError = (error: Error) => {
    refresh();
    const code = error instanceof ApiError ? error.code : null;
    toast({
      title:
        code === "forbidden"
          ? content.admin.website.forbidden
          : code === "duplicate_slug"
            ? t.form.slugTaken
            : code === "in_use"
              ? t.inUse
              : content.admin.common.saveError,
      variant: "danger",
    });
  };

  return {
    save: useMutation({
      mutationFn: ({ id, input, before }: { id: string | null; input: VehicleInput; before: VehicleInput | null }) =>
        saveVehicle(id, input, before),
      onSuccess: (_, { id }) => onSuccess(id ? t.form.saved : t.form.added)(),
      onError,
    }),
    reorder: useMutation({ mutationFn: (ids: string[]) => reorderVehicles(ids), onSuccess: onSuccess(t.moved), onError }),
    remove: useMutation({ mutationFn: (id: string) => deleteVehicle(id), onSuccess: onSuccess(t.deleted), onError }),
    /** Website editor → Featured Vehicles: the home page's picks, in order. */
    feature: useMutation({
      mutationFn: (ids: string[]) => setFeaturedVehicles(ids),
      onSuccess: onSuccess(content.admin.website.featured.saved),
      onError,
    }),
  };
}

/** Every vehicle tag, in the order cars show them. */
export function useVehicleTags() {
  return useQuery({ queryKey: vehicleTagKeys.all, queryFn: listVehicleTags });
}

/** Adding, changing, reordering and deleting tags. Each refreshes the tags, the cars and the website's data. */
export function useVehicleTagMutations() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const tags = t.tags;

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: vehicleTagKeys.all });
    queryClient.invalidateQueries({ queryKey: adminVehicleKeys.all });
    queryClient.invalidateQueries({ queryKey: vehicleKeys.all });
  };
  const onSuccess = (title: string) => () => {
    refresh();
    toast({ title, variant: "success" });
  };
  const onError = (error: Error) => {
    refresh();
    const code = error instanceof ApiError ? error.code : null;
    toast({
      title:
        code === "forbidden"
          ? content.admin.website.forbidden
          : code === "duplicate_tag"
            ? tags.duplicate
            : content.admin.common.saveError,
      variant: "danger",
    });
  };

  return {
    save: useMutation({
      mutationFn: ({ id, input }: { id: string | null; input: VehicleTagInput }) => saveVehicleTag(id, input),
      onSuccess: (_, { id }) => onSuccess(id ? tags.saved : tags.added)(),
      onError,
    }),
    reorder: useMutation({ mutationFn: (ids: string[]) => reorderVehicleTags(ids), onSuccess: onSuccess(tags.moved), onError }),
    remove: useMutation({ mutationFn: (id: string) => deleteVehicleTag(id), onSuccess: onSuccess(tags.deleted), onError }),
  };
}
