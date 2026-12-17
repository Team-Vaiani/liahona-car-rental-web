-- The vehicle photos (frontend/public/images/vehicles/<slug>-front.webp) are now ELA's own studio shots, not
-- Wikimedia Commons photos, so their credit line goes. Only the original "<slug>-front.webp" photo is changed,
-- so a photo staff have replaced is left alone.

update public.vehicles
set images = (
  select jsonb_agg(
    case when image->>'src' = format('/images/vehicles/%s-front.webp', slug) then image - 'credit' else image end
  )
  from jsonb_array_elements(images) as image
)
where images @> jsonb_build_array(jsonb_build_object('src', format('/images/vehicles/%s-front.webp', slug)));
