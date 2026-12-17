-- Featured vehicles get their own Website editor tab and permission.
--
-- Until now a car was put on the home page by ticking "Show on the home page" in its edit form, which only
-- people with "Manage vehicles" could open, and the home page showed the picks in the Vehicles page's order.
-- Now:
--
-- * A new permission, manage_featured_vehicles, lets a role choose which cars the home page features and in
--   what order (the first is the large card), without being able to change the cars themselves.
-- * vehicles.featured_position holds that order (1 = the large card; 0 = not featured).
-- * set_featured_vehicles(ids) saves the whole pick at once. It checks the permission itself, so the role
--   needs no update rights on the vehicles table.
--
-- Roles that could manage vehicles keep being able to feature them: they get the new permission too.

-- ---------------------------------------------------------------------------
-- The new permission, listed after "Manage vehicles".
-- ---------------------------------------------------------------------------

create or replace function public.staff_permission_nodes()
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
    'edit_website_pages', 'manage_renter_photos', 'manage_vehicles', 'manage_featured_vehicles', 'manage_trips',
    'manage_delivery_fees',
    'manage_permissions', 'manage_users', 'add_users', 'remove_users'
  ]::text[];
$$;

-- The Owner lists every permission; roles that manage vehicles also feature them. Kept in the website's order.
update public.staff_roles set permissions = array(
  select node from unnest(public.staff_permission_nodes()) with ordinality n(node, i)
  where node = any(permissions)
    or is_owner
    or (node = 'manage_featured_vehicles' and 'manage_vehicles' = any(permissions))
  order by i
);

-- ---------------------------------------------------------------------------
-- The home page's order.
-- ---------------------------------------------------------------------------

alter table public.vehicles add column featured_position integer not null default 0;

comment on column public.vehicles.featured_position is
  'Order on the home page: 1 = the large card, then 2, 3… 0 = not featured. Set with set_featured_vehicles().';

-- Today's picks keep the order they show in now (the Vehicles page's order).
update public.vehicles v set featured_position = ranked.position
from (
  select id, row_number() over (order by sort_order, name) as position
  from public.vehicles
  where featured
) ranked
where ranked.id = v.id;

-- ---------------------------------------------------------------------------
-- Saving the pick.
-- ---------------------------------------------------------------------------

-- Features exactly these cars, in this order, and no others. security definer so a role with only
-- "Manage featured vehicles" can change these two columns and nothing else.
create function public.set_featured_vehicles(vehicle_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.staff_has('{manage_featured_vehicles}') then
    raise exception 'You are not allowed to choose the featured vehicles' using errcode = '42501';
  end if;

  update public.vehicles
  set featured = id = any(vehicle_ids),
      featured_position = coalesce(array_position(vehicle_ids, id), 0)
  where id is not null
    and (featured is distinct from (id = any(vehicle_ids))
      or featured_position is distinct from coalesce(array_position(vehicle_ids, id), 0));
end;
$$;

revoke execute on function public.set_featured_vehicles(uuid[]) from public, anon;
grant execute on function public.set_featured_vehicles(uuid[]) to authenticated;
