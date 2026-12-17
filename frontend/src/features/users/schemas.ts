import { z } from "zod";
import { content } from "@/content";
import { STAFF_PERMISSIONS } from "@/lib/constants";

export const userFormSchema = z.object({
  name: z.string().trim().min(2, content.validation.required),
  email: z.string().trim().pipe(z.email(content.validation.email)),
  /** A role id, or "" for no role. */
  roleId: z.string(),
  active: z.boolean(),
});

export type UserFormValues = z.infer<typeof userFormSchema>;

export const roleFormSchema = z.object({
  name: z.string().trim().min(2, content.validation.required).max(60),
  description: z.string().trim().max(200),
  permissions: z.array(z.enum(STAFF_PERMISSIONS)),
});

export type RoleFormValues = z.infer<typeof roleFormSchema>;
