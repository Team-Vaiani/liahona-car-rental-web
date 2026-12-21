-- Vehicle photos are transparent cutouts.
--
-- The cars' model shots (frontend/public/images/vehicles/photos/) are now transparent cutouts with a soft floor
-- shadow, like the motorcycles' studio cutouts, so they sit on the shared vehicle stage. The rows that
-- 20261218120000_liahona_vehicle_photos.sql set still mark those photos as `original` (a photo with its own white
-- background), which paints the stage white behind them and skips the stage's framing. This drops that flag from
-- the built-in model shots only; photos staff uploaded are left as they are.

update public.vehicles v
set images = (
  select jsonb_agg(
    case when image ->> 'src' like '/images/vehicles/photos/%' then image - 'original' else image end
    order by position
  )
  from jsonb_array_elements(v.images) with ordinality as photo (image, position)
)
where exists (
  select 1 from jsonb_array_elements(v.images) image
  where image ->> 'src' like '/images/vehicles/photos/%' and image ? 'original'
);
