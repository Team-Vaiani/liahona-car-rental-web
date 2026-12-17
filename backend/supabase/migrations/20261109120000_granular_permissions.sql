-- Granular staff permissions, Discord-style.
--
-- Until now a role listed the admin pages its people could open, and only the Owner could manage users
-- and roles. Now:
--
-- * A role holds permissions ("nodes") such as view_customers, add_customers or delete_customers, so
--   each page's actions are given one by one. The ids match STAFF_PERMISSIONS in
--   frontend/src/lib/constants.ts.
-- * "administrator" gives every permission, including the Users page.
-- * Roles are ranked (staff_roles.position, 1 = highest under the Owner, who is always 0). Like Discord,
--   people only manage roles and users ranked below their own role, and only give or take away
--   permissions they have themselves. The Owner stays above everyone and is still given in Supabase
--   only.
-- * The Users page has its own permissions: manage_permissions (edit, add, delete and rank roles),
--   manage_users (change someone's details and role), add_users and remove_users (deactivate and
--   reactivate).
--
-- Existing roles keep what they could do: each old page permission becomes all of that page's new
-- permissions. The old "pricing" permission (from the removed Pricing page) is dropped.

-- ---------------------------------------------------------------------------
-- Every permission there is, in the order the website lists them.
-- ---------------------------------------------------------------------------

create function public.staff_permission_nodes()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'administrator',
    'view_customers', 'add_customers', 'delete_customers',
    'view_leads', 'add_leads', 'delete_leads',
    'view_pipeline',
    'view_tasks', 'add_tasks', 'delete_tasks',
    'view_bookings', 'review_bookings', 'manage_bookings', 'delete_bookings',
    'view_reports',
    'view_reviews', 'add_reviews', 'manage_reviews',
    'view_emails',
    'manage_payment_options',
    'edit_website_pages', 'manage_renter_photos', 'manage_vehicles', 'manage_trips', 'manage_delivery_fees',
    'manage_permissions', 'manage_users', 'add_users', 'remove_users'
  ]::text[];
$$;

-- ---------------------------------------------------------------------------
-- Roles: permissions become text, and roles get a rank.
-- ---------------------------------------------------------------------------

-- The guard below is replaced; drop it first so converting the column does not run it.
drop trigger staff_roles_guard on public.staff_roles;

-- Each old page permission becomes all of that page's new permissions.
create function public.staff_permissions_from_pages(old_permissions public.staff_permission[])
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(distinct node), '{}')
  from unnest(old_permissions::text[]) old_permission
  cross join lateral unnest(case old_permission
    when 'customers' then array['view_customers', 'add_customers', 'delete_customers']
    when 'leads' then array['view_leads', 'add_leads', 'delete_leads']
    -- Moving leads on the board is changing them, so Pipeline keeps "Add and edit leads".
    when 'pipeline' then array['view_pipeline', 'add_leads']
    when 'tasks' then array['view_tasks', 'add_tasks', 'delete_tasks']
    when 'bookings' then array['view_bookings', 'review_bookings', 'manage_bookings', 'delete_bookings']
    when 'reports' then array['view_reports']
    when 'reviews' then array['view_reviews', 'add_reviews', 'manage_reviews']
    when 'emails' then array['view_emails']
    when 'payment_options' then array['manage_payment_options']
    when 'website' then array['edit_website_pages', 'manage_renter_photos', 'manage_vehicles', 'manage_trips',
      'manage_delivery_fees']
    else array[]::text[]
  end) node;
$$;

alter table public.staff_roles alter column permissions drop default;
alter table public.staff_roles alter column permissions type text[]
  using public.staff_permissions_from_pages(permissions);
drop function public.staff_permissions_from_pages(public.staff_permission[]);
alter table public.staff_roles alter column permissions set default '{}';

-- The Owner has everything anyway; listing every permission keeps its row honest.
update public.staff_roles set permissions = public.staff_permission_nodes() where is_owner;

-- Keep each permission once, in the website's order.
update public.staff_roles set permissions = array(
  select node from unnest(public.staff_permission_nodes()) with ordinality n(node, i)
  where node = any(permissions) order by i
);

alter table public.staff_roles add constraint staff_roles_known_permissions
  check (permissions <@ public.staff_permission_nodes());

-- Rank: the Owner is 0, every other role 1 and up (1 = highest). Existing roles are ranked by how much
-- they can do, then by name.
alter table public.staff_roles add column position integer;
update public.staff_roles r set position = ranked.position
from (
  select id, case when is_owner then 0
    else row_number() over (partition by is_owner order by cardinality(permissions) desc, lower(name)) end as position
  from public.staff_roles
) ranked
where ranked.id = r.id;
alter table public.staff_roles alter column position set not null;
alter table public.staff_roles add constraint staff_roles_position_check
  check ((is_owner and position = 0) or (not is_owner and position > 0));

comment on column public.staff_roles.position is
  'Rank: 0 = the Owner, then 1 = highest. People only manage roles and users ranked below their own role.';
comment on column public.staff_roles.permissions is
  'What the role may do: ids from staff_permission_nodes(). "administrator" gives everything.';

-- ---------------------------------------------------------------------------
-- Helpers for row-level security and the guards. security definer so they can read staff and roles
-- whatever the caller may see.
-- ---------------------------------------------------------------------------

-- Does the signed-in user's role give at least one of these permissions? The Owner and roles with
-- "administrator" have them all; an empty list asks "Owner or administrator?".
create function public.staff_has(wanted text[])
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
    where s.id = (select auth.uid()) and s.active
      and (r.is_owner or 'administrator' = any(r.permissions) or r.permissions && wanted)
  );
$$;

-- Every permission the signed-in user's role gives (all of them for the Owner and administrators).
create function public.my_staff_permissions()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case when r.is_owner or 'administrator' = any(r.permissions) then public.staff_permission_nodes()
      else r.permissions end
    from public.staff s
    join public.staff_roles r on r.id = s.role_id
    where s.id = (select auth.uid()) and s.active
  ), '{}');
$$;

-- Is the signed-in user's role ranked above this role? (Null = no role, which every role is above.)
-- The Owner is above every other role; nobody is above the Owner role.
create function public.outranks_role(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select r.position < coalesce((select t.position from public.staff_roles t where t.id = target), 2147483647)
    from public.staff s
    join public.staff_roles r on r.id = s.role_id
    where s.id = (select auth.uid()) and s.active
  ), false);
$$;

-- The rank of the signed-in user's role (null when they have none).
create function public.my_role_position()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select r.position
  from public.staff s
  join public.staff_roles r on r.id = s.role_id
  where s.id = (select auth.uid()) and s.active;
$$;

-- The old page check, still called by a few booking functions (mark_booking_paid,
-- booking_refund_quote). Each old page now means the permission that changes its records.
create or replace function public.staff_can(wanted public.staff_permission[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.staff_has(array(
    select case w::text
      when 'customers' then 'add_customers'
      when 'leads' then 'add_leads'
      when 'pipeline' then 'add_leads'
      when 'tasks' then 'add_tasks'
      when 'bookings' then 'manage_bookings'
      when 'reports' then 'view_reports'
      when 'reviews' then 'manage_reviews'
      when 'emails' then 'view_emails'
      when 'payment_options' then 'manage_payment_options'
      when 'website' then 'edit_website_pages'
      else 'administrator'
    end
    from unnest(wanted) w
  ));
$$;

-- ---------------------------------------------------------------------------
-- Rules for roles, whoever writes them. "From the website" = a signed-in user's request; the SQL
-- editor and the service-role key may do anything except what the table's checks forbid.
-- ---------------------------------------------------------------------------

create or replace function public.staff_roles_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  from_website boolean := (select auth.uid()) is not null;
  my_position integer := public.my_role_position();
  mine text[] := public.my_staff_permissions();
  changed text[];
begin
  if from_website and tg_op <> 'INSERT' and old.is_owner then
    raise exception 'system_role' using detail = 'The Owner role can only be changed in Supabase.';
  end if;

  if tg_op = 'DELETE' then
    if from_website and not public.outranks_role(old.id) then
      raise exception 'outranked' using errcode = '42501', detail = 'You can only delete roles ranked below yours.';
    end if;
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
  -- Keep each permission once, in the website's order (unknown ids are refused by the table's check).
  new.permissions := array(
    select node from unnest(public.staff_permission_nodes()) with ordinality n(node, i)
    where node = any(new.permissions) order by i
  ) || array(select p from unnest(new.permissions) p where not p = any(public.staff_permission_nodes()));
  -- A new role goes to the bottom of the list.
  if new.position is null then
    new.position := coalesce((select max(position) from public.staff_roles), 0) + 1;
  end if;

  if tg_op = 'UPDATE' and new is not distinct from old then
    return new;
  end if;

  if from_website then
    if tg_op = 'UPDATE' and not public.outranks_role(old.id) then
      raise exception 'outranked' using errcode = '42501', detail = 'You can only change roles ranked below yours.';
    end if;
    if my_position is null or new.position <= my_position then
      raise exception 'outranked' using errcode = '42501', detail = 'A role can only be placed below yours.';
    end if;
    -- Permissions given or taken away must be ones you have yourself.
    if tg_op = 'INSERT' then
      changed := new.permissions;
    else
      changed := array(
        (select unnest(new.permissions) except select unnest(old.permissions))
        union
        (select unnest(old.permissions) except select unnest(new.permissions))
      );
    end if;
    if not changed <@ mine then
      raise exception 'missing_permission' using errcode = '42501',
        detail = 'You can only give or take away permissions you have yourself.';
    end if;
  end if;
  return new;
end;
$$;

create trigger staff_roles_guard before insert or update or delete on public.staff_roles
  for each row execute function public.staff_roles_guard();

-- Reorders roles: role_ids in their new order, highest first. The roles share out the ranks they already
-- had between them, so roles not listed (yours and those above it) never move. The guard above refuses
-- any role you do not outrank.
create function public.reorder_staff_roles(role_ids uuid[])
returns void
language plpgsql
set search_path = ''
as $$
declare
  slots integer[];
begin
  select array_agg(position order by position) into slots
  from public.staff_roles where id = any(role_ids);
  if cardinality(slots) is distinct from cardinality(role_ids) then
    raise exception 'invalid_input' using detail = 'Some of these roles no longer exist.';
  end if;
  update public.staff_roles r set position = slots[o.i]
  from unnest(role_ids) with ordinality o(id, i)
  where r.id = o.id and r.position is distinct from slots[o.i];
end;
$$;

-- ---------------------------------------------------------------------------
-- Rules for staff accounts from the website (the Owner role itself stays with staff_owner_guard).
-- ---------------------------------------------------------------------------

create function public.staff_rank_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or public.is_owner() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if not public.staff_has('{add_users}') then
      raise exception 'forbidden' using errcode = '42501', detail = 'Adding users needs the Add users permission.';
    end if;
    if not public.outranks_role(new.role_id) then
      raise exception 'outranked' using errcode = '42501', detail = 'You can only give roles ranked below yours.';
    end if;
    return new;
  end if;

  if not public.outranks_role(old.role_id) then
    raise exception 'outranked' using errcode = '42501', detail = 'You can only change users ranked below you.';
  end if;
  if (new.name, new.email, new.role_id) is distinct from (old.name, old.email, old.role_id) then
    if not public.staff_has('{manage_users}') then
      raise exception 'forbidden' using errcode = '42501', detail = 'Changing users needs the Manage users permission.';
    end if;
    if new.role_id is distinct from old.role_id and not public.outranks_role(new.role_id) then
      raise exception 'outranked' using errcode = '42501', detail = 'You can only give roles ranked below yours.';
    end if;
  end if;
  if new.active is distinct from old.active and not public.staff_has('{remove_users}') then
    raise exception 'forbidden' using errcode = '42501', detail = 'Deactivating users needs the Remove users permission.';
  end if;
  return new;
end;
$$;

create trigger staff_rank_guard before insert or update on public.staff
  for each row execute function public.staff_rank_guard();

-- For the server (/api/staff) before it changes a sign-in email: may the signed-in user change this
-- person's details?
create function public.can_manage_staff_member(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_owner() or (
    public.staff_has('{manage_users}')
    and public.outranks_role((select s.role_id from public.staff s where s.id = target))
    and target is distinct from (select auth.uid())
  );
$$;

-- ---------------------------------------------------------------------------
-- Row-level security, permission by permission.
-- ---------------------------------------------------------------------------

-- Roles and staff accounts.
drop policy "Owner manages roles" on public.staff_roles;
create policy "Manage permissions changes roles" on public.staff_roles
  for all to authenticated
  using ((select public.staff_has('{manage_permissions}')))
  with check ((select public.staff_has('{manage_permissions}')));

drop policy "Owner manages staff" on public.staff;
create policy "Add users adds staff" on public.staff
  for insert to authenticated with check ((select public.staff_has('{add_users}')));
create policy "Manage and remove users change staff" on public.staff
  for update to authenticated
  using ((select public.staff_has('{manage_users,remove_users}')))
  with check ((select public.staff_has('{manage_users,remove_users}')));
create policy "Owner deletes staff" on public.staff
  for delete to authenticated using ((select public.is_owner()));

-- Settings (driver rate, down payment, payment deadline) are only changed by administrators.
drop policy "Pricing manages settings" on public.settings;
create policy "Administrators manage settings" on public.settings
  for all to authenticated using ((select public.staff_has('{}'))) with check ((select public.staff_has('{}')));

-- Vehicles, trips, renter photos, delivery fees and the website's text: one permission per editor tab.
drop policy "Pricing manages vehicles" on public.vehicles;
drop policy "Website editor manages vehicles" on public.vehicles;
create policy "Manage vehicles changes vehicles" on public.vehicles
  for all to authenticated
  using ((select public.staff_has('{manage_vehicles}'))) with check ((select public.staff_has('{manage_vehicles}')));

drop policy "Website editor manages trips" on public.trips;
create policy "Manage trips changes trips" on public.trips
  for all to authenticated
  using ((select public.staff_has('{manage_trips}'))) with check ((select public.staff_has('{manage_trips}')));

drop policy "Website editor manages rental photos" on public.rental_photos;
create policy "Manage renter photos changes rental photos" on public.rental_photos
  for all to authenticated
  using ((select public.staff_has('{manage_renter_photos}')))
  with check ((select public.staff_has('{manage_renter_photos}')));

drop policy if exists "Pricing changes delivery fees" on public.delivery_zones;
drop policy "Website editor changes delivery fees" on public.delivery_zones;
create policy "Manage delivery fees changes delivery fees" on public.delivery_zones
  for update to authenticated
  using ((select public.staff_has('{manage_delivery_fees}')))
  with check ((select public.staff_has('{manage_delivery_fees}')));

drop policy "Website editor adds content" on public.site_content;
drop policy "Website editor changes content" on public.site_content;
create policy "Edit website pages adds content" on public.site_content
  for insert to authenticated with check ((select public.staff_has('{edit_website_pages}')));
create policy "Edit website pages changes content" on public.site_content
  for update to authenticated
  using ((select public.staff_has('{edit_website_pages}')))
  with check ((select public.staff_has('{edit_website_pages}')));

drop policy "Website editor reads site images" on storage.objects;
drop policy "Website editor adds site images" on storage.objects;
drop policy "Website editor deletes site images" on storage.objects;
create policy "Website editor reads site images" on storage.objects
  for select to authenticated
  using (bucket_id = 'site-images'
    and (select public.staff_has('{edit_website_pages,manage_renter_photos,manage_vehicles,manage_trips}')));
create policy "Website editor adds site images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'site-images'
    and (select public.staff_has('{edit_website_pages,manage_renter_photos,manage_vehicles,manage_trips}')));
create policy "Website editor deletes site images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'site-images'
    and (select public.staff_has('{edit_website_pages,manage_renter_photos,manage_vehicles,manage_trips}')));

-- Payment options and their QR codes.
drop policy "Payment options page changes payment options" on public.payment_options;
create policy "Manage payment options changes payment options" on public.payment_options
  for update to authenticated
  using ((select public.staff_has('{manage_payment_options}')))
  with check ((select public.staff_has('{manage_payment_options}')));

drop policy "Payment options page reads QR codes" on storage.objects;
drop policy "Payment options page adds QR codes" on storage.objects;
drop policy "Payment options page deletes QR codes" on storage.objects;
create policy "Payment options page reads QR codes" on storage.objects
  for select to authenticated
  using (bucket_id = 'payment-qr-codes' and (select public.staff_has('{manage_payment_options}')));
create policy "Payment options page adds QR codes" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'payment-qr-codes' and (select public.staff_has('{manage_payment_options}')));
create policy "Payment options page deletes QR codes" on storage.objects
  for delete to authenticated
  using (bucket_id = 'payment-qr-codes' and (select public.staff_has('{manage_payment_options}')));

-- Website accounts' profiles (name and phone): the people who look after customers and bookings.
drop policy "Staff read profiles" on public.profiles;
create policy "Staff read profiles" on public.profiles
  for select to authenticated
  using ((select public.staff_has('{view_customers,view_bookings,review_bookings}')));

-- Customers: read wherever a customer's name shows; added on the Customers page or by converting a
-- lead; changed with "Add and edit customers"; deleted with "Delete customers".
drop policy "Staff read customers" on public.customers;
drop policy "Staff add customers" on public.customers;
drop policy "Customers page changes customers" on public.customers;
drop policy "Customers page deletes customers" on public.customers;
create policy "Staff read customers" on public.customers
  for select to authenticated
  using ((select public.staff_has(
    '{view_customers,view_leads,view_pipeline,view_tasks,view_bookings,review_bookings,view_reports}')));
create policy "Staff add customers" on public.customers
  for insert to authenticated with check ((select public.staff_has('{add_customers,add_leads}')));
create policy "Staff change customers" on public.customers
  for update to authenticated
  using ((select public.staff_has('{add_customers}'))) with check ((select public.staff_has('{add_customers}')));
create policy "Staff delete customers" on public.customers
  for delete to authenticated using ((select public.staff_has('{delete_customers}')));

-- Leads: added and changed (also by moving them on the Pipeline board) with "Add and edit leads".
drop policy "Staff read leads" on public.leads;
drop policy "Leads and pipeline change leads" on public.leads;
create policy "Staff read leads" on public.leads
  for select to authenticated
  using ((select public.staff_has('{view_leads,view_pipeline,view_tasks,view_reports,add_leads}')));
create policy "Staff add leads" on public.leads
  for insert to authenticated with check ((select public.staff_has('{add_leads}')));
create policy "Staff change leads" on public.leads
  for update to authenticated
  using ((select public.staff_has('{add_leads}'))) with check ((select public.staff_has('{add_leads}')));
create policy "Staff delete leads" on public.leads
  for delete to authenticated using ((select public.staff_has('{delete_leads}')));

-- Extra phone numbers and emails of customers and leads.
drop policy "Staff manage contact details" on public.contact_details;
create policy "Staff read contact details" on public.contact_details
  for select to authenticated using ((select public.staff_has('{view_customers,view_leads}')));
create policy "Staff manage contact details" on public.contact_details
  for all to authenticated
  using ((select public.staff_has('{add_customers,add_leads}')))
  with check ((select public.staff_has('{add_customers,add_leads}')));

-- Notes and history: read where they show, written by every action that changes a customer, lead,
-- task or booking.
drop policy "Staff manage activities" on public.activities;
create policy "Staff read activities" on public.activities
  for select to authenticated
  using ((select public.staff_has('{view_customers,view_leads,view_pipeline,view_tasks,review_bookings}')));
create policy "Staff write activities" on public.activities
  for all to authenticated
  using ((select public.staff_has(
    '{add_customers,delete_customers,add_leads,delete_leads,add_tasks,delete_tasks,manage_bookings}')))
  with check ((select public.staff_has(
    '{add_customers,delete_customers,add_leads,delete_leads,add_tasks,delete_tasks,manage_bookings}')));

-- Tasks: the Tasks page, and the follow-ups on a customer's or lead's page.
drop policy "Staff manage tasks" on public.tasks;
create policy "Staff read tasks" on public.tasks
  for select to authenticated using ((select public.staff_has('{view_tasks,view_customers,view_leads}')));
create policy "Staff add tasks" on public.tasks
  for insert to authenticated with check ((select public.staff_has('{add_tasks,add_customers,add_leads}')));
create policy "Staff change tasks" on public.tasks
  for update to authenticated
  using ((select public.staff_has('{add_tasks,add_customers,add_leads}')))
  with check ((select public.staff_has('{add_tasks,add_customers,add_leads}')));
create policy "Staff delete tasks" on public.tasks
  for delete to authenticated using ((select public.staff_has('{delete_tasks}')));

-- Bookings (Sales → Bookings and Tours) and payments: the list needs "See bookings", the details
-- "Review bookings", every change "Manage bookings"; deleting goes through delete_booking().
drop policy "Staff read bookings" on public.bookings;
drop policy "Bookings page changes bookings" on public.bookings;
create policy "Staff read bookings" on public.bookings
  for select to authenticated
  using ((select public.staff_has('{view_bookings,review_bookings,view_customers,view_reports}')));
create policy "Manage bookings adds bookings" on public.bookings
  for insert to authenticated with check ((select public.staff_has('{manage_bookings}')));
create policy "Manage bookings changes bookings" on public.bookings
  for update to authenticated
  using ((select public.staff_has('{manage_bookings}'))) with check ((select public.staff_has('{manage_bookings}')));

drop policy "Staff read payments" on public.payments;
drop policy "Bookings page changes payments" on public.payments;
create policy "Staff read payments" on public.payments
  for select to authenticated
  using ((select public.staff_has('{view_bookings,review_bookings,view_customers,view_reports}')));
create policy "Manage bookings changes payments" on public.payments
  for all to authenticated
  using ((select public.staff_has('{manage_bookings}'))) with check ((select public.staff_has('{manage_bookings}')));

drop policy "Bookings page manages booking documents" on public.booking_documents;
create policy "Review bookings reads booking documents" on public.booking_documents
  for select to authenticated using ((select public.staff_has('{review_bookings}')));
create policy "Manage bookings changes booking documents" on public.booking_documents
  for all to authenticated
  using ((select public.staff_has('{manage_bookings}'))) with check ((select public.staff_has('{manage_bookings}')));

drop policy "Bookings page reads payment sessions" on public.payment_sessions;
create policy "Review bookings reads payment sessions" on public.payment_sessions
  for select to authenticated using ((select public.staff_has('{review_bookings}')));

drop policy "Bookings page reads booking documents" on storage.objects;
drop policy "Bookings page deletes booking documents" on storage.objects;
create policy "Review bookings reads booking documents" on storage.objects
  for select to authenticated
  using (bucket_id = 'booking-documents' and (select public.staff_has('{review_bookings}')));
-- Deleting a booking removes its photos afterwards.
create policy "Bookings deletes booking documents" on storage.objects
  for delete to authenticated
  using (bucket_id = 'booking-documents' and (select public.staff_has('{manage_bookings,delete_bookings}')));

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

  delete from public.payments p where p.booking_id = v_booking.id;
  delete from public.bookings b where b.id = v_booking.id;

  insert into public.activities (type, body, customer_id, author_id)
  values ('note', format('Booking %s deleted.', v_booking.reference), v_booking.customer_id, (select auth.uid()));

  return v_paths;
end;
$$;

-- Reviews: "See reviews" lists them (hidden ones too), "Add a review" adds, "Manage reviews" shows,
-- hides, edits and deletes.
drop policy "Reviews page manages reviews" on public.reviews;
create policy "Staff read reviews" on public.reviews
  for select to authenticated using ((select public.staff_has('{view_reviews,add_reviews,manage_reviews}')));
create policy "Add reviews adds reviews" on public.reviews
  for insert to authenticated with check ((select public.staff_has('{add_reviews,manage_reviews}')));
create policy "Manage reviews changes reviews" on public.reviews
  for update to authenticated
  using ((select public.staff_has('{manage_reviews}'))) with check ((select public.staff_has('{manage_reviews}')));
create policy "Manage reviews deletes reviews" on public.reviews
  for delete to authenticated using ((select public.staff_has('{manage_reviews}')));

drop policy "Reviews page reads review photos" on storage.objects;
drop policy "Reviews page adds review photos" on storage.objects;
drop policy "Reviews page deletes review photos" on storage.objects;
create policy "Reviews page reads review photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'review-photos' and (select public.staff_has('{view_reviews,add_reviews,manage_reviews}')));
create policy "Reviews page adds review photos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'review-photos' and (select public.staff_has('{add_reviews,manage_reviews}')));
create policy "Reviews page deletes review photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'review-photos' and (select public.staff_has('{manage_reviews}')));

-- Sent emails.
drop policy "Emails page reads the outbox" on public.email_outbox;
create policy "View emails reads the outbox" on public.email_outbox
  for select to authenticated using ((select public.staff_has('{view_emails}')));

-- ---------------------------------------------------------------------------
-- Grants (see …_table_privileges.sql)
-- ---------------------------------------------------------------------------

grant execute on function
  public.staff_permission_nodes(),
  public.staff_has(text[]),
  public.my_staff_permissions(),
  public.outranks_role(uuid),
  public.my_role_position(),
  public.reorder_staff_roles(uuid[]),
  public.can_manage_staff_member(uuid)
to authenticated, service_role;
