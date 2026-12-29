-- A payment is recorded once. mark_booking_paid (the same function as in …_confirm_qr_payments.sql, with the check
-- moved up so it covers both choices): while a booking waited for its document check, a second staff member with
-- an old page open could mark it paid in full after a colleague had recorded only the down payment, and the
-- balance was no longer asked for. Now they are told the payment is already recorded.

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
  if v_payment.id is not null and v_payment.status <> 'processing' then
    raise exception 'not_payable' using detail = 'This payment is already recorded.';
  end if;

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
