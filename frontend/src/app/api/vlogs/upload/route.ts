import { NextResponse, type NextRequest } from "next/server";
import { bunnyConfig, createBunnyVideo, signBunnyUpload } from "@/api/bunny-server";
import { currentStaffAllowed } from "@/api/server";

/**
 * Website editor → Vlogs → Add vlog: makes an empty video on Bunny Stream and returns a signed, short-lived
 * permission for the browser to upload the file straight to Bunny (tus). The file never passes through the
 * website or Supabase. Staff with "Manage vlogs" only.
 */
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const allowed = await currentStaffAllowed(["manage_vlogs"]);
  if (!allowed) return NextResponse.json({ error: { message: "Unauthorized", code: "forbidden" } }, { status: 401 });
  if (!bunnyConfig()) {
    return NextResponse.json({ error: { message: "Bunny Stream is not set up yet", code: "not_configured" } }, { status: 503 });
  }

  const body = (await request.json().catch(() => ({}))) as { title?: unknown };
  const title = typeof body.title === "string" && body.title.trim() ? body.title.trim().slice(0, 150) : "Vlog";
  try {
    const videoId = await createBunnyVideo(title);
    return NextResponse.json(signBunnyUpload(videoId));
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: { message: "Could not start the upload", code: "unknown" } }, { status: 502 });
  }
}
