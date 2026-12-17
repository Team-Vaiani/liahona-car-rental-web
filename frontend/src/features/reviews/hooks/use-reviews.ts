"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/api/client";
import { addReview, deleteReview, listPublishedReviews, listReviews, setReviewPublished, type StaffReviewInput } from "@/api/reviews";
import { useToast } from "@/components/ui";
import { content } from "@/content";
import { reviewKeys } from "@/features/shared/query-keys";

/** The reviews staff chose to show, for the public website. */
export function usePublishedReviews() {
  return useQuery({ queryKey: reviewKeys.public(), queryFn: listPublishedReviews });
}

/** Every review, for the admin list. */
export function useAdminReviews() {
  return useQuery({ queryKey: reviewKeys.admin(), queryFn: listReviews });
}

/** The show / hide switch. Refreshes both lists so the website matches straight away. */
export function useSetReviewPublished() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const t = content.admin.reviews;

  return useMutation({
    mutationFn: ({ id, published }: { id: string; published: boolean }) => setReviewPublished(id, published),
    onSuccess: (review) => {
      queryClient.invalidateQueries({ queryKey: reviewKeys.all });
      toast({ title: review.published ? t.shownToast : t.hiddenToast, variant: "success" });
    },
    onError: () =>
      toast({ title: content.states.errorTitle, description: content.states.errorDescription, variant: "danger" }),
  });
}

/** Adding a review (with its photo) and deleting one, on the admin Reviews page. Both refresh both lists. */
export function useReviewMutations() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const t = content.admin.reviews;

  const onSuccess = (title: string) => () => {
    queryClient.invalidateQueries({ queryKey: reviewKeys.all });
    toast({ title, variant: "success" });
  };
  const onError = (error: Error) =>
    toast({
      title: error instanceof ApiError && error.code === "forbidden" ? t.errors.forbidden : content.admin.common.saveError,
      variant: "danger",
    });

  return {
    add: useMutation({ mutationFn: (input: StaffReviewInput) => addReview(input), onSuccess: onSuccess(t.add.added), onError }),
    remove: useMutation({ mutationFn: (id: string) => deleteReview(id), onSuccess: onSuccess(t.deleted), onError }),
  };
}
