"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/api/client";
import { deleteTour, listAdminTours, reorderTours, saveTour } from "@/api/tours";
import { useToast } from "@/components/ui";
import { content } from "@/content";
import { adminTourKeys } from "@/features/shared/query-keys";
import type { TourInput } from "@/lib/tours";

const t = content.admin.website.tours;

/** Every tour, hidden ones too, for the Website editor. */
export function useAdminTours() {
  return useQuery({ queryKey: adminTourKeys.all, queryFn: listAdminTours });
}

/** Saving, reordering and deleting tours. Each refreshes the list. */
export function useTourMutations() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const refresh = () => queryClient.invalidateQueries({ queryKey: adminTourKeys.all });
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
            ? t.form.nameTaken
            : content.admin.common.saveError,
      variant: "danger",
    });
  };

  return {
    save: useMutation({
      mutationFn: ({ id, input, before }: { id: string | null; input: TourInput; before: TourInput | null }) => saveTour(id, input, before),
      onSuccess: (_, { id }) => onSuccess(id ? t.form.saved : t.form.added)(),
      onError,
    }),
    reorder: useMutation({ mutationFn: reorderTours, onSuccess: onSuccess(t.moved), onError }),
    remove: useMutation({ mutationFn: deleteTour, onSuccess: onSuccess(t.deleted), onError }),
  };
}
