import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { assertSupabaseConfigured, SUPABASE_ANON_KEY, SUPABASE_URL } from "./supabase";

/**
 * SERVER ONLY (route handlers under src/app/api and src/app/auth). Never import this from a component:
 * the service-role key below bypasses every security rule in the database.
 */

/** A client acting as whoever is signed in on this request (read from the session cookies). */
export async function requestClient(): Promise<SupabaseClient> {
  assertSupabaseConfigured();
  const cookieStore = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)),
    },
  });
}

/** A client with full access, for the few things only the server may do (recording payments, staff accounts). */
export function adminClient(): SupabaseClient {
  assertSupabaseConfigured();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set (see frontend/README.md).");
  return createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/**
 * Whether the signed-in user is an active staff member whose role has at least one of these permissions
 * (the Owner and administrators have them all); undefined if nobody is signed in.
 */
export async function currentStaffAllowed(permissions: string[]): Promise<boolean | undefined> {
  const supabase = await requestClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return undefined;
  const { data: allowed } = await supabase.rpc("staff_has", { wanted: permissions });
  return allowed === true;
}
