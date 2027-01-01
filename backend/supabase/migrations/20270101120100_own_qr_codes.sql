-- QR codes the company adds itself on the Payment Options page (a bank, GoTyme, ...), besides the built-in GCash,
-- Maya, PayPal and Wise. Each has a name, a picture and instructions, and is paid by hand like the others.
--
-- A payment by one of them is saved with method (or down_payment_method) 'other' and the code's name in
-- payments.method_name. The name is copied, so renaming or deleting a code never changes an old payment.
--
-- Apply this (and …_own_qr_codes_enum.sql before it) BEFORE deploying the website. The website that is live
-- meanwhile keeps working: both functions only gain an optional parameter.

create table public.own_qr_codes (
  id uuid primary key default gen_random_uuid(),
  name text not null constraint own_qr_codes_name_check check (name = trim(name) and length(name) between 1 and 40),
  -- Offered to customers on the pay page, once it has a picture.
  enabled boolean not null default true,
  -- A path in the public "payment-qr-codes" bucket.
  qr_image_path text, -- a file in payment-qr-codes, or the picture itself as a data URL
  instructions text not null default '' check (length(instructions) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index own_qr_codes_name_key on public.own_qr_codes (lower(name));
comment on table public.own_qr_codes is 'QR codes the company added itself on the Payment Options page.';

create trigger own_qr_codes_set_updated_at before update on public.own_qr_codes
  for each row execute function public.set_updated_at();

-- Visitors read them (the pay page shows the ones switched on); the Payment Options page changes them.
alter table public.own_qr_codes enable row level security;
create policy "Anyone reads own QR codes" on public.own_qr_codes
  for select to anon, authenticated using (true);
create policy "Manage payment options adds own QR codes" on public.own_qr_codes
  for insert to authenticated with check ((select public.staff_has('{manage_payment_options}')));
create policy "Manage payment options changes own QR codes" on public.own_qr_codes
  for update to authenticated
  using ((select public.staff_has('{manage_payment_options}')))
  with check ((select public.staff_has('{manage_payment_options}')));
create policy "Manage payment options deletes own QR codes" on public.own_qr_codes
  for delete to authenticated using ((select public.staff_has('{manage_payment_options}')));

revoke all on public.own_qr_codes from anon, authenticated;
grant select on public.own_qr_codes to anon, authenticated;
grant insert (name, qr_image_path, instructions), update (name, enabled, qr_image_path, instructions), delete on public.own_qr_codes to authenticated;
grant all on public.own_qr_codes to service_role;

alter table public.payments add column method_name text;
comment on column public.payments.method_name is
  'The name of the company''s own QR code it was paid with, when method or down_payment_method is ''other''.';

-- The same function as in …_confirm_qr_payments.sql, plus the company's own QR codes.
drop function public.report_manual_payment(uuid, public.payment_method, public.payment_method, text, text);
create function public.report_manual_payment(
  booking_id uuid,
  method public.payment_method,
  down_payment_method public.payment_method default null,
  provider_ref text default null,
  proof_path text default null,
  own_qr_code_id uuid default null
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
  v_own public.own_qr_codes;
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
  if v_paid_with = 'other' then
    select * into v_own from public.own_qr_codes q
    where q.id = report_manual_payment.own_qr_code_id and q.enabled and q.qr_image_path is not null;
  end if;
  if (v_at_pickup or v_paid_with <> 'other')
       and not exists (select 1 from public.payment_options o where o.method = report_manual_payment.method and o.enabled)
     or v_paid_with = 'other' and v_own.id is null
     or v_paid_with <> 'other' and not exists (
       select 1 from public.payment_options o
       where o.method = v_paid_with and o.enabled and o.qr_image_path is not null
     ) then
    raise exception 'method_unavailable' using detail = 'This payment method is not offered.';
  end if;

  insert into public.payments (booking_id, method, amount, status, provider_ref, down_payment_method, down_payment_amount, proof_path, method_name)
  values (
    v_booking.id,
    report_manual_payment.method,
    v_booking.total,
    'processing',
    v_ref,
    case when v_at_pickup then v_paid_with end,
    case when v_at_pickup then ceil(v_booking.total * (select s.down_payment_rate from public.settings s))::integer end,
    v_proof,
    v_own.name
  );

  insert into public.activities (type, body, customer_id)
  values (
    'note',
    format('The customer says they paid for booking %s by QR code (%s%s). Check it arrived, then mark the booking as paid.',
      v_booking.reference, coalesce(v_own.name, v_paid_with::text), coalesce(', reference ' || v_ref, '')),
    v_booking.customer_id
  );

  return public.booking_details(v_booking.id, true);
end;
$$;

revoke execute on function public.report_manual_payment(uuid, public.payment_method, public.payment_method, text, text, uuid) from public, anon, authenticated;
grant execute on function public.report_manual_payment(uuid, public.payment_method, public.payment_method, text, text, uuid) to service_role;

-- The same function as in …_record_payment_once.sql, plus method_name (null = the one the customer reported).
drop function public.mark_booking_paid(uuid, public.payment_method, boolean);
create function public.mark_booking_paid(
  booking_id uuid,
  method public.payment_method default null,
  down_payment_only boolean default false,
  method_name text default null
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
  v_name text;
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
  if v_method = 'other' then
    v_name := coalesce(nullif(trim(mark_booking_paid.method_name), ''), v_payment.method_name);
    if v_name is null or length(v_name) > 40 then
      raise exception 'invalid_input' using detail = 'Say which QR code the booking was paid with.';
    end if;
  end if;

  if mark_booking_paid.down_payment_only then
    v_down := ceil(v_booking.total * (select s.down_payment_rate from public.settings s))::integer;
    if v_payment.id is null then
      insert into public.payments (booking_id, method, amount, status, down_payment_method, down_payment_amount, method_name)
      values (v_booking.id, 'pay_at_pickup', v_booking.total, 'pending', v_method, v_down, v_name);
    else
      update public.payments p
      set method = 'pay_at_pickup', amount = v_booking.total, status = 'pending',
          down_payment_method = v_method, down_payment_amount = v_down, method_name = v_name
      where p.id = v_payment.id;
    end if;
  elsif v_payment.id is null then
    insert into public.payments (booking_id, method, amount, status, method_name)
    values (v_booking.id, v_method, v_booking.total, 'paid', v_name);
  else
    update public.payments p
    set method = v_method, amount = v_booking.total, status = 'paid',
        down_payment_method = null, down_payment_amount = null, method_name = v_name
    where p.id = v_payment.id;
  end if;

  -- Confirmed once the documents are verified too (a pending booking is confirmed when staff approve them).
  update public.bookings b set status = 'confirmed' where b.id = v_booking.id and b.status = 'approved';

  insert into public.activities (type, body, customer_id, author_id)
  values (
    'status_change',
    case when mark_booking_paid.down_payment_only
      then format('Down payment for booking %s marked as received (%s); the balance is due at pick-up.', v_booking.reference, coalesce(v_name, v_method::text))
      else format('Booking %s marked as paid in full (%s).', v_booking.reference, coalesce(v_name, v_method::text))
    end || case when v_booking.status = 'approved' then ' Booking confirmed.' else ' Check the documents to confirm it.' end,
    v_booking.customer_id,
    (select auth.uid())
  );

  return public.booking_details(v_booking.id, true);
end;
$$;

revoke execute on function public.mark_booking_paid(uuid, public.payment_method, boolean, text) from public, anon, authenticated;
grant execute on function public.mark_booking_paid(uuid, public.payment_method, boolean, text) to authenticated;

-- The same function as in …_confirm_qr_payments.sql, with the name of the company's own QR code in the log.
-- Returns the path of the screenshot, for the website to remove the file (null without one).
create or replace function public.payment_not_received(booking_id uuid)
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
    v_booking.reference, coalesce(v_payment.method_name, v_payment.down_payment_method::text, v_payment.method::text),
    coalesce(', reference ' || v_payment.provider_ref, '')), v_booking.customer_id, (select auth.uid()));
  return v_payment.proof_path;
end;
$$;
