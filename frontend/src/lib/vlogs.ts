/**
 * Vlogs (the Vlogs page, /vlogs; Website editor → Vlogs). The videos are on Bunny Stream: the database
 * (…_vlogs.sql) keeps only each video's Bunny id, and the website shows Bunny's thumbnail and player, so no
 * video or poster is served from Supabase.
 */
import { z } from "zod";
import { slugify } from "./trips";

export type VlogStatus = "uploading" | "processing" | "ready" | "failed";

/** A vlog as the Website editor sees it (every one, shown or not). */
export interface Vlog {
  id: string;
  slug: string;
  title: string;
  author: string;
  /** ISO date, e.g. "2026-11-15". */
  uploadedOn: string;
  description: string;
  bunnyVideoId: string;
  status: VlogStatus;
  durationSeconds: number | null;
  published: boolean;
}

/** Bunny Stream's CDN host for thumbnails (Bunny → Stream → the library → API, "CDN hostname"). */
export const BUNNY_CDN_HOST = (process.env.NEXT_PUBLIC_BUNNY_STREAM_CDN ?? "").replace(/^https?:\/\//, "").replace(/\/+$/, "");

/** The poster Bunny makes for a video (empty when the CDN host isn't set). */
export function bunnyThumbnailUrl(videoId: string): string {
  return BUNNY_CDN_HOST ? `https://${BUNNY_CDN_HOST}/${videoId}/thumbnail.jpg` : "";
}

/** Bunny's player for a video, started straight away (it is only loaded once the visitor presses play). */
export function bunnyEmbedUrl(libraryId: string, videoId: string): string {
  return `https://iframe.mediadelivery.net/embed/${encodeURIComponent(libraryId)}/${encodeURIComponent(videoId)}?autoplay=true&preload=true&responsive=true`;
}

/** 252 → "4:12"; 3725 → "1:02:05". */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null) return "";
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${rest}` : `${m}:${rest}`;
}

/** The description as paragraphs: a blank line starts a new one. */
export function paragraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** A vlog's web address part from its title, with a short tail so two vlogs with the same title still differ. */
export function vlogSlug(title: string, videoId: string): string {
  const base = slugify(title).slice(0, 80).replace(/-+$/, "") || "vlog";
  return `${base}-${videoId.slice(0, 6)}`;
}

/** What the editor's form saves. */
export const vlogInputSchema = z.object({
  title: z.string().trim().min(1).max(150),
  author: z.string().trim().max(80),
  uploadedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().max(5000),
});
export type VlogInput = z.infer<typeof vlogInputSchema>;

/** The largest file the editor accepts (Bunny takes far more; this keeps a 1–5 minute vlog sensible). */
export const MAX_VLOG_BYTES = 4 * 1024 * 1024 * 1024;

/** A comment under a vlog. (Comments are samples for now: only the built-in sample vlogs have any.) */
export interface VlogComment {
  name: string;
  /** How many bookings the commenter has made with ELA's (shown beside their name), when they have any. */
  bookings?: number;
  /** ISO date. */
  postedAt: string;
  body: string;
}

/** A vlog as the public Vlogs page shows it. */
export interface PublicVlog {
  slug: string;
  title: string;
  author: string;
  /** ISO date. */
  uploadedOn: string;
  /** e.g. "4:12". */
  durationLabel: string;
  /** The still shown before the video plays (Bunny's thumbnail). */
  poster: { src: string; alt: string };
  /** Paragraphs. */
  description: string[];
  /** Bunny's player, loaded when play is pressed. Null for a sample vlog with no video. */
  embedUrl: string | null;
  /** Sample comments; undefined = no comment section yet. */
  comments?: VlogComment[];
}
