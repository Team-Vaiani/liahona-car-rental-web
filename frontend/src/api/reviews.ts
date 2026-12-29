import type { PublicReview, Review } from "@/types";
import { requireStaff } from "./auth";
import { ApiError, check, fetchAll, toApiError, unwrap } from "./client";
import { toReview, type ReviewRow } from "./rows";
import { startUpload } from "./uploads";
import { db, isSupabaseConfigured, REVIEW_PHOTOS_BUCKET } from "./supabase";

export interface ReviewInput {
  name: string;
  rating: number;
  comment: string;
  /** Optional: empty when the customer has none. */
  bookingReference: string;
  /** Optional: the photo as a JPEG data URL, already scaled down (src/lib/image.ts), or null for none. */
  photo: string | null;
}

/** The longest name and comment a review may have (the database's limits for the public form). */
export const MAX_REVIEW_NAME_LENGTH = 200;
export const MAX_REVIEW_COMMENT_LENGTH = 4000;

/** The public link to a review's photo in Supabase Storage. */
function photoUrl(path: string | null): string | null {
  return path ? db().storage.from(REVIEW_PHOTOS_BUCKET).getPublicUrl(path).data.publicUrl : null;
}

/**
 * Saves a customer's review. It stays private until staff choose to show it. The booking reference is
 * optional; when given, the database checks it belongs to a real booking ("unknown_booking" otherwise).
 * A photo is uploaded first, under "website/" in the public review photos bucket, where visitors may only
 * add files; the database then checks it was uploaded before keeping it with the review.
 */
export async function submitReview(input: ReviewInput): Promise<void> {
  let path: string | null = null;
  if (input.photo) {
    const blob = await (await fetch(input.photo)).blob();
    path = `website/${await startUpload()}.jpg`;
    const { error } = await db().storage.from(REVIEW_PHOTOS_BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false });
    if (error) throw new ApiError(`Could not upload the photo: ${error.message}`, 500, "unknown");
  }

  check(
    await db().rpc("submit_review", {
      name: input.name,
      rating: input.rating,
      comment: input.comment,
      booking_reference: input.bookingReference.trim() || null,
      photo_path: path,
    }),
  );
}

/**
 * The reviews staff chose to show, newest first. Nothing private (like the booking reference) is included.
 * Without a Supabase connection there are none, so the home page shows its "no reviews yet" message.
 */
export async function listPublishedReviews(): Promise<PublicReview[]> {
  if (!isSupabaseConfigured()) return [];
  const rows = unwrap(await db().rpc("list_published_reviews")) as Pick<
    ReviewRow,
    "id" | "name" | "rating" | "comment" | "photo_path" | "created_at"
  >[];
  return rows.map(({ id, name, rating, comment, photo_path, created_at }) => ({
    id,
    name,
    rating,
    comment,
    photoUrl: photoUrl(photo_path),
    createdAt: created_at,
  }));
}

/** Staff only: every review, shown or not. */
export async function listReviews(): Promise<Review[]> {
  await requireStaff();
  const rows = await fetchAll<ReviewRow>((from, to) =>
    db().from("reviews").select("*").order("created_at", { ascending: false }).order("id").range(from, to),
  );
  return (rows as ReviewRow[]).map((row) => toReview(row, photoUrl(row.photo_path)));
}

/** Staff only: show or hide one review on the public website. */
export async function setReviewPublished(id: string, published: boolean): Promise<Review> {
  await requireStaff();
  const row = unwrap(await db().from("reviews").update({ published }).eq("id", id).select("*").single()) as ReviewRow;
  return toReview(row, photoUrl(row.photo_path));
}

/** Removes a photo file. Best effort: a leftover file only takes up space. */
async function deletePhotoFile(path: string) {
  const { error } = await db().storage.from(REVIEW_PHOTOS_BUCKET).remove([path]);
  if (error) console.warn("Could not delete the review photo", { path, error });
}

export interface StaffReviewInput {
  name: string;
  rating: number;
  comment: string;
  /** The photo as a JPEG data URL, already scaled down (src/lib/image.ts), or null for none. */
  photo: string | null;
  published: boolean;
}

/**
 * Staff only: a review staff write themselves (for example for a customer who sent a photo with their
 * car), with an optional photo. It has no booking reference.
 */
export async function addReview(input: StaffReviewInput): Promise<Review> {
  await requireStaff();
  const name = input.name.trim();
  const comment = input.comment.trim();
  if (!name || name.length > MAX_REVIEW_NAME_LENGTH || comment.length > MAX_REVIEW_COMMENT_LENGTH) {
    throw new ApiError("Check the name and the review", 400, "invalid_input");
  }
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    throw new ApiError("Rating must be 1 to 5 stars", 400, "invalid_input");
  }

  let path: string | null = null;
  if (input.photo) {
    const blob = await (await fetch(input.photo)).blob();
    path = `${crypto.randomUUID()}.jpg`;
    const { error } = await db().storage.from(REVIEW_PHOTOS_BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false });
    if (error) throw new ApiError(`Could not upload the photo: ${error.message}`, 500, "unknown");
  }

  const { data, error } = await db()
    .from("reviews")
    .insert({ name, rating: input.rating, comment, photo_path: path, published: input.published })
    .select("*")
    .single();
  if (error) {
    if (path) await deletePhotoFile(path);
    throw toApiError(error);
  }
  const row = data as ReviewRow;
  return toReview(row, photoUrl(row.photo_path));
}

/** Staff only: deletes a review (and its photo) for good. */
export async function deleteReview(id: string): Promise<void> {
  await requireStaff();
  const { data, error } = await db().from("reviews").delete().eq("id", id).select("photo_path").maybeSingle();
  if (error) throw toApiError(error);
  // Row-level security hides the row from a role without the Reviews page.
  if (!data) throw new ApiError("You are not allowed to do this", 403, "forbidden");
  const path = (data as Pick<ReviewRow, "photo_path">).photo_path;
  if (path) await deletePhotoFile(path);
}
