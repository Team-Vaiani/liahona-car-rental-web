import { unstable_cache } from "next/cache";
import { mockVlogs } from "@/content/vlogs";
import { bunnyEmbedUrl, bunnyThumbnailUrl, formatDuration, paragraphs, type PublicVlog } from "@/lib/vlogs";
import { db, isSupabaseConfigured } from "./supabase";

/**
 * SERVER ONLY. The vlogs on the Vlogs page, newest first: the published ones whose video Bunny Stream has
 * finished, from Website editor → Vlogs. Kept for up to an hour; saving in the editor refreshes it at once.
 * Without a Supabase connection (local work) the page shows sample vlogs; if the table can't be read (e.g.
 * before …_vlogs.sql is applied) it shows none.
 */

export const VLOGS_TAG = "vlogs";

interface PublicVlogRow {
  slug: string;
  title: string;
  author: string;
  uploaded_on: string;
  description: string;
  bunny_video_id: string;
  duration_seconds: number | null;
}

const loadRows = unstable_cache(
  async () => {
    const { data, error } = await db()
      .from("vlogs")
      .select("slug, title, author, uploaded_on, description, bunny_video_id, duration_seconds")
      .eq("published", true)
      .eq("status", "ready")
      .order("uploaded_on", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) throw new Error(`Could not load the vlogs: ${error.message}`);
    return (data ?? []) as PublicVlogRow[];
  },
  [VLOGS_TAG],
  { tags: [VLOGS_TAG], revalidate: 3600 },
);

export async function listVlogs(): Promise<PublicVlog[]> {
  if (!isSupabaseConfigured()) return mockVlogs;
  const libraryId = process.env.BUNNY_STREAM_LIBRARY_ID?.trim() ?? "";
  try {
    return (await loadRows()).map((row) => ({
      slug: row.slug,
      title: row.title,
      author: row.author,
      uploadedOn: row.uploaded_on,
      durationLabel: formatDuration(row.duration_seconds),
      poster: { src: bunnyThumbnailUrl(row.bunny_video_id), alt: "" },
      description: paragraphs(row.description),
      embedUrl: libraryId ? bunnyEmbedUrl(libraryId, row.bunny_video_id) : null,
    }));
  } catch (error) {
    console.error(error);
    return [];
  }
}
