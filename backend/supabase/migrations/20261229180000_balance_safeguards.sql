-- Balances of "Pay at pick-up" bookings.
--
--  * Staff record a balance with receive_balance: only what they saw on the page, only while it is due. Before,
--    an old page could mark the balance of a cancelled booking as received, or record a larger balance than the
--    customer paid when the booking had just been extended.
--  * change_booking (the same function as in …_follow_rental_terms.sql, plus two rules): a booking that is made
--    longer again after its down payment covered a shorter one has a balance again, and dates have a limit.
--  * Customers can read the vehicles they booked, also ones taken off the website since: their bookings
--    disappeared from My Bookings.
--
-- Apply this BEFORE deploying the website: "Mark Balance Received" calls receive_balance.

create function public.receive_balance(booking_id uuid, amount integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_payment public.payments;
begin
  if not public.staff_has('{manage_bookings}') then
    raise exception 'forbidden' using errcode = '42501', detail = 'Recording payments needs the Manage bookings permission.';
  end if;
  -- The booking first, then its payment, like every other function, so two of them never wait for each other.
  select * into v_booking from public.bookings b where b.id = receive_balance.booking_id for update;
  select * into v_payment from public.payments p where p.booking_id = v_booking.id for update;
  if v_payment.id is null or v_payment.status <> 'pending' or v_booking.status = 'cancelled'
     or receive_balance.amount is distinct from v_payment.amount - coalesce(v_payment.down_payment_amount, 0) then
    raise exception 'not_payable' using detail = 'This balance is not waiting to be paid.';
  end if;
  update public.payments p set status = 'paid' where p.id = v_payment.id;
  insert into public.activities (type, body, customer_id, author_id)
  values ('note', format('Balance of PHP %s received for booking %s.', receive_balance.amount, v_booking.reference),
    v_booking.customer_id, (select auth.uid()));
end;
$$;

revoke execute on function public.receive_balance(uuid, integer) from public, anon;
grant execute on function public.receive_balance(uuid, integer) to authenticated;

create or replace function public.change_booking(
  booking_id uuid,
  vehicle_id uuid,
  pickup_date date,
  pickup_time time,
  return_date date,
  return_time time,
  charge integer,
  note text default '',
  keep_rate boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_payment public.payments;
  v_vehicle public.vehicles;
  v_old_pickup timestamp;
  v_old_return timestamp;
  v_new_pickup timestamp := change_booking.pickup_date + change_booking.pickup_time;
  v_new_return timestamp := change_booking.return_date + change_booking.return_time;
  v_charge integer := coalesce(change_booking.charge, 0);
  v_days integer;
  v_rate integer;
  v_price_change integer;
  v_total integer;
begin
  if not public.staff_has('{manage_bookings}') then
    raise exception 'forbidden' using errcode = '42501', detail = 'Changing bookings needs the Manage bookings permission.';
  end if;
  select * into v_booking from public.bookings b where b.id = change_booking.booking_id for update;
  if not found then
    raise exception 'not_found' using detail = 'Booking not found.';
  end if;
  if v_booking.vehicle_id is null or v_booking.status not in ('confirmed', 'active') then
    raise exception 'invalid_transition' using detail = 'Only a confirmed booking or a rental under way can be changed.';
  end if;
  v_old_pickup := v_booking.pickup_date + v_booking.pickup_time;
  v_old_return := v_booking.return_date + v_booking.return_time;

  if v_new_pickup is null or v_new_return is null or v_new_return <= v_new_pickup then
    raise exception 'invalid_input' using detail = 'The return must come after the pick-up.';
  end if;
  if v_new_return > v_new_pickup + interval '2 years' or change_booking.pickup_date > public.manila_today() + 730 then
    raise exception 'invalid_input' using detail = 'These dates are too far ahead.';
  end if;
  if v_charge not between 0 and 10000000 then
    raise exception 'invalid_input' using detail = 'The additional charge is not valid.';
  end if;
  if (v_new_pickup, v_new_return, change_booking.vehicle_id) is not distinct from (v_old_pickup, v_old_return, v_booking.vehicle_id) then
    raise exception 'invalid_input' using detail = 'Nothing was changed.';
  end if;
  if v_booking.status = 'active' and (v_new_pickup, change_booking.vehicle_id) is distinct from (v_old_pickup, v_booking.vehicle_id) then
    raise exception 'invalid_transition' using detail = 'Only the return can change once the rental has started.';
  end if;
  if v_new_pickup <> v_old_pickup and change_booking.pickup_date < public.manila_today() then
    raise exception 'invalid_input' using detail = 'The pick-up date is in the past.';
  end if;
  select * into v_vehicle from public.vehicles v where v.id = change_booking.vehicle_id;
  if not found or (v_vehicle.id <> v_booking.vehicle_id and v_vehicle.status <> 'available') then
    raise exception 'invalid_input' using detail = 'This vehicle cannot be booked.';
  end if;
  if v_booking.with_driver and not public.offers_driver(v_vehicle.category) then
    raise exception 'invalid_input' using detail = 'This vehicle does not come with a driver.';
  end if;

  select * into v_payment from public.payments p where p.booking_id = v_booking.id for update;
  v_days := public.rental_days(change_booking.pickup_date, change_booking.pickup_time, change_booking.return_date, change_booking.return_time);
  v_rate := case when v_vehicle.id = v_booking.vehicle_id or coalesce(change_booking.keep_rate, false)
    then v_booking.daily_rate else v_vehicle.price_per_day end;
  v_price_change := (v_rate + v_booking.driver_rate) * v_days - v_booking.vehicle_total - v_booking.driver_total;
  v_total := v_booking.total + v_price_change + v_charge;
  if v_payment.status = 'pending' then
    -- A down payment that covers the new price leaves no balance.
    update public.payments p
    set amount = greatest(v_total, coalesce(p.down_payment_amount, 0)),
        status = case when p.down_payment_amount >= v_total then 'paid' else p.status end
    where p.id = v_payment.id;
  -- An earlier change left no balance because the down payment covered the price. It no longer does, so there
  -- is a balance again, to pay before the vehicle is released (Rental Terms 3.1 B (c)).
  elsif v_booking.status = 'confirmed' and v_payment.status = 'paid'
     and v_payment.down_payment_amount = v_payment.amount and v_total > v_payment.amount then
    update public.payments p set amount = v_total, status = 'pending' where p.id = v_payment.id;
  end if;

  insert into public.booking_changes (booking_id, old_vehicle_id, new_vehicle_id, old_pickup, new_pickup, old_return,
    new_return, old_days, new_days, price_change, charge, note, author_id)
  values (v_booking.id, v_booking.vehicle_id, v_vehicle.id, v_old_pickup, v_new_pickup, v_old_return, v_new_return,
    v_booking.days, v_days, v_price_change, v_charge, left(trim(coalesce(change_booking.note, '')), 2000), (select auth.uid()));

  perform set_config('app.booking_change', v_booking.id::text, true);
  update public.bookings b
  set vehicle_id = v_vehicle.id,
      pickup_date = change_booking.pickup_date, pickup_time = change_booking.pickup_time,
      return_date = change_booking.return_date, return_time = change_booking.return_time,
      days = v_days, daily_rate = v_rate, vehicle_total = v_rate * v_days, driver_total = b.driver_rate * v_days,
      extra_charges = b.extra_charges + v_charge, total = v_total
  where b.id = v_booking.id;
  perform set_config('app.booking_change', '', true);

  insert into public.activities (type, body, customer_id, author_id)
  values ('note', format('Booking %s changed: %s, %s to %s (%s days). Additional charge: PHP %s. Total: PHP %s, was PHP %s.', v_booking.reference, v_vehicle.name,
    to_char(v_new_pickup, 'YYYY-MM-DD HH24:MI'), to_char(v_new_return, 'YYYY-MM-DD HH24:MI'), v_days, v_charge, v_total, v_booking.total),
    v_booking.customer_id, (select auth.uid()));
  return public.booking_details(v_booking.id, true);
end;
$$;

-- Customers see the vehicle of their own bookings, also once it is no longer listed.
create policy "Customers read vehicles they booked" on public.vehicles
  for select to authenticated
  using (id in (select b.vehicle_id from public.bookings b where b.customer_id in (select public.current_customer_ids())));
