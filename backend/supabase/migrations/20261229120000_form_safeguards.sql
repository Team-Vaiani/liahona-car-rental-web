-- Safeguards for the public booking, contact and review forms.
--
--  * A visitor can only send so many requests an hour (limit_requests).
--  * Photos are uploaded under a folder the database gave out (start_upload).
--  * A booking keeps the name and phone it was sent with; an existing customer's record only changes for
--    the signed-in owner of its email.
--  * The same request sent twice within 10 minutes is one booking.
--  * Pick-up times, rental lengths and phone numbers must make sense.
--  * Cancelling waits for a payment that is being recorded.
--
-- Deploy the website BEFORE applying this: it asks for the upload folder, which older versions do not.

create table public.request_log (
  id bigint generated always as identity primary key,
  kind text not null,
  -- A hash of the visitor's network address, removed after a day.
  visitor text not null,
  created_at timestamptz not null default now()
);
create index request_log_visitor_idx on public.request_log (kind, visitor, created_at);
create index request_log_created_at_idx on public.request_log (created_at);
alter table public.request_log enable row level security;
revoke all on public.request_log from anon, authenticated;

-- Counts this request and refuses it once the visitor made max_per_hour of them. The limits are generous,
-- because people on the same mobile network can share one address. Without an address (the SQL editor, a
-- server job) there is no limit.
create function public.limit_requests(kind text, max_per_hour integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_headers json := nullif(current_setting('request.headers', true), '')::json;
  v_address text := coalesce(v_headers ->> 'cf-connecting-ip', trim(split_part(v_headers ->> 'x-forwarded-for', ',', 1)));
  v_visitor text;
begin
  if coalesce(v_address, '') = '' then
    return;
  end if;
  -- One IPv6 connection owns a whole /64 network.
  if v_address like '%:%:%' then
    begin
      v_address := network(set_masklen(v_address::inet, 64))::text;
    exception when others then
      null;
    end;
  end if;
  v_visitor := encode(sha256(convert_to(v_address, 'UTF8')), 'hex');
  perform pg_advisory_xact_lock(hashtextextended(limit_requests.kind || v_visitor, 0));

  delete from public.request_log l
  where l.id in (
    select o.id from public.request_log o where o.created_at < now() - interval '1 day'
    limit 100 for update skip locked
  );
  if (
    select count(*) from public.request_log l
    where l.kind = limit_requests.kind and l.visitor = v_visitor and l.created_at > now() - interval '1 hour'
  ) >= limit_requests.max_per_hour then
    raise exception 'too_many_requests' using detail = 'Too many requests. Please try again later.';
  end if;
  insert into public.request_log (kind, visitor) values (limit_requests.kind, v_visitor);
end;
$$;
revoke execute on function public.limit_requests(text, integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Uploads: only into a folder given out by start_upload, for two hours.
-- ---------------------------------------------------------------------------

create table public.upload_tickets (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);
create index upload_tickets_created_at_idx on public.upload_tickets (created_at);
alter table public.upload_tickets enable row level security;
revoke all on public.upload_tickets from anon, authenticated;

create function public.start_upload()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform public.limit_requests('upload', 30);
  delete from public.upload_tickets t
  where t.id in (
    select o.id from public.upload_tickets o where o.created_at < now() - interval '1 day'
    limit 100 for update skip locked
  );
  insert into public.upload_tickets default values returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.start_upload() from public;
grant execute on function public.start_upload() to anon, authenticated;

create function public.upload_allowed(ticket text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.upload_tickets t
    where t.id::text = upload_allowed.ticket and t.created_at > now() - interval '2 hours'
  );
$$;
revoke execute on function public.upload_allowed(text) from public;
grant execute on function public.upload_allowed(text) to anon, authenticated;

drop policy "Anyone uploads booking documents" on storage.objects;
create policy "Anyone uploads booking documents" on storage.objects
  for insert to anon, authenticated
  with check (
    bucket_id = 'booking-documents'
    and name ~ '^uploads/[0-9a-f-]{36}/(validId|proofOfBilling|driversLicense)\.(jpg|png|webp)$'
    and public.upload_allowed(split_part(name, '/', 2))
  );

drop policy "Anyone adds review photos from the website" on storage.objects;
create policy "Anyone adds review photos from the website" on storage.objects
  for insert to anon, authenticated
  with check (
    bucket_id = 'review-photos'
    and name ~ '^website/[0-9a-f-]{36}\.jpg$'
    and public.upload_allowed(substr(name, 9, 36))
  );

-- ---------------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------------

alter table public.bookings add column contact_name text, add column contact_phone text;
comment on column public.bookings.contact_name is 'The name the booking was sent with (null: see the customer).';
comment on column public.bookings.contact_phone is 'The phone the booking was sent with (null: see the customer).';

-- The customer of a booking is shown as that booking was sent; staff notes and license numbers stay out.
create or replace function public.booking_details(booking_id uuid, include_contact boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'booking', (to_jsonb(b) - 'contact_name' - 'contact_phone') || jsonb_build_object('payment_deadline', public.payment_deadline(b)),
    'vehicle', to_jsonb(v),
    'trip', case when tr.id is null then null else jsonb_build_object('id', tr.id, 'slug', tr.slug) end,
    'customer', case
      when include_contact then jsonb_build_object(
        'id', c.id, 'name', coalesce(b.contact_name, c.name), 'email', c.email,
        'phone', coalesce(b.contact_phone, c.phone), 'created_at', c.created_at)
      else jsonb_build_object('id', c.id, 'name', coalesce(b.contact_name, c.name))
    end,
    'payment', to_jsonb(p)
  )
  from public.bookings b
  left join public.vehicles v on v.id = b.vehicle_id
  left join public.trips tr on tr.id = b.trip_id
  join public.customers c on c.id = b.customer_id
  left join public.payments p on p.booking_id = b.id
  where b.id = booking_details.booking_id;
$$;

create or replace function public.create_booking_request(
  vehicle_id uuid,
  pickup_location text,
  return_location text,
  pickup_date date,
  pickup_time time,
  return_date date,
  return_time time,
  with_driver boolean,
  customer_name text,
  customer_email text,
  customer_phone text,
  license_number text,
  notes text,
  documents jsonb,
  expected_total integer,
  pickup_lat double precision default null,
  pickup_lng double precision default null,
  return_lat double precision default null,
  return_lng double precision default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_vehicle public.vehicles;
  v_settings public.settings;
  v_email text := public.require_email(create_booking_request.customer_email);
  v_phone text := public.require_text(create_booking_request.customer_phone, 'Phone', 50);
  v_license text := nullif(trim(coalesce(create_booking_request.license_number, '')), '');
  v_days integer;
  v_with_driver boolean;
  v_driver_rate integer;
  v_total integer;
  v_customer_id uuid;
  v_name text := public.require_text(create_booking_request.customer_name, 'Name', 200);
  v_pickup_location text := public.require_text(create_booking_request.pickup_location, 'Pick-up location', 1000);
  v_return_location text := public.require_text(create_booking_request.return_location, 'Return location', 1000);
  v_notes text := left(trim(coalesce(create_booking_request.notes, '')), 4000);
  v_own_account boolean;
  v_existing uuid;
  v_booking public.bookings;
  v_pickup_zone public.delivery_zones;
  v_return_zone public.delivery_zones;
  v_pickup_area text;
  v_return_area text;
  v_delivery_fee integer;
  v_collection_fee integer;
begin
  perform public.limit_requests('booking', 20);

  if length(regexp_replace(v_phone, '\D', '', 'g')) not between 7 and 15 then
    raise exception 'invalid_input' using detail = 'Phone is not a valid phone number.';
  end if;
  if length(v_license) > 50 then
    raise exception 'invalid_input' using detail = 'Driver''s license number is too long (at most 50 characters).';
  end if;

  select * into v_vehicle from public.vehicles v where v.id = create_booking_request.vehicle_id;
  -- Only a vehicle's own status stops it being booked; there is no availability check by date.
  if not found or v_vehicle.status <> 'available' then
    raise exception 'not_found' using detail = 'This vehicle cannot be booked.';
  end if;

  if create_booking_request.pickup_date is null or create_booking_request.pickup_time is null
     or create_booking_request.return_date is null or create_booking_request.return_time is null then
    raise exception 'invalid_input' using detail = 'Pick-up and return dates and times are required.';
  end if;
  -- An hour's leeway, for a customer still filling in the form when the pick-up time passes.
  if create_booking_request.pickup_date < public.manila_today()
     or create_booking_request.pickup_date + create_booking_request.pickup_time
        < (now() at time zone 'Asia/Manila') - interval '1 hour' then
    raise exception 'invalid_input' using detail = 'The pick-up date is in the past.';
  end if;
  if create_booking_request.pickup_date > public.manila_today() + 730 then
    raise exception 'invalid_input' using detail = 'The pick-up date is more than two years ahead.';
  end if;
  if (create_booking_request.return_date + create_booking_request.return_time)
     <= (create_booking_request.pickup_date + create_booking_request.pickup_time) then
    raise exception 'invalid_input' using detail = 'The return must come after the pick-up.';
  end if;
  if create_booking_request.return_date > create_booking_request.pickup_date + 365 then
    raise exception 'invalid_input' using detail = 'A rental can be at most a year long.';
  end if;

  select * into v_settings from public.settings;
  v_days := public.rental_days(
    create_booking_request.pickup_date, create_booking_request.pickup_time,
    create_booking_request.return_date, create_booking_request.return_time
  );
  v_with_driver := coalesce(create_booking_request.with_driver, false) and public.offers_driver(v_vehicle.category);
  v_driver_rate := case when v_with_driver then v_settings.driver_daily_rate else 0 end;
  -- Delivery to the pick-up place and collection from the return place, from where their pins are.
  v_pickup_zone := public.delivery_zone_at_point(create_booking_request.pickup_lat, create_booking_request.pickup_lng);
  v_return_zone := public.delivery_zone_at_point(create_booking_request.return_lat, create_booking_request.return_lng);
  v_pickup_area := case
    when create_booking_request.pickup_lat is null then null
    else coalesce(v_pickup_zone.id, 'outside')
  end;
  v_return_area := case
    when create_booking_request.return_lat is null then null
    else coalesce(v_return_zone.id, 'outside')
  end;
  v_delivery_fee := coalesce(v_pickup_zone.delivery_fee, 0);
  v_collection_fee := coalesce(v_return_zone.collection_fee, 0);
  v_total := (v_vehicle.price_per_day + v_driver_rate) * v_days + v_delivery_fee + v_collection_fee;

  if create_booking_request.expected_total is distinct from v_total then
    raise exception 'price_changed' using detail = 'The price has changed.';
  end if;

  -- Reuse the customer if this email is already known; otherwise create one. Only someone signed in with
  -- that (confirmed) email changes the phone and license already on file. Everyone's details are kept on
  -- the booking itself.
  v_own_account := exists (
    select 1 from auth.users u
    where u.id = (select auth.uid()) and lower(u.email) = v_email and u.email_confirmed_at is not null
  );
  insert into public.customers as c (name, email, phone, license_number)
  values (v_name, v_email, v_phone, v_license)
  on conflict on constraint customers_email_key
    do update set
      phone = case when v_own_account then excluded.phone else c.phone end,
      license_number = case when v_own_account then coalesce(excluded.license_number, c.license_number) else c.license_number end
  returning c.id into v_customer_id;

  -- The same request sent twice (a double click, or a retry after a lost connection) is one booking. The
  -- customer row is locked by the insert above, so two requests at the same moment wait for each other.
  select b.id into v_existing
  from public.bookings b
  where b.customer_id = v_customer_id
    and b.vehicle_id = v_vehicle.id
    and (b.pickup_date, b.pickup_time, b.return_date, b.return_time)
      = (create_booking_request.pickup_date, create_booking_request.pickup_time, create_booking_request.return_date, create_booking_request.return_time)
    and (b.pickup_location, b.return_location, b.notes) = (v_pickup_location, v_return_location, v_notes)
    and b.contact_name = v_name and b.contact_phone = v_phone
    and b.with_driver = v_with_driver and b.total = v_total
    and b.status = 'pending' and b.documents_status = 'pending'
    and b.created_at > now() - interval '10 minutes'
    and not exists (select 1 from public.payments p where p.booking_id = b.id)
  order by b.created_at desc
  limit 1;
  if v_existing is not null then
    return public.booking_details(v_existing, true);
  end if;

  insert into public.bookings (
    customer_id, vehicle_id, pickup_location, return_location, pickup_date, pickup_time, return_date,
    return_time, days, daily_rate, vehicle_total, with_driver, driver_rate, driver_total, pickup_area,
    return_area, delivery_fee, collection_fee, total, status, documents_status, notes, pickup_lat, pickup_lng,
    return_lat, return_lng, contact_name, contact_phone
  )
  values (
    v_customer_id,
    v_vehicle.id,
    v_pickup_location,
    v_return_location,
    create_booking_request.pickup_date,
    create_booking_request.pickup_time,
    create_booking_request.return_date,
    create_booking_request.return_time,
    v_days,
    v_vehicle.price_per_day,
    v_vehicle.price_per_day * v_days,
    v_with_driver,
    v_driver_rate,
    v_driver_rate * v_days,
    v_pickup_area,
    v_return_area,
    v_delivery_fee,
    v_collection_fee,
    v_total,
    'pending',
    'pending',
    v_notes,
    create_booking_request.pickup_lat,
    create_booking_request.pickup_lng,
    create_booking_request.return_lat,
    create_booking_request.return_lng,
    v_name,
    v_phone
  )
  returning * into v_booking;

  perform public.attach_booking_documents(v_booking.id, create_booking_request.documents);

  insert into public.activities (type, body, customer_id)
  values ('note', format('Booking request %s sent online for %s.', v_booking.reference, v_vehicle.name), v_customer_id);

  -- A signed-in website customer gets these details filled in next time.
  update public.profiles p set phone = v_phone, license_number = coalesce(v_license, p.license_number)
  where p.id = (select auth.uid());

  return public.booking_details(v_booking.id, true);
end;
$$;

create or replace function public.cancel_own_booking(reference text, email text, reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings := public.find_own_booking(cancel_own_booking.reference, cancel_own_booking.email);
  v_reason text := public.require_text(cancel_own_booking.reason, 'Reason', 2000);
begin
  -- Wait for a payment being recorded at this moment, then look again.
  select * into v_booking from public.bookings b where b.id = v_booking.id for update;
  if v_booking.status not in ('pending', 'approved')
     or exists (select 1 from public.payments p where p.booking_id = v_booking.id) then
    raise exception 'not_cancellable' using detail = 'This booking can no longer be cancelled online.';
  end if;

  update public.bookings b
  set status = 'cancelled', cancelled_by = 'customer', cancellation_reason = v_reason, cancelled_at = now()
  where b.id = v_booking.id;

  insert into public.activities (type, body, customer_id)
  values ('status_change', format('Booking %s cancelled by the customer. Reason: %s', v_booking.reference, v_reason), v_booking.customer_id);

  -- EMAIL TRIGGER GOES HERE: tell the company inbox the customer cancelled, with their reason.
  return public.booking_details(v_booking.id, true);
end;
$$;

-- The contact and review forms, with the limit.
create or replace function public.submit_inquiry(name text, email text, phone text, vehicle_id uuid, message text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lead_id uuid;
  v_message text := public.require_text(submit_inquiry.message, 'Message', 4000);
  v_vehicle_id uuid := submit_inquiry.vehicle_id;
begin
  perform public.limit_requests('inquiry', 20);
  if not exists (select 1 from public.vehicles v where v.id = v_vehicle_id) then
    v_vehicle_id := null;
  end if;

  insert into public.leads (name, email, phone, source, stage, vehicle_interest, message)
  values (
    public.require_text(submit_inquiry.name, 'Name', 200),
    public.require_email(submit_inquiry.email),
    left(trim(coalesce(submit_inquiry.phone, '')), 50),
    'website',
    'new',
    v_vehicle_id,
    v_message
  )
  returning id into v_lead_id;

  insert into public.activities (type, body, lead_id)
  values ('note', format('Website inquiry received: "%s"', v_message), v_lead_id);

  return v_lead_id;
end;
$$;

create or replace function public.submit_review(name text, rating integer, comment text, booking_reference text, photo_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reference text := nullif(upper(trim(coalesce(submit_review.booking_reference, ''))), '');
  v_photo text := nullif(trim(coalesce(submit_review.photo_path, '')), '');
begin
  perform public.limit_requests('review', 20);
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
