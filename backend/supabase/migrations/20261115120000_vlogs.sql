-- Vlogs (the website's Vlogs page, /vlogs): short videos staff upload in Website editor → Vlogs.
--
-- The videos themselves are hosted on Bunny Stream, never in Supabase: staff upload a file from their browser
-- straight to Bunny, and this table keeps only the Bunny video's id (bunny_video_id) with the post's text. The
-- website shows Bunny's player and Bunny's thumbnail, so no video or poster is ever served from Supabase.
--
-- * status follows Bunny: 'uploading' while the file is sent, 'processing' while Bunny encodes it, 'ready'
--   once it plays, 'failed' if the upload or the encoding failed. The website (src/app/api/vlogs) sets it.
-- * Visitors read only vlogs that are published and ready.
-- * A new permission, manage_vlogs, lets a role add, edit, show or hide and delete vlogs. Roles that can edit
--   the website's pages get it.

-- ---------------------------------------------------------------------------
-- The new permission, listed after "Manage tours and transfers".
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
    'manage_vlogs', 'manage_delivery_fees',
    'manage_permissions', 'manage_users', 'add_users', 'remove_users'
  ]::text[];
$$;

-- The Owner lists every permission; roles that edit the website's pages also manage vlogs. Kept in the website's order.
update public.staff_roles set permissions = array(
  select node from unnest(public.staff_permission_nodes()) with ordinality n(node, i)
  where node = any(permissions)
    or is_owner
    or (node = 'manage_vlogs' and 'edit_website_pages' = any(permissions))
  order by i
);

-- ---------------------------------------------------------------------------
-- The vlogs.
-- ---------------------------------------------------------------------------

create table public.vlogs (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 100),
  title text not null check (char_length(btrim(title)) between 1 and 150),
  -- Who uploaded it, as shown: "Uploaded by Peter".
  author text not null default '' check (char_length(author) <= 80),
  -- The date shown on the post (and the archive's month).
  uploaded_on date not null default (now() at time zone 'Asia/Manila')::date,
  -- Plain text; a blank line starts a new paragraph.
  description text not null default '' check (char_length(description) <= 5000),
  -- The video's GUID in the Bunny Stream library (BUNNY_STREAM_LIBRARY_ID).
  bunny_video_id text not null unique check (bunny_video_id ~ '^[0-9a-f-]{36}$'),
  status text not null default 'uploading' check (status in ('uploading', 'processing', 'ready', 'failed')),
  -- Running time in whole seconds, from Bunny once encoded.
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.vlogs is
  'Vlogs on the Vlogs page, managed on Admin → Website editor → Vlogs. The videos are on Bunny Stream; only their ids are kept here. Only published, ready ones show.';

create index vlogs_published_uploaded_on on public.vlogs (published, uploaded_on desc);

create trigger vlogs_set_updated_at before update on public.vlogs
  for each row execute function public.set_updated_at();

alter table public.vlogs enable row level security;
create policy "Anyone reads published vlogs" on public.vlogs
  for select to anon, authenticated using (published and status = 'ready');
create policy "Manage vlogs changes vlogs" on public.vlogs
  for all to authenticated
  using ((select public.staff_has('{manage_vlogs}'))) with check ((select public.staff_has('{manage_vlogs}')));

grant select on public.vlogs to anon, authenticated;
grant insert, update, delete on public.vlogs to authenticated;
grant all on public.vlogs to service_role;
