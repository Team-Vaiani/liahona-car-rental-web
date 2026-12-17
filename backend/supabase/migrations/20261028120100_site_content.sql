-- The Website editor (Admin → Website editor): the texts and pictures staff can change on the public
-- website without a developer. One row per part of the site, holding that part's fields as JSON:
--
--   general   the phone number under "Call us" and the footer's tagline
--   about     the About page: the story (its opening line and the text beside it), the team, the values
--   contact   the Contact page: its phone number (or the general one), opening hours, address, and a map
--             or a photo of the office
--   privacy   the Privacy Policy page
--   terms     the rental terms page
--
-- A part without a row (or a field missing from one) shows the website's built-in text
-- (frontend/src/content, frontend/src/api/site-content.ts), so nothing changes until staff save.
-- Formatted texts are HTML from the editor; the website removes anything but simple formatting
-- (paragraphs, bold, italic, lists, links, headings) before showing it.

create table public.site_content (
  key text primary key check (key in ('general', 'about', 'contact', 'privacy', 'terms')),
  value jsonb not null check (jsonb_typeof(value) = 'object'),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.staff (id) on delete set null
);

comment on table public.site_content is
  'Texts and pictures of the public website changed on Admin → Website editor. A missing row shows the built-in text.';

create trigger site_content_set_updated_at before update on public.site_content
  for each row execute function public.set_updated_at();

-- Who saved it last: the signed-in staff member.
create function public.site_content_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_by := (select s.id from public.staff s where s.id = (select auth.uid()));
  return new;
end;
$$;

create trigger site_content_stamp before insert or update on public.site_content
  for each row execute function public.site_content_stamp();

-- Everyone reads it (it is shown on the public website); the "Website editor" page changes it.
alter table public.site_content enable row level security;
create policy "Anyone reads the website's content" on public.site_content
  for select to anon, authenticated using (true);
create policy "Website editor adds content" on public.site_content
  for insert to authenticated with check ((select public.staff_can('{website}')));
create policy "Website editor changes content" on public.site_content
  for update to authenticated
  using ((select public.staff_can('{website}'))) with check ((select public.staff_can('{website}')));

grant select on public.site_content to anon, authenticated;
grant insert, update on public.site_content to authenticated;
grant all on public.site_content to service_role;

-- The Owner and Co-Owner can open the new page. (The Owner can anyway; this keeps its list complete.)
update public.staff_roles
set permissions = array_append(permissions, 'website')
where (is_owner or name = 'Co-Owner') and not ('website' = any (permissions));

-- ---------------------------------------------------------------------------
-- The pictures (team photos, the office photo): a PUBLIC bucket, since the website shows them. Only the
-- Website editor adds or removes them. The website scales photos down to a JPEG before uploading.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-images', 'site-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "Website editor reads site images" on storage.objects
  for select to authenticated
  using (bucket_id = 'site-images' and (select public.staff_can('{website}')));
create policy "Website editor adds site images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'site-images' and (select public.staff_can('{website}')));
create policy "Website editor deletes site images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'site-images' and (select public.staff_can('{website}')));
