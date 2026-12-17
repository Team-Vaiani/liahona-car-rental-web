"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/api/client";
import {
  addRentalPhoto,
  deleteRentalPhoto,
  listPublishedRentalPhotos,
  listRentalPhotos,
  setRentalPhotoCaption,
  setRentalPhotoPublished,
  setRentalPhotoSection,
  type RentalPhotoInput,
} from "@/api/rental-photos";
import { useToast } from "@/components/ui";
import { content } from "@/content";
import { rentalPhotoKeys } from "@/features/shared/query-keys";
import type { RentalPhotoSection } from "@/types";

const t = content.admin.website.rentals;

/** The renter photos staff switched on, for the home page carousel. */
export function usePublishedRentalPhotos() {
  return useQuery({ queryKey: rentalPhotoKeys.public(), queryFn: listPublishedRentalPhotos });
}

/** Every renter photo, for the Website editor. */
export function useAdminRentalPhotos() {
  return useQuery({ queryKey: rentalPhotoKeys.admin(), queryFn: listRentalPhotos });
}

/** Adding, describing, moving between sections, showing or hiding and deleting renter photos. Each refreshes both lists so the website matches straight away. */
export function useRentalPhotoMutations() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const onSuccess = (title: string) => () => {
    queryClient.invalidateQueries({ queryKey: rentalPhotoKeys.all });
    toast({ title, variant: "success" });
  };
  const onError = (error: Error) =>
    toast({
      title: error instanceof ApiError && error.code === "forbidden" ? content.admin.website.forbidden : content.admin.common.saveError,
      variant: "danger",
    });

  return {
    add: useMutation({ mutationFn: (input: RentalPhotoInput) => addRentalPhoto(input), onSuccess: onSuccess(t.add.added), onError }),
    setPublished: useMutation({
      mutationFn: ({ id, published }: { id: string; published: boolean }) => setRentalPhotoPublished(id, published),
      onSuccess: (photo) => onSuccess(photo.published ? t.shownToast : t.hiddenToast)(),
      onError,
    }),
    setSection: useMutation({
      mutationFn: ({ id, section }: { id: string; section: RentalPhotoSection }) => setRentalPhotoSection(id, section),
      onSuccess: (photo) => onSuccess(t.movedToast(photo.section))(),
      onError,
    }),
    setCaption: useMutation({
      mutationFn: ({ id, caption }: { id: string; caption: string }) => setRentalPhotoCaption(id, caption),
      onSuccess: onSuccess(t.edit.saved),
      onError,
    }),
    remove: useMutation({ mutationFn: (id: string) => deleteRentalPhoto(id), onSuccess: onSuccess(t.deleted), onError }),
  };
}
