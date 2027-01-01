-- A booking sent on the website is confirmed only once a payment is recorded, whichever way staff change it.
-- The website already works this way; now the database refuses it too.
--
-- The same function as in …_follow_rental_terms.sql, with two changes: an approved booking needs its payment
-- to be confirmed, and the check of a booking (documents_status) cannot be removed.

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
    if new.documents_status is null then
      raise exception 'invalid_transition' using detail = 'The check of a booking cannot be removed.';
    end if;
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

    -- A request sent on the website is confirmed only once it is paid and staff have checked it. An approved
    -- booking has been checked, so only the payment is left.
    if new.status = 'confirmed'
       and (old.status = 'approved' or old.documents_status is not null
            or exists (select 1 from public.booking_documents where booking_id = new.id))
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
