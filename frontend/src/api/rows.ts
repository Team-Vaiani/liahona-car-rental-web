import type { ImageAsset } from "@/assets/config";
import type {
  ActivityType,
  BookingStatus,
  ContactType,
  DocumentStatus,
  LeadSource,
  LeadStage,
  OnlinePaymentMethod,
  PaymentMethod,
  PaymentStatus,
  TaskStatus,
  VehicleCategory,
  VehicleStatus,
} from "@/lib/constants";
import { knownPermissions } from "@/lib/constants";
import type { Activity, Booking, ContactDetail, Customer, Lead, Payment, RentalPhoto, Review, Role, Task, TourKind, User, Vehicle, VehicleTag } from "@/types";
import type { GeoPoint } from "@/lib/delivery";
import { isTagColor } from "@/lib/vehicle-tags";
import { TOUR_KINDS, tripInputSchema, type Trip, type TripInput } from "@/lib/trips";

/**
 * Database rows (snake_case, as in backend/supabase/migrations) and their conversion into the types the
 * screens use (src/types). Only /src/api uses this file.
 */

export interface VehicleRow {
  id: string;
  slug: string;
  name: string;
  category: VehicleCategory;
  examples: string;
  seats: number | null;
  price_per_day: number;
  status: VehicleStatus;
  featured: boolean;
  /** Added by …_featured_vehicles.sql; missing until that migration is applied. */
  featured_position?: number | null;
  images: ImageAsset[];
  sort_order: number;
  /** Added by …_vehicles_in_website_editor.sql; missing until that migration is applied. */
  description?: string | null;
  details?: { label: string; value: string }[] | null;
  /** Added by …_vehicle_tags.sql; missing until that migration is applied. */
  tag_ids?: string[] | null;
}

export const toVehicle = (row: VehicleRow): Vehicle => ({
  id: row.id,
  slug: row.slug,
  name: row.name,
  category: row.category,
  examples: row.examples,
  ...(row.seats !== null && { seats: row.seats }),
  pricePerDay: row.price_per_day,
  status: row.status,
  featured: row.featured,
  featuredPosition: row.featured_position ?? 0,
  images: row.images,
  description: row.description ?? "",
  details: Array.isArray(row.details) ? row.details : [],
  tagIds: Array.isArray(row.tag_ids) ? row.tag_ids : [],
  // Filled in by withTags (./vehicle-tags.ts) where the screen shows them.
  tags: [],
});

export interface VehicleTagRow {
  id: string;
  label: string;
  symbol: string;
  color: string;
  sort_order: number;
}

export const toVehicleTag = (row: VehicleTagRow): VehicleTag => ({
  id: row.id,
  label: row.label,
  symbol: row.symbol ?? "",
  color: isTagColor(row.color) ? row.color : "gray",
});

export interface ContactDetailRow {
  id: string;
  type: ContactType;
  value: string;
  label: string;
  created_at: string;
}

const toContactDetails = (rows: ContactDetailRow[] | null | undefined): ContactDetail[] =>
  [...(rows ?? [])]
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map(({ id, type, value, label }) => ({ id, type, value, label }));

export interface CustomerRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  license_number: string | null;
  notes: string;
  created_at: string;
  contact_details?: ContactDetailRow[];
}

export const toCustomer = (row: CustomerRow): Customer => ({
  id: row.id,
  name: row.name,
  email: row.email,
  phone: row.phone,
  licenseNumber: row.license_number,
  notes: row.notes,
  additionalContacts: toContactDetails(row.contact_details),
  createdAt: row.created_at,
});

export interface LeadRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  source: LeadSource;
  stage: LeadStage;
  vehicle_interest: string | null;
  message: string;
  assignee_id: string | null;
  customer_id: string | null;
  created_at: string;
  updated_at: string;
  contact_details?: ContactDetailRow[];
}

export const toLead = (row: LeadRow): Lead => ({
  id: row.id,
  name: row.name,
  email: row.email,
  phone: row.phone,
  source: row.source,
  stage: row.stage,
  vehicleInterest: row.vehicle_interest,
  message: row.message,
  additionalContacts: toContactDetails(row.contact_details),
  assigneeId: row.assignee_id,
  customerId: row.customer_id,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export interface ActivityRow {
  id: string;
  type: ActivityType;
  body: string;
  customer_id: string | null;
  lead_id: string | null;
  author_id: string | null;
  created_at: string;
}

export const toActivity = (row: ActivityRow): Activity => ({
  id: row.id,
  type: row.type,
  body: row.body,
  entityType: row.lead_id ? "lead" : "customer",
  entityId: (row.lead_id ?? row.customer_id)!,
  authorId: row.author_id,
  createdAt: row.created_at,
});

/** Where an activity goes: exactly one of the two columns is set. */
export const activitySubject = (entityType: Activity["entityType"], entityId: string) =>
  entityType === "lead" ? { lead_id: entityId, customer_id: null } : { customer_id: entityId, lead_id: null };

export interface PaymentRow {
  id: string;
  booking_id: string;
  method: PaymentMethod;
  amount: number;
  status: PaymentStatus;
  provider_ref: string | null;
  down_payment_method: OnlinePaymentMethod | null;
  down_payment_amount: number | null;
  gateway?: "paymongo" | "mock" | null;
  refunded_amount?: number | null;
  refund_ref?: string | null;
  refunded_at?: string | null;
  created_at: string;
}

export const toPayment = (row: PaymentRow): Payment => ({
  id: row.id,
  bookingId: row.booking_id,
  method: row.method,
  amount: row.amount,
  status: row.status,
  providerRef: row.provider_ref,
  downPayment:
    row.down_payment_method && row.down_payment_amount !== null
      ? { method: row.down_payment_method, amount: row.down_payment_amount }
      : null,
  gateway: row.gateway ?? null,
  refund:
    row.refunded_amount != null && row.refunded_at
      ? { amount: row.refunded_amount, ref: row.refund_ref ?? null, at: row.refunded_at }
      : null,
  createdAt: row.created_at,
});

/** A one-to-one embed comes back as an object, but older PostgREST versions return a one-item array. */
export const one = <T>(value: T | T[] | null | undefined): T | null =>
  Array.isArray(value) ? (value[0] ?? null) : (value ?? null);

export interface BookingRow {
  id: string;
  reference: string;
  customer_id: string;
  vehicle_id: string | null;
  /** Added by …_trip_bookings.sql (null for car bookings, missing until that migration is applied). */
  trip_id?: string | null;
  trip_name?: string | null;
  trip_kind?: TourKind | null;
  passengers?: number | null;
  pickup_location: string;
  return_location: string;
  pickup_date: string;
  pickup_time: string;
  return_date: string | null;
  return_time: string | null;
  days: number;
  daily_rate: number;
  vehicle_total: number;
  with_driver: boolean;
  driver_rate: number;
  driver_total: number;
  pickup_area: string | null;
  return_area: string | null;
  delivery_fee: number;
  collection_fee: number;
  pickup_lat: number | null;
  pickup_lng: number | null;
  return_lat: number | null;
  return_lng: number | null;
  total: number;
  status: BookingStatus;
  documents_status: DocumentStatus | null;
  rejection_reason: string | null;
  approved_at: string | null;
  cancelled_by: string | null;
  cancellation_reason: string | null;
  cancelled_at: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

/** A pin saved as two columns (null when the place was typed without one). */
const pin = (lat: number | null | undefined, lng: number | null | undefined): GeoPoint | null =>
  lat == null || lng == null ? null : { lat, lng };

/** "10:00:00" -> "10:00" (the screens use HH:mm). */
const hhmm = (time: string) => time.slice(0, 5);

/**
 * paymentId comes from the booking's payment (a separate table). Document photos are added by the
 * functions that may show them (staff only), so they are left out here.
 */
export const toBooking = (row: BookingRow, paymentId: string | null): Booking => ({
  id: row.id,
  reference: row.reference,
  customerId: row.customer_id,
  vehicleId: row.vehicle_id,
  trip: row.trip_name ? { id: row.trip_id ?? null, name: row.trip_name, kind: row.trip_kind ?? "tours" } : null,
  passengers: row.passengers ?? null,
  pickupLocation: row.pickup_location,
  returnLocation: row.return_location,
  pickupDate: row.pickup_date,
  pickupTime: hhmm(row.pickup_time),
  returnDate: row.return_date,
  returnTime: row.return_time ? hhmm(row.return_time) : null,
  days: row.days,
  dailyRate: row.daily_rate,
  vehicleTotal: row.vehicle_total,
  withDriver: row.with_driver,
  driverRate: row.driver_rate,
  driverTotal: row.driver_total,
  pickupArea: row.pickup_area ?? null,
  returnArea: row.return_area ?? null,
  deliveryFee: row.delivery_fee ?? 0,
  collectionFee: row.collection_fee ?? 0,
  pickupPoint: pin(row.pickup_lat, row.pickup_lng),
  returnPoint: pin(row.return_lat, row.return_lng),
  total: row.total,
  status: row.status,
  documents: null,
  documentsStatus: row.documents_status,
  rejectionReason: row.rejection_reason,
  approvedAt: row.approved_at,
  cancellation:
    row.cancelled_by === "customer" && row.cancelled_at
      ? { by: "customer", reason: row.cancellation_reason ?? "", at: row.cancelled_at }
      : null,
  paymentId,
  notes: row.notes,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export interface TaskRow {
  id: string;
  title: string;
  notes: string;
  due_date: string;
  assignee_id: string | null;
  status: TaskStatus;
  lead_id: string | null;
  customer_id: string | null;
  created_at: string;
  completed_at: string | null;
}

export const toTask = (row: TaskRow): Task => ({
  id: row.id,
  title: row.title,
  notes: row.notes,
  dueDate: row.due_date,
  assigneeId: row.assignee_id,
  status: row.status,
  linkedType: row.lead_id ? "lead" : row.customer_id ? "customer" : null,
  linkedId: row.lead_id ?? row.customer_id,
  createdAt: row.created_at,
  completedAt: row.completed_at,
});

export interface StaffRow {
  id: string;
  name: string;
  email: string;
  active: boolean;
  role_id: string | null;
  created_at: string;
}

export const toUser = (row: StaffRow): User => ({
  id: row.id,
  name: row.name,
  email: row.email,
  active: row.active,
  roleId: row.role_id,
  createdAt: row.created_at,
});

export interface StaffRoleRow {
  id: string;
  name: string;
  description: string;
  is_owner: boolean;
  position: number;
  permissions: string[];
  created_at: string;
}

export const toRole = (row: StaffRoleRow): Role => ({
  id: row.id,
  name: row.name,
  description: row.description,
  isOwner: row.is_owner,
  position: row.position,
  permissions: knownPermissions(row.permissions),
});

export interface ReviewRow {
  id: string;
  name: string;
  rating: number;
  comment: string;
  booking_reference: string | null;
  from_website: boolean;
  photo_path: string | null;
  published: boolean;
  created_at: string;
}

export interface RentalPhotoRow {
  id: string;
  photo_path: string;
  caption: string;
  published: boolean;
  section: string;
  created_at: string;
}

/** `photoUrl`: the public link to row.photo_path (src/api/rental-photos.ts makes it). */
export const toRentalPhoto = (row: RentalPhotoRow, photoUrl: string): RentalPhoto => ({
  id: row.id,
  photoUrl,
  caption: row.caption,
  published: row.published,
  // Anything unexpected shows with the car renters, where every photo started.
  section: row.section === "tours" ? "tours" : "renters",
  createdAt: row.created_at,
});

export interface TripRow {
  id: string;
  slug: string;
  kind: string;
  name: string;
  price: number;
  unit: string;
  capacity: string;
  facts: unknown;
  tagline: string;
  intro: string;
  /** Added by …_vehicles_in_website_editor.sql; missing until that migration is applied. */
  description?: string | null;
  sections: unknown;
  highlights: unknown;
  itinerary: unknown;
  inclusions: unknown;
  closing: unknown;
  photos: unknown;
  map: unknown;
  published: boolean;
  sort_order: number;
}

/** The JSON parts are checked field by field: one the website cannot read shows as empty rather than breaking the page. */
export function toTrip(row: TripRow): Trip {
  const fields = tripInputSchema.shape;
  const read = <K extends Exclude<keyof TripInput, "kind">>(key: K, value: unknown): TripInput[K] => {
    const parsed = fields[key].safeParse(value);
    if (parsed.success) return parsed.data as TripInput[K];
    console.warn(`Trip "${row.slug}": could not read ${key}`, parsed.error.issues);
    return fields[key].parse(undefined) as TripInput[K];
  };
  return {
    id: row.id,
    slug: row.slug,
    kind: (TOUR_KINDS as readonly string[]).includes(row.kind) ? (row.kind as TourKind) : "tours",
    name: row.name,
    price: row.price,
    unit: row.unit,
    capacity: row.capacity,
    facts: read("facts", row.facts),
    tagline: row.tagline,
    intro: row.intro,
    description: row.description ?? "",
    sections: read("sections", row.sections),
    highlights: read("highlights", row.highlights),
    itinerary: read("itinerary", row.itinerary),
    inclusions: read("inclusions", row.inclusions),
    closing: read("closing", row.closing),
    photos: read("photos", row.photos),
    map: read("map", row.map),
    published: row.published,
    sortOrder: row.sort_order,
  };
}

/** A trip as the trips table takes it. */
export const fromTripInput = (trip: TripInput) => ({
  slug: trip.slug,
  kind: trip.kind,
  name: trip.name,
  price: trip.price,
  unit: trip.unit,
  capacity: trip.capacity,
  facts: trip.facts,
  tagline: trip.tagline,
  intro: trip.intro,
  description: trip.description,
  sections: trip.sections,
  highlights: trip.highlights,
  itinerary: trip.itinerary,
  inclusions: trip.inclusions,
  closing: trip.closing,
  photos: trip.photos,
  map: trip.map,
  published: trip.published,
});

/** `photoUrl`: the public link to row.photo_path (src/api/reviews.ts makes it). */
export const toReview = (row: ReviewRow, photoUrl: string | null): Review => ({
  id: row.id,
  name: row.name,
  rating: row.rating,
  comment: row.comment,
  bookingReference: row.booking_reference,
  fromWebsite: row.from_website,
  photoUrl,
  published: row.published,
  createdAt: row.created_at,
});
