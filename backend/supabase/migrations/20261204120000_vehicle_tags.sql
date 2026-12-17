-- Vehicle tags: short coloured labels on the vehicle cards and pages, e.g. "⚙️ Automatic", "⛽ Diesel", "👨‍👩‍👧 Family".
--
-- Tags are global: staff make each tag once in Website editor → Vehicles → Tags (its words, an optional symbol
-- or emoji in front, and a colour), then tick which tags each car has in the car's own form. Changing a tag
-- changes it on every car that has it.
--
-- * vehicle_tags          the tags, in the order every car shows them (sort_order), so e.g. the transmission
--                         always comes before the fuel.
-- * vehicles.tag_ids      the tags a car has. Saved with the rest of the car, in one update.
-- * Deleting a tag takes it off every car (trigger below), so no car keeps an id that no longer exists.
-- * color is one of a fixed set of names. The actual colours live in the website's design tokens
--   (frontend/src/styles/tokens.css, --tag-*), one shade per theme, so a re-skin never needs a data change.
-- * Visitors read every tag; staff with "Manage vehicles" add, change, reorder and delete them.
--
-- Safe to run twice.

create table if not exists public.vehicle_tags (
  id uuid primary key default gen_random_uuid(),
  label text not null check (char_length(btrim(label)) between 1 and 40),
  -- An emoji or symbol shown before the words ("⚙️", "⛽", "★"), or '' for none.
  symbol text not null default '' check (char_length(symbol) <= 16),
  color text not null default 'gray'
    check (color in ('gray', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.vehicle_tags is
  'Tags shown on vehicle cards and pages (Admin → Website editor → Vehicles → Tags). Cars list theirs in vehicles.tag_ids.';

-- One tag per wording, whatever the capitals or spaces.
create unique index if not exists vehicle_tags_label_key on public.vehicle_tags (lower(btrim(label)));

drop trigger if exists vehicle_tags_set_updated_at on public.vehicle_tags;
create trigger vehicle_tags_set_updated_at before update on public.vehicle_tags
  for each row execute function public.set_updated_at();

alter table public.vehicles add column if not exists tag_ids uuid[] not null default '{}';

comment on column public.vehicles.tag_ids is
  'The car''s tags (vehicle_tags.id). Shown in the tags'' own order, not this array''s.';

-- ---------------------------------------------------------------------------
-- A deleted tag comes off every car. security definer: removing a tag needs only "Manage vehicles", which
-- already lets the person change cars, but this keeps the clean-up working whatever the policies become.
-- ---------------------------------------------------------------------------

create or replace function public.remove_deleted_vehicle_tag()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.vehicles set tag_ids = array_remove(tag_ids, old.id) where old.id = any(tag_ids);
  return old;
end;
$$;

revoke execute on function public.remove_deleted_vehicle_tag() from public, anon, authenticated;

drop trigger if exists vehicle_tags_remove_from_vehicles on public.vehicle_tags;
create trigger vehicle_tags_remove_from_vehicles after delete on public.vehicle_tags
  for each row execute function public.remove_deleted_vehicle_tag();

-- ---------------------------------------------------------------------------
-- Who can see and change them.
-- ---------------------------------------------------------------------------

alter table public.vehicle_tags enable row level security;

drop policy if exists "Anyone reads vehicle tags" on public.vehicle_tags;
create policy "Anyone reads vehicle tags" on public.vehicle_tags
  for select to anon, authenticated using (true);

drop policy if exists "Manage vehicles changes vehicle tags" on public.vehicle_tags;
create policy "Manage vehicles changes vehicle tags" on public.vehicle_tags
  for all to authenticated
  using ((select public.staff_has('{manage_vehicles}'))) with check ((select public.staff_has('{manage_vehicles}')));

grant select on public.vehicle_tags to anon, authenticated;
grant insert, update, delete on public.vehicle_tags to authenticated;
grant all on public.vehicle_tags to service_role;

-- ---------------------------------------------------------------------------
-- A starting set the client asked for: transmission first, then fuel. Staff can rename, recolour, reorder or
-- delete any of them, and add their own. Only added when there are no tags yet.
-- ---------------------------------------------------------------------------

insert into public.vehicle_tags (label, symbol, color, sort_order)
select label, symbol, color, sort_order
from (values
  ('Automatic', '⚙️', 'blue', 1),
  ('Manual', '⚙️', 'purple', 2),
  ('Gasoline', '⛽', 'orange', 3),
  ('Diesel', '⛽', 'gray', 4),
  ('Hybrid', '🌿', 'green', 5),
  ('Electric', '⚡', 'teal', 6)
) as seed(label, symbol, color, sort_order)
where not exists (select 1 from public.vehicle_tags);
