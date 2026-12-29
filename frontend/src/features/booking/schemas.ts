import { z } from "zod";
import { content } from "@/content";
import { checkRentalLimits, pointField, rentalFields, returnAfterPickup } from "@/lib/rental";
import { isPhMobile } from "@/lib/validation";

/** Step 1. `sameReturn` = "return to the pick-up location". */
export const datesFormSchema = rentalFields
  .extend({ sameReturn: z.boolean(), returnLocation: z.string(), returnPoint: pointField })
  .refine(returnAfterPickup.check, returnAfterPickup.error)
  .superRefine(checkRentalLimits)
  .refine((v) => v.sameReturn || v.returnLocation !== "", {
    path: ["returnLocation"],
    message: content.validation.required,
  });

export type DatesFormValues = z.infer<typeof datesFormSchema>;

/** Step 3. */
export const detailsFormSchema = z.object({
  name: z.string().trim().min(2, content.validation.required),
  email: z.string().trim().pipe(z.email(content.validation.email)),
  phone: z.string().trim().refine(isPhMobile, content.validation.phone),
  notes: z.string().trim(),
});

export type DetailsFormValues = z.infer<typeof detailsFormSchema>;

const uploadedDocument = z
  .object({ fileName: z.string(), dataUrl: z.string() })
  .nullable()
  .refine((value) => value !== null, content.booking.documents.required);

const documentsFields = {
  documents: z.object({
    validId: uploadedDocument,
    proofOfBilling: uploadedDocument,
    driversLicense: uploadedDocument,
  }),
};

/** Step 3 as a whole for a self-drive booking: the details above plus the three document photos. */
export const detailsStepSchema = detailsFormSchema.extend(documentsFields);

/** Step 3 for a booking with a driver: no photos are asked for. */
export const detailsWithDriverStepSchema = detailsFormSchema.extend({ documents: z.any() });

export type DetailsStepValues = z.input<typeof detailsStepSchema>;

/** Sending new photos after staff rejected the first ones. */
export const documentsFormSchema = z.object(documentsFields);

export type DocumentsFormValues = z.input<typeof documentsFormSchema>;
