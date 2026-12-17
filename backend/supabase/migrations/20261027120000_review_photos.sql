-- Reviews staff add themselves, with a photo: on the admin Reviews page, staff with the "Reviews"
-- permission write a review for a customer (for example one who sent a photo with the car they rented),
-- pick the stars and upload the photo. The home page shows the photo with the review.
--
-- Staff already add, change and delete reviews through row-level security ("Reviews page manages
-- reviews", …_staff_roles.sql); this adds the photo and lets a review have no booking reference.

-- A review staff wrote has no booking reference (the public form still requires one, see submit_review).
alter table public.reviews alter column booking_reference drop not null;

-- The photo: a path in the public "review-photos" bucket, or null.
alter table public.reviews add column photo_path text;

comment on column public.reviews.booking_reference is
  'The booking reference the customer gave on the review form. Null for a review staff added. Only staff can see it.';

-- The public list now includes the photo. (A function's result columns cannot be changed in place.)
drop function public.list_published_reviews();
create function public.list_published_reviews()
returns table (id uuid, name text, rating smallint, comment text, photo_path text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.name, r.rating, r.comment, r.photo_path, r.created_at
  from public.reviews r
  where r.published
  order by r.created_at desc;
$$;

revoke execute on function public.list_published_reviews() from public;
grant execute on function public.list_published_reviews() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The photo files: a PUBLIC bucket, since the home page shows them. Only the Reviews page adds or
-- removes them. The website scales photos down to a JPEG before uploading, so 5 MB is plenty.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('review-photos', 'review-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "Reviews page reads review photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'review-photos' and (select public.staff_can('{reviews}')));
create policy "Reviews page adds review photos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'review-photos' and (select public.staff_can('{reviews}')));
create policy "Reviews page deletes review photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'review-photos' and (select public.staff_can('{reviews}')));
