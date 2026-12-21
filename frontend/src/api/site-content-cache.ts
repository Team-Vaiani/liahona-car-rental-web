import { unstable_cache } from "next/cache";
import { DEFAULT_SITE_CONTENT, siteContentFrom, type SiteContent } from "@/lib/site-content";
import { db, isSupabaseConfigured } from "./supabase";

/**
 * SERVER ONLY. The website's content (Admin → Website editor) for the public pages. Kept for up to a
 * minute so pages stay fast and can be built ahead, and a change made straight in the database (a migration or
 * the SQL editor) shows within a minute; saving in the editor refreshes it at once (/api/site-content/revalidate). If the database cannot be reached, the built-in text is shown.
 */

export const SITE_CONTENT_TAG = "site-content";

const loadRows = unstable_cache(
  async () => {
    const { data, error } = await db().from("site_content").select("key, value");
    if (error) throw new Error(`Could not load the website's content: ${error.message}`);
    return (data ?? []) as { key: string; value: unknown }[];
  },
  [SITE_CONTENT_TAG],
  { tags: [SITE_CONTENT_TAG], revalidate: 60 },
);

export async function getSiteContent(): Promise<SiteContent> {
  if (!isSupabaseConfigured()) return DEFAULT_SITE_CONTENT;
  try {
    return siteContentFrom(await loadRows());
  } catch (error) {
    console.error(error);
    return DEFAULT_SITE_CONTENT;
  }
}
