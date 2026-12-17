-- Roles and permissions for the staff panel.
--
-- Each staff member has one role, and a role lists the admin pages its people may open (the
-- Dashboard is open to every active staff member). The built-in **Owner** role can do everything,
-- including the Users screen, where the Owner creates roles and gives them to people.
--
-- The Owner role is only ever given in Supabase (the SQL editor, or a server using the service-role
-- key), never from the website:
--
--   update public.staff set role_id = (select id from public.staff_roles where is_owner)
--   where email = 'you@example.com';
--
-- Row-level security below follows the same permissions, so a role without "Bookings" cannot read
-- bookings through the API either. A page that shows another page's records (a customer's bookings,
-- the names on a task) gets read access to them; changing them needs that page's own permission.

-- The pages a role can be given. Same ids as STAFF_PERMISSIONS in frontend/src/lib/constants.ts.
create type public.staff_permission as enum (
  'customers', 'leads', 'pipeline', 'tasks', 'bookings', 'reports', 'pricing', 'reviews', 'emails'
);

create table public.staff_roles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  description text not null default '',
  -- The Owner role: every permission, plus the Users screen. There is exactly one.
  is_owner boolean not null default false,
  permissions public.staff_permission[] not null default '{}',
  created_at timestamptz not null default now()
);

create unique index staff_roles_name_key on public.staff_roles (lower(trim(name)));
create unique index staff_roles_one_owner on public.staff_roles (is_owner) where is_owner;

-- No role = Dashboard only.
alter table public.staff add column role_id uuid references public.staff_roles (id);
create index staff_role_id_idx on public.staff (role_id);

comment on table public.staff is
  'Staff accounts. Each has one role (staff_roles) that decides which admin pages they may open.';

-- The two roles every project starts with. Co-Owner can open every page but not the Users screen.
insert into public.staff_roles (name, description, is_owner, permissions) values
  ('Owner', 'Everything, including users and roles. Given in Supabase only.', true,
    enum_range(null::public.staff_permission)),
  ('Co-Owner', 'Every page except Users.', false, enum_range(null::public.staff_permission));

-- Everyone who was staff before roles existed could do everything; keep them working as Co-Owners
-- until the Owner (set in Supabase) decides otherwise.
-- (Skipped on an empty table, where the "one active account" check would refuse the update.)
do $$
begin
  if exists (select 1 from public.staff) then
    update public.staff set role_id = (select id from public.staff_roles where name = 'Co-Owner');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Helpers for row-level security. security definer so they can read staff and roles whatever the
-- caller may see.
-- ---------------------------------------------------------------------------

-- Is the signed-in user an active staff member with the Owner role?
create function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.staff s
    join public.staff_roles r on r.id = s.role_id
    where s.id = (select auth.uid()) and s.active and r.is_owner
  );
$$;

-- Does the signed-in user's role include at least one of these permissions? (The Owner has them all.)
create function public.staff_can(wanted public.staff_permission[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.staff s
    join public.staff_roles r on r.id = s.role_id
    where s.id = (select auth.uid()) and s.active and (r.is_owner or r.permissions && wanted)
  );
$$;

-- ---------------------------------------------------------------------------
-- Rules for roles, whoever writes them.
-- "From the website" = a signed-in user's request (auth.uid() is set). The SQL editor and the
-- service-role key have no signed-in user, so they may do anything here.
-- ---------------------------------------------------------------------------

create function public.staff_roles_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  from_website boolean := (select auth.uid()) is not null;
begin
  if from_website and tg_op <> 'INSERT' and old.is_owner then
    raise exception 'system_role' using detail = 'The Owner role can only be changed in Supabase.';
  end if;
  if tg_op = 'DELETE' then
    if exists (select 1 from public.staff where role_id = old.id) then
      raise exception 'has_users' using detail = 'Give these people another role first.';
    end if;
    return old;
  end if;
  if from_website and new.is_owner then
    raise exception 'system_role' using detail = 'There is only one Owner role.';
  end if;
  new.name := trim(new.name);
  new.description := trim(new.description);
  -- Keep each permission once, in a stable order.
  new.permissions := array(select distinct p from unnest(new.permissions) p order by p);
  return new;
end;
$$;

create trigger staff_roles_guard before insert or update or delete on public.staff_roles
  for each row execute function public.staff_roles_guard();

-- The Owner role is given and taken away in Supabase only, and an Owner cannot be deactivated from
-- the website.
create function public.staff_owner_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  owner_role uuid := (select id from public.staff_roles where is_owner);
begin
  if (select auth.uid()) is null then
    return new;
  end if;
  if new.role_id is not distinct from owner_role
    and (tg_op = 'INSERT' or old.role_id is distinct from owner_role) then
    raise exception 'system_role' using detail = 'The Owner role can only be given in Supabase.';
  end if;
  if tg_op = 'UPDATE' and old.role_id is not distinct from owner_role then
    if new.role_id is distinct from owner_role then
      raise exception 'system_role' using detail = 'An Owner''s role can only be changed in Supabase.';
    end if;
    if old.active and not new.active then
      raise exception 'system_role' using detail = 'An Owner can only be deactivated in Supabase.';
    end if;
  end if;
  return new;
end;
$$;

create trigger staff_owner_guard before insert or update of role_id, active on public.staff
  for each row execute function public.staff_owner_guard();

-- ---------------------------------------------------------------------------
-- Row-level security: replace "every staff member may do everything" with the role's permissions.
-- ---------------------------------------------------------------------------

alter table public.staff_roles enable row level security;

-- Every staff member reads the roles (their own decides what the screens show); only the Owner
-- changes them.
create policy "Staff read roles" on public.staff_roles
  for select to authenticated using ((select public.is_staff()));
create policy "Owner manages roles" on public.staff_roles
  for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));

-- Staff accounts: everyone reads them (names on tasks, leads and notes); only the Owner changes them.
drop policy "Staff manage staff" on public.staff;
create policy "Staff read staff" on public.staff
  for select to authenticated using ((select public.is_staff()));
create policy "Owner manages staff" on public.staff
  for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));

-- Settings and the vehicle catalog: every staff member reads them (vehicle names on bookings);
-- Pricing changes them.
drop policy "Staff manage settings" on public.settings;
create policy "Pricing manages settings" on public.settings
  for all to authenticated
  using ((select public.staff_can('{pricing}'))) with check ((select public.staff_can('{pricing}')));

drop policy "Staff manage vehicles" on public.vehicles;
create policy "Staff read vehicles" on public.vehicles
  for select to authenticated using ((select public.is_staff()));
create policy "Pricing manages vehicles" on public.vehicles
  for all to authenticated
  using ((select public.staff_can('{pricing}'))) with check ((select public.staff_can('{pricing}')));

-- Website accounts' profiles (name and phone): the people who look after customers.
drop policy "Staff read profiles" on public.profiles;
create policy "Staff read profiles" on public.profiles
  for select to authenticated using ((select public.staff_can('{customers,bookings}')));

-- Customers: read wherever a customer's name shows; added by Customers or by converting a lead;
-- changed and deleted by Customers.
drop policy "Staff manage customers" on public.customers;
create policy "Staff read customers" on public.customers
  for select to authenticated
  using ((select public.staff_can('{customers,leads,pipeline,tasks,bookings,reports}')));
create policy "Staff add customers" on public.customers
  for insert to authenticated with check ((select public.staff_can('{customers,leads,pipeline}')));
create policy "Customers page changes customers" on public.customers
  for update to authenticated
  using ((select public.staff_can('{customers}'))) with check ((select public.staff_can('{customers}')));
create policy "Customers page deletes customers" on public.customers
  for delete to authenticated using ((select public.staff_can('{customers}')));

-- Leads: Leads and Pipeline change them; Tasks and Reports read them.
drop policy "Staff manage leads" on public.leads;
create policy "Staff read leads" on public.leads
  for select to authenticated using ((select public.staff_can('{leads,pipeline,tasks,reports}')));
create policy "Leads and pipeline change leads" on public.leads
  for all to authenticated
  using ((select public.staff_can('{leads,pipeline}'))) with check ((select public.staff_can('{leads,pipeline}')));

-- Extra phone numbers and emails of customers and leads.
drop policy "Staff manage contact details" on public.contact_details;
create policy "Staff manage contact details" on public.contact_details
  for all to authenticated
  using ((select public.staff_can('{customers,leads,pipeline}')))
  with check ((select public.staff_can('{customers,leads,pipeline}')));

-- Notes and history: written by every page that changes a customer, lead, task or booking.
drop policy "Staff manage activities" on public.activities;
create policy "Staff manage activities" on public.activities
  for all to authenticated
  using ((select public.staff_can('{customers,leads,pipeline,tasks,bookings}')))
  with check ((select public.staff_can('{customers,leads,pipeline,tasks,bookings}')));

-- Tasks: the Tasks page, and the follow-ups on a customer's or lead's page.
drop policy "Staff manage tasks" on public.tasks;
create policy "Staff manage tasks" on public.tasks
  for all to authenticated
  using ((select public.staff_can('{tasks,customers,leads}')))
  with check ((select public.staff_can('{tasks,customers,leads}')));

-- Bookings and payments: Bookings changes them; Customers (booking history) and Reports read them.
drop policy "Staff manage bookings" on public.bookings;
create policy "Staff read bookings" on public.bookings
  for select to authenticated using ((select public.staff_can('{bookings,customers,reports}')));
create policy "Bookings page changes bookings" on public.bookings
  for all to authenticated
  using ((select public.staff_can('{bookings}'))) with check ((select public.staff_can('{bookings}')));

drop policy "Staff manage payments" on public.payments;
create policy "Staff read payments" on public.payments
  for select to authenticated using ((select public.staff_can('{bookings,customers,reports}')));
create policy "Bookings page changes payments" on public.payments
  for all to authenticated
  using ((select public.staff_can('{bookings}'))) with check ((select public.staff_can('{bookings}')));

-- The customer's ID photos and QR payment attempts: Bookings only.
drop policy "Staff manage booking documents" on public.booking_documents;
create policy "Bookings page manages booking documents" on public.booking_documents
  for all to authenticated
  using ((select public.staff_can('{bookings}'))) with check ((select public.staff_can('{bookings}')));

drop policy "Staff read payment sessions" on public.payment_sessions;
create policy "Bookings page reads payment sessions" on public.payment_sessions
  for select to authenticated using ((select public.staff_can('{bookings}')));

drop policy "Staff read booking documents" on storage.objects;
create policy "Bookings page reads booking documents" on storage.objects
  for select to authenticated
  using (bucket_id = 'booking-documents' and (select public.staff_can('{bookings}')));
drop policy "Staff delete booking documents" on storage.objects;
create policy "Bookings page deletes booking documents" on storage.objects
  for delete to authenticated
  using (bucket_id = 'booking-documents' and (select public.staff_can('{bookings}')));

drop policy "Staff manage reviews" on public.reviews;
create policy "Reviews page manages reviews" on public.reviews
  for all to authenticated
  using ((select public.staff_can('{reviews}'))) with check ((select public.staff_can('{reviews}')));

-- ---------------------------------------------------------------------------
-- Grants (see …_table_privileges.sql)
-- ---------------------------------------------------------------------------

grant select, insert, update, delete on public.staff_roles to authenticated;
grant all on public.staff_roles to service_role;
grant execute on function public.is_owner(), public.staff_can(public.staff_permission[]) to authenticated, service_role;
