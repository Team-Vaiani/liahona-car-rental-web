-- The pins customers put on the map for the pick-up and return places, kept on the booking so staff
-- see the exact spot (Admin → Bookings → a booking), not only the address text.
--
-- create_booking_request already receives the pins (they decide the delivery fees, see
-- …_delivery_zones.sql); now it keeps them too. Null for a place typed without a pin, for bookings
-- staff enter by hand, and for bookings made before this.

alter table public.bookings
  add column pickup_lat double precision check (pickup_lat between -90 and 90),
  add column pickup_lng double precision check (pickup_lng between -180 and 180),
  add column return_lat double precision check (return_lat between -90 and 90),
  add column return_lng double precision check (return_lng between -180 and 180),
  add constraint bookings_pickup_pin_pair check ((pickup_lat is null) = (pickup_lng is null)),
  add constraint bookings_return_pin_pair check ((return_lat is null) = (return_lng is null));

-- The fees were worked out from the pins, so the pins are locked with them.
create or replace function public.bookings_lock_delivery()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.pickup_area, new.return_area, new.delivery_fee, new.collection_fee,
      new.pickup_lat, new.pickup_lng, new.return_lat, new.return_lng)
     is distinct from (old.pickup_area, old.return_area, old.delivery_fee, old.collection_fee,
      old.pickup_lat, old.pickup_lng, old.return_lat, old.return_lng) then
    raise exception 'invalid_transition' using detail = 'A booking''s delivery and collection fees and pins cannot be changed.';
  end if;
  return new;
end;
$$;

-- The same as in …_delivery_zones.sql, and it saves the pins on the booking.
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
  v_license text := public.require_text(create_booking_request.license_number, 'Driver''s license number', 50);
  v_days integer;
  v_with_driver boolean;
  v_driver_rate integer;
  v_total integer;
  v_customer_id uuid;
  v_booking public.bookings;
  v_pickup_zone public.delivery_zones;
  v_return_zone public.delivery_zones;
  v_pickup_area text;
  v_return_area text;
  v_delivery_fee integer;
  v_collection_fee integer;
begin
  select * into v_vehicle from public.vehicles v where v.id = create_booking_request.vehicle_id;
  -- Only a vehicle's own status stops it being booked; there is no availability check by date.
  if not found or v_vehicle.status <> 'available' then
    raise exception 'not_found' using detail = 'This vehicle cannot be booked.';
  end if;

  if create_booking_request.pickup_date is null or create_booking_request.pickup_time is null
     or create_booking_request.return_date is null or create_booking_request.return_time is null then
    raise exception 'invalid_input' using detail = 'Pick-up and return dates and times are required.';
  end if;
  if create_booking_request.pickup_date < public.manila_today() then
    raise exception 'invalid_input' using detail = 'The pick-up date is in the past.';
  end if;
  if (create_booking_request.return_date + create_booking_request.return_time)
     <= (create_booking_request.pickup_date + create_booking_request.pickup_time) then
    raise exception 'invalid_input' using detail = 'The return must come after the pick-up.';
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

  -- Reuse the customer if this email is already known (updating their phone and license); otherwise create one.
  insert into public.customers as c (name, email, phone, license_number)
  values (public.require_text(create_booking_request.customer_name, 'Name', 200), v_email, v_phone, v_license)
  on conflict on constraint customers_email_key
    do update set phone = excluded.phone, license_number = excluded.license_number
  returning c.id into v_customer_id;

  insert into public.bookings (
    customer_id, vehicle_id, pickup_location, return_location, pickup_date, pickup_time, return_date,
    return_time, days, daily_rate, vehicle_total, with_driver, driver_rate, driver_total, pickup_area,
    return_area, delivery_fee, collection_fee, total, status, documents_status, notes, pickup_lat, pickup_lng,
    return_lat, return_lng
  )
  values (
    v_customer_id,
    v_vehicle.id,
    public.require_text(create_booking_request.pickup_location, 'Pick-up location', 1000),
    public.require_text(create_booking_request.return_location, 'Return location', 1000),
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
    left(trim(coalesce(create_booking_request.notes, '')), 4000),
    create_booking_request.pickup_lat,
    create_booking_request.pickup_lng,
    create_booking_request.return_lat,
    create_booking_request.return_lng
  )
  returning * into v_booking;

  perform public.attach_booking_documents(v_booking.id, create_booking_request.documents);

  insert into public.activities (type, body, customer_id)
  values ('note', format('Booking request %s sent online for %s.', v_booking.reference, v_vehicle.name), v_customer_id);

  -- A signed-in website customer gets these details filled in next time.
  update public.profiles p set phone = v_phone, license_number = v_license
  where p.id = (select auth.uid());

  return public.booking_details(v_booking.id, true);
end;
$$;
