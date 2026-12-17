-- Renter photos in two home page sections (Website editor → Renter photos): "Group Tours & Guests" and
-- "Car Renters with Actual Units". Each photo belongs to one of them, and staff can move it to the other.
-- The photos already added go under car renters; staff move the group tour ones across.

alter table public.rental_photos
  add column section text not null default 'renters' check (section in ('tours', 'renters'));

comment on column public.rental_photos.section is
  'Which home page section shows the photo: tours = "Group Tours & Guests", renters = "Car Renters with Actual Units".';
