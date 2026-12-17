-- Delivery and collection fees move to the Website editor (Admin → Website editor → Delivery fees), and the
-- admin's Pricing page is gone: daily rates are changed in Website editor → Vehicles
-- (…_vehicles_in_website_editor.sql).
--
-- Roles with the "Website editor" permission now change each area's fees. The old "pricing" permission stays in
-- the staff_permission enum (Postgres cannot drop an enum value) and its policies are left as they were, but the
-- website no longer offers it when editing a role, and ignores it on roles that still have it.

drop policy if exists "Website editor changes delivery fees" on public.delivery_zones;
create policy "Website editor changes delivery fees" on public.delivery_zones
  for update to authenticated
  using ((select public.staff_can('{website}'))) with check ((select public.staff_can('{website}')));
