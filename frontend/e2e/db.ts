import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { E2E_BASE_URL, E2E_EMAIL_ENV } from "../playwright.config";
import { seedVehicles } from "./fixtures/vehicles";

/**
 * The tests run against a LOCAL Supabase database (npx supabase start, in backend/) holding the demo
 * data from backend/supabase/seed.sql. Every test starts from that data again (see resetDatabase).
 */

/** The password of every seeded account (staff and the demo customer). */
export const DEMO_PASSWORD = "demo1234";

const root = resolve(__dirname, "..");

/** Settings from the environment, or from frontend/.env.local like the website reads them. */
function setting(name: string): string | undefined {
  if (process.env[name]) return process.env[name];
  const file = resolve(root, ".env.local");
  if (!existsSync(file)) return undefined;
  const line = readFileSync(file, "utf8")
    .split("\n")
    .find((row) => row.startsWith(`${name}=`));
  return line?.slice(name.length + 1).trim();
}

/** The fixed id a fixture id ("cus-01") has in the database: md5 as a uuid, as seed.sql makes it. */
export function fixtureId(id: string): string {
  const hash = createHash("md5").update(id).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20)}`;
}

/** A client with full access, for setting up a test (like staff acting behind the scenes). */
export function adminDb(): SupabaseClient {
  const url = setting("NEXT_PUBLIC_SUPABASE_URL");
  const key = setting("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in frontend/.env.local (see e2e/README.md).");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** The local Supabase database. Refuses anything else, so the tests can never wipe a real project. */
const DB_URL = process.env.E2E_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(DB_URL)) {
  throw new Error(`E2E_DB_URL must point at a local database, not ${DB_URL.replace(/:[^:@/]*@/, ":***@")}`);
}

let sql: postgres.Sql | null = null;
const database = () => (sql ??= postgres(DB_URL, { max: 1, onnotice: () => {} }));

const SEED = readFileSync(resolve(root, "../backend/supabase/seed.sql"), "utf8");

/** The tours migration's own insert, which puts Liahona's tours back as they started. */
const TRIPS_MIGRATION = readFileSync(resolve(root, "../backend/supabase/migrations/20261224120000_liahona_tours.sql"), "utf8");
const TRIPS_SEED = TRIPS_MIGRATION.slice(TRIPS_MIGRATION.indexOf("insert into public.trips"));
const TRIPS_COUNT = (JSON.parse(TRIPS_SEED.split("$tours$")[1]) as unknown[]).length;

/**
 * Puts the demo data back: empties every table the website writes to, removes every sign-in account and the demo roles,
 * restores the vehicles' original prices and the payment options, removes what the Website editor saved (and puts the
 * tours back as they started), and loads
 * seed.sql again. Takes a fraction of a second.
 */
let refreshedOnce = false;

export async function resetDatabase(): Promise<void> {
  const [{ edited }] = await database().unsafe<{ edited: boolean }[]>(
    `select exists (select 1 from public.site_content)
       or exists (select 1 from public.trips where updated_at <> created_at)
       or (select count(*) from public.trips) <> ${TRIPS_COUNT} as edited`,
  );
  const vehicles = seedVehicles.map((v) => `(${quote(v.slug)}, ${v.pricePerDay}, ${quote(v.status)}::public.vehicle_status, ${v.featured})`);
  await database().unsafe(`
    truncate public.reviews, public.payments, public.booking_documents, public.bookings, public.tasks,
      public.activities, public.contact_details, public.leads, public.customers cascade;
    -- Every test starts with the hourly limits unused.
    truncate public.request_log, public.upload_tickets;
    -- Truncate, not delete: deleting the accounts would trip the "one active staff account" rule.
    truncate auth.users cascade;
    -- Roles back to the two the migration makes (seed.sql adds the demo ones again).
    delete from public.staff_roles where not is_owner and name <> 'Co-Owner';
    update public.staff_roles set position = 1, permissions = array(
      select p from unnest(public.staff_permission_nodes()) p
      where p not in ('administrator', 'manage_permissions', 'manage_users', 'add_users', 'remove_users')
    ) where name = 'Co-Owner';
    -- Every payment method switched on again, without QR codes (the pictures left in Storage are unused).
    update public.payment_options set enabled = true, qr_image_path = null, instructions = '';
    delete from public.own_qr_codes;
    -- The delivery and collection fees back to the migration's.
    update public.delivery_zones
      set delivery_fee = case id when 'airport' then 600 else 300 end,
          collection_fee = case id when 'airport' then 600 else 300 end;
    update public.vehicles v set price_per_day = x.price, status = x.status, featured = x.featured
      from (values ${vehicles.join(", ")}) as x(slug, price, status, featured)
      where v.slug = x.slug;
    ${SEED}
    -- The demo data is not news: nobody is emailed about it.
    delete from public.email_outbox;
    -- The website's built-in text again (the pictures left in Storage are unused).
    delete from public.site_content;
    -- No renter photos (the pictures left in Storage are unused).
    delete from public.rental_photos;
    -- Liahona's tours as the migration made them.
    delete from public.trips;
    ${TRIPS_SEED}
  `);
  // The site keeps a copy of the Website editor's content (on disk, so also from an earlier run): refresh it, as
  // saving in the editor does, the first time and whenever a test changed it.
  if (edited || !refreshedOnce) {
    refreshedOnce = true;
    const response = await fetch(`${E2E_BASE_URL}/api/site-content/revalidate`, {
      method: "POST",
      headers: { Authorization: `Bearer ${E2E_EMAIL_ENV.EMAIL_SEND_SECRET}` },
    });
    if (!response.ok) throw new Error(`Could not refresh the website's content (${response.status})`);
  }
}

const quote = (value: string) => `'${value.replace(/'/g, "''")}'`;

/** Runs SQL against the local database (for setting up an unusual state in a test). */
export async function runSql<T extends object = Record<string, unknown>>(query: string): Promise<T[]> {
  return (await database().unsafe(query)) as unknown as T[];
}
