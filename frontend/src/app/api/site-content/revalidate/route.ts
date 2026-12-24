import { timingSafeEqual } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { SITE_CONTENT_TAG } from "@/api/site-content-cache";
import { requestClient } from "@/api/server";
import { WEBSITE_PERMISSIONS } from "@/lib/permissions";

/**
 * Refreshes the public pages after the Website editor saves (saveSiteContent in src/api/site-content.ts, and
 * the vehicles in src/api/vehicle-editor.ts), so visitors see the new text straight away instead of within the hour. Allowed for signed-in staff
 * whose role has any of the Website editor's permissions, or with `Authorization: Bearer <EMAIL_SEND_SECRET>` (e.g. after
 * changing site_content in the SQL editor, and for the browser tests).
 */
export const dynamic = "force-dynamic";

function hasSecret(request: NextRequest): boolean {
  const given = Buffer.from(request.headers.get("authorization") ?? "", "utf8");
  return [process.env.EMAIL_SEND_SECRET, process.env.CRON_SECRET].some((secret) => {
    if (!secret) return false;
    const expected = Buffer.from(`Bearer ${secret}`, "utf8");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

async function isWebsiteEditor(): Promise<boolean> {
  const supabase = await requestClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return false;
  // Any of the Website editor's tabs: each one refreshes the pages it changes.
  const { data } = await supabase.rpc("staff_has", { wanted: [...WEBSITE_PERMISSIONS] });
  return data === true;
}

export async function POST(request: NextRequest) {
  if (!hasSecret(request) && !(await isWebsiteEditor())) {
    return NextResponse.json({ error: { message: "Unauthorized", code: "forbidden" } }, { status: 401 });
  }
  // The content, and so every page built with it (the footer is on all of them).
  revalidateTag(SITE_CONTENT_TAG, { expire: 0 });
  // The vehicle pages built ahead (Website editor → Vehicles), with the catalog and the home page's picks.
  revalidatePath("/vehicles/[slug]", "page");
  revalidatePath("/vehicles");
  revalidatePath("/");
  // The tours (Website editor → Tours).
  revalidatePath("/tours");
  return NextResponse.json({ revalidated: true });
}
