-- Anyone can leave a review: the review form no longer requires a booking reference. A customer who
-- has one can still give it, and it must then belong to a real booking ("unknown_booking" otherwise),
-- so staff can trust a reference they see on the admin Reviews page. Reviews stay private until staff
-- choose to show them, as before.
--
-- A review without a reference can now come from the website or from staff, so each review records
-- where it came from. Older reviews from the website all have a reference; staff reviews have none.

alter table public.reviews add column from_website boolean not null default false;
update public.reviews set from_website = true where booking_reference is not null;

comment on column public.reviews.from_website is
  'True for a review sent with the public review form, false for one staff added on the admin Reviews page.';
comment on column public.reviews.booking_reference is
  'The booking reference the customer gave on the review form, if any. Null for a review staff added. Only staff can see it.';

-- The same submit_review as in …_public_functions.sql, except the booking reference is optional.
create or replace function public.submit_review(name text, rating integer, comment text, booking_reference text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reference text := nullif(upper(trim(coalesce(submit_review.booking_reference, ''))), '');
begin
  if submit_review.rating is null or submit_review.rating not between 1 and 5 then
    raise exception 'invalid_input' using detail = 'Rating must be 1 to 5 stars.';
  end if;
  if v_reference is not null and not exists (select 1 from public.bookings b where b.reference = v_reference) then
    raise exception 'unknown_booking' using detail = 'Booking reference not found.';
  end if;

  insert into public.reviews (name, rating, comment, booking_reference, from_website)
  values (
    public.require_text(submit_review.name, 'Name', 200),
    submit_review.rating,
    public.require_text(submit_review.comment, 'Comment', 4000),
    v_reference,
    true
  );
end;
$$;
