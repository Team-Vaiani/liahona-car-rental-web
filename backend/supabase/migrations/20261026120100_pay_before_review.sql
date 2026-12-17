-- Pay first, then staff check the documents (the client's new workflow):
--
--   Browse → Book → Pay → staff check the documents → confirmed (or new photos, or declined and refunded)
--
-- Before, staff checked the documents first and the customer paid afterwards. Now:
--   * A booking request can be paid as soon as it is sent (status 'pending'). Paying does not change
--     the status: the booking waits for staff to check the documents.
--   * Verifying the documents of a paid booking confirms it straight away (pending -> confirmed). An
--     unpaid one is approved as before and can still be paid (approved -> confirmed).
--   * A request not paid within settings.payment_deadline_hours of being sent is cancelled.
--   * Staff can decline a paid booking and refund it (refund_booking; the website refunds through
--     PayMongo first, or staff refund by hand).
--   * The "request received" emails go out once the request is paid (or a payment by the company's QR
--     code is reported), not when it is sent.
--
-- Online payments go through PayMongo's hosted checkout page: a payment session is now a checkout
-- session (checkout_url) instead of a QR code shown on the site. See frontend/src/api/payments.ts.

-- ---------------------------------------------------------------------------
-- Payment sessions: PayMongo checkout sessions
-- ---------------------------------------------------------------------------

alter table public.payment_sessions
  alter column qr_image drop not null,
  -- Where the customer pays: PayMongo's checkout page (or the demo stand-in for the mock gateway).
  add column checkout_url text,
  -- The gateway's id for the payment itself (PayMongo "pay_…"), once paid. Refunds name it.
  add column payment_ref text;

comment on column public.payment_sessions.provider_ref is
  'The gateway''s id for the session: a PayMongo checkout session (cs_…), or a QR Ph payment intent (older sessions).';

-- ---------------------------------------------------------------------------
-- Payments: which gateway took them, and refunds
-- ---------------------------------------------------------------------------

alter table public.payments
  -- 'paymongo' or 'mock' for payments taken online; null for payments made by hand (the company's QR
  -- code) or recorded by staff.
  add column gateway text check (gateway in ('paymongo', 'mock')),
  -- Money sent back (status 'refunded'): how much, the gateway's refund id (null = refunded by hand), when.
  add column refunded_amount integer check (refunded_amount > 0),
  add column refund_ref text,
  add column refunded_at timestamptz,
  add constraint payments_refunded check ((status = 'refunded') = (refunded_at is not null and refunded_amount is not null));

-- QR Ph is offered like the other methods (Payment options can switch it off).
insert into public.payment_options (method) values ('qrph') on conflict (method) do nothing;

-- ---------------------------------------------------------------------------
-- Paid, and payment deadline
-- ---------------------------------------------------------------------------

-- Whether the money for a booking has arrived: paid in full, or the "Pay at pick-up" down payment
-- (status 'pending' until the balance is paid). Not a payment by QR code staff have yet to check.
create function public.booking_is_paid(booking_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.payments p where p.booking_id = booking_is_paid.booking_id and p.status in ('paid', 'pending')
  );
$$;

-- When a booking must be paid by: settings.payment_deadline_hours after the request was sent (or after
-- staff approved it, for a booking approved before it was paid).
create or replace function public.payment_deadline(booking public.bookings)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select coalesce(booking.approved_at, booking.created_at)
    + make_interval(hours => (select payment_deadline_hours from public.settings));
$$;

-- ---------------------------------------------------------------------------
-- Documents verified: approved, or confirmed when already paid
-- ---------------------------------------------------------------------------

create or replace function public.bookings_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- The price is locked when the booking is made.
  if (new.customer_id, new.vehicle_id, new.reference, new.pickup_date, new.pickup_time, new.return_date,
      new.return_time, new.days, new.daily_rate, new.vehicle_total, new.with_driver, new.driver_rate,
      new.driver_total, new.total, new.created_at)
     is distinct from
     (old.customer_id, old.vehicle_id, old.reference, old.pickup_date, old.pickup_time, old.return_date,
      old.return_time, old.days, old.daily_rate, old.vehicle_total, old.with_driver, old.driver_rate,
      old.driver_total, old.total, old.created_at) then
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

    -- Approved only by verifying the documents.
    if new.status = 'approved' then
      if new.documents_status is distinct from 'verified' then
        raise exception 'invalid_transition' using detail = 'Verify the documents to approve a booking.';
      end if;
      new.approved_at := coalesce(new.approved_at, now());
    end if;

    -- A booking with documents is confirmed only once it is paid and its documents are verified.
    if old.status = 'pending' and new.status = 'confirmed'
       and exists (select 1 from public.booking_documents where booking_id = new.id)
       and not (new.documents_status = 'verified' and public.booking_is_paid(new.id)) then
      raise exception 'invalid_transition' using detail = 'This booking is confirmed once it is paid and its documents are verified.';
    end if;

    if new.status = 'cancelled' then
      new.cancelled_at := coalesce(new.cancelled_at, now());
      new.cancelled_by := coalesce(new.cancelled_by, 'staff');
    end if;
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Recording a payment: also while the documents wait to be checked
-- ---------------------------------------------------------------------------

-- The same as in …_qr_payment_sessions.sql, but a pending booking (documents not checked yet) can be
-- paid too; it stays pending until staff check the documents. An approved one is confirmed as before.
create or replace function public.record_booking_payment(
  booking_id uuid,
  method public.payment_method,
  provider_ref text,
  down_payment_method public.payment_method default null,
  paid_at timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_at_pickup boolean := record_booking_payment.method = 'pay_at_pickup';
  v_down_payment integer;
begin
  select * into v_booking from public.bookings b where b.id = record_booking_payment.booking_id for update;
  if not found then
    raise exception 'not_found' using detail = 'Booking not found.';
  end if;
  if v_booking.status not in ('pending', 'approved') or exists (select 1 from public.payments p where p.booking_id = v_booking.id) then
    raise exception 'not_payable' using detail = 'This booking cannot be paid.';
  end if;
  if public.payment_deadline(v_booking) < least(record_booking_payment.paid_at, now()) then
    raise exception 'payment_overdue' using detail = 'The payment deadline has passed.';
  end if;
  if v_at_pickup and record_booking_payment.down_payment_method is null then
    raise exception 'invalid_input' using detail = 'Pay at pick-up needs an online method for the down payment.';
  end if;

  -- The down payment is rounded up to the peso (frontend/src/lib/pricing.ts, splitDownPayment).
  v_down_payment := ceil(v_booking.total * (select s.down_payment_rate from public.settings s))::integer;

  insert into public.payments (booking_id, method, amount, status, provider_ref, down_payment_method, down_payment_amount)
  values (
    v_booking.id,
    record_booking_payment.method,
    v_booking.total,
    case when v_at_pickup then 'pending'::public.payment_status else 'paid'::public.payment_status end,
    record_booking_payment.provider_ref,
    case when v_at_pickup then record_booking_payment.down_payment_method end,
    case when v_at_pickup then v_down_payment end
  );

  if v_booking.status = 'approved' then
    update public.bookings b set status = 'confirmed' where b.id = v_booking.id;
  end if;

  insert into public.activities (type, body, customer_id)
  values (
    'status_change',
    case when v_booking.status = 'approved'
      then format('Booking %s paid online and confirmed.', v_booking.reference)
      else format('Booking %s paid online. Check the documents to confirm it.', v_booking.reference)
    end,
    v_booking.customer_id
  );
  return public.booking_details(v_booking.id, true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Checkout sessions (server only)
-- ---------------------------------------------------------------------------

drop function public.start_payment_session(uuid, public.payment_method, public.payment_method, integer, text, text, text, timestamptz);

-- Saves a checkout session the server just created at the gateway (its id is chosen by the server, so
-- the gateway can send the customer back to it). Checks the booking can be paid and the session charges
-- the right amount, and retires any earlier session for the booking.
create function public.start_payment_session(
  session_id uuid,
  booking_id uuid,
  method public.payment_method,
  wallet_method public.payment_method,
  amount integer,
  provider text,
  provider_ref text,
  checkout_url text,
  expires_at timestamptz
)
returns public.payment_sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_expected integer;
  v_session public.payment_sessions;
begin
  select * into v_booking from public.bookings b where b.id = start_payment_session.booking_id for update;
  if not found then
    raise exception 'not_found' using detail = 'Booking not found.';
  end if;
  if v_booking.status not in ('pending', 'approved') or exists (select 1 from public.payments p where p.booking_id = v_booking.id) then
    raise exception 'not_payable' using detail = 'This booking cannot be paid.';
  end if;
  if public.payment_deadline(v_booking) < now() then
    raise exception 'payment_overdue' using detail = 'The payment deadline has passed.';
  end if;
  if start_payment_session.expires_at > public.payment_deadline(v_booking) then
    raise exception 'invalid_input' using detail = 'The checkout must expire by the payment deadline.';
  end if;

  v_expected := case
    when start_payment_session.method = 'pay_at_pickup'
      then ceil(v_booking.total * (select s.down_payment_rate from public.settings s))::integer
    else v_booking.total
  end;
  if start_payment_session.amount <> v_expected then
    raise exception 'invalid_price' using detail = format('The checkout must charge %s.', v_expected);
  end if;

  -- The website expires the old checkout at the gateway (PayMongo) after this.
  update public.payment_sessions s set status = 'expired'
  where s.booking_id = v_booking.id and s.status = 'awaiting_payment';

  insert into public.payment_sessions (id, booking_id, method, wallet_method, amount, provider, provider_ref, checkout_url, expires_at)
  values (
    start_payment_session.session_id,
    v_booking.id,
    start_payment_session.method,
    start_payment_session.wallet_method,
    start_payment_session.amount,
    start_payment_session.provider,
    start_payment_session.provider_ref,
    start_payment_session.checkout_url,
    start_payment_session.expires_at
  )
  returning * into v_session;
  return v_session;
end;
$$;

drop function public.complete_payment_session(text);

-- The gateway confirmed a payment (webhook, or the website asking it): marks the session paid and
-- records the payment, in one transaction. payment_ref is the gateway's id for the payment (refunds
-- need it). Safe to call again for the same payment (webhooks are retried): it then just returns the
-- booking.
--
-- Money that arrives on a session that was replaced or ran out still counts, as long as the booking can
-- still be paid. If it cannot (cancelled meanwhile, or paid another way), the session is marked paid
-- and a note on the customer tells staff to refund it.
create function public.complete_payment_session(provider_ref text, payment_ref text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.payment_sessions;
  v_booking public.bookings;
  v_details jsonb;
begin
  select * into v_session from public.payment_sessions s
  where s.provider_ref = complete_payment_session.provider_ref for update;
  if not found then
    raise exception 'not_found' using detail = 'Unknown payment session.';
  end if;
  if v_session.status = 'paid' then
    return public.booking_details(v_session.booking_id, true);
  end if;

  select * into v_booking from public.bookings b where b.id = v_session.booking_id for update;
  if v_booking.status not in ('pending', 'approved') or exists (select 1 from public.payments p where p.booking_id = v_booking.id) then
    update public.payment_sessions s
    set status = 'paid', paid_at = now(), payment_ref = complete_payment_session.payment_ref
    where s.id = v_session.id;
    insert into public.activities (type, body, customer_id)
    values (
      'note',
      format('A payment of PHP %s (%s, %s) arrived for booking %s, which is %s. Refund it in the PayMongo dashboard.',
        v_session.amount, v_session.wallet_method, coalesce(complete_payment_session.payment_ref, v_session.provider_ref),
        v_booking.reference, case when v_booking.status = 'cancelled' then 'cancelled' else 'already paid' end),
      v_booking.customer_id
    );
    return public.booking_details(v_booking.id, true);
  end if;

  -- Paid by the time the session expired at the latest.
  v_details := public.record_booking_payment(
    v_session.booking_id,
    v_session.method,
    coalesce(complete_payment_session.payment_ref, v_session.provider_ref),
    case when v_session.method = 'pay_at_pickup' then v_session.wallet_method end,
    least(now(), v_session.expires_at)
  );
  update public.payments p set gateway = v_session.provider where p.booking_id = v_session.booking_id;
  update public.payment_sessions s
  set status = 'paid', paid_at = now(), payment_ref = complete_payment_session.payment_ref
  where s.id = v_session.id;
  return public.booking_details(v_session.booking_id, true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Unpaid requests are cancelled after the payment deadline
-- ---------------------------------------------------------------------------

-- Requests sent on the website (with documents) and approved bookings, unpaid after the deadline.
-- Bookings staff enter by hand (no documents) are left alone. Waits 30 minutes after the last checkout
-- expired, so a payment made at the last second is not lost to the cancellation.
create or replace function public.cancel_overdue_bookings()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  cancelled_count integer;
begin
  with overdue as (
    update public.bookings b
    set status = 'cancelled',
        cancelled_by = 'system',
        cancellation_reason = 'Not paid before the payment deadline.'
    where (b.status = 'approved' or (b.status = 'pending' and b.documents_status is not null))
      and not exists (select 1 from public.payments p where p.booking_id = b.id)
      and not exists (
        select 1 from public.payment_sessions s
        where s.booking_id = b.id and s.status = 'awaiting_payment' and s.expires_at > now() - interval '30 minutes'
      )
      and public.payment_deadline(b) < now()
    returning b.id, b.customer_id, b.reference
  ), logged as (
    insert into public.activities (type, body, customer_id)
    select 'status_change', format('Booking %s cancelled: not paid before the payment deadline.', reference), customer_id
    from overdue
  )
  select count(*) into cancelled_count from overdue;
  return cancelled_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Payments by the company's QR code, and staff marking a booking paid: also before the documents are
-- checked
-- ---------------------------------------------------------------------------

create or replace function public.report_manual_payment(
  booking_id uuid,
  method public.payment_method,
  down_payment_method public.payment_method default null,
  provider_ref text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_at_pickup boolean := report_manual_payment.method = 'pay_at_pickup';
  v_paid_with public.payment_method :=
    case when report_manual_payment.method = 'pay_at_pickup' then report_manual_payment.down_payment_method
    else report_manual_payment.method end;
  v_ref text := nullif(trim(coalesce(report_manual_payment.provider_ref, '')), '');
begin
  select * into v_booking from public.bookings b where b.id = report_manual_payment.booking_id for update;
  if not found then
    raise exception 'not_found' using detail = 'Booking not found.';
  end if;
  if v_booking.status not in ('pending', 'approved') or exists (select 1 from public.payments p where p.booking_id = v_booking.id) then
    raise exception 'not_payable' using detail = 'This booking cannot be paid.';
  end if;
  if public.payment_deadline(v_booking) < now() then
    raise exception 'payment_overdue' using detail = 'The payment deadline has passed.';
  end if;
  if v_paid_with is null or v_paid_with = 'pay_at_pickup' then
    raise exception 'invalid_input' using detail = 'Pay at pick-up needs a method for the down payment.';
  end if;
  if length(v_ref) > 100 then
    raise exception 'invalid_input' using detail = 'The reference number is too long.';
  end if;
  if not exists (select 1 from public.payment_options o where o.method = report_manual_payment.method and o.enabled)
     or not exists (
       select 1 from public.payment_options o
       where o.method = v_paid_with and o.enabled and o.qr_image_path is not null
     ) then
    raise exception 'method_unavailable' using detail = 'This payment method is not offered.';
  end if;

  insert into public.payments (booking_id, method, amount, status, provider_ref, down_payment_method, down_payment_amount)
  values (
    v_booking.id,
    report_manual_payment.method,
    v_booking.total,
    'processing',
    v_ref,
    case when v_at_pickup then v_paid_with end,
    case when v_at_pickup then ceil(v_booking.total * (select s.down_payment_rate from public.settings s))::integer end
  );

  insert into public.activities (type, body, customer_id)
  values (
    'note',
    format('The customer says they paid for booking %s by QR code (%s%s). Check it arrived, then mark the booking as paid.',
      v_booking.reference, v_paid_with, coalesce(', reference ' || v_ref, '')),
    v_booking.customer_id
  );

  return public.booking_details(v_booking.id, true);
end;
$$;

create or replace function public.mark_booking_paid(
  booking_id uuid,
  method public.payment_method default null,
  down_payment_only boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_payment public.payments;
  v_method public.payment_method;
begin
  if not public.staff_can('{bookings}') then
    raise exception 'forbidden' using errcode = '42501', detail = 'Only the Bookings page can mark bookings paid.';
  end if;

  select * into v_booking from public.bookings b where b.id = mark_booking_paid.booking_id for update;
  if not found then
    raise exception 'not_found' using detail = 'Booking not found.';
  end if;
  if v_booking.status not in ('pending', 'approved') then
    raise exception 'not_payable' using detail = 'Only a booking waiting for payment can be marked paid.';
  end if;
  select * into v_payment from public.payments p where p.booking_id = v_booking.id for update;

  if mark_booking_paid.down_payment_only then
    if v_payment.id is null or v_payment.method <> 'pay_at_pickup' then
      raise exception 'invalid_input' using detail = 'The customer did not choose Pay at pick-up.';
    end if;
    update public.payments p set status = 'pending' where p.id = v_payment.id;
  else
    v_method := coalesce(
      mark_booking_paid.method,
      case when v_payment.method = 'pay_at_pickup' then v_payment.down_payment_method else v_payment.method end
    );
    if v_method is null or v_method = 'pay_at_pickup' then
      raise exception 'invalid_input' using detail = 'Choose how the booking was paid.';
    end if;
    if v_payment.id is null then
      insert into public.payments (booking_id, method, amount, status)
      values (v_booking.id, v_method, v_booking.total, 'paid');
    else
      update public.payments p
      set method = v_method, amount = v_booking.total, status = 'paid',
          down_payment_method = null, down_payment_amount = null
      where p.id = v_payment.id;
    end if;
  end if;

  -- Confirmed once the documents are verified too (a pending booking is confirmed when staff approve them).
  update public.bookings b set status = 'confirmed' where b.id = v_booking.id and b.status = 'approved';

  insert into public.activities (type, body, customer_id, author_id)
  values (
    'status_change',
    case when mark_booking_paid.down_payment_only
      then format('Down payment for booking %s marked as received; the balance is due at pick-up.', v_booking.reference)
      else format('Booking %s marked as paid in full (%s).', v_booking.reference, v_method)
    end || case when v_booking.status = 'approved' then ' Booking confirmed.' else ' Check the documents to confirm it.' end,
    v_booking.customer_id,
    (select auth.uid())
  );

  return public.booking_details(v_booking.id, true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Declining a paid booking and refunding it (the booking page, "Bookings" permission)
-- ---------------------------------------------------------------------------

-- What a refund of the booking's payment would send back, for the website to refund at the gateway
-- before refund_booking records it: { amount, method, gateway, payment_ref }. Raises if the booking has
-- nothing to refund.
create function public.booking_refund_quote(booking_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_payment public.payments;
begin
  if not public.staff_can('{bookings}') then
    raise exception 'forbidden' using errcode = '42501', detail = 'Only the Bookings page can refund bookings.';
  end if;
  select * into v_booking from public.bookings b where b.id = booking_refund_quote.booking_id;
  if not found then
    raise exception 'not_found' using detail = 'Booking not found.';
  end if;
  select * into v_payment from public.payments p where p.booking_id = v_booking.id;
  if v_booking.status not in ('pending', 'approved', 'confirmed') or v_payment.id is null
     or v_payment.status not in ('paid', 'pending', 'processing') then
    raise exception 'not_refundable' using detail = 'This booking has no payment to refund.';
  end if;
  return jsonb_build_object(
    -- "Pay at pick-up" before the balance: only the down payment was paid.
    'amount', case when v_payment.method = 'pay_at_pickup' and v_payment.status <> 'paid'
      then v_payment.down_payment_amount else v_payment.amount end,
    'method', coalesce(v_payment.down_payment_method, v_payment.method),
    'gateway', v_payment.gateway,
    'payment_ref', v_payment.provider_ref
  );
end;
$$;

-- Declines (or cancels) a paid booking and records the refund: refund_ref is the gateway's refund id,
-- or null when staff send the money back themselves. The customer is emailed (booking_cancelled).
create function public.refund_booking(booking_id uuid, reason text, refund_ref text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote jsonb := public.booking_refund_quote(refund_booking.booking_id);
  v_reason text := public.require_text(refund_booking.reason, 'Reason', 2000);
  v_booking public.bookings;
begin
  select * into v_booking from public.bookings b where b.id = refund_booking.booking_id for update;

  update public.payments p
  set status = 'refunded',
      refunded_amount = (v_quote ->> 'amount')::integer,
      refund_ref = nullif(trim(coalesce(refund_booking.refund_ref, '')), ''),
      refunded_at = now()
  where p.booking_id = v_booking.id;

  update public.bookings b
  set status = 'cancelled', cancelled_by = 'staff', cancellation_reason = v_reason, cancelled_at = now()
  where b.id = v_booking.id;

  insert into public.activities (type, body, customer_id, author_id)
  values (
    'status_change',
    format('Booking %s declined and PHP %s refunded (%s). Reason: %s', v_booking.reference, v_quote ->> 'amount',
      case when refund_booking.refund_ref is null then 'by hand' else 'PayMongo refund ' || refund_booking.refund_ref end, v_reason),
    v_booking.customer_id,
    (select auth.uid())
  );
  return public.booking_details(v_booking.id, true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Emails: "request received" once paid; "pay now" only when not paid yet; refunds in the cancellation
-- ---------------------------------------------------------------------------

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
    perform public.queue_email('booking_cancelled', new.id, payload => jsonb_build_object('by', new.cancelled_by, 'refund', v_refund));
    if new.cancelled_by = 'customer' then
      perform public.queue_email('staff_booking_cancelled', new.id);
    end if;
  end if;
  return new;
end;
$$;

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
  elsif old.status = 'pending' and new.status = 'paid' then
    perform public.queue_email('balance_received', new.booking_id);
  end if;
  return new;
end;
$$;

-- Reminders for unpaid requests too (they are cancelled at the deadline).
create or replace function public.queue_payment_reminders(hours_before integer default 6)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  with due as (
    select b.id
    from public.bookings b
    where (b.status = 'approved' or (b.status = 'pending' and b.documents_status is not null))
      and not exists (select 1 from public.payments p where p.booking_id = b.id)
      and public.payment_deadline(b) > now()
      and public.payment_deadline(b) <= now() + make_interval(hours => queue_payment_reminders.hours_before)
  ), queued as (
    insert into public.email_outbox (event, booking_id, dedupe_key)
    select 'payment_reminder', due.id, 'payment_reminder:' || due.id from due
    on conflict (dedupe_key) do nothing
    returning 1
  )
  select count(*) into v_count from queued;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------

revoke execute on function
  public.booking_is_paid(uuid),
  public.start_payment_session(uuid, uuid, public.payment_method, public.payment_method, integer, text, text, text, timestamptz),
  public.complete_payment_session(text, text),
  public.booking_refund_quote(uuid),
  public.refund_booking(uuid, text, text)
from public, anon, authenticated;

grant execute on function
  public.start_payment_session(uuid, uuid, public.payment_method, public.payment_method, integer, text, text, text, timestamptz),
  public.complete_payment_session(text, text)
to service_role;

-- Staff change bookings as themselves, and bookings_before_update asks whether the booking is paid.
grant execute on function public.booking_is_paid(uuid) to authenticated;

-- Check the signed-in staff member's role themselves (Bookings permission).
grant execute on function public.booking_refund_quote(uuid), public.refund_booking(uuid, text, text) to authenticated;
