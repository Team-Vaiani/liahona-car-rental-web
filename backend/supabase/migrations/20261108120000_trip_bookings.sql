-- Tours & Transfers bookings: customers book and pay for a trip (a transfer, a tour package or the van with
-- driver) on its page, the same way as a car: they send a photo of a valid ID, pay online (or by the
-- company's QR code), staff check the ID (Admin → Sales → Tours), and declining a paid trip refunds it.
--
-- A trip booking is a row in bookings like any other, so the payments, checkout sessions, refunds, emails,
-- the payment deadline and the overdue job all work for it unchanged. What differs:
--
--   * vehicle_id is null and the trip is kept on the booking: trip_id (set to null if the trip is later
--     deleted from the Website editor), and a copy of its name and kind (trip_name, trip_kind), which stay.
--   * pickup_location / pickup_date / pickup_time are where and when the van picks the group up. A transfer
--     also has a drop-off place (return_location); a tour or the van hire ends where it started.
--     return_date and return_time are null.
--   * passengers: how many people are coming.
--   * The price is the trip's price (daily_rate) times days (always 1, except the van hire, which is by the
--     day), kept in vehicle_total and total like a car's. No driver line, no delivery fees.
--   * The customer sends one document, a valid ID (no driver's license or proof of billing: our driver
--     drives).

-- ---------------------------------------------------------------------------
-- The columns
-- ---------------------------------------------------------------------------

alter table public.bookings
  alter column vehicle_id drop not null,
  alter column return_date drop not null,
  alter column return_time drop not null,
  add column trip_id uuid references public.trips (id) on delete set null,
  add column trip_name text check (trip_name is null or char_length(btrim(trip_name)) between 1 and 120),
  add column trip_kind text check (trip_kind is null or trip_kind in ('transfers', 'tours', 'hire')),
  add column passengers integer check (passengers is null or passengers between 1 and 100);

comment on column public.bookings.trip_name is
  'Tours & Transfers bookings: the trip''s name when it was booked (vehicle_id is null). Null for car bookings.';

-- A booking is either for a vehicle type or for a trip.
alter table public.bookings
  add constraint bookings_vehicle_or_trip check ((vehicle_id is null) = (trip_name is not null)),
  add constraint bookings_trip_details check (
    trip_name is null or (trip_kind is not null and passengers is not null and return_date is null and return_time is null
      and not with_driver and driver_rate = 0)
  ),
  drop constraint bookings_return_after_pickup,
  add constraint bookings_return_after_pickup check (
    trip_name is not null
    or (return_date is not null and return_time is not null and (return_date + return_time) > (pickup_date + pickup_time))
  );

create index bookings_trip_id_idx on public.bookings (trip_id);
create index bookings_trip_name_idx on public.bookings ((trip_name is not null));

-- The trip's copy is locked like the price (bookings_before_update locks the rest). trip_id is left out:
-- deleting the trip sets it to null.
create function public.bookings_lock_trip()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.trip_name, new.trip_kind, new.passengers) is distinct from (old.trip_name, old.trip_kind, old.passengers)
     or (new.trip_id is not null and new.trip_id is distinct from old.trip_id) then
    raise exception 'invalid_transition' using detail = 'A booking''s trip and group size cannot be changed.';
  end if;
  return new;
end;
$$;

create trigger bookings_lock_trip before update on public.bookings
  for each row execute function public.bookings_lock_trip();

-- ---------------------------------------------------------------------------
-- Booking details: the vehicle is null for a trip
-- ---------------------------------------------------------------------------

create or replace function public.booking_details(booking_id uuid, include_contact boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'booking', to_jsonb(b) || jsonb_build_object('payment_deadline', public.payment_deadline(b)),
    'vehicle', to_jsonb(v),
    'trip', case when tr.id is null then null else jsonb_build_object('id', tr.id, 'slug', tr.slug) end,
    'customer', case
      when include_contact then to_jsonb(c)
      else jsonb_build_object('id', c.id, 'name', c.name)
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

-- ---------------------------------------------------------------------------
-- Documents: a trip needs only the valid ID
-- ---------------------------------------------------------------------------

-- The same as in …_public_functions.sql, except that a trip booking takes only the valid ID (any other
-- photo sent with it is ignored).
create or replace function public.attach_booking_documents(booking_id uuid, documents jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind public.document_kind;
  v_kinds public.document_kind[];
  v_path text;
begin
  if attach_booking_documents.documents is null or jsonb_typeof(attach_booking_documents.documents) <> 'object' then
    raise exception 'invalid_input' using detail = 'Documents are required.';
  end if;

  v_kinds := case
    when exists (select 1 from public.bookings b where b.id = attach_booking_documents.booking_id and b.trip_name is not null)
      then array['validId']::public.document_kind[]
    else enum_range(null::public.document_kind)
  end;

  delete from public.booking_documents d where d.booking_id = attach_booking_documents.booking_id;

  foreach v_kind in array v_kinds loop
    v_path := attach_booking_documents.documents -> v_kind::text ->> 'path';
    if v_path is null or v_path !~ '^uploads/[0-9a-f-]{36}/[A-Za-z0-9._-]+$' then
      raise exception 'invalid_input' using detail = format('The %s photo is missing.', v_kind);
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'booking-documents' and o.name = v_path) then
      raise exception 'invalid_input' using detail = format('The %s photo was not uploaded.', v_kind);
    end if;
    if exists (select 1 from public.booking_documents d where d.storage_path = v_path) then
      raise exception 'invalid_input' using detail = format('The %s photo belongs to another booking.', v_kind);
    end if;
    insert into public.booking_documents (booking_id, kind, storage_path, file_name)
    values (
      attach_booking_documents.booking_id,
      v_kind,
      v_path,
      left(coalesce(attach_booking_documents.documents -> v_kind::text ->> 'fileName', ''), 255)
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Booking a trip
-- ---------------------------------------------------------------------------

-- The website's "Book now" on a trip's page. Like create_booking_request: the price comes from the trip as
-- it is now (never from the browser) and must equal expected_total, the customer is reused by email, the
-- valid ID photo is attached, and the request waits for payment (then the ID check). `days` counts only for
-- the van hire (by the day); `dropoff_location` only for a transfer.
create function public.create_trip_booking(
  trip_slug text,
  pickup_location text,
  dropoff_location text,
  pickup_date date,
  pickup_time time,
  days integer,
  passengers integer,
  customer_name text,
  customer_email text,
  customer_phone text,
  notes text,
  documents jsonb,
  expected_total integer,
  pickup_lat double precision default null,
  pickup_lng double precision default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip public.trips;
  v_email text := public.require_email(create_trip_booking.customer_email);
  v_phone text := public.require_text(create_trip_booking.customer_phone, 'Phone', 50);
  v_pickup text := public.require_text(create_trip_booking.pickup_location, 'Pick-up place', 1000);
  v_dropoff text;
  v_days integer;
  v_total integer;
  v_customer_id uuid;
  v_booking public.bookings;
begin
  select * into v_trip from public.trips tr where tr.slug = lower(trim(coalesce(create_trip_booking.trip_slug, '')));
  -- A hidden trip, or one without a price (ask us), cannot be booked online.
  if not found or not v_trip.published or v_trip.price <= 0 then
    raise exception 'not_found' using detail = 'This trip cannot be booked online.';
  end if;

  if create_trip_booking.pickup_date is null or create_trip_booking.pickup_time is null then
    raise exception 'invalid_input' using detail = 'The date and pick-up time are required.';
  end if;
  if create_trip_booking.pickup_date < public.manila_today() then
    raise exception 'invalid_input' using detail = 'The date is in the past.';
  end if;
  if create_trip_booking.passengers is null or create_trip_booking.passengers not between 1 and 100 then
    raise exception 'invalid_input' using detail = 'The number of passengers must be 1 to 100.';
  end if;

  v_days := case when v_trip.kind = 'hire' then coalesce(create_trip_booking.days, 0) else 1 end;
  if v_days not between 1 and 30 then
    raise exception 'invalid_input' using detail = 'The van can be hired for 1 to 30 days.';
  end if;

  v_dropoff := case
    when v_trip.kind = 'transfers' then public.require_text(create_trip_booking.dropoff_location, 'Drop-off place', 1000)
    else v_pickup
  end;

  v_total := v_trip.price * v_days;
  if create_trip_booking.expected_total is distinct from v_total then
    raise exception 'price_changed' using detail = 'The price has changed.';
  end if;

  insert into public.customers as c (name, email, phone)
  values (public.require_text(create_trip_booking.customer_name, 'Name', 200), v_email, v_phone)
  on conflict on constraint customers_email_key do update set phone = excluded.phone
  returning c.id into v_customer_id;

  insert into public.bookings (
    customer_id, vehicle_id, trip_id, trip_name, trip_kind, passengers, pickup_location, return_location,
    pickup_date, pickup_time, return_date, return_time, days, daily_rate, vehicle_total, with_driver,
    driver_rate, driver_total, delivery_fee, collection_fee, total, status, documents_status, notes,
    pickup_lat, pickup_lng
  )
  values (
    v_customer_id,
    null,
    v_trip.id,
    v_trip.name,
    v_trip.kind,
    create_trip_booking.passengers,
    v_pickup,
    v_dropoff,
    create_trip_booking.pickup_date,
    create_trip_booking.pickup_time,
    null,
    null,
    v_days,
    v_trip.price,
    v_total,
    false,
    0,
    0,
    0,
    0,
    v_total,
    'pending',
    'pending',
    left(trim(coalesce(create_trip_booking.notes, '')), 4000),
    case when create_trip_booking.pickup_lng is null then null else create_trip_booking.pickup_lat end,
    case when create_trip_booking.pickup_lat is null then null else create_trip_booking.pickup_lng end
  )
  returning * into v_booking;

  perform public.attach_booking_documents(v_booking.id, create_trip_booking.documents);

  insert into public.activities (type, body, customer_id)
  values ('note', format('Trip booking %s sent online for %s.', v_booking.reference, v_trip.name), v_customer_id);

  update public.profiles p set phone = v_phone where p.id = (select auth.uid());

  return public.booking_details(v_booking.id, true);
end;
$$;

grant execute on function public.create_trip_booking(
  text, text, text, date, time, integer, integer, text, text, text, text, jsonb, integer, double precision, double precision
) to anon, authenticated;
