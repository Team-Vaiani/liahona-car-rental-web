/**
 * Shared constants. Ids only; the words people read for each id live in /src/content.
 * Keeping ids here means filters, badges, forms and reports can never drift apart.
 */

export const BUSINESS_TIME_ZONE = "Asia/Manila";
/** Manila is UTC+8 all year (no daylight saving). */
export const BUSINESS_UTC_OFFSET = "+08:00";

export const VEHICLE_CATEGORIES = ["suv", "mpv", "sedan", "hatchback", "van", "pickup", "125cc", "150cc"] as const;
export type VehicleCategory = (typeof VEHICLE_CATEGORIES)[number];

export const VEHICLE_STATUSES = ["available", "maintenance", "inactive"] as const;
export type VehicleStatus = (typeof VEHICLE_STATUSES)[number];

export const VEHICLE_SORTS = ["price-asc", "price-desc", "name-asc", "seats-desc"] as const;
export type VehicleSort = (typeof VEHICLE_SORTS)[number];

/** Catalog filter choices. */
export const PRICE_FILTER_STEPS = [1000, 2000, 3000, 4000, 5000] as const;
export const SEAT_FILTER_OPTIONS = [4, 5, 7, 10] as const;
export const CATALOG_PAGE_SIZE = 12;

/** The lead pipeline. THE single source for stages: pipeline, filters, badges and reports all use this. */
export const LEAD_STAGES = ["new", "contacted", "qualified", "won", "lost"] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

export const LEAD_SOURCES = ["website", "phone", "walk_in", "facebook", "referral"] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

export const ACTIVITY_TYPES = ["note", "call", "status_change"] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

/**
 * pending = documents waiting for staff to check; approved = documents verified, waiting for the
 * customer to pay; confirmed = paid.
 */
export const BOOKING_STATUSES = ["pending", "approved", "confirmed", "active", "completed", "cancelled"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const PAYMENT_METHODS = ["card", "gcash", "maya", "qrph", "paypal", "wise", "other", "pay_at_pickup"] as const;
/**
 * The ways money is paid. "Pay at pick-up" uses one of these for its down payment. "other" is a QR code the company
 * added itself (Payment Options): the payment keeps its name (paymentMethodName in ./payment-options.ts).
 */
export const ONLINE_PAYMENT_METHODS = ["card", "gcash", "maya", "qrph", "paypal", "wise", "other"] as const;
export type OnlinePaymentMethod = (typeof ONLINE_PAYMENT_METHODS)[number];
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
/**
 * The methods paid on the payment gateway's own checkout page (PayMongo, src/api/payments.ts). The
 * others (PayPal, Wise) can only be paid by the company's own QR code, set on the Payment options page.
 */
export const GATEWAY_METHODS = ["card", "gcash", "maya", "qrph"] as const satisfies readonly OnlinePaymentMethod[];
export type GatewayMethod = (typeof GATEWAY_METHODS)[number];
export function isGatewayMethod(method: string): method is GatewayMethod {
  return (GATEWAY_METHODS as readonly string[]).includes(method);
}

/**
 * The two ways a customer pays for a booking: a down payment now (DOWN_PAYMENT_RATE in
 * src/lib/pricing.ts) and the rest later, or the full total. A down payment is saved with the method
 * "pay_at_pickup" and the way it was paid in `down_payment_method`; a full payment with the way it was
 * paid as its method.
 */
export const PAYMENT_PLANS = ["down_payment", "full"] as const;
export type PaymentPlan = (typeof PAYMENT_PLANS)[number];

/** The ways to pay on PayMongo's checkout page: the customer picks one there, not on this website. */
export const CHECKOUT_METHODS = ["card", "gcash", "maya"] as const satisfies readonly GatewayMethod[];
export type CheckoutMethod = (typeof CHECKOUT_METHODS)[number];

/**
 * The methods staff can upload the company's own QR code for (admin Payment Options). When PayMongo's
 * page cannot be used, the customer pays by scanning one of these and staff check the payment by hand.
 */
export const QR_METHODS = ["gcash", "maya", "paypal", "wise"] as const satisfies readonly OnlinePaymentMethod[];

/** The photos a customer sends with a booking, checked by staff before it is confirmed. */
export const DOCUMENT_KINDS = ["validId", "proofOfBilling", "driversLicense"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
/**
 * Whether a booking asks for the photos: only a self-drive car booking does. A booking with a driver, and
 * every Tours & Transfers booking (our driver drives), needs none (…_documents_self_drive_only.sql).
 */
export const needsDocuments = (booking: { trip: unknown; withDriver: boolean }): boolean =>
  !booking.trip && !booking.withDriver;
/** The photos a booking asks for: all three for a self-drive car, none otherwise. */
export const documentKindsFor = (booking: { trip: unknown; withDriver: boolean }): readonly DocumentKind[] =>
  needsDocuments(booking) ? DOCUMENT_KINDS : [];

export const DOCUMENT_STATUSES = ["pending", "verified", "rejected"] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export const PAYMENT_STATUSES = ["pending", "processing", "paid", "failed", "refunded"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/**
 * Why a booking with a payment is cancelled, which decides what goes back to the customer under the Rental
 * Terms: the customer cancels (4.1, 4.2), the company does (4.5), a no-show (4.3), or the balance was not paid
 * before release (3.1 B d). The database works out the amount (booking_refund_quote).
 */
export const CANCELLATION_KINDS = ["customer", "company", "no_show", "balance_unpaid"] as const;
export type CancellationKind = (typeof CANCELLATION_KINDS)[number];

export const CONTACT_TYPES = ["phone", "email"] as const;
export type ContactType = (typeof CONTACT_TYPES)[number];

export const TASK_STATUSES = ["open", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/**
 * What a staff role can be allowed to do, Discord-style: one permission per action, grouped by the admin
 * page it belongs to. "administrator" gives every permission, including the Users page. Same ids, in the
 * same order, as staff_permission_nodes() in the database (…_granular_permissions.sql).
 */
export const STAFF_PERMISSIONS = [
  "administrator",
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
  "view_bookings",
  "review_bookings",
  "manage_bookings",
  "delete_bookings",
  "view_reports",
  "view_reviews",
  "add_reviews",
  "manage_reviews",
  "view_emails",
  "manage_payment_options",
  "edit_website_pages",
  "manage_renter_photos",
  "manage_vehicles",
  "manage_featured_vehicles",
  "manage_trips",
  "manage_delivery_fees",
  "manage_permissions",
  "manage_users",
  "add_users",
  "remove_users",
] as const;
export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];

/** The permissions, grouped by admin page, as the role editor lists them. */
export const PERMISSION_GROUPS = [
  { id: "general", permissions: ["administrator"] },
  { id: "customers", permissions: ["view_customers", "add_customers", "delete_customers"] },
  { id: "leads", permissions: ["view_leads", "add_leads", "delete_leads"] },
  { id: "pipeline", permissions: ["view_pipeline"] },
  { id: "tasks", permissions: ["view_tasks", "add_tasks", "delete_tasks"] },
  { id: "sales", permissions: ["view_bookings", "review_bookings", "manage_bookings", "delete_bookings"] },
  { id: "reports", permissions: ["view_reports"] },
  { id: "reviews", permissions: ["view_reviews", "add_reviews", "manage_reviews"] },
  { id: "emails", permissions: ["view_emails"] },
  {
    id: "website",
    permissions: [
      "edit_website_pages",
      "manage_renter_photos",
      "manage_vehicles",
      "manage_featured_vehicles",
      "manage_trips",
      "manage_delivery_fees",
    ],
  },
  { id: "paymentOptions", permissions: ["manage_payment_options"] },
  { id: "users", permissions: ["manage_permissions", "manage_users", "add_users", "remove_users"] },
] as const satisfies readonly { id: string; permissions: readonly StaffPermission[] }[];

/**
 * Permissions that only make sense with another one: ticking "Delete customers" also ticks "See
 * customers", and unticking "See customers" unticks the ones that need it. The role editor applies these;
 * the database checks each action on its own.
 */
export const PERMISSION_NEEDS: Partial<Record<StaffPermission, readonly StaffPermission[]>> = {
  add_customers: ["view_customers"],
  delete_customers: ["view_customers"],
  add_leads: ["view_leads"],
  delete_leads: ["view_leads"],
  add_tasks: ["view_tasks"],
  delete_tasks: ["view_tasks"],
  review_bookings: ["view_bookings"],
  manage_bookings: ["review_bookings", "view_bookings"],
  delete_bookings: ["review_bookings", "view_bookings"],
  add_reviews: ["view_reviews"],
  manage_reviews: ["view_reviews"],
};

/** Powerful permissions the role editor warns about. */
export const DANGEROUS_PERMISSIONS: readonly StaffPermission[] = [
  "administrator",
  "manage_payment_options",
  "manage_permissions",
  "manage_users",
  "add_users",
  "remove_users",
];

/** The permissions the website knows, from a role's list in the database (in the website's order). */
export function knownPermissions(values: readonly string[] | null | undefined): StaffPermission[] {
  return STAFF_PERMISSIONS.filter((permission) => (values ?? []).includes(permission));
}

/**
 * The "Continue with…" buttons on the customer login page. Add "google" or "apple" only once that provider is on in
 * Supabase (Authentication → Sign In / Providers): until then its button opens an error page.
 */
export const LOGIN_PROVIDERS: readonly ("google" | "apple")[] = [];
