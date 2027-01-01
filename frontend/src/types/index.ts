import type { ImageAsset } from "@/assets/config";
import type { GeoPoint } from "@/lib/delivery";
import type { Picture } from "@/lib/site-content";
import type { TagColor } from "@/lib/vehicle-tags";
import type {
  ActivityType,
  BookingStatus,
  CancellationKind,
  ContactType,
  DocumentKind,
  DocumentStatus,
  LeadSource,
  LeadStage,
  OnlinePaymentMethod,
  PaymentMethod,
  PaymentStatus,
  StaffPermission,
  TaskStatus,
  VehicleCategory,
  VehicleStatus,
} from "@/lib/constants";

/**
 * Data models. These mirror what a real backend would return, so swapping the
 * mock layer for an API should not require changing them. Dates are ISO strings.
 * Money is in PHP.
 */

/**
 * A type of vehicle (not one particular car): what it is, an example of it, how many it seats at most,
 * and what it costs. Bookings are for a type, and staff hand over a matching vehicle.
 */
export interface Vehicle {
  id: string;
  slug: string;
  /** The car's name, e.g. "Toyota Vios". Every car in the fleet is its own entry with its own page. */
  name: string;
  category: VehicleCategory;
  /** Left over from when each entry was a type of vehicle ("Toyota Vios or similar"); no longer shown. */
  examples: string;
  /** The most people it seats. Cars and vans always have this; motorcycles don't carry a seat count. */
  seats?: number;
  /** Flat daily rate in PHP. Staff change it in Website editor → Vehicles; bookings keep the rate they were made at. */
  pricePerDay: number;
  status: VehicleStatus;
  featured: boolean;
  /** Place on the home page: 1 = the large card, then 2, 3… 0 = not featured (Website editor → Featured Vehicles). */
  featuredPosition: number;
  images: ImageAsset[];
  /** Formatted text (HTML) from Admin → Website editor → Vehicles, shown on the vehicle's page; cleaned before it is shown. */
  description?: string;
  /** Extra rows beside the seats on the vehicle's page, e.g. { label: "Transmission", value: "Automatic" }. */
  details?: { label: string; value: string }[];
  /** The ids of the car's tags, as saved (Website editor → Vehicles → the car's Tags). */
  tagIds: string[];
  /** The car's tags, in the tags' own order; empty where the screen did not load the tags (e.g. bookings). */
  tags: VehicleTag[];
}

/**
 * A tag shown on vehicle cards and pages, e.g. "⚙️ Automatic". Staff make each one once (Website editor →
 * Vehicles → Tags) and tick it on the cars that have it.
 */
export interface VehicleTag {
  id: string;
  label: string;
  /** An emoji or symbol shown before the label, or "" for none. */
  symbol: string;
  color: TagColor;
}

/** A tour's or stop's photo. `alt` empty = described by the tour's or stop's name. */
export interface TourPhoto {
  file: NonNullable<Picture>;
  alt: string;
}

/** One place a tour visits, with its own photo when there is one. */
export interface TourStop {
  name: string;
  photo: TourPhoto | null;
}

/** A tour on the Tours page (Admin → Website editor → Tours). Guests ask about it through the contact form. */
export interface Tour {
  id: string;
  slug: string;
  name: string;
  /** One line under the name, or "". */
  description: string;
  /** Whole pesos, or null when guests ask for the rate. */
  price: number | null;
  /** What the price is for, e.g. "per person", or "". */
  priceUnit: string;
  /** The card's photo. A tour with stops shows the stops' photos instead. */
  photo: TourPhoto | null;
  stops: TourStop[];
  published: boolean;
}

/** What a tour booking was for (bookings made through the old online tour booking; Liahona now takes tour requests by message). */
export type TourKind = "transfers" | "tours" | "hire";

/** An extra phone number or email for a customer or lead (the main ones are on the record itself). */
export interface ContactDetail {
  id: string;
  type: ContactType;
  value: string;
  /** e.g. "Office", "Assistant", "Personal". */
  label: string;
}

export interface Lead {
  id: string;
  name: string;
  email: string;
  phone: string;
  source: LeadSource;
  stage: LeadStage;
  /** Vehicle id the person asked about, if any. */
  vehicleInterest: string | null;
  message: string;
  additionalContacts: ContactDetail[];
  assigneeId: string | null;
  customerId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Activity {
  id: string;
  type: ActivityType;
  body: string;
  entityType: "lead" | "customer";
  entityId: string;
  /** null = created by the system (e.g. a website form). */
  authorId: string | null;
  createdAt: string;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  licenseNumber: string | null;
  notes: string;
  additionalContacts: ContactDetail[];
  createdAt: string;
}

/** A photo the customer sent (e.g. their valid ID), as a compressed JPEG data URL. */
export interface UploadedDocument {
  fileName: string;
  dataUrl: string;
}

export type BookingDocuments = Record<DocumentKind, UploadedDocument>;

/**
 * A booking keeps its own copy of the price it was made at (dailyRate, driverRate and the
 * totals). If the owner changes a vehicle's rate later, existing bookings
 * keep their original price and only new bookings use the new rate.
 */
export interface Booking {
  id: string;
  /** Customer-facing code, e.g. "RC-K7M2QA". */
  reference: string;
  customerId: string;
  /** The vehicle type of a car booking; null for a Tours & Transfers booking (see `trip`). */
  vehicleId: string | null;
  /**
   * A Tours & Transfers booking: the trip, with its name and kind as they were when it was booked. `id` is
   * null once staff delete the trip from the Website editor. Null for a car booking.
   */
  trip: { id: string | null; name: string; kind: TourKind } | null;
  /** How many people are coming on the trip (trip bookings only). */
  passengers: number | null;
  /** Wherever the visitor typed or pasted (an address, or a Google Maps link) — there is no preset list. */
  pickupLocation: string;
  /** Same idea, for the return leg. For a transfer, the drop-off place; for a tour or the van hire, the pick-up place. */
  returnLocation: string;
  pickupDate: string;
  pickupTime: string;
  /** Null for trip bookings (they have only a date and pick-up time; the van hire counts `days`). */
  returnDate: string | null;
  returnTime: string | null;
  days: number;
  dailyRate: number;
  vehicleTotal: number;
  /** "With a driver" (true) or "Vehicle only" (false). */
  withDriver: boolean;
  /** The driver's daily rate at booking time (0 for "Vehicle only"), kept like dailyRate. */
  driverRate: number;
  driverTotal: number;
  /**
   * The delivery area of the pick-up and return places ("city", "airport", "outside" = outside every
   * area), or null when the place was typed without a pin on the map. See src/lib/delivery.ts.
   */
  pickupArea: string | null;
  returnArea: string | null;
  /** Bringing the car to the pick-up place, and fetching it from the return place. Kept like dailyRate. */
  deliveryFee: number;
  collectionFee: number;
  /**
   * The exact spots the customer put the pins on (the map on the booking form), for staff to see. Null
   * for a place typed without a pin.
   */
  pickupPoint?: GeoPoint | null;
  returnPoint?: GeoPoint | null;
  /** Additional charges of approved changes and extensions, included in `total`. */
  extraCharges: number;
  total: number;
  status: BookingStatus;
  /**
   * The customer's valid ID, proof of billing and driver's license. Staff check them before
   * confirming the booking. Bookings made before documents were asked for have none.
   */
  documents?: Partial<BookingDocuments> | null;
  documentsStatus?: DocumentStatus | null;
  /** Why staff rejected the documents, shown to the customer so they can send new photos. */
  rejectionReason?: string | null;
  /** When staff approved the documents. The customer must pay within PAYMENT_DEADLINE_HOURS of this. */
  approvedAt?: string | null;
  /** Set when the customer cancelled the booking themselves (only possible before paying). */
  cancellation?: { by: "customer"; reason: string; at: string } | null;
  /** Why a booking with a payment was cancelled; null when nothing was paid. */
  cancellationKind?: CancellationKind | null;
  /** When the customer agreed to the rental terms; null for bookings made before it was kept. */
  termsAcceptedAt?: string | null;
  /** The name and phone the booking was sent with (staff pages); null = see the customer. */
  contactName?: string | null;
  contactPhone?: string | null;
  paymentId: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

/** An approved change to a booking's dates or vehicle, or an extension. Times are "yyyy-MM-ddTHH:mm". */
export interface BookingChange {
  id: string;
  vehicleChanged: boolean;
  newPickup: string;
  newReturn: string;
  oldDays: number;
  newDays: number;
  /** What the vehicle and the number of days changed in the price: negative when it got cheaper. */
  priceChange: number;
  /** Anything else staff agreed with the customer. */
  charge: number;
  note: string;
  createdAt: string;
}

/**
 * A payment record. It only ever holds a method, an amount and the payment
 * provider's reference. Card numbers are never collected or stored here.
 */
export interface Payment {
  id: string;
  bookingId: string;
  method: PaymentMethod;
  amount: number;
  status: PaymentStatus;
  /**
   * The payment gateway's id for the payment (PayMongo "pay_…", which refunds name), or the reference
   * number a customer gave for a payment by the company's QR code.
   */
  providerRef: string | null;
  /** Staff only: a short-lived link to the customer's screenshot of a payment by QR code; null without one. */
  proofUrl?: string | null;
  /** Taken online through a payment gateway ("paymongo", or "mock" for demos); null when paid by hand. */
  gateway?: "paymongo" | "mock" | null;
  /** Money sent back to the customer (status "refunded"): how much, and the gateway's refund id (null = by hand). */
  refund?: { amount: number; ref: string | null; at: string } | null;
  /**
   * "Pay at pick-up" only: the down payment charged online when booking. `amount` stays the
   * full total, and `status` stays "pending" until staff record the balance at pick-up.
   */
  downPayment?: { method: OnlinePaymentMethod; amount: number } | null;
  /** The name of the QR code it was paid with, when that is one the company added itself (method "other"). */
  methodName?: string | null;
  createdAt: string;
}

/**
 * A payment method as the pay page offers it (set on the admin Payment options page). A method with the
 * company's own QR code is paid by scanning it, and staff mark the booking paid once the money arrives.
 */
export interface PaymentOption {
  /** Tells the options apart: the method, or the id of a QR code the company added itself. */
  key: string;
  /** "other" for a QR code the company added itself. */
  method: PaymentMethod;
  /** What customers and staff see, e.g. "GCash" or the name the company gave its QR code. */
  name: string;
  /** Offered to customers on the pay page. */
  enabled: boolean;
  /** Public link to the picture of the company's QR code (e.g. their GCash QR), or null. */
  qrImageUrl: string | null;
  /** Shown with the QR code, e.g. the account name and number. */
  instructions: string;
}

/** A page of results, the same shape a real paginated API would return. */
export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

/** A staff account. Its role decides which admin pages it may open; no role = Dashboard only. */
export interface User {
  id: string;
  name: string;
  email: string;
  active: boolean;
  roleId: string | null;
  createdAt: string;
}

/**
 * A staff role: what its people may open and do. The one Owner role has every permission, ranks above
 * every other role, and is only given in Supabase.
 */
export interface Role {
  id: string;
  name: string;
  description: string;
  isOwner: boolean;
  /** Rank: 0 = the Owner, 1 = the highest role below. People only manage roles ranked below their own. */
  position: number;
  permissions: StaffPermission[];
}

/** A to-do or follow-up, optionally linked to a lead or a customer. */
export interface Task {
  id: string;
  title: string;
  notes: string;
  /** ISO date ("2026-10-03"). */
  dueDate: string;
  assigneeId: string | null;
  status: TaskStatus;
  linkedType: "lead" | "customer" | null;
  linkedId: string | null;
  createdAt: string;
  completedAt: string | null;
}

/** A customer's review of the overall service (not of one car or one booking). Private until staff choose to show it. */
export interface Review {
  id: string;
  name: string;
  /** 1 to 5 stars. */
  rating: number;
  comment: string;
  /** The booking reference the customer gave, if any. Only staff can see it. Null for a review staff added. */
  bookingReference: string | null;
  /** True for a review sent with the public review form, false for one staff added. */
  fromWebsite: boolean;
  /** Public link to the photo staff uploaded with the review (e.g. the customer with their car), or null. */
  photoUrl: string | null;
  /** Whether staff chose to show it on the public website. */
  published: boolean;
  createdAt: string;
}

/** What the public website is allowed to know about a shown review. */
export type PublicReview = Pick<Review, "id" | "name" | "rating" | "comment" | "photoUrl" | "createdAt">;

/** A renter or guest with the unit they rented, for the home page carousel. Staff add them on Admin → Website editor. */
export interface RentalPhoto {
  id: string;
  /** Public link to the photo in Supabase Storage. */
  photoUrl: string;
  /** What the photo shows, read out by screen readers. Empty uses the built-in description. */
  caption: string;
  /** Whether staff switched it on for the website. */
  published: boolean;
  /** Which home page section shows it: "Group Tours & Guests" or "Car Renters with Actual Units". */
  section: RentalPhotoSection;
  createdAt: string;
}

/** The home page's two photo sections: group tour guests, and car renters with the unit they rented. */
export type RentalPhotoSection = "tours" | "renters";

/** A website customer's login (not a staff user, and separate from the CRM customer list). */
export interface Account {
  id: string;
  name: string;
  email: string;
  /** MOCK ONLY. A real back end never stores a password, only a hash of it. */
  password: string;
  /** Saved from the last booking, so the next one can be filled in. Empty until then. */
  phone: string;
  licenseNumber: string;
  createdAt: string;
}

/** What the browser is allowed to see of an account (never the password). */
export type AccountProfile = Omit<Account, "password">;
