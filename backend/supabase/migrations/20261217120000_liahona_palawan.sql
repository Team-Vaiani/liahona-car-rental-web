-- Liahona Tours & Car Rental, Puerto Princesa, Palawan.
--
-- This project started from the reference car rental system, so the migrations before this one describe that
-- business. This migration makes the database Liahona's:
--
--   * Delivery areas: Puerto Princesa City and Puerto Princesa International Airport, in place of the reference
--     business's areas. The outlines are simple circles to start with (the airport grounds plus 1.5 km, and
--     8 km around the city centre); staff change the names and fees in Website editor → Delivery fees, and a
--     finer outline can replace a circle later the same way. The airport still wins where the two overlap.
--   * Tours: Liahona takes tour requests through the contact form (the website's Tours page), not as online
--     bookings, so the built-in trips are removed and "Manage tours and transfers" leaves the permission list.
--     The trips table and the trip columns on bookings stay, unused, so the earlier migrations keep working.
--
-- Safe to re-run.

-- ---------------------------------------------------------------------------
-- Delivery areas
-- ---------------------------------------------------------------------------

update public.delivery_zones
set name = 'Puerto Princesa International Airport',
    area = extensions.st_multi(extensions.st_buffer(
      extensions.st_setsrid(extensions.st_makepoint(118.7587, 9.7421), 4326)::extensions.geography, 1500
    )::extensions.geometry)
where id = 'airport';

update public.delivery_zones
set name = 'Puerto Princesa City',
    area = extensions.st_multi(extensions.st_buffer(
      extensions.st_setsrid(extensions.st_makepoint(118.7353, 9.7392), 4326)::extensions.geography, 8000
    )::extensions.geometry)
where id = 'city';

-- ---------------------------------------------------------------------------
-- Tours: no online trips
-- ---------------------------------------------------------------------------

delete from public.trips;

-- Take the permission off every role first, so the list check (staff_roles_known_permissions) still holds.
update public.staff_roles set permissions = array_remove(permissions, 'manage_trips');

create or replace function public.staff_permission_nodes()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'administrator',
    'view_customers', 'add_customers', 'delete_customers',
    'view_leads', 'add_leads', 'delete_leads',
    'view_pipeline',
    'view_tasks', 'add_tasks', 'delete_tasks',
    'view_bookings', 'review_bookings', 'manage_bookings', 'delete_bookings',
    'view_reports',
    'view_reviews', 'add_reviews', 'manage_reviews',
    'view_emails',
    'manage_payment_options',
    'edit_website_pages', 'manage_renter_photos', 'manage_vehicles', 'manage_featured_vehicles',
    'manage_delivery_fees',
    'manage_permissions', 'manage_users', 'add_users', 'remove_users'
  ]::text[];
$$;

-- The Owner lists every permission.
update public.staff_roles set permissions = public.staff_permission_nodes() where is_owner;

-- ---------------------------------------------------------------------------
-- Vehicle photos
-- ---------------------------------------------------------------------------

-- The built-in photos were the reference business's own cars, so they are not shipped. The cars show an empty
-- photo frame until staff upload Liahona's own in Website editor → Vehicles (uploads are kept).
update public.vehicles
set images = coalesce((
  select jsonb_agg(image) from jsonb_array_elements(images) image
  where coalesce(image ->> 'src', '') not like '/images/vehicles/%'
), '[]'::jsonb);
