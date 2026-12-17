-- Emails: an outbox the database fills, and the website empties by sending through Resend.
--
-- Every moment that should send an email (a booking request, documents approved or rejected, a
-- payment, a cancellation, a contact-form message, a payment reminder) adds a row here, in the same
-- transaction as the change itself: if the change is saved, its email is queued; if not, nothing is.
-- The website's route POST /api/emails/send (frontend/src/app/api/emails/send/route.ts) claims the
-- pending rows, renders each email from frontend/src/emails and sends it, then marks it sent.
--
-- The database asks the website to send:
--   * straight away, after rows are added (pg_net, an HTTP call made once the transaction commits), and
--   * every minute (pg_cron), to retry anything that failed.
-- Both need the website's address and a shared secret, kept in Supabase Vault (see backend/README.md,
-- "Emails"). Without them nothing is sent, and the rows wait.
--
-- The account emails (sign-up confirmation, login code, staff invitation, password reset) do not go
-- through here: Supabase Auth calls the website's "Send Email Hook" (/api/auth/send-email) directly.

create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  -- Which email: the template it is rendered with (frontend/src/emails, OUTBOX_EMAILS).
  event text not null check (event ~ '^[a-z_]+$'),
  booking_id uuid references public.bookings (id) on delete cascade,
  lead_id uuid references public.leads (id) on delete cascade,
  -- Extra details the email needs (e.g. who cancelled).
  payload jsonb not null default '{}'::jsonb,
  -- Set for emails that must go out once only (a payment reminder per booking).
  dedupe_key text unique,
  created_at timestamptz not null default now(),
  -- Sending: claimed by a send run, the number of tries, and the result.
  claimed_at timestamptz,
  attempts integer not null default 0,
  sent_at timestamptz,
  -- The email service's id for the email, or the last error.
  provider_id text,
  last_error text,
  constraint email_outbox_has_subject check (num_nonnulls(booking_id, lead_id) = 1)
);

create index email_outbox_pending_idx on public.email_outbox (created_at) where sent_at is null;
create index email_outbox_booking_idx on public.email_outbox (booking_id);

-- Staff with the Emails page see what was sent (and what failed); only the website's server changes it.
alter table public.email_outbox enable row level security;
create policy "Emails page reads the outbox" on public.email_outbox
  for select to authenticated using ((select public.staff_can('{emails}')));

grant select on public.email_outbox to authenticated;
grant all on public.email_outbox to service_role;

-- ---------------------------------------------------------------------------
-- What queues an email
-- ---------------------------------------------------------------------------

create function public.queue_email(event text, booking_id uuid, lead_id uuid default null, payload jsonb default '{}'::jsonb, dedupe_key text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.email_outbox (event, booking_id, lead_id, payload, dedupe_key)
  values (queue_email.event, queue_email.booking_id, queue_email.lead_id, coalesce(queue_email.payload, '{}'::jsonb), queue_email.dedupe_key)
  on conflict (dedupe_key) do nothing;
$$;

-- Bookings: a request sent on the website, new photos, documents approved or rejected, confirmed
-- (paid), cancelled.
create function public.bookings_queue_emails()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- Requests from the website come with documents to check; bookings staff enter by hand do not.
    if new.documents_status = 'pending' then
      perform public.queue_email('request_received', new.id);
      perform public.queue_email('staff_new_request', new.id);
    end if;
    return new;
  end if;

  if old.documents_status = 'rejected' and new.documents_status = 'pending' then
    perform public.queue_email('staff_photos_resent', new.id);
  end if;
  if new.documents_status = 'rejected' and old.documents_status is distinct from 'rejected' then
    perform public.queue_email('documents_rejected', new.id, payload => jsonb_build_object('reason', new.rejection_reason));
  end if;
  if old.status = 'pending' and new.status = 'approved' then
    perform public.queue_email('documents_approved', new.id);
  end if;
  if old.status <> 'confirmed' and new.status = 'confirmed' then
    perform public.queue_email('booking_confirmed', new.id);
  end if;
  if old.status <> 'cancelled' and new.status = 'cancelled' then
    perform public.queue_email('booking_cancelled', new.id, payload => jsonb_build_object('by', new.cancelled_by));
    if new.cancelled_by = 'customer' then
      perform public.queue_email('staff_booking_cancelled', new.id);
    end if;
  end if;
  return new;
end;
$$;

create trigger bookings_queue_emails after insert or update on public.bookings
  for each row execute function public.bookings_queue_emails();

-- Payments: a customer says they paid by QR code (staff check it), and the balance of a "Pay at
-- pick-up" booking received.
create function public.payments_queue_emails()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'processing' then
      perform public.queue_email('staff_payment_reported', new.booking_id);
    end if;
  elsif old.status = 'pending' and new.status = 'paid' then
    perform public.queue_email('balance_received', new.booking_id);
  end if;
  return new;
end;
$$;

create trigger payments_queue_emails after insert or update of status on public.payments
  for each row execute function public.payments_queue_emails();

-- The contact form: tell the team, and tell the visitor we got it.
create function public.leads_queue_emails()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.source = 'website' then
    perform public.queue_email('staff_new_message', null, new.id);
    if coalesce(new.email, '') <> '' then
      perform public.queue_email('message_received', null, new.id);
    end if;
  end if;
  return new;
end;
$$;

create trigger leads_queue_emails after insert on public.leads
  for each row execute function public.leads_queue_emails();

-- A reminder a few hours before the payment deadline, once per booking. Run by pg_cron below.
create function public.queue_payment_reminders(hours_before integer default 6)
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
    where b.status = 'approved'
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
-- Sending: claimed by the website's server (service-role key)
-- ---------------------------------------------------------------------------

-- Takes up to `max_count` emails to send now: not sent, tried fewer than 5 times, and not taken by
-- another run in the last 5 minutes (a run that crashed releases them that way).
create function public.claim_pending_emails(max_count integer default 20)
returns setof public.email_outbox
language sql
security definer
set search_path = ''
as $$
  update public.email_outbox o
  set claimed_at = now(), attempts = o.attempts + 1
  where o.id in (
    select p.id from public.email_outbox p
    where p.sent_at is null
      and p.attempts < 5
      and (p.claimed_at is null or p.claimed_at < now() - interval '5 minutes')
    order by p.created_at
    limit claim_pending_emails.max_count
    for update skip locked
  )
  returning o.*;
$$;

-- ---------------------------------------------------------------------------
-- Asking the website to send (pg_net + Vault, on hosted Supabase)
-- ---------------------------------------------------------------------------

-- Calls the website's send route if there is anything to send and the address and secret are in
-- Vault (secrets "email_send_url" and "email_send_secret"). Does nothing where pg_net or Vault are
-- missing (e.g. the tests' plain Postgres).
create function public.request_email_send()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if to_regclass('net.http_request_queue') is null or to_regclass('vault.decrypted_secrets') is null then
    return;
  end if;
  if not exists (select 1 from public.email_outbox o where o.sent_at is null and o.attempts < 5) then
    return;
  end if;
  execute $sql$select decrypted_secret from vault.decrypted_secrets where name = 'email_send_url'$sql$ into v_url;
  execute $sql$select decrypted_secret from vault.decrypted_secrets where name = 'email_send_secret'$sql$ into v_secret;
  if v_url is null or v_secret is null then
    return;
  end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 10000)'
  using v_url,
    jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
    '{}'::jsonb;
end;
$$;

-- Straight after emails are queued (the call leaves once the transaction commits).
create function public.email_outbox_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.request_email_send();
  return null;
end;
$$;

create trigger email_outbox_request_send after insert on public.email_outbox
  for each statement execute function public.email_outbox_after_insert();

-- Every minute: retry, and queue the payment reminders. Where pg_cron and pg_net are available
-- (hosted Supabase: enable pg_net under Database → Extensions).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('queue-payment-reminders', '*/15 * * * *', 'select public.queue_payment_reminders()');
    perform cron.schedule('send-pending-emails', '* * * * *', 'select public.request_email_send()');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Who may call what: only the database itself and the website's server
-- ---------------------------------------------------------------------------

revoke execute on function
  public.queue_email(text, uuid, uuid, jsonb, text),
  public.queue_payment_reminders(integer),
  public.claim_pending_emails(integer),
  public.request_email_send()
from public, anon, authenticated;

grant execute on function
  public.queue_payment_reminders(integer),
  public.claim_pending_emails(integer),
  public.booking_details(uuid, boolean)
to service_role;
