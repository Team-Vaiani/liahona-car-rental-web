import type { Role } from "@/types";

/**
 * Demo roles, on top of the two every database starts with (Owner and Co-Owner, made by the
 * …_staff_roles.sql migration and ranked 0 and 1 by …_granular_permissions.sql). OWNER_ROLE and
 * CO_OWNER_ROLE stand for those two in the fixtures.
 */
export const OWNER_ROLE = "owner";
export const CO_OWNER_ROLE = "co-owner";

export const seedRoles: Role[] = [
  {
    id: "rol-sales",
    name: "Sales",
    description: "Leads, the pipeline, customers and follow-ups.",
    isOwner: false,
    position: 2,
    permissions: [
      "view_customers",
      "add_customers",
      "delete_customers",
      "view_leads",
      "add_leads",
      "delete_leads",
      "view_pipeline",
      "view_tasks",
      "add_tasks",
      "delete_tasks",
    ],
  },
  {
    id: "rol-accounting",
    name: "Accounting",
    description: "Bookings, payments, payment options and reports.",
    isOwner: false,
    position: 3,
    permissions: [
      "view_bookings",
      "review_bookings",
      "manage_bookings",
      "delete_bookings",
      "view_reports",
      "manage_payment_options",
    ],
  },
  {
    id: "rol-operations",
    name: "Operations",
    description: "Bookings, tasks, reviews and emails.",
    isOwner: false,
    position: 4,
    permissions: [
      "view_bookings",
      "review_bookings",
      "manage_bookings",
      "delete_bookings",
      "view_tasks",
      "add_tasks",
      "delete_tasks",
      "view_reviews",
      "add_reviews",
      "manage_reviews",
      "view_emails",
    ],
  },
];
