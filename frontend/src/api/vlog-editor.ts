import * as tus from "tus-js-client";
import { vlogInputSchema, vlogSlug, type Vlog, type VlogInput, type VlogStatus } from "@/lib/vlogs";
import { requireStaff } from "./auth";
import { ApiError, toApiError, unwrap, type ApiErrorCode } from "./client";
import { db } from "./supabase";

/**
 * The Website editor's side of the vlogs (Website editor → Vlogs). The video file goes from the staff member's
 * browser straight to Bunny Stream, with a short-lived permission the website signs (/api/vlogs/upload); the
 * vlogs table keeps only Bunny's video id. The public page reads them through ./vlogs.ts.
 */

interface VlogRow {
  id: string;
  slug: string;
  title: string;
  author: string;
  uploaded_on: string;
  description: string;
  bunny_video_id: string;
  status: VlogStatus;
  duration_seconds: number | null;
  published: boolean;
}

const toVlog = (row: VlogRow): Vlog => ({
  id: row.id,
  slug: row.slug,
  title: row.title,
  author: row.author,
  uploadedOn: row.uploaded_on,
  description: row.description,
  bunnyVideoId: row.bunny_video_id,
  status: row.status,
  durationSeconds: row.duration_seconds,
  published: row.published,
});

async function jsonOrThrow<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as { error?: { message?: string; code?: string } };
  if (!response.ok) {
    const given = body.error?.code;
    const code: ApiErrorCode =
      response.status === 401 ? "forbidden" : given === "not_configured" || given === "not_found" ? given : "unknown";
    throw new ApiError(body.error?.message ?? "Something went wrong", response.status, code);
  }
  return body as T;
}

/** Asks the server to refresh the public pages straight away. */
async function refreshWebsite() {
  const response = await fetch("/api/site-content/revalidate", { method: "POST" });
  if (!response.ok) throw new ApiError("Saved, but the website could not be refreshed. It updates within an hour.", response.status, "unknown");
}

/** Every vlog, shown or not, newest first. */
export async function listAdminVlogs(): Promise<Vlog[]> {
  await requireStaff();
  const rows = unwrap(
    await db().from("vlogs").select("*").order("uploaded_on", { ascending: false }).order("created_at", { ascending: false }),
  ) as VlogRow[];
  return rows.map(toVlog);
}

/**
 * Adds a vlog: Bunny makes an empty video, the vlog is saved (hidden, "uploading") so it is never lost track
 * of, then the file is uploaded straight to Bunny (resumable, with progress). Once the upload ends the vlog is
 * "processing" until Bunny has encoded it (see syncVlog).
 */
export async function addVlog(input: VlogInput, file: File, onProgress: (percent: number) => void): Promise<Vlog> {
  await requireStaff();
  const parsed = vlogInputSchema.safeParse(input);
  if (!parsed.success) throw new ApiError("Some fields are not filled in correctly", 400, "invalid_input");

  const upload = await jsonOrThrow<{ libraryId: string; videoId: string; expires: number; signature: string }>(
    await fetch("/api/vlogs/upload", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: parsed.data.title }),
    }),
  );

  const { data: row, error } = await db()
    .from("vlogs")
    .insert({
      slug: vlogSlug(parsed.data.title, upload.videoId),
      title: parsed.data.title,
      author: parsed.data.author,
      uploaded_on: parsed.data.uploadedOn,
      description: parsed.data.description,
      bunny_video_id: upload.videoId,
      status: "uploading",
      published: false,
    })
    .select("*")
    .maybeSingle();
  if (error) throw toApiError(error);
  if (!row) throw new ApiError("You are not allowed to do this", 403, "forbidden");

  await new Promise<void>((resolve, reject) => {
    const session = new tus.Upload(file, {
      endpoint: "https://video.bunnycdn.com/tusupload",
      retryDelays: [0, 3000, 5000, 10000, 20000, 60000],
      chunkSize: 50 * 1024 * 1024,
      headers: {
        AuthorizationSignature: upload.signature,
        AuthorizationExpire: String(upload.expires),
        VideoId: upload.videoId,
        LibraryId: upload.libraryId,
      },
      metadata: { filetype: file.type || "video/mp4", title: parsed.data.title },
      onProgress: (sent, total) => onProgress(total ? Math.round((sent / total) * 100) : 0),
      onError: (uploadError) => reject(new ApiError(uploadError.message, 502, "unknown")),
      onSuccess: () => resolve(),
    });
    session.start();
  });

  const updated = unwrap(
    await db().from("vlogs").update({ status: "processing" }).eq("id", (row as VlogRow).id).select("*").single(),
  ) as VlogRow;
  return toVlog(updated);
}

/** Saves a vlog's title, uploader, date and description. */
export async function saveVlog(id: string, input: VlogInput): Promise<Vlog> {
  await requireStaff();
  const parsed = vlogInputSchema.safeParse(input);
  if (!parsed.success) throw new ApiError("Some fields are not filled in correctly", 400, "invalid_input");
  const { data, error } = await db()
    .from("vlogs")
    .update({
      title: parsed.data.title,
      author: parsed.data.author,
      uploaded_on: parsed.data.uploadedOn,
      description: parsed.data.description,
    })
    .eq("id", id)
    .select("*")
    .maybeSingle();
  if (error) throw toApiError(error);
  if (!data) throw new ApiError("You are not allowed to do this", 403, "forbidden");
  await refreshWebsite();
  return toVlog(data as VlogRow);
}

/** Shows or hides a vlog on the website. */
export async function setVlogPublished(id: string, published: boolean): Promise<Vlog> {
  await requireStaff();
  const row = unwrap(await db().from("vlogs").update({ published }).eq("id", id).select("*").single()) as VlogRow;
  await refreshWebsite();
  return toVlog(row);
}

/** Asks Bunny how the vlog's video is doing, and updates its status and running time. */
export async function syncVlog(id: string): Promise<{ status: VlogStatus; durationSeconds: number | null }> {
  return jsonOrThrow(await fetch(`/api/vlogs/${encodeURIComponent(id)}/sync`, { method: "POST" }));
}

/** Deletes a vlog and its video on Bunny, for good. */
export async function deleteVlog(id: string): Promise<void> {
  await jsonOrThrow(await fetch(`/api/vlogs/${encodeURIComponent(id)}`, { method: "DELETE" }));
}
