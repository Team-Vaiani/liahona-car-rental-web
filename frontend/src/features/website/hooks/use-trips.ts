"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/api/client";
import { deleteTrip, listTrips, reorderTrips, saveTrip, setTripPublished } from "@/api/trips";
import { useToast } from "@/components/ui";
import { content } from "@/content";
import { tripKeys } from "@/features/shared/query-keys";
import type { TripInput } from "@/lib/trips";

const t = content.admin.website.trips;

/** Every trip, shown or not, for the Website editor. */
export function useAdminTrips() {
  return useQuery({ queryKey: tripKeys.all, queryFn: listTrips });
}

/** Saving, showing or hiding, reordering and deleting trips. Each refreshes the list (and the website). */
export function useTripMutations() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const onSuccess = (title: string) => () => {
    queryClient.invalidateQueries({ queryKey: tripKeys.all });
    toast({ title, variant: "success" });
  };
  const onError = (error: Error) => {
    queryClient.invalidateQueries({ queryKey: tripKeys.all });
    toast({
      title:
        error instanceof ApiError && error.code === "forbidden"
          ? content.admin.website.forbidden
          : error instanceof ApiError && error.code === "duplicate_slug"
            ? t.form.slugTaken
            : content.admin.common.saveError,
      variant: "danger",
    });
  };

  return {
    save: useMutation({
      mutationFn: ({ id, input, before }: { id: string | null; input: TripInput; before: TripInput | null }) => saveTrip(id, input, before),
      onSuccess: (_, { id }) => onSuccess(id ? t.form.saved : t.form.added)(),
      onError,
    }),
    setPublished: useMutation({
      mutationFn: ({ id, published }: { id: string; published: boolean }) => setTripPublished(id, published),
      onSuccess: (trip) => onSuccess(trip.published ? t.shownToast : t.hiddenToast)(),
      onError,
    }),
    reorder: useMutation({ mutationFn: (ids: string[]) => reorderTrips(ids), onSuccess: onSuccess(t.moved), onError }),
    remove: useMutation({ mutationFn: (id: string) => deleteTrip(id), onSuccess: onSuccess(t.deleted), onError }),
  };
}
