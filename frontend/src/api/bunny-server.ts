import { createHash } from "node:crypto";
import type { VlogStatus } from "@/lib/vlogs";

/**
 * SERVER ONLY. Bunny Stream's API, with the library's API key (never sent to the browser). Set in Vercel:
 * BUNNY_STREAM_LIBRARY_ID, BUNNY_STREAM_API_KEY, and NEXT_PUBLIC_BUNNY_STREAM_CDN (the thumbnails' host).
 */

const API = "https://video.bunnycdn.com/library";

export function bunnyConfig(): { libraryId: string; apiKey: string } | null {
  const libraryId = process.env.BUNNY_STREAM_LIBRARY_ID?.trim();
  const apiKey = process.env.BUNNY_STREAM_API_KEY?.trim();
  return libraryId && apiKey ? { libraryId, apiKey } : null;
}

function requireConfig() {
  const config = bunnyConfig();
  if (!config) throw new Error("Bunny Stream is not configured (BUNNY_STREAM_LIBRARY_ID, BUNNY_STREAM_API_KEY).");
  return config;
}

async function call(path: string, init: RequestInit = {}) {
  const { libraryId, apiKey } = requireConfig();
  return fetch(`${API}/${encodeURIComponent(libraryId)}${path}`, {
    ...init,
    headers: { AccessKey: apiKey, accept: "application/json", "content-type": "application/json", ...init.headers },
    cache: "no-store",
  });
}

/** Makes an empty video in the library to upload into, and returns its id. */
export async function createBunnyVideo(title: string): Promise<string> {
  const response = await call("/videos", { method: "POST", body: JSON.stringify({ title }) });
  if (!response.ok) throw new Error(`Bunny Stream refused the new video (${response.status})`);
  const video = (await response.json()) as { guid?: string };
  if (!video.guid) throw new Error("Bunny Stream did not return a video id");
  return video.guid;
}

/**
 * Lets the browser upload one file into that video for the next few hours, without the API key: Bunny checks
 * SHA256(library id + API key + expiry + video id). See https://docs.bunny.net/stream/tus-resumable-uploads
 */
export function signBunnyUpload(videoId: string, hours = 6) {
  const { libraryId, apiKey } = requireConfig();
  const expires = Math.floor(Date.now() / 1000) + hours * 3600;
  const signature = createHash("sha256").update(`${libraryId}${apiKey}${expires}${videoId}`).digest("hex");
  return { libraryId, videoId, expires, signature };
}

/**
 * Where Bunny is with a video: its status codes are 0 created, 1 uploaded, 2 processing, 3 transcoding,
 * 4 finished, 5 error, 6 upload failed (7 and 8: playable while it finishes). Null = no such video.
 */
export async function bunnyVideoState(videoId: string): Promise<{ status: VlogStatus; durationSeconds: number | null } | null> {
  const response = await call(`/videos/${encodeURIComponent(videoId)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Bunny Stream could not be reached (${response.status})`);
  const video = (await response.json()) as { status?: number; length?: number };
  const code = video.status ?? 0;
  const status: VlogStatus =
    code === 4 || code === 7 || code === 8 ? "ready" : code === 5 || code === 6 ? "failed" : code === 0 ? "uploading" : "processing";
  return { status, durationSeconds: typeof video.length === "number" && video.length > 0 ? Math.round(video.length) : null };
}

/** Deletes a video from the library (fine if it is already gone). */
export async function deleteBunnyVideo(videoId: string): Promise<void> {
  const response = await call(`/videos/${encodeURIComponent(videoId)}`, { method: "DELETE" });
  if (!response.ok && response.status !== 404) throw new Error(`Bunny Stream could not delete the video (${response.status})`);
}
