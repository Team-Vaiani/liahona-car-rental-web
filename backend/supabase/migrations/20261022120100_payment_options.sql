-- Payment options: which payment methods customers are offered on the pay page, and paying by the
-- company's own QR code with staff confirming the payment by hand.
--
-- Each method (card, GCash, Maya, ...) has one row. Staff with the "Payment options" permission switch
-- methods on and off, and can upload a picture of the company's own QR code for a method (for example
-- a screenshot of the owner's GCash QR). A method with a QR code is paid "by hand":
--
--   1. On the pay page the customer picks it, sees the QR code, pays in their app, and says so
--      (report_manual_payment, called by the website's payment server). This saves a payment with
--      status 'processing'. The booking stays approved, but the overdue job no longer cancels it.
--   2. Staff check that the money arrived and click "Mark as paid in full" on the booking
--      (mark_booking_paid), which marks the payment paid and confirms the booking.
--
-- Staff can also mark a booking paid that the customer paid some other way without saying so.
-- Methods without a QR code are paid online as before (src/app/api/payments in the website).

create table public.payment_options (
  method public.payment_method primary key,
  -- Offered to customers on the pay page.
  enabled boolean not null default true,
  -- The company's QR code: a path in the public "payment-qr-codes" bucket. Set = paid by hand.
  qr_image_path text,
  -- Shown with the QR code, e.g. the account name and number.
  instructions text not null default '' check (length(instructions) <= 500),
  updated_at timestamptz not null default now(),
  -- "Pay at pick-up" has no QR code of its own: its down payment is paid with another method.
  constraint payment_options_no_qr_at_pickup check (method <> 'pay_at_pickup' or qr_image_path is null)
);

comment on table public.payment_options is
  'Which payment methods the pay page offers, and the company''s own QR code for methods paid by hand.';

create trigger payment_options_set_updated_at before update on public.payment_options
  for each row execute function public.set_updated_at();

-- Every method starts switched on, as before this table existed.
insert into public.payment_options (method)
select unnest(enum_range(null::public.payment_method))
on conflict (method) do nothing;

-- Visitors read the options (the pay page shows the ones switched on); the "Payment options" page
-- changes them. Rows are never added or removed from the website.
alter table public.payment_options enable row level security;
create policy "Anyone reads payment options" on public.payment_options
  for select to anon, authenticated using (true);
create policy "Payment options page changes payment options" on public.payment_options
  for update to authenticated
  using ((select public.staff_can('{payment_options}')))
  with check ((select public.staff_can('{payment_options}')));

grant select on public.payment_options to anon, authenticated;
grant update (enabled, qr_image_path, instructions) on public.payment_options to authenticated;
grant all on public.payment_options to service_role;

-- The Owner and Co-Owner can open the new page. (The Owner can anyway; this keeps its list complete.)
update public.staff_roles
set permissions = array_append(permissions, 'payment_options')
where (is_owner or name = 'Co-Owner') and not ('payment_options' = any (permissions));

-- ---------------------------------------------------------------------------
-- The QR code pictures: a PUBLIC bucket, since customers must see them. Only the "Payment options"
-- page adds, replaces or removes them.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-qr-codes', 'payment-qr-codes', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "Payment options page reads QR codes" on storage.objects
  for select to authenticated
  using (bucket_id = 'payment-qr-codes' and (select public.staff_can('{payment_options}')));
create policy "Payment options page adds QR codes" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'payment-qr-codes' and (select public.staff_can('{payment_options}')));
create policy "Payment options page deletes QR codes" on storage.objects
  for delete to authenticated
  using (bucket_id = 'payment-qr-codes' and (select public.staff_can('{payment_options}')));

-- ---------------------------------------------------------------------------
-- The customer says they paid by QR code (website payment server only)
-- ---------------------------------------------------------------------------

-- Saves the customer's word that they paid with a method that has the company's QR code: a payment
-- with status 'processing', for staff to check. method is what the customer chose; with
-- 'pay_at_pickup', down_payment_method is how they paid the down payment. provider_ref is the
-- reference number from their app's receipt, if they gave one.
create function public.report_manual_payment(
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
  if v_booking.status <> 'approved' or exists (select 1 from public.payments p where p.booking_id = v_booking.id) then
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

  -- EMAIL TRIGGER GOES HERE: tell the company inbox a QR payment is waiting to be checked.
  return public.booking_details(v_booking.id, true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff mark a booking as paid (the booking page, "Bookings" permission)
-- ---------------------------------------------------------------------------

-- Confirms a booking that is waiting for payment, once staff have seen the money arrive.
--   * in full (down_payment_only = false): the payment is the full total, paid with `method` (by
--     default the method the customer reported). Replaces what the customer reported.
--   * down_payment_only: only for a reported "Pay at pick-up" down payment. The payment stays
--     'pending' until staff record the balance at pick-up, like an online down payment.
-- Allowed after the payment deadline too: staff decide whether a late payment still counts, as long
-- as the booking has not been cancelled.
create function public.mark_booking_paid(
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
  if v_booking.status <> 'approved' then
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

  update public.bookings b set status = 'confirmed' where b.id = v_booking.id;

  insert into public.activities (type, body, customer_id, author_id)
  values (
    'status_change',
    case when mark_booking_paid.down_payment_only
      then format('Down payment for booking %s marked as received. Booking confirmed; the balance is due at pick-up.', v_booking.reference)
      else format('Booking %s marked as paid in full (%s) and confirmed.', v_booking.reference, v_method)
    end,
    v_booking.customer_id,
    (select auth.uid())
  );

  -- EMAIL TRIGGER GOES HERE: bookingConfirmedEmail to the customer.
  return public.booking_details(v_booking.id, true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------

revoke execute on function
  public.report_manual_payment(uuid, public.payment_method, public.payment_method, text),
  public.mark_booking_paid(uuid, public.payment_method, boolean)
from public, anon, authenticated;

grant execute on function public.report_manual_payment(uuid, public.payment_method, public.payment_method, text) to service_role;
-- Checks the signed-in staff member's role itself (Bookings permission).
grant execute on function public.mark_booking_paid(uuid, public.payment_method, boolean) to authenticated;
