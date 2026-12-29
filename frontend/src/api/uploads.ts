import { toApiError } from "./client";
import { db } from "./supabase";

/**
 * A folder for photos a visitor is about to upload. The database gives it out (start_upload), so uploads
 * can be limited per visitor. A database without that function yet accepts any random folder.
 */
export async function startUpload(): Promise<string> {
  const { data, error } = await db().rpc("start_upload");
  // PGRST202 = no such function.
  if (error?.code === "PGRST202") return crypto.randomUUID();
  if (error) throw toApiError(error);
  return data as string;
}
