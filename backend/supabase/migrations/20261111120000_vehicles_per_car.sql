-- The Vehicles page lists every car, not every type of vehicle.
--
-- Until now each vehicles row was a TYPE ("Sedan", "MPV"…), and its page swiped through the models it covered.
-- From now on each row is one car ("Toyota Vios"), with its own card on the Vehicles page and its own page.
-- Nothing in the schema changes: bookings already point at a vehicles row, so a booking now names the car.
--
-- This migration:
--   1. adds one row per car the owner sent photos of, copying its type's rate, seats, status, description and
--      details (staff then change each car on its own in Website editor → Vehicles). The car's photo is its
--      framed white-background shot from public/images/vehicles/photos/. The first car of each type that was on
--      the home page takes its place there.
--   2. sets the old type rows to Inactive, which hides them. They are not deleted: bookings point at them, and
--      staff can still see those bookings. The motorcycle rows (125cc, 150cc) stay as they are, since there are
--      no model photos for them yet.
--
-- Safe to run twice: cars that already exist are left alone.

insert into public.vehicles
  (slug, name, category, examples, seats, price_per_day, status, featured, images, sort_order, description, details)
select
  car.slug,
  car.name,
  type.category,
  '',
  type.seats,
  type.price_per_day,
  type.status,
  car.lead and type.featured,
  jsonb_build_array(jsonb_build_object(
    'src', '/images/vehicles/photos/' || car.file || '.webp',
    'alt', car.name || ', front corner view',
    'label', car.name || ' photo',
    'ratio', 'photo',
    'original', true,
    'width', 1600,
    'height', 1200
  )),
  type.sort_order * 100 + car.position,
  type.description,
  type.details
from (values
  ('suv', 1, 'toyota-fortuner', 'Toyota Fortuner', 'suv-toyota-fortuner', true),
  ('suv', 2, 'mitsubishi-montero', 'Mitsubishi Montero', 'suv-mitsubishi-montero', false),
  ('suv', 3, 'ford-everest', 'Ford Everest', 'suv-ford-everest', false),
  ('mpv', 1, 'toyota-avanza', 'Toyota Avanza', 'mpv-toyota-avanza', true),
  ('mpv', 2, 'suzuki-ertiga', 'Suzuki Ertiga', 'mpv-suzuki-ertiga', false),
  ('mpv', 3, 'mitsubishi-xpander', 'Mitsubishi Xpander', 'mpv-mitsubishi-xpander', false),
  ('mpv', 4, 'hyundai-stargazer', 'Hyundai Stargazer', 'mpv-hyundai-stargazer', false),
  ('mpv', 5, 'toyota-innova', 'Toyota Innova', 'mpv-toyota-innova', false),
  ('sedan', 1, 'toyota-vios', 'Toyota Vios', 'sedan-toyota-vios', true),
  ('sedan', 2, 'mitsubishi-mirage', 'Mitsubishi Mirage', 'sedan-mitsubishi-mirage', false),
  ('sedan', 3, 'suzuki-dzire', 'Suzuki Dzire', 'sedan-suzuki-dzire', false),
  ('sedan', 4, 'toyota-ativ', 'Toyota Ativ', 'sedan-toyota-ativ', false),
  ('hatchback', 1, 'toyota-wigo', 'Toyota Wigo', 'hatchback-toyota-wigo', true),
  ('hatchback', 2, 'kia-picanto', 'Kia Picanto', 'hatchback-kia-picanto', false),
  ('van', 1, 'toyota-commuter-deluxe', 'Toyota Commuter Deluxe', 'van-toyota-commuter-deluxe', true),
  ('van', 2, 'toyota-hiace-grandia', 'Toyota HiAce Grandia', 'van-toyota-hiace-grandia', false),
  ('van', 3, 'nissan-nv350', 'Nissan NV350', 'van-nissan-nv350', false),
  ('pickup', 1, 'toyota-hilux', 'Toyota Hilux', 'pickup-toyota-hilux', true),
  ('pickup', 2, 'nissan-navara', 'Nissan Navara', 'pickup-nissan-navara', false)
) as car (type_slug, position, slug, name, file, lead)
join public.vehicles type on type.slug = car.type_slug
on conflict (slug) do nothing;

-- The old type rows (staging also has a second SUV row, "sport-utility-vehicle-suv"). Only once their cars exist.
update public.vehicles
set status = 'inactive', featured = false
where slug in ('suv', 'sport-utility-vehicle-suv', 'mpv', 'sedan', 'hatchback', 'van', 'pickup')
  and exists (select 1 from public.vehicles car where car.slug = 'toyota-vios');
