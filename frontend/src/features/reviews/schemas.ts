import { z } from "zod";
import { MAX_REVIEW_COMMENT_LENGTH, MAX_REVIEW_NAME_LENGTH } from "@/api/reviews";
import { content } from "@/content";

export const reviewFormSchema = z.object({
  name: z.string().trim().min(2, content.validation.required),
  /** 0 until the customer picks a star. */
  rating: z.number().int().min(1, content.validation.rating).max(5, content.validation.rating),
  comment: z.string().trim().min(10, content.validation.messageTooShort),
  /** Optional: anyone can leave a review. When given, it must belong to a real booking. */
  bookingReference: z.string().trim(),
});

export type ReviewFormValues = z.infer<typeof reviewFormSchema>;

/** A review staff add on the admin Reviews page: no booking reference; the photo is kept outside the form. */
export const staffReviewSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, content.validation.required)
    .max(MAX_REVIEW_NAME_LENGTH, content.validation.tooLong(MAX_REVIEW_NAME_LENGTH)),
  /** 0 until staff pick a star. */
  rating: z.number().int().min(1, content.validation.rating).max(5, content.validation.rating),
  comment: z
    .string()
    .trim()
    .min(1, content.validation.required)
    .max(MAX_REVIEW_COMMENT_LENGTH, content.validation.tooLong(MAX_REVIEW_COMMENT_LENGTH)),
  published: z.boolean(),
});

export type StaffReviewValues = z.infer<typeof staffReviewSchema>;
