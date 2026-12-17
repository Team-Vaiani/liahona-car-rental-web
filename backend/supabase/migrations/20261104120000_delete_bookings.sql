-- Staff can delete a booking (Admin → Bookings → a booking → Delete booking): test bookings, spam and
-- fraud. Customers with bookings still cannot be deleted (…_business_rules.sql), so deleting a
-- customer's bookings first is how such a customer is removed.
--
-- The booking's payment is deleted with it (payments.booking_id is "on delete restrict", so it goes
-- first); its document rows, checkout sessions and queued emails follow by cascade. No money moves:
-- a real payment is refunded first ("Decline and refund"). Reviews only keep the reference as text and
-- stay. The document photos live in Storage, which SQL may not delete from, so the function returns
-- their paths and the website removes the files.

create function public.delete_booking(booking_id uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_paths text[];
begin
  if not public.staff_can('{bookings}') then
    raise exception 'forbidden' using errcode = '42501', detail = 'Only the Bookings page can delete bookings.';
  end if;

  select * into v_booking from public.bookings b where b.id = delete_booking.booking_id for update;
  if not found then
    raise exception 'not_found' using detail = 'Booking not found.';
  end if;

  select coalesce(array_agg(d.storage_path), '{}') into v_paths
  from public.booking_documents d where d.booking_id = v_booking.id;

  delete from public.payments p where p.booking_id = v_booking.id;
  delete from public.bookings b where b.id = v_booking.id;

  insert into public.activities (type, body, customer_id, author_id)
  values ('note', format('Booking %s deleted.', v_booking.reference), v_booking.customer_id, (select auth.uid()));

  return v_paths;
end;
$$;

-- Checks the signed-in staff member's role itself (Bookings permission).
grant execute on function public.delete_booking(uuid) to authenticated;
