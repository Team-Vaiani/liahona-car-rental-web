-- Delivery and collection fees by area, worked out with PostGIS from where the customer put the pin.
--
-- The company brings the car to the pick-up place (delivery) and fetches it from the return place
-- (collection). Each has a flat fee by area:
--
--   Iloilo City                    delivery ₱300, collection ₱300
--   Iloilo International Airport   delivery ₱600, collection ₱600
--
-- Staff change the fees on the website's Pricing page. A pin outside both areas, or a place typed
-- without a pin, adds no fee: the booking shows it so staff can arrange it with the customer.
--
-- The areas are outlines (MultiPolygons, WGS 84) from OpenStreetMap, © OpenStreetMap contributors,
-- ODbL 1.0 (https://www.openstreetmap.org/copyright):
--   * Iloilo City: the city's administrative boundary (relation 3499101), simplified to about 20 m.
--   * The airport: its grounds (way 169802570, in Cabatuan, outside the city), plus 1 km around them,
--     so the terminal's surroundings count as "at the airport".
-- When the two overlap, the airport wins (priority).

create schema if not exists extensions;
create extension if not exists postgis with schema extensions;

create table public.delivery_zones (
  id text primary key check (id ~ '^[a-z_]+$' and id <> 'outside'),
  name text not null check (length(trim(name)) > 0),
  -- Bringing the car to a pick-up place in this area, and fetching it from a return place here.
  delivery_fee integer not null check (delivery_fee >= 0),
  collection_fee integer not null check (collection_fee >= 0),
  -- Lower wins where areas overlap.
  priority integer not null default 0,
  area extensions.geometry(MultiPolygon, 4326) not null,
  updated_at timestamptz not null default now()
);

create index delivery_zones_area_idx on public.delivery_zones using gist (area);

create trigger delivery_zones_set_updated_at before update on public.delivery_zones
  for each row execute function public.set_updated_at();

insert into public.delivery_zones (id, name, delivery_fee, collection_fee, priority, area) values
  ('airport', 'Iloilo International Airport', 600, 600, 1,
    extensions.st_multi(extensions.st_buffer(
      extensions.st_setsrid(extensions.st_geomfromgeojson('{"type":"MultiPolygon","coordinates":[[[[122.48449,10.81957],[122.48841,10.8182],[122.48871,10.81902],[122.48875,10.81902],[122.48905,10.81986],[122.48973,10.81961],[122.4898,10.81961],[122.49079,10.81925],[122.49173,10.82182],[122.49461,10.82959],[122.49618,10.82901],[122.49619,10.82905],[122.49621,10.8291],[122.49622,10.82912],[122.49624,10.82916],[122.49628,10.82914],[122.49631,10.82913],[122.49712,10.82883],[122.49715,10.82884],[122.49716,10.82885],[122.49744,10.8296],[122.49744,10.82962],[122.49744,10.82964],[122.49743,10.82965],[122.49722,10.82972],[122.4972,10.82972],[122.49718,10.82971],[122.49718,10.82969],[122.49714,10.82971],[122.49711,10.82972],[122.49706,10.82974],[122.49707,10.82978],[122.49708,10.82981],[122.49709,10.82983],[122.4971,10.82986],[122.49692,10.82997],[122.49691,10.83001],[122.49705,10.83039],[122.49706,10.83041],[122.49714,10.83064],[122.49714,10.83067],[122.49729,10.83061],[122.49724,10.83048],[122.49733,10.83045],[122.49729,10.83036],[122.49732,10.83035],[122.49736,10.83034],[122.49745,10.83057],[122.49762,10.83102],[122.49778,10.83145],[122.49787,10.8317],[122.49785,10.83171],[122.49779,10.83173],[122.49776,10.83164],[122.49768,10.83167],[122.49766,10.83162],[122.49764,10.83157],[122.49748,10.83163],[122.49749,10.83166],[122.4975,10.83172],[122.49771,10.83228],[122.49773,10.83228],[122.49773,10.83231],[122.49776,10.83236],[122.49802,10.83226],[122.49805,10.83225],[122.49807,10.83225],[122.49809,10.83225],[122.4981,10.83226],[122.49819,10.83251],[122.4982,10.83253],[122.4982,10.83255],[122.49819,10.83256],[122.49818,10.83258],[122.49819,10.83261],[122.4982,10.83264],[122.49822,10.83263],[122.49824,10.83263],[122.49844,10.83315],[122.49853,10.83343],[122.49853,10.83346],[122.49853,10.83348],[122.49852,10.83349],[122.49853,10.83352],[122.49854,10.83354],[122.49855,10.83353],[122.49857,10.83354],[122.49859,10.83356],[122.49872,10.8339],[122.49872,10.83392],[122.49871,10.83393],[122.49868,10.83394],[122.49869,10.83399],[122.4987,10.83402],[122.49874,10.83411],[122.49853,10.83418],[122.49858,10.83432],[122.49863,10.83446],[122.49864,10.83448],[122.49875,10.83477],[122.49876,10.83479],[122.49877,10.83483],[122.49878,10.83487],[122.49879,10.8349],[122.49683,10.8356],[122.49976,10.84351],[122.49988,10.84386],[122.49816,10.84447],[122.50092,10.85194],[122.49989,10.85231],[122.49715,10.84486],[122.49612,10.8452],[122.49572,10.8441],[122.49501,10.84373],[122.49477,10.84155],[122.49259,10.83564],[122.49171,10.83597],[122.49141,10.83513],[122.49226,10.83483],[122.48731,10.82144],[122.48542,10.82213],[122.48449,10.81957]]]]}'), 4326)::extensions.geography, 1000
    )::extensions.geometry)),
  ('city', 'Iloilo City', 300, 300, 2,
    extensions.st_setsrid(extensions.st_geomfromgeojson('{"type":"MultiPolygon","coordinates":[[[[122.48796,10.63932],[122.51735,10.64912],[122.53696,10.65946],[122.54863,10.67249],[122.55507,10.67537],[122.56196,10.67778],[122.56767,10.67888],[122.57236,10.67748],[122.57774,10.67527],[122.58644,10.67933],[122.59326,10.68519],[122.59811,10.68769],[122.60137,10.6954],[122.6034,10.70881],[122.60755,10.72213],[122.61435,10.73602],[122.61716,10.75077],[122.60695,10.75197],[122.59534,10.76003],[122.59419,10.76054],[122.58704,10.76737],[122.58793,10.76831],[122.58764,10.76901],[122.58656,10.76976],[122.58723,10.77044],[122.58719,10.77115],[122.58638,10.77188],[122.58629,10.77255],[122.58477,10.77305],[122.58379,10.77287],[122.58278,10.77187],[122.58157,10.77236],[122.58085,10.77203],[122.58029,10.77279],[122.57912,10.77355],[122.5768,10.77772],[122.57126,10.78119],[122.56489,10.7735],[122.56008,10.76588],[122.55339,10.76289],[122.55074,10.76204],[122.54786,10.75847],[122.54694,10.75781],[122.54631,10.75776],[122.54385,10.75986],[122.54252,10.76023],[122.54159,10.75996],[122.53987,10.7569],[122.54231,10.75548],[122.54269,10.75449],[122.54239,10.75366],[122.53997,10.74906],[122.53711,10.74867],[122.53728,10.74769],[122.53759,10.74746],[122.53743,10.74714],[122.53784,10.74661],[122.53715,10.74602],[122.53732,10.74542],[122.53233,10.73857],[122.53338,10.73793],[122.53286,10.73731],[122.52768,10.73802],[122.51727,10.74156],[122.51308,10.73954],[122.51342,10.73918],[122.51363,10.73782],[122.5147,10.73714],[122.51472,10.73656],[122.51608,10.73514],[122.51543,10.73326],[122.51593,10.7326],[122.51585,10.7315],[122.51674,10.73],[122.5164,10.72925],[122.51675,10.72893],[122.51703,10.72694],[122.51777,10.72659],[122.51783,10.72466],[122.51859,10.72414],[122.51834,10.72313],[122.51894,10.72286],[122.51958,10.72315],[122.52003,10.72215],[122.52123,10.72133],[122.52066,10.72044],[122.52108,10.71968],[122.52106,10.71781],[122.52183,10.71678],[122.52267,10.71626],[122.52333,10.71452],[122.52414,10.71414],[122.52413,10.7132],[122.5235,10.71296],[122.5235,10.71205],[122.52237,10.7117],[122.52323,10.71095],[122.52244,10.71101],[122.52199,10.71065],[122.52284,10.71042],[122.52289,10.71016],[122.52162,10.7099],[122.51931,10.70822],[122.51915,10.70754],[122.51863,10.70747],[122.5192,10.70675],[122.51843,10.70568],[122.5186,10.70501],[122.51801,10.7051],[122.51767,10.70602],[122.51727,10.70547],[122.51684,10.70606],[122.51641,10.70533],[122.517,10.70452],[122.51605,10.70485],[122.5143,10.70333],[122.51457,10.7008],[122.51595,10.70017],[122.51607,10.69972],[122.51539,10.69905],[122.51352,10.70002],[122.51313,10.69974],[122.51363,10.69849],[122.51489,10.69795],[122.51496,10.69763],[122.51423,10.69754],[122.51157,10.69822],[122.51096,10.69803],[122.51095,10.69752],[122.51171,10.69638],[122.51324,10.69624],[122.51374,10.69587],[122.51274,10.69514],[122.51153,10.69501],[122.51094,10.6946],[122.51172,10.69271],[122.51272,10.69165],[122.51245,10.69123],[122.51068,10.69115],[122.50941,10.69151],[122.5069,10.69441],[122.5059,10.69418],[122.50501,10.69352],[122.50378,10.69333],[122.50279,10.69347],[122.50024,10.69458],[122.49873,10.6948],[122.49692,10.68589],[122.49462,10.68155],[122.48796,10.63932]]]]}'), 4326));

-- Everyone reads the areas and fees (the booking form shows the fee); Pricing changes the fees.
alter table public.delivery_zones enable row level security;
create policy "Anyone reads delivery zones" on public.delivery_zones
  for select to anon, authenticated using (true);
create policy "Pricing changes delivery fees" on public.delivery_zones
  for update to authenticated
  using ((select public.staff_can('{pricing}'))) with check ((select public.staff_can('{pricing}')));

grant select on public.delivery_zones to anon, authenticated;
grant update (delivery_fee, collection_fee) on public.delivery_zones to authenticated;
grant all on public.delivery_zones to service_role;

-- ---------------------------------------------------------------------------
-- Which area a spot is in
-- ---------------------------------------------------------------------------

-- The area containing a spot (the first by priority), or null: outside every area, or no spot given.
create function public.delivery_zone_at_point(lat double precision, lng double precision)
returns public.delivery_zones
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_zone public.delivery_zones;
begin
  if delivery_zone_at_point.lat is null or delivery_zone_at_point.lng is null then
    return null;
  end if;
  if delivery_zone_at_point.lat not between -90 and 90 or delivery_zone_at_point.lng not between -180 and 180 then
    raise exception 'invalid_input' using detail = 'That spot is not on the map.';
  end if;
  select * into v_zone from public.delivery_zones z
  where extensions.st_intersects(
    z.area,
    extensions.st_setsrid(extensions.st_makepoint(delivery_zone_at_point.lng, delivery_zone_at_point.lat), 4326)
  )
  order by z.priority, z.id
  limit 1;
  return v_zone;
end;
$$;

-- For the booking form: the area of a spot and its fees, without the outline.
--   { "area": "city" | "airport" | "outside", "name": ..., "delivery_fee": ..., "collection_fee": ... }
create function public.delivery_quote(lat double precision, lng double precision)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when delivery_quote.lat is null or delivery_quote.lng is null then null
    when z.id is null then jsonb_build_object('area', 'outside', 'name', null, 'delivery_fee', 0, 'collection_fee', 0)
    else jsonb_build_object('area', z.id, 'name', z.name, 'delivery_fee', z.delivery_fee, 'collection_fee', z.collection_fee)
  end
  from public.delivery_zone_at_point(delivery_quote.lat, delivery_quote.lng) z;
$$;

-- ---------------------------------------------------------------------------
-- Bookings keep the areas and fees they were made with
-- ---------------------------------------------------------------------------

alter table public.bookings
  -- 'city', 'airport', 'outside' (a pin outside every area), or null (no pin: a typed place).
  add column pickup_area text check (pickup_area ~ '^[a-z_]+$'),
  add column return_area text check (return_area ~ '^[a-z_]+$'),
  add column delivery_fee integer not null default 0 check (delivery_fee >= 0),
  add column collection_fee integer not null default 0 check (collection_fee >= 0);

alter table public.bookings drop constraint bookings_price_adds_up;
alter table public.bookings add constraint bookings_price_adds_up check (
  vehicle_total = daily_rate * days
  and driver_total = driver_rate * days
  and total = vehicle_total + driver_total + delivery_fee + collection_fee
);

-- Like the rest of the price, the fees are locked once the booking is made.
create function public.bookings_lock_delivery()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.pickup_area, new.return_area, new.delivery_fee, new.collection_fee)
     is distinct from (old.pickup_area, old.return_area, old.delivery_fee, old.collection_fee) then
    raise exception 'invalid_transition' using detail = 'A booking''s delivery and collection fees cannot be changed.';
  end if;
  return new;
end;
$$;

create trigger bookings_lock_delivery before update on public.bookings
  for each row execute function public.bookings_lock_delivery();

-- ---------------------------------------------------------------------------
-- create_booking_request: the same as before, plus the pins of the pick-up and return places
-- (pickup_lat/lng, return_lat/lng, from the map on the booking form; null for a typed place), which
-- add the delivery and collection fees to the total.
-- ---------------------------------------------------------------------------

drop function public.create_booking_request(uuid, text, text, date, time, date, time, boolean, text, text, text, text, text, jsonb, integer);

create function public.create_booking_request(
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
    return_area, delivery_fee, collection_fee, total, status, documents_status, notes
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
    left(trim(coalesce(create_booking_request.notes, '')), 4000)
  )
  returning * into v_booking;

  perform public.attach_booking_documents(v_booking.id, create_booking_request.documents);

  insert into public.activities (type, body, customer_id)
  values ('note', format('Booking request %s sent online for %s.', v_booking.reference, v_vehicle.name), v_customer_id);

  -- A signed-in website customer gets these details filled in next time.
  update public.profiles p set phone = v_phone, license_number = v_license
  where p.id = (select auth.uid());

  -- EMAIL TRIGGER GOES HERE (e.g. a database webhook to an edge function): requestReceivedEmail to the
  -- customer and staffNewRequestEmail to the company inbox (templates in frontend/src/emails).
  return public.booking_details(v_booking.id, true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------

revoke execute on function public.delivery_zone_at_point(double precision, double precision) from public, anon, authenticated;
grant execute on function
  public.delivery_quote(double precision, double precision),
  public.create_booking_request(uuid, text, text, date, time, date, time, boolean, text, text, text, text, text, jsonb, integer, double precision, double precision, double precision, double precision)
to anon, authenticated;
