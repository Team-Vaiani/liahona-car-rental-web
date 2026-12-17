-- Renter photos (Admin → Website editor → Renter photos): photos of renters and guests with the unit
-- they rented, shown in the home page's "ELA's renters and guests with actual units" carousel. Staff with
-- the "Website editor" permission upload them and switch each one on or off for the website, the same
-- way the Reviews page shows or hides a review.
--
-- The files go in the public "site-images" bucket (…_site_content.sql), under rentals/, which the
-- Website editor can already add to and delete from.

create table public.rental_photos (
  id uuid primary key default gen_random_uuid(),
  -- A path in the "site-images" bucket.
  photo_path text not null,
  -- What the photo shows, read out by screen readers. Empty uses the website's built-in description.
  caption text not null default '' check (char_length(caption) <= 200),
  published boolean not null default true,
  created_at timestamptz not null default now()
);

comment on table public.rental_photos is
  'Photos of renters with their unit for the home page carousel, managed on Admin → Website editor. Only published ones show.';

create index rental_photos_published_created_at on public.rental_photos (published, created_at desc);

-- The website reads the photos switched on; the Website editor page reads and changes all of them.
alter table public.rental_photos enable row level security;
create policy "Anyone reads published rental photos" on public.rental_photos
  for select to anon, authenticated using (published);
create policy "Website editor manages rental photos" on public.rental_photos
  for all to authenticated
  using ((select public.staff_can('{website}'))) with check ((select public.staff_can('{website}')));

grant select on public.rental_photos to anon, authenticated;
grant insert, update, delete on public.rental_photos to authenticated;
grant all on public.rental_photos to service_role;
