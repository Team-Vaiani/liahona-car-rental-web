"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Alert, Button, Checkbox, FieldGroup, FormField, Input, Modal, StarRatingInput, Textarea } from "@/components/ui";
import { content } from "@/content";
import { useReviewMutations } from "../hooks/use-reviews";
import { staffReviewSchema, type StaffReviewValues } from "../schemas";
import { ReviewPhotoPicker } from "./review-photo-picker";

const t = content.admin.reviews.add;

/** The admin "Add review" dialog: a photo, the customer's name, the stars and the review. */
export function AddReviewModal({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t.title} description={t.description} size="lg">
      {/* Mounted only while the dialog is open, so it always starts empty. */}
      <AddReviewForm onClose={() => onOpenChange(false)} />
    </Modal>
  );
}

function AddReviewForm({ onClose }: { onClose: () => void }) {
  const { add } = useReviewMutations();
  const form = useForm<StaffReviewValues>({
    resolver: zodResolver(staffReviewSchema),
    defaultValues: { name: "", rating: 0, comment: "", published: true },
  });
  const { register, control, formState } = form;
  const { errors } = formState;
  const [photo, setPhoto] = useState<string | null>(null);

  const onSubmit = form.handleSubmit((values) => add.mutate({ ...values, photo }, { onSuccess: onClose }));

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {add.isError && <Alert variant="danger">{content.admin.common.saveError}</Alert>}

      <ReviewPhotoPicker text={t} photo={photo} onChange={setPhoto} />

      <FormField label={t.name} required error={errors.name?.message}>
        <Input {...register("name")} placeholder={t.namePlaceholder} autoComplete="off" />
      </FormField>

      <FieldGroup label={t.rating} required error={errors.rating?.message}>
        <Controller
          control={control}
          name="rating"
          render={({ field }) => <StarRatingInput name={field.name} value={field.value} onChange={field.onChange} />}
        />
      </FieldGroup>

      <FormField label={t.comment} required error={errors.comment?.message}>
        <Textarea {...register("comment")} rows={4} placeholder={t.commentPlaceholder} />
      </FormField>

      <Checkbox label={t.published} {...register("published")} />

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          {content.admin.common.cancel}
        </Button>
        <Button type="submit" loading={add.isPending}>
          {t.submit}
        </Button>
      </div>
    </form>
  );
}
