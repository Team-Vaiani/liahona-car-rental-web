import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { deleteBunnyVideo } from "@/api/bunny-server";
import { currentStaffAllowed, requestClient } from "@/api/server";
import { VLOGS_TAG } from "@/api/vlogs";

/** Website editor → Vlogs → Delete: removes the video from Bunny Stream, then the vlog. Staff with "Manage vlogs" only. */
export const dynamic = "force-dynamic";

export async function DELETE(_request: NextRequest, { params }: RouteContext<"/api/vlogs/[id]">) {
  const allowed = await currentStaffAllowed(["manage_vlogs"]);
  if (!allowed) return NextResponse.json({ error: { message: "Unauthorized", code: "forbidden" } }, { status: 401 });
  const { id } = await params;

  const supabase = await requestClient();
  const { data: row } = await supabase.from("vlogs").select("id, bunny_video_id").eq("id", id).maybeSingle();
  if (!row) return NextResponse.json({ error: { message: "Not found", code: "not_found" } }, { status: 404 });

  try {
    await deleteBunnyVideo(row.bunny_video_id);
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: { message: "Could not delete the video on Bunny Stream", code: "unknown" } }, { status: 502 });
  }
  const { error } = await supabase.from("vlogs").delete().eq("id", id);
  if (error) return NextResponse.json({ error: { message: error.message, code: "unknown" } }, { status: 500 });
  revalidateTag(VLOGS_TAG, { expire: 0 });
  return NextResponse.json({ deleted: true });
}
