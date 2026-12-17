-- QR payments (GCash first): the customer scans a merchant QR code with their wallet app and the
-- payment gateway tells us, through a webhook, when the money has arrived.
--
-- Unlike a card payment, the result is not known when the customer clicks "Pay": the server creates
-- a QR code at the gateway and saves it here as a payment session, the page waits, and the webhook
-- completes the session, which records the payment and confirms the booking (record_booking_payment).
--
--   awaiting_payment -> paid       the gateway confirmed the payment (complete_payment_session)
--   awaiting_payment -> expired    the QR code ran out, or the customer asked for a new one
--   awaiting_payment -> failed     the gateway reported a failed payment

create type public.payment_session_status as enum ('awaiting_payment', 'paid', 'expired', 'failed');

create table public.payment_sessions (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  -- What the payment is recorded as: the wallet itself, or 'pay_at_pickup' when this is the down payment.
  method public.payment_method not null,
  -- The wallet the customer pays with (gcash).
  wallet_method public.payment_method not null,
  -- What the QR code charges in whole pesos: the total, or the down payment for "Pay at pick-up".
  amount integer not null check (amount > 0),
  status public.payment_session_status not null default 'awaiting_payment',
  -- Which gateway made the QR code ('paymongo', or 'mock' for demos) and its reference for it
  -- (the PayMongo Payment Intent id).
  provider text not null,
  provider_ref text not null unique,
  -- The merchant QR code to show: a data: URL or an https URL from the gateway.
  qr_image text not null,
  -- The QR code stops working at this time (never later than the booking's payment deadline).
  expires_at timestamptz not null,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payment_sessions_wallet_is_online check (wallet_method <> 'pay_at_pickup'),
  constraint payment_sessions_method_matches check (method = wallet_method or method = 'pay_at_pickup'),
  constraint payment_sessions_paid_at check ((status = 'paid') = (paid_at is not null))
);

-- At most one QR code a customer can still pay per booking.
create unique index payment_sessions_one_open_per_booking on public.payment_sessions (booking_id)
  where status = 'awaiting_payment';

create trigger payment_sessions_set_updated_at before update on public.payment_sessions
  for each row execute function public.set_updated_at();

-- Staff can see the sessions (e.g. to answer "I paid but the page did not move on"); customers never
-- read the table: the website's server reads it for them after checking reference and email.
alter table public.payment_sessions enable row level security;
create policy "Staff read payment sessions" on public.payment_sessions
  for select to authenticated using ((select public.is_staff()));

grant select on public.payment_sessions to authenticated;
grant all on public.payment_sessions to service_role;

-- ---------------------------------------------------------------------------
-- Recording a payment at the time it was made
-- ---------------------------------------------------------------------------

-- record_booking_payment gets a paid_at argument: a QR payment made just before the deadline can reach
-- us (by webhook) just after it, and must still count. Everything else is unchanged.
drop function public.record_booking_payment(uuid, public.payment_method, text, public.payment_method);

create function public.record_booking_payment(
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
  if v_booking.status <> 'approved' or exists (select 1 from public.payments p where p.booking_id = v_booking.id) then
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

  update public.bookings b set status = 'confirmed' where b.id = v_booking.id;

  insert into public.activities (type, body, customer_id)
  values ('status_change', format('Booking %s paid online and confirmed.', v_booking.reference), v_booking.customer_id);

  -- EMAIL TRIGGER GOES HERE: bookingConfirmedEmail to the customer.
  return public.booking_details(v_booking.id, true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Payment sessions (server only)
-- ---------------------------------------------------------------------------

-- Saves a QR code the server just created at the gateway. Checks the booking can be paid and that the
-- QR code charges the right amount, and retires any earlier QR code for the booking ("new QR code").
create function public.start_payment_session(
  booking_id uuid,
  method public.payment_method,
  wallet_method public.payment_method,
  amount integer,
  provider text,
  provider_ref text,
  qr_image text,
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
  if v_booking.status <> 'approved' or exists (select 1 from public.payments p where p.booking_id = v_booking.id) then
    raise exception 'not_payable' using detail = 'This booking cannot be paid.';
  end if;
  if public.payment_deadline(v_booking) < now() then
    raise exception 'payment_overdue' using detail = 'The payment deadline has passed.';
  end if;
  if start_payment_session.expires_at > public.payment_deadline(v_booking) then
    raise exception 'invalid_input' using detail = 'The QR code must expire by the payment deadline.';
  end if;

  v_expected := case
    when start_payment_session.method = 'pay_at_pickup'
      then ceil(v_booking.total * (select s.down_payment_rate from public.settings s))::integer
    else v_booking.total
  end;
  if start_payment_session.amount <> v_expected then
    raise exception 'invalid_price' using detail = format('The QR code must charge %s.', v_expected);
  end if;

  -- The website cancels the old QR code at the gateway (PayMongo) after this.
  update public.payment_sessions s set status = 'expired'
  where s.booking_id = v_booking.id and s.status = 'awaiting_payment';

  insert into public.payment_sessions (booking_id, method, wallet_method, amount, provider, provider_ref, qr_image, expires_at)
  values (
    v_booking.id,
    start_payment_session.method,
    start_payment_session.wallet_method,
    start_payment_session.amount,
    start_payment_session.provider,
    start_payment_session.provider_ref,
    start_payment_session.qr_image,
    start_payment_session.expires_at
  )
  returning * into v_session;
  return v_session;
end;
$$;

-- The gateway confirmed a QR payment (webhook): marks the session paid, records the payment and
-- confirms the booking, in one transaction. Safe to call again for the same payment (webhooks are
-- retried): it then just returns the booking.
--
-- Money that arrives on a QR code that was replaced or ran out still counts, as long as the booking
-- has not been paid another way. If it has (paid twice), this raises 'not_payable' and the session
-- stays as it was: the server logs it so staff can refund the customer.
create function public.complete_payment_session(provider_ref text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.payment_sessions;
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

  -- The QR code could not be paid after it expired, so the payment was made by then at the latest.
  v_details := public.record_booking_payment(
    v_session.booking_id,
    v_session.method,
    v_session.provider_ref,
    case when v_session.method = 'pay_at_pickup' then v_session.wallet_method end,
    least(now(), v_session.expires_at)
  );

  update public.payment_sessions s set status = 'paid', paid_at = now() where s.id = v_session.id;
  return v_details;
end;
$$;

-- The gateway reported a failed payment, or the QR code ran out. Only a session still waiting for
-- payment changes. Returns the session's status.
create function public.close_payment_session(provider_ref text, status public.payment_session_status)
returns public.payment_session_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.payment_session_status;
begin
  if close_payment_session.status not in ('expired', 'failed') then
    raise exception 'invalid_input' using detail = 'A session can only be closed as expired or failed.';
  end if;
  update public.payment_sessions s set status = close_payment_session.status
  where s.provider_ref = close_payment_session.provider_ref and s.status = 'awaiting_payment';
  select s.status into v_status from public.payment_sessions s where s.provider_ref = close_payment_session.provider_ref;
  if v_status is null then
    raise exception 'not_found' using detail = 'Unknown payment session.';
  end if;
  return v_status;
end;
$$;

-- ---------------------------------------------------------------------------
-- The overdue job waits for QR payments that may still be confirmed
-- ---------------------------------------------------------------------------

-- A QR code paid just before the deadline is confirmed by webhook a little later: leave the booking
-- alone for 30 minutes after its last QR code expired, so the payment is not lost to the cancellation.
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
    where b.status = 'approved'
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
-- Who may call what: only the payment server (service-role key)
-- ---------------------------------------------------------------------------

revoke execute on function
  public.record_booking_payment(uuid, public.payment_method, text, public.payment_method, timestamptz),
  public.start_payment_session(uuid, public.payment_method, public.payment_method, integer, text, text, text, timestamptz),
  public.complete_payment_session(text),
  public.close_payment_session(text, public.payment_session_status)
from public, anon, authenticated;

grant execute on function
  public.record_booking_payment(uuid, public.payment_method, text, public.payment_method, timestamptz),
  public.start_payment_session(uuid, public.payment_method, public.payment_method, integer, text, text, text, timestamptz),
  public.complete_payment_session(text),
  public.close_payment_session(text, public.payment_session_status)
to service_role;
