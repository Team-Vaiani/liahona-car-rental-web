-- Customers can add one photo to a review on the public review form (optional), like the photo staff
-- add on the Reviews page. The home page shows it with the review once staff choose to show it.
--
-- How the website uses it, the same way as the booking documents (…_storage.sql):
--   1. The visitor's browser scales the photo down to a JPEG and uploads it to the public
--      "review-photos" bucket as "website/<random uuid>.jpg" (upsert off). Visitors may only add files
--      there, never list, overwrite or delete them.
--   2. submit_review checks the file exists and is not another review's photo, and keeps its path.
--
-- A photo uploaded with a review that was never sent stays in the bucket; staff photos are unaffected.
-- Needs …_optional_review_reference.sql (the from_website column) to be applied first.

create policy "Anyone adds review photos from the website" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'review-photos' and (storage.foldername(name))[1] = 'website');

-- The same submit_review as in …_optional_review_reference.sql, plus the optional photo. The argument
-- list changes, so the old function is replaced rather than left beside it.
drop function public.submit_review(text, integer, text, text);
create function public.submit_review(name text, rating integer, comment text, booking_reference text, photo_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reference text := nullif(upper(trim(coalesce(submit_review.booking_reference, ''))), '');
  v_photo text := nullif(trim(coalesce(submit_review.photo_path, '')), '');
begin
  if submit_review.rating is null or submit_review.rating not between 1 and 5 then
    raise exception 'invalid_input' using detail = 'Rating must be 1 to 5 stars.';
  end if;
  if v_reference is not null and not exists (select 1 from public.bookings b where b.reference = v_reference) then
    raise exception 'unknown_booking' using detail = 'Booking reference not found.';
  end if;
  if v_photo is not null then
    if v_photo !~ '^website/[0-9a-f-]{36}\.jpg$' then
      raise exception 'invalid_input' using detail = 'The photo is not valid.';
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'review-photos' and o.name = v_photo) then
      raise exception 'invalid_input' using detail = 'The photo was not uploaded.';
    end if;
    if exists (select 1 from public.reviews r where r.photo_path = v_photo) then
      raise exception 'invalid_input' using detail = 'The photo belongs to another review.';
    end if;
  end if;

  insert into public.reviews (name, rating, comment, booking_reference, photo_path, from_website)
  values (
    public.require_text(submit_review.name, 'Name', 200),
    submit_review.rating,
    public.require_text(submit_review.comment, 'Comment', 4000),
    v_reference,
    v_photo,
    true
  );
end;
$$;

revoke execute on function public.submit_review(text, integer, text, text, text) from public;
grant execute on function public.submit_review(text, integer, text, text, text) to anon, authenticated, service_role;
