-- Customers now only choose how much to pay: a 20% down payment now and the rest at pick-up (saved as
-- 'pay_at_pickup', as before), or the full total. They pick card, GCash or Maya on PayMongo's checkout
-- page instead of on the website, so the website only learns how they paid once the payment arrives.
--
-- complete_payment_session takes that as paid_with: the payment is recorded with it (the full payment's
-- method, or the down payment's down_payment_method) instead of what the checkout was saved with.
-- Without paid_with it works as before. Paying by the company's own QR code (report_manual_payment) and
-- staff marking bookings paid (mark_booking_paid) are unchanged.

drop function public.complete_payment_session(text, text);

create function public.complete_payment_session(
  provider_ref text,
  payment_ref text default null,
  paid_with public.payment_method default null
)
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

  -- How the customer actually paid on the checkout page.
  if complete_payment_session.paid_with is not null and complete_payment_session.paid_with <> 'pay_at_pickup' then
    update public.payment_sessions s
    set wallet_method = complete_payment_session.paid_with,
        method = case when s.method = 'pay_at_pickup' then s.method else complete_payment_session.paid_with end
    where s.id = v_session.id
    returning * into v_session;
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

revoke execute on function public.complete_payment_session(text, text, public.payment_method) from public, anon, authenticated;
grant execute on function public.complete_payment_session(text, text, public.payment_method) to service_role;
