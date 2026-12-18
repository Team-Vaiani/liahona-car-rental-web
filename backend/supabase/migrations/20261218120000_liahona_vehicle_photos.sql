-- Vehicle photos with the Liahona plate.
--
-- 20261217120000_liahona_palawan.sql cleared the built-in photos, which showed the reference business's plate.
-- The same model shots now ship with the Liahona logo on the plate (frontend/public/images/vehicles/photos/), so
-- each car gets its photo back. A car that staff have already given photos of their own (uploads) is left alone.
-- The motorcycles keep their studio cutouts, which carry no plate.

update public.vehicles v
set images = jsonb_build_array(jsonb_build_object(
  'src', '/images/vehicles/photos/' || car.file || '.webp',
  'alt', v.name || ', front corner view',
  'label', v.name || ' photo',
  'ratio', 'photo',
  'original', true,
  'width', 1600,
  'height', 1200
))
from (values
  ('toyota-fortuner', 'suv-toyota-fortuner'),
  ('mitsubishi-montero', 'suv-mitsubishi-montero'),
  ('ford-everest', 'suv-ford-everest'),
  ('toyota-avanza', 'mpv-toyota-avanza'),
  ('suzuki-ertiga', 'mpv-suzuki-ertiga'),
  ('mitsubishi-xpander', 'mpv-mitsubishi-xpander'),
  ('hyundai-stargazer', 'mpv-hyundai-stargazer'),
  ('toyota-innova', 'mpv-toyota-innova'),
  ('toyota-vios', 'sedan-toyota-vios'),
  ('mitsubishi-mirage', 'sedan-mitsubishi-mirage'),
  ('suzuki-dzire', 'sedan-suzuki-dzire'),
  ('toyota-ativ', 'sedan-toyota-ativ'),
  ('toyota-wigo', 'hatchback-toyota-wigo'),
  ('kia-picanto', 'hatchback-kia-picanto'),
  ('toyota-commuter-deluxe', 'van-toyota-commuter-deluxe'),
  ('toyota-hiace-grandia', 'van-toyota-hiace-grandia'),
  ('nissan-nv350', 'van-nissan-nv350'),
  ('toyota-hilux', 'pickup-toyota-hilux'),
  ('nissan-navara', 'pickup-nissan-navara')
) as car (slug, file)
where v.slug = car.slug
  and v.images = '[]'::jsonb;

update public.vehicles v
set images = jsonb_build_array(jsonb_build_object(
  'src', '/images/vehicles/' || v.slug || '-front.webp',
  'alt', v.name || ', front corner view',
  'label', v.name || ' photo',
  'ratio', 'photo'
))
where v.slug in ('125cc', '150cc')
  and v.images = '[]'::jsonb;
