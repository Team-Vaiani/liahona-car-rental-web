import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { bunnyVideoState } from "@/api/bunny-server";
import { currentStaffAllowed, requestClient } from "@/api/server";
import { VLOGS_TAG } from "@/api/vlogs";

/**
 * Website editor → Vlogs: asks Bunny Stream how a vlog's video is doing (still encoding, ready or failed) and
 * keeps the vlog's status and running time up to date. The editor calls it while a video is processing.
 */
export const dynamic = "force-dynamic";

export async function POST(_request: NextRequest, { params }: RouteContext<"/api/vlogs/[id]/sync">) {
  const allowed = await currentStaffAllowed(["manage_vlogs"]);
  if (!allowed) return NextResponse.json({ error: { message: "Unauthorized", code: "forbidden" } }, { status: 401 });
  const { id } = await params;

  const supabase = await requestClient();
  const { data: row, error } = await supabase.from("vlogs").select("id, bunny_video_id, status, duration_seconds").eq("id", id).maybeSingle();
  if (error || !row) return NextResponse.json({ error: { message: "Not found", code: "not_found" } }, { status: 404 });

  try {
    const state = await bunnyVideoState(row.bunny_video_id);
    // Still being uploaded from someone's browser: Bunny has nothing yet, so leave it.
    if (!state || (state.status === "uploading" && row.status === "uploading")) {
      return NextResponse.json({ status: row.status, durationSeconds: row.duration_seconds });
    }
    if (state.status !== row.status || state.durationSeconds !== row.duration_seconds) {
      const { error: saveError } = await supabase
        .from("vlogs")
        .update({ status: state.status, duration_seconds: state.durationSeconds })
        .eq("id", id);
      if (saveError) throw new Error(saveError.message);
      revalidateTag(VLOGS_TAG, { expire: 0 });
    }
    return NextResponse.json(state);
  } catch (caught) {
    console.error(caught);
    return NextResponse.json({ error: { message: "Could not reach Bunny Stream", code: "unknown" } }, { status: 502 });
  }
}
