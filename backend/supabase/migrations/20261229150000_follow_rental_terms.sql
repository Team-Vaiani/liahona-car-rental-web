-- The booking system follows the Rental Terms (frontend/src/content/legal.ts):
--   3.1 / 4.1 / 4.2  the customer cancels: 20% of the total is kept, the rest of what they paid goes back
--   3.1 B (c), (d)   the balance is paid before the vehicle is released, or the booking may be cancelled
--                    and the down payment kept
--   3.2              one month or longer: arranged with staff (security deposit, long-term agreement)
--   4.3              a no-show: nothing is refunded, unless staff make an exception
--   4.4, 7.2, 7.3    staff change the dates or the vehicle, or extend a rental: the price follows the
--                    vehicle and the number of days, up or down, and staff can add another charge
--   4.5              the company cancels: everything paid goes back
--   22               when the customer agreed to the terms is kept

alter table public.settings
  add column cancellation_fee_rate numeric(4, 3) not null default 0.20 check (cancellation_fee_rate between 0 and 1);

alter table public.bookings
  add column terms_accepted_at timestamptz,
  add column extra_charges integer not null default 0 check (extra_charges >= 0),
  -- Why a booking with a payment was cancelled, which decides the refund. Null when nothing was paid.
  add column cancellation_kind text check (cancellation_kind in ('customer', 'company', 'no_show', 'balance_unpaid'));

alter table public.bookings drop constraint bookings_price_adds_up;
alter table public.bookings add constraint bookings_price_adds_up check (
  vehicle_total = daily_rate * days
  and driver_total = driver_rate * days
  and total = vehicle_total + driver_total + delivery_fee + collection_fee + extra_charges
);

-- What can still be refunded through the gateway, once staff have received or refunded money by hand or sent
-- part of it back (null: all that was paid online).
alter table public.payments add column online_left integer check (online_left >= 0);

-- Approved changes to a booking. The price follows the vehicle and the number of days.
create table public.booking_changes (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  old_vehicle_id uuid references public.vehicles (id) on delete set null,
  new_vehicle_id uuid references public.vehicles (id) on delete set null,
  old_pickup timestamp not null,
  new_pickup timestamp not null,
  old_return timestamp not null,
  new_return timestamp not null,
  old_days integer not null,
  new_days integer not null,
  -- From the vehicle's daily rate and the number of days: negative when the booking got cheaper.
  price_change integer not null default 0,
  -- Anything else staff agreed with the customer.
  charge integer not null default 0 check (charge >= 0),
  note text not null default '',
  author_id uuid references public.staff (id) on delete set null,
  created_at timestamptz not null default now()
);
create index booking_changes_booking_id_idx on public.booking_changes (booking_id);

alter table public.booking_changes enable row level security;
create policy "Review bookings reads booking changes" on public.booking_changes
  for select to authenticated using ((select public.staff_has('{review_bookings}')));
revoke all on public.booking_changes from anon, authenticated;
grant select on public.booking_changes to authenticated;
grant all on public.booking_changes to service_role;

-- ---------------------------------------------------------------------------
-- Status flow: the same function as in …_documents_self_drive_only.sql, plus the two rules marked below
-- ---------------------------------------------------------------------------

create or replace function public.bookings_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- The price is locked when the booking is made.
  -- change_booking (below) is the one way to change the dates or the vehicle, for an approved request.
  if coalesce(current_setting('app.booking_change', true), '') <> new.id::text and (new.customer_id, new.vehicle_id, new.reference, new.pickup_date, new.pickup_time, new.return_date,
      new.return_time, new.days, new.daily_rate, new.vehicle_total, new.with_driver, new.driver_rate,
      new.driver_total, new.extra_charges, new.total, new.created_at, new.terms_accepted_at)
     is distinct from
     (old.customer_id, old.vehicle_id, old.reference, old.pickup_date, old.pickup_time, old.return_date,
      old.return_time, old.days, old.daily_rate, old.vehicle_total, old.with_driver, old.driver_rate,
      old.driver_total, old.extra_charges, old.total, old.created_at, old.terms_accepted_at) then
    raise exception 'invalid_transition' using detail = 'A booking''s vehicle, dates and price cannot be changed.';
  end if;

  -- Documents are checked once, while the booking is pending. Verifying them approves the booking, or
  -- confirms it straight away when it is already paid; rejected ones go back to pending only when the
  -- customer sends new photos.
  if new.documents_status is distinct from old.documents_status then
    if old.status <> 'pending' or (old.documents_status is distinct from 'pending' and new.documents_status is distinct from 'pending') then
      raise exception 'invalid_transition' using detail = 'These documents have already been checked.';
    end if;
    if new.documents_status = 'verified' and new.status = 'pending' then
      new.status := case when public.booking_is_paid(new.id) then 'confirmed' else 'approved' end;
      new.approved_at := coalesce(new.approved_at, now());
    end if;
    if new.documents_status = 'rejected' then
      if not exists (select 1 from public.booking_documents where booking_id = new.id) then
        raise exception 'invalid_transition' using detail = 'This booking has no documents to reject. Decline it instead.';
      end if;
      if new.rejection_reason is null or length(trim(new.rejection_reason)) = 0 then
        raise exception 'invalid_transition' using detail = 'Give the customer a reason for rejecting the documents.';
      end if;
    else
      new.rejection_reason := null;
    end if;
  end if;

  if new.status is distinct from old.status then
    if not public.booking_transition_allowed(old.status, new.status) then
      raise exception 'invalid_transition'
        using detail = format('A booking cannot move from %s to %s.', old.status, new.status);
    end if;

    -- Approved only by verifying the documents (or approving a booking without documents).
    if new.status = 'approved' then
      if new.documents_status is distinct from 'verified' then
        raise exception 'invalid_transition' using detail = 'Verify the documents to approve a booking.';
      end if;
      new.approved_at := coalesce(new.approved_at, now());
    end if;

    -- A request sent on the website is confirmed only once it is paid and staff have checked it.
    if old.status = 'pending' and new.status = 'confirmed'
       and (old.documents_status is not null or exists (select 1 from public.booking_documents where booking_id = new.id))
       and not (new.documents_status = 'verified' and public.booking_is_paid(new.id)) then
      raise exception 'invalid_transition' using detail = 'This booking is confirmed once it is paid and staff have checked it.';
    end if;

    -- Rental Terms 3.1, Option B (c): the balance is paid before the vehicle is released.
    if new.status = 'active'
       and exists (select 1 from public.payments p where p.booking_id = new.id and p.status in ('pending', 'processing')) then
      raise exception 'balance_due' using detail = 'The balance must be paid before the vehicle is released.';
    end if;

    if new.status = 'cancelled' then
      -- What happens to the money depends on why, so a booking with a payment is cancelled with refund_booking.
      -- "Pay at pick-up" with nothing paid yet has no money to decide about.
      if new.cancellation_kind is null and exists (
        select 1 from public.payments p
        where p.booking_id = new.id and not (p.status = 'pending' and p.down_payment_amount is null)
      ) then
        raise exception 'invalid_transition' using detail = 'This booking has a payment. Say why it is cancelled.';
      end if;
      new.cancelled_at := coalesce(new.cancelled_at, now());
      new.cancelled_by := coalesce(new.cancelled_by, 'staff');
    end if;
  end if;

  return new;
end;
$$;

-- The cancellation email also gets why, to explain the refund (or that there is none).
create or replace function public.payments_queue_emails()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- The first payment of a request sent on the website: tell the customer and the team, who now
    -- check the documents.
    if exists (
      select 1 from public.bookings b
      where b.id = new.booking_id and b.status = 'pending' and b.documents_status is not null
    ) then
      perform public.queue_email('request_received', new.booking_id);
      perform public.queue_email('staff_new_request', new.booking_id);
    end if;
    if new.status = 'processing' then
      perform public.queue_email('staff_payment_reported', new.booking_id);
    end if;
  -- Not when a cheaper booking left no balance to receive (change_booking).
  elsif old.status = 'pending' and new.status = 'paid' and new.amount > coalesce(new.down_payment_amount, 0) then
    perform public.queue_email('balance_received', new.booking_id);
  end if;
  return new;
end;
$$;

create or replace function public.bookings_queue_emails()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_refund integer;
begin
  -- A new request is announced once it is paid (payments_queue_emails), not when it is sent.
  if tg_op = 'INSERT' then
    return new;
  end if;

  if old.documents_status = 'rejected' and new.documents_status = 'pending' then
    perform public.queue_email('staff_photos_resent', new.id);
  end if;
  if new.documents_status = 'rejected' and old.documents_status is distinct from 'rejected' then
    perform public.queue_email('documents_rejected', new.id, payload => jsonb_build_object('reason', new.rejection_reason));
  end if;
  -- Approved but not paid yet ("Pay now"). A payment by QR code staff have yet to check is waited for.
  if old.status = 'pending' and new.status = 'approved'
     and not exists (select 1 from public.payments p where p.booking_id = new.id) then
    perform public.queue_email('documents_approved', new.id);
  end if;
  if old.status <> 'confirmed' and new.status = 'confirmed' then
    perform public.queue_email('booking_confirmed', new.id);
  end if;
  if old.status <> 'cancelled' and new.status = 'cancelled' then
    select p.refunded_amount into v_refund from public.payments p where p.booking_id = new.id and p.status = 'refunded';
    perform public.queue_email('booking_cancelled', new.id, payload => jsonb_build_object(
      'by', new.cancelled_by, 'refund', v_refund, 'kind', new.cancellation_kind,
      'reason', case when new.cancellation_kind = 'company' then new.cancellation_reason end
    ));
    if new.cancelled_by = 'customer' then
      perform public.queue_email('staff_booking_cancelled', new.id);
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Cancelling a booking that has a payment
-- ---------------------------------------------------------------------------

drop function public.booking_refund_quote(uuid);
drop function public.refund_booking(uuid, text, text);

-- What goes back to the customer, by why the booking is cancelled. `kind` 'exception' is a refund after a
-- no-show, at the company's discretion (4.3 d): `amount` is then the most that can go back. 'difference' is
-- what was paid above the price of a booking that got cheaper (change_booking); the booking goes on.
create function public.booking_refund_quote(booking_id uuid, kind text default 'company')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_payment public.payments;
  v_paid integer;
  v_fee integer := 0;
  v_now timestamp := now() at time zone 'Asia/Manila';
begin
  if not public.staff_can('{bookings}') then
    raise exception 'forbidden' using errcode = '42501', detail = 'Only the Bookings page can refund bookings.';
  end if;
  select * into v_booking from public.bookings b where b.id = booking_refund_quote.booking_id;
  if not found then
    raise exception 'not_found' using detail = 'Booking not found.';
  end if;
  select * into v_payment from public.payments p where p.booking_id = v_booking.id;
  if v_payment.id is null or v_payment.status not in ('paid', 'pending', 'processing')
     or (v_payment.status = 'pending' and v_payment.down_payment_amount is null)
     or not (case when booking_refund_quote.kind = 'exception'
       then v_booking.status = 'cancelled' and v_booking.cancellation_kind = 'no_show'
       when booking_refund_quote.kind = 'difference'
       then v_booking.status in ('confirmed', 'active', 'completed') and v_payment.status = 'paid' and v_payment.amount > v_booking.total
       else v_booking.status in ('pending', 'approved', 'confirmed') end) then
    raise exception 'not_refundable' using detail = 'This booking has no payment to refund.';
  end if;

  -- "Pay at pick-up" before the balance: only the down payment was paid.
  v_paid := case when v_payment.method = 'pay_at_pickup' and v_payment.status <> 'paid'
    then v_payment.down_payment_amount else v_payment.amount end;

  case booking_refund_quote.kind
    when 'company', 'exception' then
      null;
    when 'difference' then
      v_fee := v_booking.total;
    when 'customer' then
      v_fee := least(v_paid, ceil(v_booking.total * (select s.cancellation_fee_rate from public.settings s))::integer);
      -- The down payment itself is never refunded (it is rounded up, so it can be a peso more than the fee).
      v_fee := greatest(v_fee, coalesce(v_payment.down_payment_amount, 0));
    when 'no_show' then
      if v_booking.status <> 'confirmed' or v_booking.pickup_date + v_booking.pickup_time > v_now then
        raise exception 'invalid_transition' using detail = 'A no-show is a confirmed booking whose pick-up time has passed.';
      end if;
      v_fee := v_paid;
    when 'balance_unpaid' then
      if v_booking.status <> 'confirmed' or v_payment.status <> 'pending' or v_booking.pickup_date > v_now::date then
        raise exception 'invalid_transition' using detail = 'Only from the pick-up day, for a booking whose balance is unpaid.';
      end if;
      v_fee := v_paid;
    else
      raise exception 'invalid_input' using detail = 'Unknown reason for cancelling.';
  end case;
  -- What was paid above the price is never kept.
  v_fee := least(v_fee, v_booking.total);

  return jsonb_build_object(
    'amount', v_paid - v_fee,
    'paid', v_paid,
    'method', coalesce(v_payment.down_payment_method, v_payment.method),
    'gateway', v_payment.gateway,
    'payment_ref', v_payment.provider_ref,
    -- The part paid through the gateway: a balance or an extra payment staff received is not in it.
    'online_amount', case when v_payment.gateway is null then 0
      else least(v_paid, coalesce(v_payment.online_left, v_payment.down_payment_amount, v_payment.amount)) end
  )
  -- Each change can be followed by one refund of the difference.
  || case when booking_refund_quote.kind = 'difference' then jsonb_build_object('change_id',
    (select c.id from public.booking_changes c where c.booking_id = v_booking.id order by c.created_at desc limit 1)) else '{}' end;
end;
$$;

create function public.refund_booking(booking_id uuid, reason text, refund_ref text default null, kind text default 'company')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_quote jsonb;
  v_reason text := public.require_text(refund_booking.reason, 'Reason', 2000);
  v_amount integer;
begin
  select * into v_booking from public.bookings b where b.id = refund_booking.booking_id for update;
  if refund_booking.kind in ('exception', 'difference') then
    raise exception 'invalid_input' using detail = 'Use refund_no_show or refund_difference.';
  end if;
  v_quote := public.booking_refund_quote(refund_booking.booking_id, refund_booking.kind);
  v_amount := (v_quote ->> 'amount')::integer;

  if v_amount > 0 then
    update public.payments p
    set status = 'refunded',
        refunded_amount = v_amount,
        refund_ref = nullif(trim(coalesce(refund_booking.refund_ref, '')), ''),
        refunded_at = now()
    where p.booking_id = v_booking.id;
  end if;

  update public.bookings b
  set status = 'cancelled', cancelled_by = 'staff', cancellation_reason = v_reason, cancelled_at = now(),
      cancellation_kind = refund_booking.kind
  where b.id = v_booking.id;

  insert into public.activities (type, body, customer_id, author_id)
  values (
    'status_change',
    format('Booking %s %s. %s Reason: %s', v_booking.reference,
      case refund_booking.kind
        when 'customer' then 'cancelled at the customer''s request'
        when 'no_show' then 'cancelled: no-show'
        when 'balance_unpaid' then 'cancelled: balance not paid before release'
        else 'declined'
      end,
      case when v_amount = 0 then format('Nothing refunded, PHP %s kept.', v_quote ->> 'paid')
        else format('PHP %s of PHP %s refunded (%s).', v_amount, v_quote ->> 'paid',
          case when refund_booking.refund_ref is null then 'by hand' else 'PayMongo refund ' || refund_booking.refund_ref end)
      end,
      v_reason),
    v_booking.customer_id,
    (select auth.uid())
  );
  return public.booking_details(v_booking.id, true);
end;
$$;

-- 4.3 (d): an exception after a no-show. Records money sent back; the booking stays cancelled.
create function public.refund_no_show(booking_id uuid, amount integer, reason text, refund_ref text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_quote jsonb;
  v_reason text := public.require_text(refund_no_show.reason, 'Reason', 2000);
begin
  select * into v_booking from public.bookings b where b.id = refund_no_show.booking_id for update;
  v_quote := public.booking_refund_quote(refund_no_show.booking_id, 'exception');
  if refund_no_show.amount is null or refund_no_show.amount not between 1 and (v_quote ->> 'amount')::integer then
    raise exception 'invalid_input' using detail = 'The refund must be between 1 peso and what the customer paid.';
  end if;

  update public.payments p
  set status = 'refunded', refunded_amount = refund_no_show.amount,
      refund_ref = nullif(trim(coalesce(refund_no_show.refund_ref, '')), ''), refunded_at = now()
  where p.booking_id = v_booking.id;

  insert into public.activities (type, body, customer_id, author_id)
  values ('note', format('Exception after a no-show: PHP %s of PHP %s refunded for booking %s. Reason: %s',
    refund_no_show.amount, v_quote ->> 'paid', v_booking.reference, v_reason), v_booking.customer_id, (select auth.uid()));
  return public.booking_details(v_booking.id, true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Changing a booking (4.4) or extending a rental (7.2)
-- ---------------------------------------------------------------------------

-- A confirmed booking: its dates, times and vehicle. A rental under way: its return only. The price follows
-- the number of days, up or down, at the booked daily rates. Another vehicle comes at its own rate today,
-- unless staff `keep_rate` (a better car at no extra cost, for example because the booked one broke down).
-- `charge` is anything else staff agreed with the customer. A balance still due follows the new price. A booking already paid in full keeps what was paid, and
-- the difference is received (receive_extra_payment) or refunded (refund_difference). Staff check the vehicle
-- is free themselves.
create function public.change_booking(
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

-- What the customer paid no longer matches the price after a change. Staff received what was missing …
create function public.receive_extra_payment(booking_id uuid, amount integer)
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
  select * into v_booking from public.bookings b where b.id = receive_extra_payment.booking_id for update;
  select * into v_payment from public.payments p where p.booking_id = v_booking.id for update;
  -- The amount staff saw must still be what is due, so a second click or an old page records nothing.
  if v_payment.id is null or v_payment.status <> 'paid' or v_booking.status = 'cancelled'
     or v_booking.total <= v_payment.amount
     or receive_extra_payment.amount is distinct from v_booking.total - v_payment.amount then
    raise exception 'not_payable' using detail = 'This amount is not waiting to be paid.';
  end if;
  update public.payments p
  set amount = v_booking.total,
      online_left = coalesce(p.online_left, p.down_payment_amount, p.amount)
  where p.id = v_payment.id;
  insert into public.activities (type, body, customer_id, author_id)
  values ('note', format('Additional payment of PHP %s received for booking %s.', receive_extra_payment.amount, v_booking.reference),
    v_booking.customer_id, (select auth.uid()));
end;
$$;

-- … or sent back what was paid above the new, lower price. The booking goes on.
create function public.refund_difference(booking_id uuid, amount integer, refund_ref text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_quote jsonb;
  v_ref text := nullif(trim(coalesce(refund_difference.refund_ref, '')), '');
begin
  select * into v_booking from public.bookings b where b.id = refund_difference.booking_id for update;
  v_quote := public.booking_refund_quote(refund_difference.booking_id, 'difference');
  if refund_difference.amount is distinct from (v_quote ->> 'amount')::integer then
    raise exception 'invalid_input' using detail = 'The amount to refund has changed. Check the booking again.';
  end if;
  update public.payments p
  set amount = v_booking.total,
      down_payment_amount = case when p.down_payment_amount is not null then least(p.down_payment_amount, v_booking.total) end,
      online_left = coalesce(p.online_left, p.down_payment_amount, p.amount)
        - case when v_ref is null then 0 else refund_difference.amount end
  where p.booking_id = v_booking.id;
  insert into public.activities (type, body, customer_id, author_id)
  values ('note', format('PHP %s refunded for booking %s after its price went down (%s).', refund_difference.amount, v_booking.reference,
    case when v_ref is null then 'by hand' else 'PayMongo refund ' || v_ref end), v_booking.customer_id, (select auth.uid()));
  return public.booking_details(v_booking.id, true);
end;
$$;

revoke execute on function public.booking_refund_quote(uuid, text), public.refund_booking(uuid, text, text, text),
  public.refund_no_show(uuid, integer, text, text),
  public.change_booking(uuid, uuid, date, time, date, time, integer, text, boolean),
  public.receive_extra_payment(uuid, integer), public.refund_difference(uuid, integer, text) from public, anon;
grant execute on function public.booking_refund_quote(uuid, text), public.refund_booking(uuid, text, text, text),
  public.refund_no_show(uuid, integer, text, text),
  public.change_booking(uuid, uuid, date, time, date, time, integer, text, boolean),
  public.receive_extra_payment(uuid, integer), public.refund_difference(uuid, integer, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Booking requests: the same function as in …_form_safeguards.sql, plus the long-term rule and terms_accepted
-- ---------------------------------------------------------------------------

drop function public.create_booking_request(uuid, text, text, date, time, date, time, boolean, text, text, text, text, text,
  jsonb, integer, double precision, double precision, double precision, double precision);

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
  return_lng double precision default null,
  terms_accepted boolean default false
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

  -- Rental Terms 3.2: one month or longer, including exactly one month, needs a security deposit and a
  -- long-term agreement, so it is arranged with staff instead of paid here.
  if (create_booking_request.return_date + create_booking_request.return_time)
     >= (create_booking_request.pickup_date + create_booking_request.pickup_time) + interval '1 month' then
    raise exception 'long_term' using detail = 'Rentals of one month or longer are arranged with our team.';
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
    return_lat, return_lng, contact_name, contact_phone, terms_accepted_at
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
    v_phone,
    case when create_booking_request.terms_accepted then now() end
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

revoke execute on function public.create_booking_request(uuid, text, text, date, time, date, time, boolean, text, text, text,
  text, text, jsonb, integer, double precision, double precision, double precision, double precision, boolean) from public;
grant execute on function public.create_booking_request(uuid, text, text, date, time, date, time, boolean, text, text, text,
  text, text, jsonb, integer, double precision, double precision, double precision, double precision, boolean)
  to anon, authenticated, service_role;
