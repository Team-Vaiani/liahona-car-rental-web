-- Liahona's tours: the Tours page lists them, and staff edit them in Website editor -> Tours.
--
-- They are kept in the trips table, which …_liahona_palawan.sql emptied. Guests still ask about a tour through the
-- contact form; nothing is booked online. How a tour uses the table (frontend/src/api/tours.ts):
--
--   kind       'tours'
--   tagline    the line under the name
--   price      whole pesos; 0 shows "Contact Us for Rates". `unit` is what it is for, e.g. "per person"
--   photos     the card photo, or none: [{file, alt}], where file is {kind: "static", src} (shipped with the
--              website) or {kind: "upload", path} (in the "site-images" bucket, under tours/)
--   itinerary  the places to visit, in order: [{name, photo}], photo being like the one above, or null
--
-- The other columns stay at their defaults.

-- ---------------------------------------------------------------------------
-- "Manage tours" (manage_trips) is back in the permission list, after "Manage featured vehicles".
-- ---------------------------------------------------------------------------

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
    'edit_website_pages', 'manage_renter_photos', 'manage_vehicles', 'manage_featured_vehicles', 'manage_trips',
    'manage_delivery_fees',
    'manage_permissions', 'manage_users', 'add_users', 'remove_users'
  ]::text[];
$$;

-- The Owner lists every permission; roles that edit the website's pages also manage its tours.
update public.staff_roles set permissions = array(
  select node from unnest(public.staff_permission_nodes()) with ordinality n(node, i)
  where node = any(permissions)
    or is_owner
    or (node = 'manage_trips' and 'edit_website_pages' = any(permissions))
  order by i
);

-- ---------------------------------------------------------------------------
-- No online tour bookings: a tour with a price could otherwise be booked by calling the function directly.
-- ---------------------------------------------------------------------------

revoke execute on function public.create_trip_booking(
  text, text, text, date, time, integer, integer, text, text, text, text, jsonb, integer, double precision, double precision
) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The tours, in the page's order. (The same list is built into the website for when it has no database:
-- frontend/src/content/tours.ts.)
-- ---------------------------------------------------------------------------

insert into public.trips (slug, kind, name, price, tagline, photos, itinerary, sort_order, published)
select
  tour ->> 'slug',
  'tours',
  tour ->> 'name',
  0,
  tour ->> 'tagline',
  tour -> 'photos',
  tour -> 'itinerary',
  position * 10,
  true
from jsonb_array_elements($tours$
[
  {
    "slug": "city-tour",
    "name": "City Tour",
    "tagline": "The best-known sights in and around Puerto Princesa.",
    "photos": [],
    "itinerary": [
      {"name":"Underground River","photo":{"file":{"kind":"static","src":"/images/tours/underground-river.webp"},"alt":"Inside a cave of the Underground River, with green water below"}},
      {"name":"Honda Bay","photo":{"file":{"kind":"static","src":"/images/tours/honda-bay.webp"},"alt":"An outrigger boat on clear water at Honda Bay"}},
      {"name":"Baker's Hill","photo":{"file":{"kind":"static","src":"/images/tours/bakers-hill.webp"},"alt":"The Baker's Hill sign and garden"}},
      {"name":"Mitra Ranch","photo":{"file":{"kind":"static","src":"/images/tours/mitra-ranch.webp"},"alt":"A horse grazing on the hill at Mitra Ranch"}},
      {"name":"Crocodile Farm","photo":{"file":{"kind":"static","src":"/images/tours/crocodile-farm.webp"},"alt":"The Palawan Wildlife Rescue and Conservation Center sign"}},
      {"name":"Immaculate Conception Cathedral","photo":{"file":{"kind":"static","src":"/images/tours/immaculate-conception-cathedral.webp"},"alt":"The white facade and twin towers of the Immaculate Conception Cathedral"}},
      {"name":"Baywalk","photo":{"file":{"kind":"static","src":"/images/tours/baywalk.webp"},"alt":"The I Love Puerto Princesa sign and palm trees at the Baywalk"}},
      {"name":"Palawan Museum","photo":{"file":{"kind":"static","src":"/images/tours/palawan-museum.webp"},"alt":"The front of the Palawan Museum"}},
      {"name":"Ugong Rock Adventures","photo":{"file":{"kind":"static","src":"/images/tours/ugong-rock.webp"},"alt":"A tall limestone cliff with trees growing on it"}},
      {"name":"Sabang Beach","photo":{"file":{"kind":"static","src":"/images/tours/sabang-beach.webp"},"alt":"Palm trees and huts on Sabang Beach"}}
    ]
  },
  {
    "slug": "el-nido",
    "name": "El Nido, Palawan",
    "tagline": "Limestone cliffs, clear water and island beaches.",
    "photos": [{"file":{"kind":"static","src":"/images/tours/el-nido.webp"},"alt":"A beach below green limestone cliffs in El Nido"}],
    "itinerary": []
  },
  {
    "slug": "san-vicente-port-barton",
    "name": "San Vicente, Port Barton",
    "tagline": "Quiet, palm-lined beaches on Palawan's west coast.",
    "photos": [{"file":{"kind":"static","src":"/images/tours/san-vicente.webp"},"alt":"A boat beside a palm-lined beach in San Vicente"}],
    "itinerary": []
  },
  {
    "slug": "balabac",
    "name": "Balabac, Palawan",
    "tagline": "White sandbars and islands at Palawan's southern tip.",
    "photos": [{"file":{"kind":"static","src":"/images/tours/balabac.webp"},"alt":"A white sand island surrounded by reef in Balabac, from above"}],
    "itinerary": []
  }
]
$tours$::jsonb) with ordinality as list (tour, position)
on conflict (slug) do nothing;
