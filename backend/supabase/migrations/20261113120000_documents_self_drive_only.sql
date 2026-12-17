-- Documents for self-drive only: a booking "With a Driver", and every Tours & Transfers booking (our driver
-- drives), no longer asks for a valid ID, proof of billing or driver's license. Only a self-drive booking
-- ("Vehicle only") sends the three photos.
--
-- The rest of the workflow is unchanged, so the payment deadline, the overdue job, the reminders and the
-- emails still work: a booking sent on the website still starts with documents_status = 'pending' (that is
-- what marks a request sent on the website), the customer pays, and staff check it. For a booking without
-- documents "Approve booking" sets documents_status to 'verified' (approved, or confirmed when already paid);
-- there are no photos to reject, so staff decline it (and refund it) instead.

-- ---------------------------------------------------------------------------
-- Which photos a booking needs
-- ---------------------------------------------------------------------------

-- Self-drive car bookings need the three photos; bookings with a driver and trips need none.
create function public.booking_needs_documents(booking public.bookings)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select booking.trip_name is null and not booking.with_driver;
$$;

-- The same as in …_trip_bookings.sql, except that a booking that needs no documents takes none (any photo
-- sent with it is ignored, and `documents` may be null).
create or replace function public.attach_booking_documents(booking_id uuid, documents jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_kind public.document_kind;
  v_path text;
begin
  select * into v_booking from public.bookings b where b.id = attach_booking_documents.booking_id;
  if not found then
    raise exception 'not_found' using detail = 'Booking not found.';
  end if;
  if not public.booking_needs_documents(v_booking) then
    return;
  end if;

  if attach_booking_documents.documents is null or jsonb_typeof(attach_booking_documents.documents) <> 'object' then
    raise exception 'invalid_input' using detail = 'Documents are required.';
  end if;

  delete from public.booking_documents d where d.booking_id = attach_booking_documents.booking_id;

  foreach v_kind in array enum_range(null::public.document_kind) loop
    v_path := attach_booking_documents.documents -> v_kind::text ->> 'path';
    if v_path is null or v_path !~ '^uploads/[0-9a-f-]{36}/[A-Za-z0-9._-]+$' then
      raise exception 'invalid_input' using detail = format('The %s photo is missing.', v_kind);
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'booking-documents' and o.name = v_path) then
      raise exception 'invalid_input' using detail = format('The %s photo was not uploaded.', v_kind);
    end if;
    if exists (select 1 from public.booking_documents d where d.storage_path = v_path) then
      raise exception 'invalid_input' using detail = format('The %s photo belongs to another booking.', v_kind);
    end if;
    insert into public.booking_documents (booking_id, kind, storage_path, file_name)
    values (
      attach_booking_documents.booking_id,
      v_kind,
      v_path,
      left(coalesce(attach_booking_documents.documents -> v_kind::text ->> 'fileName', ''), 255)
    );
  end loop;
end;
$$;

revoke execute on function public.booking_needs_documents(public.bookings) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Staff checking a booking without documents
-- ---------------------------------------------------------------------------

-- The same as in …_pay_before_review.sql, except that:
--   * a booking with no photos cannot have its photos rejected (decline it instead), and
--   * every request sent on the website (documents_status set), with photos or not, is confirmed only once
--     it is paid and staff have checked it, never with the status buttons alone.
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

    if new.status = 'cancelled' then
      new.cancelled_at := coalesce(new.cancelled_at, now());
      new.cancelled_by := coalesce(new.cancelled_by, 'staff');
    end if;
  end if;

  return new;
end;
$$;
