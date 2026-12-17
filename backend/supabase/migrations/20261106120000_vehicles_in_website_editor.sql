-- Vehicles and tours in the Website editor (Admin → Website editor → Vehicles, and → Tours & transfers).
--
-- Vehicles: staff with the "Website editor" permission now add, change and delete vehicle types there, as well as
-- staff with "Pricing" (who keep changing daily rates on the Pricing page). Each type gains:
--
--   description  formatted text (HTML from the editor, cleaned again by the website), on the vehicle's page
--   details      extra rows under the name on the vehicle's page, e.g. "Transmission: Automatic": [{label, value}]
--
-- Uploaded vehicle photos go in the public "site-images" bucket, under vehicles/ (the bucket's policies already
-- let the Website editor add and delete files there), and `images` holds their public links.
--
-- Trips gain a formatted description too, shown at the top of the trip's write-up.
--
-- A vehicle type with bookings cannot be deleted (bookings.vehicle_id is "on delete restrict"); staff set it to
-- "Inactive" instead, which hides it from the website.

alter table public.vehicles
  add column if not exists description text not null default '',
  add column if not exists details jsonb not null default '[]'::jsonb check (jsonb_typeof(details) = 'array');

alter table public.trips
  add column if not exists description text not null default '';

drop policy if exists "Website editor manages vehicles" on public.vehicles;
create policy "Website editor manages vehicles" on public.vehicles
  for all to authenticated
  using ((select public.staff_can('{website}'))) with check ((select public.staff_can('{website}')));
