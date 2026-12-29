-- Confirming payments by the company's QR code by hand, now that it is how customers pay.
--
--  * The customer sends a screenshot of the payment (payments.proof_path), which staff look at before they
--    confirm it. The website's payment server puts the file in the private "booking-documents" bucket, under
--    payments/<booking id>/, after checking the booking is the customer's: only staff who see bookings can open it.
--  * mark_booking_paid (the same function as in …_pay_before_review.sql): staff can record a down payment
--    whatever the customer said, also when they said nothing. Before, only a down payment the customer had
--    reported could be recorded.
--  * payment_not_received: the money a customer says they sent did not arrive. The booking waits for payment
--    again, and is cancelled at its payment deadline like any other unpaid one. Before, the only way out was
--    "Decline and refund", which records a refund of money nobody received.
--
-- Apply this BEFORE deploying the website.

alter table public.payments add column proof_path text;
comment on column public.payments.proof_path is
  'The customer''s screenshot of a payment by QR code: a path in the private booking-documents bucket.';

-- The same function as in …_pay_before_review.sql, plus the screenshot. Optional here, so the website can be
-- deployed after this; the website asks for it.
drop function public.report_manual_payment(uuid, public.payment_method, public.payment_method, text);
create function public.report_manual_payment(
  booking_id uuid,
  method public.payment_method,
  down_payment_method public.payment_method default null,
  provider_ref text default null,
  proof_path text default null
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
  v_proof text := nullif(report_manual_payment.proof_path, '');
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
  if v_proof is not null and not exists (
    select 1 from storage.objects o where o.bucket_id = 'booking-documents' and o.name = v_proof
  ) then
    raise exception 'invalid_input' using detail = 'The screenshot was not uploaded.';
  end if;
  if not exists (select 1 from public.payment_options o where o.method = report_manual_payment.method and o.enabled)
     or not exists (
       select 1 from public.payment_options o
       where o.method = v_paid_with and o.enabled and o.qr_image_path is not null
     ) then
    raise exception 'method_unavailable' using detail = 'This payment method is not offered.';
  end if;

  insert into public.payments (booking_id, method, amount, status, provider_ref, down_payment_method, down_payment_amount, proof_path)
  values (
    v_booking.id,
    report_manual_payment.method,
    v_booking.total,
    'processing',
    v_ref,
    case when v_at_pickup then v_paid_with end,
    case when v_at_pickup then ceil(v_booking.total * (select s.down_payment_rate from public.settings s))::integer end,
    v_proof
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

revoke execute on function public.report_manual_payment(uuid, public.payment_method, public.payment_method, text, text)
  from public, anon, authenticated;
grant execute on function public.report_manual_payment(uuid, public.payment_method, public.payment_method, text, text)
  to service_role;

-- The same function as in …_granular_permissions.sql, plus the screenshot among the files to remove.
create or replace function public.delete_booking(booking_id uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_paths text[];
begin
  if not public.staff_has('{delete_bookings}') then
    raise exception 'forbidden' using errcode = '42501', detail = 'Deleting bookings needs the Delete bookings permission.';
  end if;

  select * into v_booking from public.bookings b where b.id = delete_booking.booking_id for update;
  if not found then
    raise exception 'not_found' using detail = 'Booking not found.';
  end if;

  select coalesce(array_agg(d.storage_path), '{}') into v_paths
  from public.booking_documents d where d.booking_id = v_booking.id;
  select v_paths || coalesce(array_agg(p.proof_path), '{}') into v_paths
  from public.payments p where p.booking_id = v_booking.id and p.proof_path is not null;

  delete from public.payments p where p.booking_id = v_booking.id;
  delete from public.bookings b where b.id = v_booking.id;

  insert into public.activities (type, body, customer_id, author_id)
  values ('note', format('Booking %s deleted.', v_booking.reference), v_booking.customer_id, (select auth.uid()));

  return v_paths;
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
  v_down integer;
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

  v_method := coalesce(
    mark_booking_paid.method,
    case when v_payment.method = 'pay_at_pickup' then v_payment.down_payment_method else v_payment.method end
  );
  if v_method is null or v_method = 'pay_at_pickup' then
    raise exception 'invalid_input' using detail = 'Choose how the booking was paid.';
  end if;

  if mark_booking_paid.down_payment_only then
    v_down := ceil(v_booking.total * (select s.down_payment_rate from public.settings s))::integer;
    if v_payment.id is null then
      insert into public.payments (booking_id, method, amount, status, down_payment_method, down_payment_amount)
      values (v_booking.id, 'pay_at_pickup', v_booking.total, 'pending', v_method, v_down);
    -- Received already (the booking waits for its document check): never back to a balance that is due.
    elsif v_payment.status <> 'processing' then
      raise exception 'not_payable' using detail = 'This payment is already recorded.';
    else
      update public.payments p
      set method = 'pay_at_pickup', amount = v_booking.total, status = 'pending',
          down_payment_method = v_method, down_payment_amount = v_down
      where p.id = v_payment.id;
    end if;
  elsif v_payment.id is null then
    insert into public.payments (booking_id, method, amount, status)
    values (v_booking.id, v_method, v_booking.total, 'paid');
  else
    update public.payments p
    set method = v_method, amount = v_booking.total, status = 'paid',
        down_payment_method = null, down_payment_amount = null
    where p.id = v_payment.id;
  end if;

  -- Confirmed once the documents are verified too (a pending booking is confirmed when staff approve them).
  update public.bookings b set status = 'confirmed' where b.id = v_booking.id and b.status = 'approved';

  insert into public.activities (type, body, customer_id, author_id)
  values (
    'status_change',
    case when mark_booking_paid.down_payment_only
      then format('Down payment for booking %s marked as received (%s); the balance is due at pick-up.', v_booking.reference, v_method)
      else format('Booking %s marked as paid in full (%s).', v_booking.reference, v_method)
    end || case when v_booking.status = 'approved' then ' Booking confirmed.' else ' Check the documents to confirm it.' end,
    v_booking.customer_id,
    (select auth.uid())
  );

  return public.booking_details(v_booking.id, true);
end;
$$;

-- Returns the path of the screenshot, for the website to remove the file (null without one).
create function public.payment_not_received(booking_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_payment public.payments;
begin
  if not public.staff_has('{manage_bookings}') then
    raise exception 'forbidden' using errcode = '42501', detail = 'Checking payments needs the Manage bookings permission.';
  end if;
  select * into v_booking from public.bookings b where b.id = payment_not_received.booking_id for update;
  select * into v_payment from public.payments p where p.booking_id = v_booking.id for update;
  if v_payment.id is null or v_payment.status <> 'processing' or v_booking.status not in ('pending', 'approved') then
    raise exception 'not_payable' using detail = 'This booking has no payment to check.';
  end if;

  delete from public.payments p where p.id = v_payment.id;
  -- What the customer reported is kept here.
  insert into public.activities (type, body, customer_id, author_id)
  values ('note', format('The payment reported for booking %s (%s%s) was not received. The booking waits for payment again.',
    v_booking.reference, coalesce(v_payment.down_payment_method, v_payment.method),
    coalesce(', reference ' || v_payment.provider_ref, '')), v_booking.customer_id, (select auth.uid()));
  return v_payment.proof_path;
end;
$$;

revoke execute on function public.payment_not_received(uuid) from public, anon;
grant execute on function public.payment_not_received(uuid) to authenticated;
