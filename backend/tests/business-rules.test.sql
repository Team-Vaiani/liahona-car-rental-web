-- Behaviour tests for the migrations. Run with tests/run.sh (see there). Each check prints "ok - ...";
-- the first broken rule stops the run with an error.
\set ON_ERROR_STOP 1
\set QUIET 1
create schema t;
grant usage on schema t to public;
create function t.expect_error(stmt text, expected text) returns void language plpgsql as $$
begin
  execute stmt;
  raise exception 'EXPECTED ERROR % BUT SUCCEEDED: %', expected, stmt;
exception when others then
  if sqlerrm not like '%' || expected || '%' then
    raise exception 'EXPECTED % GOT "%" FOR: %', expected, sqlerrm, stmt;
  end if;
end $$;
create function t.ok(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAILED: %', label; end if;
  raise notice 'ok - %', label;
end $$;
grant execute on all functions in schema t to public;
create table t.ids (k text primary key, v text);
grant all on t.ids to public;

-- people
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@example.com', now(), '{"name":"Admin One"}'),
  ('00000000-0000-0000-0000-00000000000b', 'second@example.com', now(), '{}'),
  ('00000000-0000-0000-0000-00000000000c', 'ana@example.com', now(), '{"full_name":"Ana Cruz"}'),
  ('00000000-0000-0000-0000-00000000000d', 'ana2@example.com', null, '{}'),
  ('00000000-0000-0000-0000-00000000000e', 'desk@example.com', now(), '{}');
insert into public.staff (id, name, email) values
  ('00000000-0000-0000-0000-00000000000a', 'Admin One', ' Admin@Example.com '),
  ('00000000-0000-0000-0000-00000000000b', 'Second', 'second@example.com');
select t.ok((select name from profiles where id = '00000000-0000-0000-0000-00000000000c') = 'Ana Cruz', 'profile created on sign-up');
select t.ok((select email from staff where name = 'Admin One') = 'admin@example.com', 'staff email normalized');
-- The Owner role is given in Supabase (no signed-in user); Second gets Co-Owner.
update staff set role_id = (select id from staff_roles where is_owner) where name = 'Admin One';
update staff set role_id = (select id from staff_roles where name = 'Co-Owner') where name = 'Second';

-- uploads as a visitor
insert into storage.objects (bucket_id, name) values
  ('booking-documents', 'uploads/11111111-1111-1111-1111-111111111111/validId.jpg'),
  ('booking-documents', 'uploads/11111111-1111-1111-1111-111111111111/proofOfBilling.jpg'),
  ('booking-documents', 'uploads/11111111-1111-1111-1111-111111111111/driversLicense.jpg'),
  ('booking-documents', 'uploads/22222222-2222-2222-2222-222222222222/validId.jpg'),
  ('booking-documents', 'uploads/22222222-2222-2222-2222-222222222222/proofOfBilling.jpg'),
  ('booking-documents', 'uploads/22222222-2222-2222-2222-222222222222/driversLicense.jpg'),
  ('booking-documents', 'uploads/33333333-3333-3333-3333-333333333333/validId.jpg'),
  ('booking-documents', 'uploads/33333333-3333-3333-3333-333333333333/proofOfBilling.jpg'),
  ('booking-documents', 'uploads/33333333-3333-3333-3333-333333333333/driversLicense.jpg');

set role anon;
select t.ok((select count(*) from vehicles) = 21, 'visitor sees the 21 cars and motorcycles, not the retired vehicle types');
select t.expect_error($$select count(*) from customers$$, 'permission denied');
select t.ok((select count(*) from storage.objects) = 0, 'visitor cannot list uploads');
select t.expect_error($$insert into leads (name) values ('x')$$, 'permission denied');
select t.ok((select count(*) from vehicles where price_per_day = 1) = 0, 'visitor cannot change prices');
select t.expect_error($$insert into storage.objects (bucket_id, name) values ('booking-documents', 'uploads/44444444-4444-4444-4444-444444444444/validId.jpg')$$, 'row-level security');
insert into t.ids select 'upload', start_upload()::text;
insert into storage.objects (bucket_id, name) select 'booking-documents', 'uploads/' || v || '/validId.jpg' from t.ids where k = 'upload';
select t.expect_error(format($$insert into storage.objects (bucket_id, name) values ('booking-documents', 'uploads/%s/extra.jpg')$$, (select v from t.ids where k = 'upload')), 'row-level security');
select t.expect_error($$insert into storage.objects (bucket_id, name) values ('booking-documents', 'elsewhere/x.jpg')$$, 'row-level security');

-- contact form
select t.ok(submit_inquiry('Ben', 'BEN@example.com', '09171234567', null, 'Do you have vans?') is not null, 'inquiry accepted');
select t.expect_error($$select submit_inquiry('Ben', 'not-an-email', '', null, 'hi')$$, 'invalid_input');

-- booking request: SUV 4000/day, 3 days (2 days 1 hour => 3), self-drive (a booking with a driver needs no documents,
-- and this one goes through the document check below)
\set docs1 '''{"validId":{"path":"uploads/11111111-1111-1111-1111-111111111111/validId.jpg","fileName":"id.jpg"},"proofOfBilling":{"path":"uploads/11111111-1111-1111-1111-111111111111/proofOfBilling.jpg"},"driversLicense":{"path":"uploads/11111111-1111-1111-1111-111111111111/driversLicense.jpg"}}'''
select t.expect_error(format($$select create_booking_request((select id from vehicles where slug='toyota-fortuner'), 'Makati', 'Makati', %L, '10:00', %L, '11:00', false, 'Ana Cruz', 'ana@example.com', '09171234567', 'N01', '', %L, 1)$$,
  manila_today() + 1, manila_today() + 3, :docs1), 'price_changed');
select t.expect_error(format($$select create_booking_request((select id from vehicles where slug='toyota-fortuner'), 'Makati', 'Makati', %L, '10:00', %L, '11:00', false, 'Ana Cruz', 'ana@example.com', '09171234567', 'N01', '', %L, 12000)$$,
  manila_today() - 1, manila_today() + 3, :docs1), 'invalid_input');
select t.expect_error(format($$select create_booking_request((select id from vehicles where slug='toyota-fortuner'), 'Makati', 'Makati', %L, '10:00', %L, '11:00', false, 'Ana Cruz', 'ana@example.com', '09171234567', 'N01', '', '{}', 12000)$$,
  manila_today() + 1, manila_today() + 3), 'invalid_input');
insert into t.ids select 'b1', create_booking_request((select id from vehicles where slug='toyota-fortuner'), 'Makati', 'Makati', manila_today() + 1, '10:00', manila_today() + 3, '11:00', false, 'Ana Cruz', 'Ana@Example.com', '09171234567', 'N01', 'Child seat?', :docs1::jsonb, 12000) -> 'booking' ->> 'reference';
select t.ok((select v from t.ids where k='b1') ~ '^RC-[A-HJ-NP-Z2-9]{6}$', 'booking reference generated');
select t.expect_error(format($$select create_booking_request((select id from vehicles where slug='toyota-vios'), 'A', 'B', %L, '10:00', %L, '10:00', false, 'Ana', 'ana@example.com', '09171234567', 'N01', '', %L, 1800)$$,
  manila_today() + 1, manila_today() + 2, :docs1), 'invalid_input');
-- motorcycle with driver => driver ignored; 125cc 550/day, 1 day; no license number (the website no longer asks)
insert into t.ids select 'b2', create_booking_request((select id from vehicles where slug='125cc'), 'A', 'B', manila_today() + 1, '10:00', manila_today() + 2, '10:00', true, 'Ana', 'ana@example.com', '09991234567', null, '',
  '{"validId":{"path":"uploads/22222222-2222-2222-2222-222222222222/validId.jpg"},"proofOfBilling":{"path":"uploads/22222222-2222-2222-2222-222222222222/proofOfBilling.jpg"},"driversLicense":{"path":"uploads/22222222-2222-2222-2222-222222222222/driversLicense.jpg"}}', 550) -> 'booking' ->> 'reference';
select t.ok((get_booking_by_reference((select v from t.ids where k='b1')) -> 'customer') = jsonb_build_object('id', (get_booking_by_reference((select v from t.ids where k='b1')) -> 'customer' ->> 'id')::uuid, 'name', 'Ana Cruz'), 'status page shows the name only');
select t.ok(get_booking_by_reference('RC-ZZZZZZ') is null, 'unknown reference returns null');
select t.expect_error(format('select get_own_booking(%L, %L)', (select v from t.ids where k='b1'), 'other@example.com'), 'not_found');
select t.ok(get_own_booking(lower((select v from t.ids where k='b1')), 'ANA@example.com') -> 'customer' ->> 'email' = 'ana@example.com', 'owner sees own booking');
select t.ok(not (get_own_booking((select v from t.ids where k='b1'), 'ana@example.com') ? 'documents'), 'no documents in booking details');

-- reviews
select t.expect_error($$select submit_review('Ana', 5, 'Great', 'RC-ZZZZZZ', null)$$, 'unknown_booking');
select submit_review('Ana', 5, 'Great', lower((select v from t.ids where k='b1')), null);
select t.ok((select count(*) from list_published_reviews()) = 0, 'new review is private');

-- server-only function
select t.expect_error(format('select record_booking_payment(%L, %L, %L)', gen_random_uuid(), 'card', 'x'), 'permission denied');
reset role;

select t.ok((select count(*) from customers) = 1 and (select phone from customers) = '09171234567', 'customer reused by email, their phone on file kept');
select t.ok((select contact_phone from bookings where reference = (select v from t.ids where k='b2')) = '09991234567', 'the booking keeps the phone it was sent with');
select t.ok((select license_number from customers) = 'N01', 'license number on file kept when none is given');
select t.ok((select days || '/' || driver_rate || '/' || total from bookings where reference = (select v from t.ids where k='b1')) = '3/0/12000', 'price: 3 days self-drive');
select t.ok((select with_driver::text || total from bookings where reference = (select v from t.ids where k='b2')) = 'false550', 'motorcycle never with driver');
select t.ok((select count(*) from booking_documents) = 6, 'documents attached');
select t.ok((select count(*) from leads where email = 'ben@example.com' and stage = 'new') = 1, 'inquiry became a new lead');
select t.ok((select count(*) from activities) = 3, 'activities logged');

-- staff
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select t.ok(is_staff(), 'admin is staff');
select t.ok((select count(*) from customers) = 1 and (select count(*) from storage.objects) = 10, 'staff see customers and uploads');
update reviews set published = true;
select t.ok((select count(*) from list_published_reviews()) = 1, 'published review is listed');
select t.expect_error(format($$update bookings set documents_status = 'rejected' where reference = %L$$, (select v from t.ids where k='b1')), 'invalid_transition');
update bookings set documents_status = 'rejected', rejection_reason = 'Blurry ID' where reference = (select v from t.ids where k='b1');
select t.expect_error(format($$update bookings set status = 'approved' where reference = %L$$, (select v from t.ids where k='b1')), 'invalid_transition');
select t.expect_error(format($$update bookings set total = 1 where reference = %L$$, (select v from t.ids where k='b1')), 'invalid_transition');
select t.expect_error($$update staff set active = false where id = '00000000-0000-0000-0000-00000000000a'$$, 'self_deactivate');
update staff set active = false where id = '00000000-0000-0000-0000-00000000000b';
reset role;
-- a deactivated staff member sees only their own row, and nothing else
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
select t.ok((select count(*) from staff) = 1 and not (select active from staff), 'deactivated staff read only their own row');
select t.ok((select count(*) from customers) = 0, 'deactivated staff see no customers');
reset role;
select set_config('request.jwt.claim.sub', '', false);
select t.expect_error($$update staff set active = false$$, 'last_admin');
update staff set active = true;

-- roles: the Owner creates roles and gives them out; a role only does what its permissions allow
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select t.ok(is_owner() and staff_has('{administrator}') and staff_can('{bookings}'), 'owner can do everything');
insert into staff_roles (name, permissions) values (' Front desk ', '{add_tasks,view_tasks,add_tasks}');
select t.ok((select name || permissions::text from staff_roles where name = 'Front desk') = 'Front desk{view_tasks,add_tasks}', 'role saved trimmed, permissions once in the website''s order');
select t.expect_error($$insert into staff_roles (name, permissions) values ('Old style', '{tasks}')$$, 'missing_permission');
select t.expect_error($$insert into staff_roles (name) values ('front DESK')$$, 'duplicate key');
select t.expect_error($$insert into staff_roles (name, is_owner) values ('Boss', true)$$, 'system_role');
select t.expect_error($$update staff_roles set permissions = '{}' where is_owner$$, 'system_role');
select t.expect_error($$delete from staff_roles where is_owner$$, 'system_role');
insert into staff (id, name, email, role_id)
  values ('00000000-0000-0000-0000-00000000000e', 'Desk', 'desk@example.com', (select id from staff_roles where name = 'Front desk'));
select t.expect_error($$update staff set role_id = (select id from staff_roles where is_owner) where name = 'Desk'$$, 'system_role');
select t.expect_error($$update staff set role_id = null where name = 'Admin One'$$, 'system_role');
select t.expect_error($$delete from staff_roles where name = 'Front desk'$$, 'has_users');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
set role authenticated;
select t.ok(staff_has('{add_tasks}') and not staff_has('{manage_bookings}') and not staff_has('{manage_reviews}') and not is_owner(), 'role has only its permissions');
select t.ok((select count(*) from leads) > 0 and (select count(*) from bookings) = 0 and (select count(*) from reviews) = 0
  and (select count(*) from storage.objects) = 0, 'tasks role reads leads but no bookings, reviews or photos');
select t.ok((select count(*) from staff) = 3 and (select count(*) from staff_roles) = 3, 'every staff member reads staff and roles');
update vehicles set price_per_day = 1;
update staff set name = 'Hacked';
reset role;
select t.ok((select count(*) from vehicles where price_per_day = 1) = 0, 'tasks role cannot change prices');
select t.ok((select count(*) from staff where name = 'Hacked') = 0, 'a role without Manage users cannot change staff');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
select t.ok(not is_owner() and staff_has('{manage_bookings}') and not staff_has('{manage_users}') and (select count(*) from bookings) > 0, 'co-owner has every permission but the Users ones');
select t.expect_error($$insert into staff_roles (name) values ('Mine')$$, 'row-level security');
update staff set role_id = null where name = 'Desk';
reset role;
select t.ok((select role_id is not null from staff where name = 'Desk'), 'co-owner cannot change roles');
select set_config('request.jwt.claim.sub', '', false);

-- customer resubmits documents
set role anon;
select t.expect_error(format($$select cancel_own_booking(%L, 'ana@example.com', '')$$, (select v from t.ids where k='b1')), 'invalid_input');
select resubmit_documents((select v from t.ids where k='b1'), 'ana@example.com',
  '{"validId":{"path":"uploads/33333333-3333-3333-3333-333333333333/validId.jpg"},"proofOfBilling":{"path":"uploads/33333333-3333-3333-3333-333333333333/proofOfBilling.jpg"},"driversLicense":{"path":"uploads/33333333-3333-3333-3333-333333333333/driversLicense.jpg"}}');
select t.expect_error(format($$select resubmit_documents(%L, 'ana@example.com', '{}')$$, (select v from t.ids where k='b1')), 'not_resubmittable');
reset role;
select t.ok((select documents_status::text || coalesce(rejection_reason, '-') from bookings where reference = (select v from t.ids where k='b1')) = 'pending-', 'resubmitted documents back to pending');

-- staff verify -> approved
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select t.expect_error(format($$update bookings set status = 'confirmed' where reference = %L$$, (select v from t.ids where k='b1')), 'invalid_transition');
update bookings set documents_status = 'verified' where reference = (select v from t.ids where k='b1');
select t.ok((select status::text from bookings where reference = (select v from t.ids where k='b1')) = 'approved'
  and (select approved_at from bookings where reference = (select v from t.ids where k='b1')) is not null, 'verifying documents approves the booking');
reset role;

-- payment server records a pay-at-pick-up payment
set role service_role;
select t.expect_error(format($$select record_booking_payment(%L, 'pay_at_pickup', 'MOCK-1')$$, (select id from bookings where reference = (select v from t.ids where k='b1'))), 'invalid_input');
select record_booking_payment((select id from bookings where reference = (select v from t.ids where k='b1')), 'pay_at_pickup', 'MOCK-1', 'gcash');
select t.expect_error(format($$select record_booking_payment(%L, 'card', 'MOCK-2')$$, (select id from bookings where reference = (select v from t.ids where k='b1'))), 'not_payable');
reset role;
select t.ok((select status::text || amount || '/' || down_payment_amount from payments) = 'pending12000/2400', 'pay at pick-up: 20% down payment, pending');
select t.ok((select status::text from bookings where reference = (select v from t.ids where k='b1')) = 'confirmed', 'payment confirms the booking');

set role anon;
select t.expect_error(format($$select cancel_own_booking(%L, 'ana@example.com', 'changed plans')$$, (select v from t.ids where k='b1')), 'not_cancellable');
select t.ok(cancel_own_booking((select v from t.ids where k='b2'), 'ana@example.com', 'changed plans') -> 'booking' ->> 'status' = 'cancelled', 'customer cancels unpaid booking');
reset role;

-- staff move confirmed -> active -> completed; no way back
set role authenticated;
select t.expect_error(format($$update bookings set status = 'active' where reference = %L$$, (select v from t.ids where k='b1')), 'balance_due');
update payments set status = 'paid' where booking_id = (select id from bookings where reference = (select v from t.ids where k='b1'));
update bookings set status = 'active' where reference = (select v from t.ids where k='b1');
select t.expect_error(format($$update bookings set status = 'confirmed' where reference = %L$$, (select v from t.ids where k='b1')), 'invalid_transition');
update bookings set status = 'completed' where reference = (select v from t.ids where k='b1');
-- a phone booking entered by staff gets a reference too
insert into bookings (customer_id, vehicle_id, pickup_location, return_location, pickup_date, pickup_time, return_date, return_time,
  days, daily_rate, vehicle_total, total)
select c.id, v.id, 'Office', 'Office', current_date + 5, '09:00', current_date + 6, '09:00', 1, v.price_per_day, v.price_per_day, v.price_per_day
from customers c, vehicles v where v.slug = 'toyota-commuter-deluxe' limit 1;
select t.ok((select count(*) from bookings where pickup_location = 'Office' and reference ~ '^RC-') = 1, 'staff enter a booking directly');
update payments set status = 'paid';
select t.expect_error($$delete from customers$$, 'has_bookings');
reset role;

-- website customer accounts: confirmed email sees own bookings, unconfirmed sees none
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
set role authenticated;
select t.ok(not is_staff(), 'customer is not staff');
select t.ok((select count(*) from bookings) = 3 and (select count(*) from payments) = 1, 'customer sees own bookings and payment');
reset role;
create temp table listed as select v.id, v.status from vehicles v;
update vehicles set status = 'inactive';
set role authenticated;
select t.ok((select count(*) from vehicles) = (select count(distinct vehicle_id) from bookings) and not exists (
  select 1 from bookings b where b.vehicle_id is not null and not exists (select 1 from vehicles v where v.id = b.vehicle_id)
), 'customer sees the vehicles they booked, also when no longer listed');
reset role;
update vehicles v set status = l.status from listed l where l.id = v.id;
set role authenticated;
select t.ok((select count(*) from booking_documents) = 0 and (select count(*) from leads) = 0, 'customer sees no documents or leads');
select t.ok((select count(*) from customers) = 1 and (select email from customers) = 'ana@example.com', 'customer sees only their own customer record');
update profiles set phone = '123';
reset role;
select t.ok((select phone from profiles where id = '00000000-0000-0000-0000-00000000000c') = '123', 'customer updates own profile');
update auth.users set email = 'ana@example.com' where id = '00000000-0000-0000-0000-00000000000d';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
set role authenticated;
select t.ok((select count(*) from bookings) = 0, 'unconfirmed email sees no bookings');
reset role;

-- overdue approved bookings are cancelled
insert into storage.objects (bucket_id, name) values
  ('booking-documents', 'uploads/55555555-5555-5555-5555-555555555555/validId.jpg'),
  ('booking-documents', 'uploads/55555555-5555-5555-5555-555555555555/proofOfBilling.jpg'),
  ('booking-documents', 'uploads/55555555-5555-5555-5555-555555555555/driversLicense.jpg');
insert into t.ids select 'b3', create_booking_request((select id from vehicles where slug='toyota-vios'), 'A', 'B', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Cara', 'cara@example.com', '09171234567', 'N03', '',
  '{"validId":{"path":"uploads/55555555-5555-5555-5555-555555555555/validId.jpg"},"proofOfBilling":{"path":"uploads/55555555-5555-5555-5555-555555555555/proofOfBilling.jpg"},"driversLicense":{"path":"uploads/55555555-5555-5555-5555-555555555555/driversLicense.jpg"}}', 1800) -> 'booking' ->> 'reference';
update bookings set documents_status = 'verified' where reference = (select v from t.ids where k='b3');
update bookings set approved_at = now() - interval '25 hours' where reference = (select v from t.ids where k='b3');
set role service_role;
select t.expect_error(format($$select record_booking_payment(%L, 'card', 'MOCK-3')$$, (select id from bookings where reference = (select v from t.ids where k='b3'))), 'payment_overdue');
reset role;
select t.ok(cancel_overdue_bookings() = 1, 'overdue booking cancelled');
select t.ok((select cancelled_by from bookings where reference = (select v from t.ids where k='b3')) = 'system', 'cancelled by the system');

-- Online payments: the server saves the gateway's checkout session, the gateway's webhook completes it
insert into storage.objects (bucket_id, name) values
  ('booking-documents', 'uploads/66666666-6666-6666-6666-666666666666/validId.jpg'),
  ('booking-documents', 'uploads/66666666-6666-6666-6666-666666666666/proofOfBilling.jpg'),
  ('booking-documents', 'uploads/66666666-6666-6666-6666-666666666666/driversLicense.jpg'),
  ('booking-documents', 'uploads/abababab-abab-abab-abab-abababababab/validId.jpg'),
  ('booking-documents', 'uploads/abababab-abab-abab-abab-abababababab/proofOfBilling.jpg'),
  ('booking-documents', 'uploads/abababab-abab-abab-abab-abababababab/driversLicense.jpg');
insert into t.ids select 'b4', create_booking_request((select id from vehicles where slug='toyota-vios'), 'A', 'B', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Dan', 'dan@example.com', '09171234567', 'N04', '',
  '{"validId":{"path":"uploads/66666666-6666-6666-6666-666666666666/validId.jpg"},"proofOfBilling":{"path":"uploads/66666666-6666-6666-6666-666666666666/proofOfBilling.jpg"},"driversLicense":{"path":"uploads/66666666-6666-6666-6666-666666666666/driversLicense.jpg"}}', 1800) -> 'booking' ->> 'reference';
insert into t.ids select 'b5', create_booking_request((select id from vehicles where slug='toyota-vios'), 'A', 'B', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Eve', 'eve@example.com', '09171234567', 'N05', '',
  '{"validId":{"path":"uploads/abababab-abab-abab-abab-abababababab/validId.jpg"},"proofOfBilling":{"path":"uploads/abababab-abab-abab-abab-abababababab/proofOfBilling.jpg"},"driversLicense":{"path":"uploads/abababab-abab-abab-abab-abababababab/driversLicense.jpg"}}', 1800) -> 'booking' ->> 'reference';
update bookings set documents_status = 'verified' where reference in ((select v from t.ids where k='b4'), (select v from t.ids where k='b5'));
insert into t.ids select 'b4id', id from bookings where reference = (select v from t.ids where k='b4');
insert into t.ids select 'b5id', id from bookings where reference = (select v from t.ids where k='b5');

set role anon;
select t.expect_error(format($$select start_payment_session(gen_random_uuid(), %L, 'gcash', 'gcash', 1800, 'mock', 'QR-0', 'https://pay.example/QR-0', now() + interval '15 minutes')$$, (select v from t.ids where k='b4id')), 'permission denied');
select t.expect_error($$select complete_payment_session('QR-0')$$, 'permission denied');
select t.expect_error($$select count(*) from payment_sessions$$, 'permission denied');
reset role;

set role service_role;
select t.expect_error(format($$select start_payment_session(gen_random_uuid(), %L, 'gcash', 'gcash', 1799, 'mock', 'QR-0', 'https://pay.example/QR-0', now() + interval '15 minutes')$$, (select v from t.ids where k='b4id')), 'invalid_price');
select t.expect_error(format($$select start_payment_session(gen_random_uuid(), %L, 'gcash', 'gcash', 1800, 'mock', 'QR-0', 'https://pay.example/QR-0', now() + interval '2 days')$$, (select v from t.ids where k='b4id')), 'invalid_input');
select start_payment_session(gen_random_uuid(), (select v from t.ids where k='b4id')::uuid, 'gcash', 'gcash', 1800, 'mock', 'QR-1', 'https://pay.example/QR-1', now() + interval '15 minutes');
select start_payment_session(gen_random_uuid(), (select v from t.ids where k='b4id')::uuid, 'gcash', 'gcash', 1800, 'mock', 'QR-2', 'https://pay.example/QR-2', now() + interval '15 minutes');
select t.ok((select string_agg(provider_ref || ':' || status, ',' order by provider_ref) from payment_sessions) = 'QR-1:expired,QR-2:awaiting_payment', 'a new checkout retires the old one');
select t.expect_error($$select complete_payment_session('QR-nope')$$, 'not_found');
select t.ok(complete_payment_session('QR-2') -> 'booking' ->> 'status' = 'confirmed', 'paying an approved booking confirms it');
select t.ok(complete_payment_session('QR-2') -> 'booking' ->> 'status' = 'confirmed', 'a repeated webhook changes nothing');
select t.ok(complete_payment_session('QR-1', 'pay_twice') -> 'booking' ->> 'status' = 'confirmed', 'a second payment for a paid booking is not recorded');
select t.ok(close_payment_session('QR-2', 'failed') = 'paid', 'a paid session cannot be closed');
reset role;
select t.ok((select method::text || amount || status from payments where provider_ref = 'QR-2') = 'gcash1800paid', 'GCash payment recorded in full');
select t.ok((select status::text || payment_ref from payment_sessions where provider_ref = 'QR-1') = 'paidpay_twice'
  and (select count(*) from activities where body like '%pay_twice%already paid%Refund it%') = 1, 'paying twice leaves a note for staff to refund it');

-- pay at pick-up with a GCash down payment, paid just before the deadline, webhook just after it
update bookings set approved_at = now() - interval '23 hours 55 minutes' where id = (select v from t.ids where k='b5id')::uuid;
set role service_role;
select t.expect_error(format($$select start_payment_session(gen_random_uuid(), %L, 'pay_at_pickup', 'gcash', 1800, 'mock', 'QR-3', 'https://pay.example/QR-3', now() + interval '4 minutes')$$, (select v from t.ids where k='b5id')), 'invalid_price');
select start_payment_session(gen_random_uuid(), (select v from t.ids where k='b5id')::uuid, 'pay_at_pickup', 'gcash', 360, 'mock', 'QR-3', 'https://pay.example/QR-3', now() + interval '4 minutes');
reset role;
update bookings set approved_at = now() - interval '24 hours 5 minutes' where id = (select v from t.ids where k='b5id')::uuid;
update payment_sessions set expires_at = now() - interval '10 minutes' where provider_ref = 'QR-3';
select t.ok(cancel_overdue_bookings() = 0, 'overdue job waits for a checkout that may still be paid');
set role service_role;
select t.ok(complete_payment_session('QR-3', null, 'maya') -> 'booking' ->> 'status' = 'confirmed', 'a payment made before the deadline counts after it');
reset role;
select t.ok((select method::text || status || down_payment_method || down_payment_amount from payments where provider_ref = 'QR-3') = 'pay_at_pickuppendingmaya360',
  'a down payment is recorded with how it was paid on the checkout page');

-- payment options: visitors read them, the "Payment options" permission changes them
set role anon;
select t.ok((select count(*) from payment_options where enabled) = 7, 'every payment method starts switched on');
update payment_options set enabled = false;
select t.expect_error($$insert into storage.objects (bucket_id, name) values ('payment-qr-codes', 'gcash/x.png')$$, 'row-level security');
select t.expect_error(format($$select mark_booking_paid(%L)$$, gen_random_uuid()), 'permission denied');
select t.expect_error(format($$select report_manual_payment(%L, 'gcash')$$, gen_random_uuid()), 'permission denied');
reset role;
select t.ok((select count(*) from payment_options where enabled) = 7, 'visitors cannot switch payment methods');
select t.ok((select 'manage_payment_options' = any (permissions) from staff_roles where name = 'Co-Owner'), 'co-owner can manage payment options');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
set role authenticated;
update payment_options set enabled = false;
select t.expect_error($$insert into storage.objects (bucket_id, name) values ('payment-qr-codes', 'gcash/x.png')$$, 'row-level security');
select t.expect_error(format($$select mark_booking_paid(%L, 'card')$$, gen_random_uuid()), 'forbidden');
reset role;
select t.ok((select count(*) from payment_options where enabled) = 7, 'a role without the page cannot switch payment methods');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
insert into storage.objects (bucket_id, name) values ('payment-qr-codes', 'gcash/qr.png');
update payment_options set qr_image_path = 'gcash/qr.png', instructions = 'Juan D., 0917 000 0000' where method = 'gcash';
update payment_options set enabled = false where method = 'maya';
select t.expect_error($$update payment_options set qr_image_path = 'x.png' where method = 'pay_at_pickup'$$, 'payment_options_no_qr_at_pickup');
select t.expect_error($$insert into payment_options (method) values ('card')$$, 'payment_options');
reset role;
select set_config('request.jwt.claim.sub', '', false);
select t.ok((select count(*) from payment_options where enabled) = 6 and (select qr_image_path from payment_options where method = 'gcash') = 'gcash/qr.png',
  'co-owner switches methods and uploads a QR code');

-- reviews staff add on the Reviews page, with a photo and no booking reference
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
set role authenticated;
select t.expect_error($$insert into reviews (name, rating, comment) values ('John', 5, 'x')$$, 'row-level security');
select t.expect_error($$insert into storage.objects (bucket_id, name) values ('review-photos', 'john.jpg')$$, 'row-level security');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
insert into storage.objects (bucket_id, name) values ('review-photos', 'john.jpg');
insert into reviews (name, rating, comment, photo_path, published)
values ('Sir John', 5, 'Another satisfied customer. Thank you Sir John!', 'john.jpg', true);
select t.expect_error($$insert into reviews (name, rating, comment) values ('John', 6, 'x')$$, 'reviews_rating_check');
reset role;
select set_config('request.jwt.claim.sub', '', false);
set role anon;
select t.expect_error($$insert into storage.objects (bucket_id, name) values ('review-photos', 'x.jpg')$$, 'row-level security');
select t.ok((select photo_path from list_published_reviews() where name = 'Sir John') = 'john.jpg', 'visitors see a staff review with its photo');
select submit_review('Walk-in Wendy', 4, 'Nice service', null, null);
select submit_review('Blank Bert', 4, 'Nice service', '  ', null);
reset role;
select t.ok((select booking_reference is null and not from_website from reviews where name = 'Sir John'), 'a staff review has no booking reference');
select t.ok((select count(*) from reviews where name in ('Walk-in Wendy', 'Blank Bert') and booking_reference is null and from_website and not published) = 2, 'anyone can send a review without a booking reference');

-- paying by the company's QR code: the customer says they paid, staff mark the booking paid
insert into storage.objects (bucket_id, name) values
  ('booking-documents', 'uploads/cdcdcdcd-cdcd-cdcd-cdcd-cdcdcdcdcdcd/validId.jpg'),
  ('booking-documents', 'uploads/cdcdcdcd-cdcd-cdcd-cdcd-cdcdcdcdcdcd/proofOfBilling.jpg'),
  ('booking-documents', 'uploads/cdcdcdcd-cdcd-cdcd-cdcd-cdcdcdcdcdcd/driversLicense.jpg'),
  ('booking-documents', 'uploads/99999999-9999-9999-9999-999999999999/validId.jpg'),
  ('booking-documents', 'uploads/99999999-9999-9999-9999-999999999999/proofOfBilling.jpg'),
  ('booking-documents', 'uploads/99999999-9999-9999-9999-999999999999/driversLicense.jpg'),
  ('booking-documents', 'uploads/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/validId.jpg'),
  ('booking-documents', 'uploads/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/proofOfBilling.jpg'),
  ('booking-documents', 'uploads/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/driversLicense.jpg');
insert into t.ids select 'b6id', create_booking_request((select id from vehicles where slug='toyota-vios'), 'A', 'B', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Fe', 'fe@example.com', '09171234567', 'N06', '',
  '{"validId":{"path":"uploads/cdcdcdcd-cdcd-cdcd-cdcd-cdcdcdcdcdcd/validId.jpg"},"proofOfBilling":{"path":"uploads/cdcdcdcd-cdcd-cdcd-cdcd-cdcdcdcdcdcd/proofOfBilling.jpg"},"driversLicense":{"path":"uploads/cdcdcdcd-cdcd-cdcd-cdcd-cdcdcdcdcdcd/driversLicense.jpg"}}', 1800) -> 'booking' ->> 'id';
insert into t.ids select 'b7id', create_booking_request((select id from vehicles where slug='toyota-vios'), 'A', 'B', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Gil', 'gil@example.com', '09171234567', 'N07', '',
  '{"validId":{"path":"uploads/99999999-9999-9999-9999-999999999999/validId.jpg"},"proofOfBilling":{"path":"uploads/99999999-9999-9999-9999-999999999999/proofOfBilling.jpg"},"driversLicense":{"path":"uploads/99999999-9999-9999-9999-999999999999/driversLicense.jpg"}}', 1800) -> 'booking' ->> 'id';
insert into t.ids select 'b8id', create_booking_request((select id from vehicles where slug='toyota-vios'), 'A', 'B', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Hal', 'hal@example.com', '09171234567', 'N08', '',
  '{"validId":{"path":"uploads/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/validId.jpg"},"proofOfBilling":{"path":"uploads/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/proofOfBilling.jpg"},"driversLicense":{"path":"uploads/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/driversLicense.jpg"}}', 1800) -> 'booking' ->> 'id';
update bookings set documents_status = 'verified' where id in (select v::uuid from t.ids where k in ('b6id', 'b7id', 'b8id'));

set role service_role;
select t.expect_error(format($$select report_manual_payment(%L, 'card')$$, (select v from t.ids where k='b6id')), 'method_unavailable');
select t.expect_error(format($$select report_manual_payment(%L, 'maya')$$, (select v from t.ids where k='b6id')), 'method_unavailable');
select t.expect_error(format($$select report_manual_payment(%L, 'pay_at_pickup')$$, (select v from t.ids where k='b6id')), 'invalid_input');
select t.ok(report_manual_payment((select v from t.ids where k='b6id')::uuid, 'gcash', null, ' 1234 5678 ') -> 'booking' ->> 'status' = 'approved',
  'a reported QR payment leaves the booking waiting for staff');
select t.expect_error(format($$select report_manual_payment(%L, 'gcash')$$, (select v from t.ids where k='b6id')), 'not_payable');
select report_manual_payment((select v from t.ids where k='b7id')::uuid, 'pay_at_pickup', 'gcash');
reset role;
select t.ok((select method::text || amount || status || provider_ref from payments where booking_id = (select v from t.ids where k='b6id')::uuid) = 'gcash1800processing1234 5678',
  'reported QR payment saved as processing, with its reference');
select t.ok((select down_payment_method::text || down_payment_amount || status from payments where booking_id = (select v from t.ids where k='b7id')::uuid) = 'gcash360processing',
  'reported QR down payment saved as processing');
update bookings set approved_at = now() - interval '25 hours' where id = (select v from t.ids where k='b6id')::uuid;
select t.ok(cancel_overdue_bookings() = 0, 'overdue job leaves a reported payment for staff');
insert into t.ids select 'b6', reference from bookings where id = (select v from t.ids where k='b6id')::uuid;
set role anon;
select t.expect_error(format($$select cancel_own_booking(%L, 'fe@example.com', 'changed plans')$$, (select v from t.ids where k='b6')), 'not_cancellable');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select t.ok(mark_booking_paid((select v from t.ids where k='b6id')::uuid) -> 'booking' ->> 'status' = 'confirmed', 'staff mark a reported payment paid, even after the deadline');
select t.expect_error(format($$select mark_booking_paid(%L)$$, (select v from t.ids where k='b6id')), 'not_payable');
select t.expect_error(format($$select mark_booking_paid(%L, null, true)$$, (select v from t.ids where k='b8id')), 'invalid_input');
select t.expect_error(format($$select payment_not_received(%L)$$, (select v from t.ids where k='b8id')), 'not_payable');
select t.expect_error(format($$select payment_not_received(%L)$$, (select v from t.ids where k='b6id')), 'not_payable');
select t.expect_error(format($$select mark_booking_paid(%L)$$, (select v from t.ids where k='b8id')), 'invalid_input');
select t.expect_error(format($$select mark_booking_paid(%L, 'pay_at_pickup')$$, (select v from t.ids where k='b8id')), 'invalid_input');
select mark_booking_paid((select v from t.ids where k='b8id')::uuid, 'card');
select mark_booking_paid((select v from t.ids where k='b7id')::uuid, null, true);
reset role;
select set_config('request.jwt.claim.sub', '', false);
select t.ok((select method::text || amount || status from payments where booking_id = (select v from t.ids where k='b6id')::uuid) = 'gcash1800paid', 'paid in full with the reported method');
select t.ok((select method::text || amount || status from payments where booking_id = (select v from t.ids where k='b8id')::uuid) = 'card1800paid'
  and (select status::text from bookings where id = (select v from t.ids where k='b8id')::uuid) = 'confirmed', 'staff mark an unreported payment paid');
select t.ok((select status::text || down_payment_amount from payments where booking_id = (select v from t.ids where k='b7id')::uuid) = 'pending360'
  and (select status::text from bookings where id = (select v from t.ids where k='b7id')::uuid) = 'confirmed', 'down payment received: balance due at pick-up');
select t.ok((select count(*) from activities where author_id = '00000000-0000-0000-0000-00000000000a' and body like '%marked as paid in full%') = 2, 'marking paid is logged with its author');

-- the money did not arrive: the booking waits for payment again; a down payment nobody reported can be recorded
reset role;
create temp table nr as select b.id, p.id as payment_id from bookings b join payments p on p.booking_id = b.id where b.id = (select v from t.ids where k='b8id')::uuid;
grant select on nr to authenticated, service_role;
delete from payments where id = (select payment_id from nr);
alter table bookings disable trigger user;
update bookings set status = 'approved' where id = (select id from nr);
alter table bookings enable trigger user;
grant usage on schema t to service_role;
set role service_role;
select t.expect_error(format($$select report_manual_payment(%L, 'gcash', null, '777', 'payments/x/none.jpg')$$, id), 'invalid_input') from nr;
reset role;
insert into storage.objects (bucket_id, name) values ('booking-documents', 'payments/x/proof.jpg');
select report_manual_payment((select id from nr), 'gcash', null, '777', 'payments/x/proof.jpg');
select t.ok((select p.proof_path from payments p join nr on nr.id = p.booking_id) = 'payments/x/proof.jpg', 'the screenshot is kept with the payment');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
set role authenticated;
select t.expect_error(format('select payment_not_received(%L)', id), 'forbidden') from nr;
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select t.ok(payment_not_received(id) = 'payments/x/proof.jpg', 'the screenshot of a payment that did not arrive is handed back for removal') from nr;
select t.ok(not exists (select 1 from payments p join nr on nr.id = p.booking_id) and (select b.status = 'approved' from bookings b join nr using (id)),
  'a payment that did not arrive is removed, and the booking waits for payment');
select t.ok(exists (select 1 from activities where body like '%(gcash, reference 777) was not received%'), 'what the customer reported stays in the log');
select t.expect_error(format('select payment_not_received(%L)', id), 'not_payable') from nr;
-- while the documents are unchecked the booking stays pending: a second staff member cannot record the payment again
reset role;
alter table bookings disable trigger user;
update bookings set status = 'pending', documents_status = 'pending' where id = (select id from nr);
alter table bookings enable trigger user;
set role authenticated;
select mark_booking_paid(id, 'maya', true) from nr;
select t.expect_error(format('select mark_booking_paid(%L, ''gcash'')', id), 'not_payable') from nr;
select t.expect_error(format('select mark_booking_paid(%L, ''gcash'', true)', id), 'not_payable') from nr;
select t.ok((select p.status || p.method::text || b.status from payments p join bookings b on b.id = p.booking_id join nr on nr.id = b.id) = 'pendingpay_at_pickuppending',
  'a down payment is not turned into a full payment by an old page');
update bookings set documents_status = 'verified' where id = (select id from nr);
select t.ok((select p.method::text || p.amount || p.status || p.down_payment_method || p.down_payment_amount || b.status from payments p join bookings b on b.id = p.booking_id join nr on nr.id = b.id)
  = 'pay_at_pickup1800pendingmaya360confirmed', 'staff record a down payment the customer did not report');
reset role;
select set_config('request.jwt.claim.sub', '', false);
set role anon;
select t.expect_error(format('select payment_not_received(%L)', gen_random_uuid()), 'permission denied');
reset role;

-- QR codes the company adds itself: the "Payment options" permission manages them, and a payment keeps the name
set role anon;
select t.expect_error($$insert into own_qr_codes (name) values ('BPI')$$, 'permission denied');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
set role authenticated;
select t.expect_error($$insert into own_qr_codes (name) values ('BPI')$$, 'row-level security');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
insert into own_qr_codes (name, qr_image_path) values ('BPI', 'other/bpi.png'), ('GoTyme', null);
select t.expect_error($$insert into own_qr_codes (name) values ('bpi')$$, 'own_qr_codes_name_key');
select t.expect_error($$insert into own_qr_codes (name) values (' ')$$, 'own_qr_codes_name_check');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
set role authenticated;
update own_qr_codes set name = 'X';
delete from own_qr_codes;
reset role;
select set_config('request.jwt.claim.sub', '', false);
set role anon;
select t.ok((select count(*) from own_qr_codes where name in ('BPI', 'GoTyme')) = 2, 'visitors read own QR codes; a role without the page cannot change them');
reset role;
create function pg_temp.unpaid() returns void language sql as $$
  delete from payments where booking_id = (select id from nr);
  alter table bookings disable trigger user;
  update bookings set status = 'approved' where id = (select id from nr);
  alter table bookings enable trigger user;
$$;
select pg_temp.unpaid();
set role service_role;
select t.expect_error(format($$select report_manual_payment(%L, 'other')$$, id), 'method_unavailable') from nr;
select t.expect_error(format($$select report_manual_payment(%L, 'other', null, null, null, %L)$$, nr.id, q.id), 'method_unavailable') from nr, own_qr_codes q where q.name = 'GoTyme';
select report_manual_payment(nr.id, 'pay_at_pickup', 'other', '888', null, q.id) from nr, own_qr_codes q where q.name = 'BPI';
reset role;
select t.ok((select p.method::text || p.down_payment_method || p.method_name || p.status from payments p join nr on nr.id = p.booking_id) = 'pay_at_pickupotherBPIprocessing',
  'a down payment by an own QR code keeps its name');
delete from own_qr_codes where name = 'BPI';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select mark_booking_paid(id, null, true) from nr;
select t.ok((select p.down_payment_method::text || p.method_name || p.status from payments p join nr on nr.id = p.booking_id) = 'otherBPIpending',
  'staff confirm it as reported, also after the QR code was deleted');
reset role;
select pg_temp.unpaid();
set role authenticated;
select t.expect_error(format($$select mark_booking_paid(%L, 'other')$$, id), 'invalid_input') from nr;
select mark_booking_paid(id, 'other', false, 'GoTyme') from nr;
select t.ok((select p.method::text || p.method_name || p.status from payments p join nr on nr.id = p.booking_id) = 'otherGoTymepaid', 'staff record a payment by an own QR code');
reset role;
select pg_temp.unpaid();
set role service_role;
select report_manual_payment(nr.id, 'gcash') from nr;
reset role;
set role authenticated;
select mark_booking_paid(id, 'other', false, 'GoTyme') from nr;
reset role;
select t.ok((select p.method::text || p.method_name from payments p join nr on nr.id = p.booking_id) = 'otherGoTyme', 'staff can correct how it was paid');

-- An approved booking is confirmed only once its payment is recorded, also when staff skip the website
select pg_temp.unpaid();
set role authenticated;
select t.expect_error(format($$update bookings set status = 'confirmed' where id = %L$$, id), 'invalid_transition') from nr;
reset role;
set role service_role;
select report_manual_payment(nr.id, 'gcash') from nr;
reset role;
set role authenticated;
select t.expect_error(format($$update bookings set status = 'confirmed' where id = %L$$, id), 'invalid_transition') from nr;
reset role;
alter table bookings disable trigger user;
update bookings set status = 'pending', documents_status = 'pending' where id = (select id from nr);
alter table bookings enable trigger user;
set role authenticated;
select t.expect_error(format($$update bookings set documents_status = null where id = %L$$, id), 'invalid_transition') from nr;
update bookings set documents_status = 'verified' where id = (select id from nr);
select t.ok((select b.status from bookings b join nr using (id)) = 'approved', 'a payment that is only reported does not confirm a booking');
select mark_booking_paid(id) from nr;
select t.ok((select b.status from bookings b join nr using (id)) = 'confirmed', 'recording the payment confirms it');
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- delivery and collection fees by area (PostGIS)
set role anon;
select t.ok(delivery_quote(9.7392, 118.7353) = '{"area":"city","name":"Puerto Princesa City","delivery_fee":300,"collection_fee":300}'::jsonb, 'city centre: ₱300 each way');
select t.ok(delivery_quote(9.7421, 118.7587) ->> 'area' = 'airport' and (delivery_quote(9.7421, 118.7587) ->> 'delivery_fee')::int = 600, 'airport: ₱600');
select t.ok(delivery_quote(9.7500, 118.7587) ->> 'area' = 'airport', 'just outside the airport grounds still counts as the airport');
select t.ok(delivery_quote(9.7856, 118.7378) ->> 'area' = 'city', 'north of the centre, within 8 km, gets the city fee');
select t.ok(delivery_quote(9.9500, 118.7800) ->> 'area' = 'outside', 'Honda Bay side, past 8 km, is outside the delivery areas');
select t.ok(delivery_quote(10.1950, 118.9250) ->> 'area' = 'outside', 'Sabang is outside the delivery areas');
select t.ok(delivery_quote(null, null) is null, 'no pin, no quote');
select t.expect_error($$select delivery_quote(95, 122)$$, 'invalid_input');
select t.expect_error($$select delivery_zone_at_point(9.7, 118.7)$$, 'permission denied');
update delivery_zones set delivery_fee = 1;
reset role;
select t.ok((select delivery_fee from delivery_zones where id = 'city') = 300, 'visitors cannot change delivery fees');

insert into storage.objects (bucket_id, name) values
  ('booking-documents', 'uploads/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/validId.jpg'),
  ('booking-documents', 'uploads/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/proofOfBilling.jpg'),
  ('booking-documents', 'uploads/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/driversLicense.jpg'),
  ('booking-documents', 'uploads/cccccccc-cccc-cccc-cccc-cccccccccccc/validId.jpg'),
  ('booking-documents', 'uploads/cccccccc-cccc-cccc-cccc-cccccccccccc/proofOfBilling.jpg'),
  ('booking-documents', 'uploads/cccccccc-cccc-cccc-cccc-cccccccccccc/driversLicense.jpg');
\set docs_b '''{"validId":{"path":"uploads/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/validId.jpg"},"proofOfBilling":{"path":"uploads/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/proofOfBilling.jpg"},"driversLicense":{"path":"uploads/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/driversLicense.jpg"}}'''
\set docs_c '''{"validId":{"path":"uploads/cccccccc-cccc-cccc-cccc-cccccccccccc/validId.jpg"},"proofOfBilling":{"path":"uploads/cccccccc-cccc-cccc-cccc-cccccccccccc/proofOfBilling.jpg"},"driversLicense":{"path":"uploads/cccccccc-cccc-cccc-cccc-cccccccccccc/driversLicense.jpg"}}'''
set role anon;
-- Sedan, 1 day (1,800): delivered in the city (300), collected at the airport (600) = 2,700.
select t.expect_error(format($$select create_booking_request((select id from vehicles where slug='toyota-vios'), 'Robinsons Place Palawan', 'Puerto Princesa Airport', %L, '10:00', %L, '10:00', false, 'Gina', 'gina@example.com', '09171234567', 'N09', '', %L, 1800, 9.7392, 118.7353, 9.7421, 118.7587)$$,
  manila_today() + 1, manila_today() + 2, :docs_b), 'price_changed');
select t.ok(create_booking_request((select id from vehicles where slug='toyota-vios'), 'Robinsons Place Palawan', 'Puerto Princesa Airport', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Gina', 'gina@example.com', '09171234567', 'N09', '',
  :docs_b::jsonb, 2700, 9.7392, 118.7353, 9.7421, 118.7587) -> 'booking' @> '{"pickup_area":"city","return_area":"airport","delivery_fee":300,"collection_fee":600,"total":2700,"pickup_lat":9.7392,"pickup_lng":118.7353,"return_lat":9.7421,"return_lng":118.7587}', 'pins add the delivery and collection fees to the total, and are kept on the booking');
-- A typed place (no pin) and a pin outside both areas add nothing.
select t.ok(create_booking_request((select id from vehicles where slug='toyota-vios'), 'Somewhere typed', 'Sabang', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Hugo', 'hugo@example.com', '09171234567', 'N10', '',
  :docs_c::jsonb, 1800, null, null, 10.1950, 118.9250) -> 'booking' @> '{"pickup_area":null,"return_area":"outside","delivery_fee":0,"collection_fee":0,"total":1800,"pickup_lat":null,"pickup_lng":null,"return_lat":10.1950}', 'no pin or outside the areas: no fee');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select t.expect_error($$update bookings set delivery_fee = 0, total = total - 300 where pickup_area = 'city'$$, 'invalid_transition');
select t.expect_error($$update bookings set pickup_lat = 9.7, pickup_lng = 118.7 where pickup_area = 'city'$$, 'invalid_transition');
update delivery_zones set delivery_fee = 350, collection_fee = 350 where id = 'city';
select t.ok((select delivery_fee from delivery_zones where id = 'city') = 350, 'pricing changes the delivery fees');
select t.ok((select delivery_fee from bookings where pickup_area = 'city') = 300, 'existing bookings keep their fee');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
set role authenticated;
update delivery_zones set delivery_fee = 1;
reset role;
select set_config('request.jwt.claim.sub', '', false);
select t.ok((select delivery_fee from delivery_zones where id = 'city') = 350, 'a role without Pricing cannot change delivery fees');

-- emails: each change queues its email in the outbox
create function t.events(ref text) returns text language sql as $$
  select string_agg(o.event, ',' order by o.created_at, o.event)
  from email_outbox o join bookings b on b.id = o.booking_id where b.reference = ref
$$;
select t.ok(t.events((select v from t.ids where k='b1')) = 'documents_rejected,staff_photos_resent,documents_approved,booking_confirmed,balance_received',
  'booking emails queued at each step: rejected, new photos, approved (not paid yet), confirmed, balance paid');
select t.ok((select payload ->> 'reason' from email_outbox where event = 'documents_rejected' limit 1) = 'Blurry ID', 'the rejection reason goes with the email');
select t.ok(t.events((select v from t.ids where k='b2')) = 'booking_cancelled,staff_booking_cancelled', 'a customer cancelling tells them and the team (an unpaid request sent nothing before)');
select t.ok((select payload ->> 'by' from email_outbox o join bookings b on b.id = o.booking_id where b.reference = (select v from t.ids where k='b3') and o.event = 'booking_cancelled') = 'system', 'an overdue booking is cancelled by the system');
select t.ok((select count(*) from email_outbox where event = 'staff_payment_reported') = 6, 'a customer saying they paid by QR code tells the team');
select t.ok((select string_agg(event, ',' order by event) from email_outbox where lead_id is not null) = 'message_received,staff_new_message', 'the contact form tells the team and the visitor');
select t.ok((select count(*) from email_outbox o join bookings b on b.id = o.booking_id where b.pickup_location = 'Office') = 0, 'bookings staff enter by hand send nothing');

-- payment reminders: once, a few hours before the deadline
insert into storage.objects (bucket_id, name) values
  ('booking-documents', 'uploads/dddddddd-dddd-dddd-dddd-dddddddddddd/validId.jpg'),
  ('booking-documents', 'uploads/dddddddd-dddd-dddd-dddd-dddddddddddd/proofOfBilling.jpg'),
  ('booking-documents', 'uploads/dddddddd-dddd-dddd-dddd-dddddddddddd/driversLicense.jpg');
insert into t.ids select 'b9', create_booking_request((select id from vehicles where slug='toyota-vios'), 'A', 'B', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Ivy', 'ivy@example.com', '09171234567', 'N11', '',
  '{"validId":{"path":"uploads/dddddddd-dddd-dddd-dddd-dddddddddddd/validId.jpg"},"proofOfBilling":{"path":"uploads/dddddddd-dddd-dddd-dddd-dddddddddddd/proofOfBilling.jpg"},"driversLicense":{"path":"uploads/dddddddd-dddd-dddd-dddd-dddddddddddd/driversLicense.jpg"}}', 1800) -> 'booking' ->> 'reference';
update bookings set documents_status = 'verified' where reference = (select v from t.ids where k='b9');
select t.ok(queue_payment_reminders() = 0, 'no reminder long before the deadline');
update bookings set approved_at = now() - interval '20 hours' where reference = (select v from t.ids where k='b9');
select t.ok(queue_payment_reminders() = 1 and queue_payment_reminders() = 0, 'one reminder 6 hours before the deadline, never twice');

-- sending: only the website's server claims emails
set role anon;
select t.expect_error($$select claim_pending_emails()$$, 'permission denied');
select t.expect_error($$select count(*) from email_outbox$$, 'permission denied');
reset role;
set role service_role;
select t.ok((select count(*) from claim_pending_emails(5)) = 5, 'the server claims a batch');
select t.ok((select count(*) from claim_pending_emails(1000)) = (select count(*) from email_outbox) - 5, 'claimed emails are not claimed again by another run');
select t.ok((select count(*) from claim_pending_emails(1000)) = 0, 'nothing left to claim');
update email_outbox set claimed_at = now() - interval '6 minutes' where event = 'payment_reminder';
select t.ok((select count(*) from claim_pending_emails(1000)) = 1, 'a claim older than 5 minutes is retried');
reset role;
select request_email_send();
select t.ok(true, 'asking the website to send does nothing without pg_net and Vault');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select t.ok((select count(*) from email_outbox) > 0, 'the Emails page sees the outbox');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
set role authenticated;
select t.ok((select count(*) from email_outbox) = 0, 'a role without the Emails page does not');
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- pay first, then the documents: paying a request keeps it pending; verifying its documents confirms it
insert into storage.objects (bucket_id, name) values
  ('booking-documents', 'uploads/eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee/validId.jpg'),
  ('booking-documents', 'uploads/eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee/proofOfBilling.jpg'),
  ('booking-documents', 'uploads/eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee/driversLicense.jpg'),
  ('booking-documents', 'uploads/ffffffff-ffff-ffff-ffff-ffffffffffff/validId.jpg'),
  ('booking-documents', 'uploads/ffffffff-ffff-ffff-ffff-ffffffffffff/proofOfBilling.jpg'),
  ('booking-documents', 'uploads/ffffffff-ffff-ffff-ffff-ffffffffffff/driversLicense.jpg');
insert into t.ids select 'b10id', create_booking_request((select id from vehicles where slug='toyota-vios'), 'A', 'B', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Jo', 'jo@example.com', '09171234567', 'N12', '',
  '{"validId":{"path":"uploads/eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee/validId.jpg"},"proofOfBilling":{"path":"uploads/eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee/proofOfBilling.jpg"},"driversLicense":{"path":"uploads/eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee/driversLicense.jpg"}}', 1800) -> 'booking' ->> 'id';
insert into t.ids select 'b11id', create_booking_request((select id from vehicles where slug='toyota-vios'), 'A', 'B', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Kai', 'kai@example.com', '09171234567', 'N13', '',
  '{"validId":{"path":"uploads/ffffffff-ffff-ffff-ffff-ffffffffffff/validId.jpg"},"proofOfBilling":{"path":"uploads/ffffffff-ffff-ffff-ffff-ffffffffffff/proofOfBilling.jpg"},"driversLicense":{"path":"uploads/ffffffff-ffff-ffff-ffff-ffffffffffff/driversLicense.jpg"}}', 1800) -> 'booking' ->> 'id';
insert into t.ids select 'b10', reference from bookings where id = (select v from t.ids where k='b10id')::uuid;
select t.ok(t.events((select v from t.ids where k='b10')) is null, 'an unpaid request sends no email yet');
set role service_role;
select start_payment_session(gen_random_uuid(), (select v from t.ids where k='b10id')::uuid, 'card', 'card', 1800, 'paymongo', 'cs_10', 'https://checkout.paymongo.com/cs_10', now() + interval '1 hour');
select t.ok(complete_payment_session('cs_10', 'pay_10', 'gcash') -> 'booking' ->> 'status' = 'pending', 'a paid request waits for the document check');
reset role;
select t.ok((select method::text || status || provider_ref || gateway from payments where booking_id = (select v from t.ids where k='b10id')::uuid) = 'gcashpaidpay_10paymongo',
  'a full payment keeps the gateway''s payment id (for refunds) and is recorded with how it was paid');
select t.ok(t.events((select v from t.ids where k='b10')) = 'request_received,staff_new_request', 'paying sends the request emails');
set role anon;
select t.expect_error(format($$select cancel_own_booking(%L, 'jo@example.com', 'changed plans')$$, (select v from t.ids where k='b10')), 'not_cancellable');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select t.expect_error(format($$update bookings set status = 'confirmed' where id = %L$$, (select v from t.ids where k='b10id')), 'invalid_transition');
update bookings set documents_status = 'verified' where id = (select v from t.ids where k='b10id')::uuid;
select t.ok((select status::text || (approved_at is not null) from bookings where id = (select v from t.ids where k='b10id')::uuid) = 'confirmedtrue',
  'verifying the documents of a paid booking confirms it');
reset role;
select t.ok(t.events((select v from t.ids where k='b10')) = 'request_received,staff_new_request,booking_confirmed', 'confirmed, without a "pay now" email');

-- declining a paid booking and refunding it (Bookings permission)
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
set role authenticated;
select t.expect_error(format($$select booking_refund_quote(%L)$$, (select v from t.ids where k='b10id')), 'forbidden');
select t.expect_error(format($$select refund_booking(%L, 'x')$$, (select v from t.ids where k='b10id')), 'forbidden');
reset role;
set role anon;
select t.expect_error(format($$select refund_booking(%L, 'x')$$, (select v from t.ids where k='b10id')), 'permission denied');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select t.ok(booking_refund_quote((select v from t.ids where k='b10id')::uuid) = '{"amount":1800,"paid":1800,"online_amount":1800,"method":"gcash","gateway":"paymongo","payment_ref":"pay_10"}', 'the refund quote names the payment');
select t.expect_error(format($$select refund_booking(%L, ' ')$$, (select v from t.ids where k='b10id')), 'invalid_input');
select t.ok(refund_booking((select v from t.ids where k='b10id')::uuid, 'The ID does not match', 'ref_10') -> 'booking' ->> 'status' = 'cancelled', 'declining refunds and cancels');
select t.expect_error(format($$select refund_booking(%L, 'again')$$, (select v from t.ids where k='b10id')), 'not_refundable');
select t.expect_error(format($$select booking_refund_quote(%L)$$, (select v from t.ids where k='b11id')), 'not_refundable');
reset role;
select set_config('request.jwt.claim.sub', '', false);
select t.ok((select status::text || refunded_amount || refund_ref || (refunded_at is not null) from payments where booking_id = (select v from t.ids where k='b10id')::uuid) = 'refunded1800ref_10true',
  'the refund is recorded');
select t.ok((select payload from email_outbox o where o.booking_id = (select v from t.ids where k='b10id')::uuid and o.event = 'booking_cancelled') = '{"by":"staff","refund":1800,"kind":"company","reason":"The ID does not match"}',
  'the customer is told about the refund');

-- an unpaid request is cancelled at the payment deadline; one staff entered by hand is not
select t.ok(queue_payment_reminders() = 0, 'no reminder for a new request');
set session_replication_role = replica;
update bookings set created_at = now() - interval '20 hours' where id = (select v from t.ids where k='b11id')::uuid;
set session_replication_role = origin;
select t.ok(queue_payment_reminders() = 1, 'an unpaid request gets a reminder before its deadline');
set session_replication_role = replica;
update bookings set created_at = now() - interval '25 hours' where id = (select v from t.ids where k='b11id')::uuid;
update bookings set created_at = now() - interval '25 hours' where pickup_location = 'Office';
set session_replication_role = origin;
select t.ok(cancel_overdue_bookings() = 1, 'one booking overdue');
select t.ok((select status::text from bookings where id = (select v from t.ids where k='b11id')::uuid) = 'cancelled', 'an unpaid request is cancelled at the payment deadline');
select t.ok((select status::text from bookings where pickup_location = 'Office') <> 'cancelled', 'a booking staff entered by hand is not');

-- the website editor: everyone reads the site's texts, only the "Website editor" permission changes them
set role anon;
select t.expect_error($$insert into site_content (key, value) values ('general', '{"phone":"0900"}')$$, 'row-level security');
select t.expect_error($$insert into storage.objects (bucket_id, name) values ('site-images', 'team/x.jpg')$$, 'row-level security');
reset role;
select t.ok((select permissions @> '{edit_website_pages,manage_renter_photos,manage_vehicles,manage_delivery_fees}' from staff_roles where name = 'Co-Owner'), 'co-owner gets the website editor');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
set role authenticated;
select t.expect_error($$insert into site_content (key, value) values ('general', '{"phone":"0900"}')$$, 'row-level security');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
insert into site_content (key, value) values ('general', '{"phone":"0917 000 0000"}');
update site_content set value = '{"phone":"0917 111 1111"}' where key = 'general';
insert into storage.objects (bucket_id, name) values ('site-images', 'team/x.jpg');
select t.expect_error($$insert into site_content (key, value) values ('home', '{}')$$, 'site_content_key_check');
select t.expect_error($$insert into site_content (key, value) values ('about', '[]')$$, 'site_content_value_check');
reset role;
set role anon;
select t.ok((select value ->> 'phone' from site_content where key = 'general') = '0917 111 1111', 'visitors read the saved texts');
reset role;
select set_config('request.jwt.claim.sub', '', false);
select t.ok((select updated_by from site_content where key = 'general') = '00000000-0000-0000-0000-00000000000b', 'the editor is recorded');

-- renter photos: the Website editor adds them and switches them on or off; visitors see only the ones on
set role anon;
select t.expect_error($$insert into rental_photos (photo_path) values ('rentals/x.jpg')$$, 'row-level security');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
set role authenticated;
select t.expect_error($$insert into rental_photos (photo_path) values ('rentals/x.jpg')$$, 'row-level security');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
insert into rental_photos (photo_path, caption) values ('rentals/shown.jpg', 'Mark with the Xpander');
insert into rental_photos (photo_path, published) values ('rentals/hidden.jpg', false);
select t.ok((select count(*) from rental_photos) = 2, 'the website editor sees every renter photo');
select t.expect_error($$insert into rental_photos (photo_path, caption) values ('rentals/y.jpg', repeat('a', 201))$$, 'rental_photos_caption_check');
select t.ok((select section from rental_photos where photo_path = 'rentals/shown.jpg') = 'renters', 'a renter photo starts under car renters');
select t.expect_error($$insert into rental_photos (photo_path, section) values ('rentals/y.jpg', 'boats')$$, 'rental_photos_section_check');
update rental_photos set section = 'tours' where photo_path = 'rentals/hidden.jpg';
select t.ok((select section from rental_photos where photo_path = 'rentals/hidden.jpg') = 'tours', 'the website editor moves a renter photo to group tours');
reset role;
set role anon;
select t.ok((select array_agg(photo_path) from rental_photos) = '{rentals/shown.jpg}', 'visitors see only the renter photos switched on');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
update rental_photos set published = true where photo_path = 'rentals/hidden.jpg';
delete from rental_photos where photo_path = 'rentals/shown.jpg';
select t.ok((select array_agg(photo_path) from rental_photos) = '{rentals/hidden.jpg}', 'the website editor switches on and deletes renter photos');
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- tasks completed_at
insert into tasks (title, due_date) values ('Call Ana', current_date);
update tasks set status = 'done';
select t.ok((select completed_at is not null from tasks), 'completed_at set');
update tasks set status = 'open';
select t.ok((select completed_at is null from tasks), 'completed_at cleared');
-- deleting a booking (Bookings permission): its payment, documents, checkout sessions and emails go too
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
set role authenticated;
select t.expect_error(format($$select delete_booking(%L)$$, (select v from t.ids where k='b10id')), 'forbidden');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select t.ok(cardinality(delete_booking((select v from t.ids where k='b10id')::uuid)) = 3, 'deleting a booking returns its document photos to remove');
select t.expect_error(format($$select delete_booking(%L)$$, (select v from t.ids where k='b10id')), 'not_found');
reset role;
select set_config('request.jwt.claim.sub', '', false);
select t.ok(not exists (select 1 from bookings where id = (select v from t.ids where k='b10id')::uuid)
  and not exists (select 1 from payments where booking_id = (select v from t.ids where k='b10id')::uuid)
  and not exists (select 1 from booking_documents where booking_id = (select v from t.ids where k='b10id')::uuid)
  and not exists (select 1 from payment_sessions where booking_id = (select v from t.ids where k='b10id')::uuid)
  and not exists (select 1 from email_outbox where booking_id = (select v from t.ids where k='b10id')::uuid),
  'the booking, its payment, documents, checkout sessions and emails are gone');
select t.ok((select count(*) from activities where body like 'Booking RC-% deleted.') = 1, 'the deletion is logged on the customer');
-- once a customer's bookings are deleted, the customer can be deleted
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select count(delete_booking(b.id)) from bookings b join customers c on c.id = b.customer_id where c.email = 'ana@example.com';
delete from customers where email = 'ana@example.com';
reset role;
select set_config('request.jwt.claim.sub', '', false);
select t.ok(not exists (select 1 from customers where email = 'ana@example.com'), 'a customer without bookings can be deleted');

-- Liahona, Palawan (…_liahona_palawan.sql, …_liahona_vehicle_photos.sql, …_liahona_transparent_vehicle_photos.sql, …_liahona_tours.sql)
select t.ok((select array_agg(slug order by sort_order) from trips) = array['city-tour', 'el-nido', 'san-vicente-port-barton', 'balabac'],
  'the trips are Liahona''s four tours, in order, and none of the reference business''s');
select t.ok((select bool_and(kind = 'tours' and price = 0 and published) from trips), 'the tours are shown, without a price until staff set one');
select t.ok((select jsonb_array_length(itinerary) from trips where slug = 'city-tour') = 10, 'the city tour lists its ten places');
select t.ok('manage_trips' = any (staff_permission_nodes())
  and not exists (select 1 from staff_roles where 'edit_website_pages' = any (permissions) and not ('manage_trips' = any (permissions))),
  'roles that edit the website''s pages manage its tours');
update trips set published = false where slug = 'balabac';
set role anon;
select t.ok((select count(*) from trips) = 3, 'visitors read only the tours shown');
do $$ begin
  update public.trips set price = 1;
exception when insufficient_privilege then null;
end $$;
reset role;
select t.ok(not exists (select 1 from trips where price <> 0), 'visitors cannot change tours');
update trips set published = true where slug = 'balabac';
select t.ok(not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute'),
  'tours cannot be booked online') from pg_proc p where p.proname = 'create_trip_booking';
select t.ok(not exists (select 1 from delivery_zones where name ilike '%iloilo%'), 'no delivery area is named after the reference business''s city');
select t.ok(not exists (
  select 1 from vehicles, jsonb_array_elements(images) image
  where status <> 'inactive' and category not in ('125cc', '150cc') and image ->> 'src' not like '/images/vehicles/photos/%'
), 'every car shows its Liahona-plate model shot');
select t.ok(not exists (
  select 1 from vehicles, jsonb_array_elements(images) image
  where image ->> 'src' like '/images/vehicles/photos/%' and image ? 'original'
), 'the model shots are drawn as transparent cutouts on the vehicle stage, not as white-background photos');

-- Safeguards (…_form_safeguards.sql)
set role anon;
select set_config('request.headers', '', false);
create temp table req (n int, ref text);
create function pg_temp.book(p_email text, p_phone text, p_from date, p_time time, p_to date, p_total int) returns jsonb language sql as $$
  select public.create_booking_request((select id from public.vehicles where slug = 'toyota-vios'), 'A', 'B', p_from, p_time, p_to, p_time, true, 'Dee', p_email, p_phone, null, '', null, p_total)
$$;
insert into req select 1, pg_temp.book('dee@example.com', '0917 555 0000', manila_today() + 5, '09:00', manila_today() + 6, 2800) -> 'booking' ->> 'reference';
insert into req select 2, pg_temp.book('dee@example.com', '0917 555 0000', manila_today() + 5, '09:00', manila_today() + 6, 2800) -> 'booking' ->> 'reference';
select t.ok((select count(distinct ref) from req) = 1, 'the same request sent twice is one booking');
insert into req select 3, pg_temp.book('dee@example.com', '0917 555 9999', manila_today() + 5, '09:00', manila_today() + 6, 2800) -> 'booking' ->> 'reference';
select t.ok((select count(distinct ref) from req) = 2, 'a request with other details is a new booking');
select t.ok(get_own_booking((select ref from req where n = 3), 'dee@example.com') -> 'customer' ->> 'phone' = '0917 555 9999'
  and not (get_own_booking((select ref from req where n = 3), 'dee@example.com') -> 'customer' ? 'notes'), 'a booking shows the contact it was sent with, not the customer record');
select t.ok(not (get_booking_by_reference((select ref from req where n = 3)) -> 'booking' ? 'contact_phone'), 'the status page does not show the phone');
select t.expect_error($$select pg_temp.book('dee@example.com', 'abc', manila_today() + 5, '09:00', manila_today() + 6, 2800)$$, 'invalid_input');
select t.expect_error($$select pg_temp.book('dee@example.com', '09175550000', manila_today() + 731, '09:00', manila_today() + 732, 2800)$$, 'invalid_input');
select t.expect_error($$select pg_temp.book('dee@example.com', '09175550000', manila_today() + 1, '09:00', manila_today() + 400, 1117200)$$, 'invalid_input');
select t.expect_error($$select pg_temp.book('dee@example.com', '09175550000', ((now() at time zone 'Asia/Manila') - interval '2 hours')::date, ((now() at time zone 'Asia/Manila') - interval '2 hours')::time, manila_today() + 2, 2800)$$, 'invalid_input');
select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.7"}', false);
select submit_inquiry('Ben', 'ben@example.com', '09171234567', null, 'hi') from generate_series(1, 20);
select t.expect_error($$select submit_inquiry('Ben', 'ben@example.com', '09171234567', null, 'hi')$$, 'too_many_requests');
select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.8"}', false);
select t.ok(submit_inquiry('Ben', 'ben@example.com', '09171234567', null, 'hi') is not null, 'another visitor is not limited');
select t.expect_error('select limit_requests(''x'', 1)', 'permission denied');
select t.expect_error('select * from request_log', 'permission denied');
select set_config('request.headers', '', false);
reset role;
select t.ok((select phone from customers where email = 'dee@example.com') = '0917 555 0000', 'a visitor cannot change the phone of a customer on file');

-- the Rental Terms (…_follow_rental_terms.sql). Each booking: 3 days with a driver, Toyota Vios.
select set_config('request.jwt.claim.sub', '', false);
create function t.terms_booking(name text, starts date, ends date, accepted boolean default true) returns uuid language plpgsql as $$
declare v_rate integer; v_days integer := ends - starts;
begin
  select price_per_day + 1000 into v_rate from public.vehicles where slug = 'toyota-vios';
  return (public.create_booking_request((select id from public.vehicles where slug = 'toyota-vios'), 'Terms', 'Terms', starts, '10:00', ends, '10:00', true,
    name, name || '@terms.example.com', '09171234567', null, '', null, v_rate * v_days, terms_accepted => accepted) -> 'booking' ->> 'id')::uuid;
end $$;
delete from request_log;
insert into t.ids select 'T' || n, t.terms_booking(n, manila_today() + 5, manila_today() + 8, n <> 'down')
  from unnest('{full,down,noshow,unpaid,change,extend,settled,nothing,cheaper,shrink,swap}'::text[]) n;
create view t.tb as select substr(i.k, 2) as n, b.* from t.ids i join bookings b on b.id::text = i.v where i.k like 'T%' and i.v ~ '^[0-9a-f]{8}-';
select t.ok((select terms_accepted_at is not null from t.tb where n = 'full') and (select terms_accepted_at is null from t.tb where n = 'down'), '22: when the customer agreed to the terms is kept');

-- 3.2: one month or longer, including exactly one month
select t.expect_error(format('select t.terms_booking(%L, %L, %L)', 'month', manila_today() + 5, (manila_today() + 5 + interval '1 month')::date), 'long_term');
select t.ok(t.terms_booking('almost', manila_today() + 5, (manila_today() + 5 + interval '1 month')::date - 1) is not null, '3.2: a day less than a month is a short-term rental');

select record_booking_payment(id, 'gcash', 'pay_' || n) from t.tb where n in ('full', 'extend', 'cheaper', 'swap');
select record_booking_payment(id, 'pay_at_pickup', 'pay_' || n, 'gcash') from t.tb where n in ('down', 'noshow', 'unpaid', 'change', 'settled', 'shrink');
update payments set gateway = 'paymongo' where booking_id in (select id from t.tb);
insert into payments (booking_id, method, amount, status) select id, 'pay_at_pickup', total, 'pending' from t.tb where n = 'nothing';
grant select on t.tb to authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
update bookings set documents_status = 'verified' where id in (select id from t.tb);
update payments set status = 'paid' where booking_id = (select id from t.tb where n = 'settled');

select t.ok((select booking_refund_quote(id, 'customer') ->> 'amount' = (total - ceil(total * 0.2))::text from t.tb where n = 'full'), '4.2: paid in full, 80% goes back');
select t.ok((select booking_refund_quote(id, 'customer') ->> 'amount' = '0' from t.tb where n = 'down'), '4.1: the down payment is not refundable');
select t.ok((select booking_refund_quote(id, 'customer') ->> 'amount' = (total - ceil(total * 0.2))::text from t.tb where n = 'settled'), '4.1: only the down payment is kept once the balance is paid');
select t.ok((select booking_refund_quote(id, 'company') = booking_refund_quote(id) and booking_refund_quote(id) ->> 'amount' = total::text from t.tb where n = 'full'), '4.5: the company cancels, everything goes back');
select t.expect_error(format($$update bookings set status = 'cancelled' where id = %L$$, (select id from t.tb where n = 'full')), 'invalid_transition');
select refund_booking(id, 'Changed plans', 'ref_full', 'customer') from t.tb where n = 'full';
select t.ok((select p.status = 'refunded' and p.refunded_amount = b.total - ceil(b.total * 0.2) and b.status = 'cancelled' and b.cancellation_kind = 'customer'
  from t.tb b join payments p on p.booking_id = b.id where n = 'full'), 'the 80% refund is recorded');
select refund_booking(id, 'Changed plans', null, 'customer') from t.tb where n = 'down';
select t.ok((select p.status = 'pending' and p.refunded_amount is null and b.status = 'cancelled' from t.tb b join payments p on p.booking_id = b.id where n = 'down'), 'keeping the down payment refunds nothing');

-- "Pay at pick-up" with nothing paid yet: no refund to decide, so it is cancelled as before
select t.expect_error(format($$select booking_refund_quote(%L, 'customer')$$, (select id from t.tb where n = 'nothing')), 'not_refundable');
update bookings set status = 'cancelled' where id = (select id from t.tb where n = 'nothing');
select t.ok((select status = 'cancelled' from t.tb where n = 'nothing'), 'a booking with nothing paid is cancelled without a refund');

-- 4.3 and 3.1 B (d): only once the time has come
select t.expect_error(format($$select booking_refund_quote(%L, 'no_show')$$, (select id from t.tb where n = 'noshow')), 'invalid_transition');
select t.expect_error(format($$select booking_refund_quote(%L, 'balance_unpaid')$$, (select id from t.tb where n = 'unpaid')), 'invalid_transition');
reset role;
alter table bookings disable trigger bookings_before_update;
update bookings set pickup_date = manila_today() - 1 where id in (select id from t.tb where n in ('noshow', 'unpaid'));
alter table bookings enable trigger bookings_before_update;
set role authenticated;
select refund_booking(id, 'Did not arrive', null, 'no_show') from t.tb where n = 'noshow';
select t.ok((select cancellation_kind = 'no_show' and status = 'cancelled' from t.tb where n = 'noshow'), '4.3: a no-show keeps every payment');
select refund_booking(id, 'Did not pay', null, 'balance_unpaid') from t.tb where n = 'unpaid';
select t.expect_error(format($$select refund_no_show(%L, 100, 'x')$$, (select id from t.tb where n = 'unpaid')), 'not_refundable');
select t.expect_error(format($$select refund_no_show(%L, 999999, 'x')$$, (select id from t.tb where n = 'noshow')), 'invalid_input');
select refund_no_show(id, 500, 'Hospital') from t.tb where n = 'noshow';
select t.ok((select refunded_amount from payments where booking_id = (select id from t.tb where n = 'noshow')) = 500, '4.3 d: an exception after a no-show is recorded');

-- 4.4: a change with a balance still due joins the balance
create temp table before as select * from t.tb;
select t.expect_error(format($$update bookings set return_date = return_date + 1 where id = %L$$, (select id from t.tb where n = 'change')), 'invalid_transition');
select t.expect_error(format($$update bookings set extra_charges = 5, total = total + 5 where id = %L$$, (select id from t.tb where n = 'change')), 'invalid_transition');
select change_booking(id, (select id from vehicles where slug = 'toyota-fortuner'), pickup_date + 1, '09:00', return_date + 2, '09:00', 2000, 'Bigger car', true) from t.tb where n = 'change';
select t.ok((select b.days = o.days + 1 and b.daily_rate = o.daily_rate and b.total = o.total + 2000 + o.daily_rate + o.driver_rate and p.amount = b.total and p.status = 'pending'
  and b.pickup_date = o.pickup_date + 1 and v.slug = 'toyota-fortuner'
  from t.tb b join before o on o.id = b.id join payments p on p.booking_id = b.id join vehicles v on v.id = b.vehicle_id where b.n = 'change'), '4.4: one day more and an agreed charge join the balance, at the booked rate');
select change_booking(b.id, v.id, pickup_date, pickup_time, return_date, return_time, 0) from t.tb b, vehicles v where n = 'swap' and v.slug = 'toyota-fortuner';
select t.ok((select b.daily_rate = v.price_per_day and b.total = o.total + (v.price_per_day - o.daily_rate) * b.days and p.amount = o.total
  from t.tb b join before o on o.id = b.id join payments p on p.booking_id = b.id join vehicles v on v.id = b.vehicle_id where b.n = 'swap'), 'another vehicle comes at its own rate');
select receive_extra_payment(b.id, b.total - p.amount) from t.tb b join payments p on p.booking_id = b.id where n = 'swap';
select change_booking(b.id, o.vehicle_id, b.pickup_date, b.pickup_time, b.return_date, b.return_time, 0) from t.tb b join before o on o.id = b.id where b.n = 'swap';
select t.ok((select b.total = o.total and b.daily_rate = o.daily_rate and booking_refund_quote(b.id, 'difference') ->> 'amount' = (p.amount - o.total)::text
  and (select sum(price_change) = 0 from booking_changes c where c.booking_id = b.id)
  from t.tb b join before o on o.id = b.id join payments p on p.booking_id = b.id where b.n = 'swap'), 'a cheaper vehicle lowers the price, and the difference goes back');
select t.expect_error(format($$select change_booking(%L, %L, %L, '09:00', %L, '09:00', 0)$$, id, vehicle_id, pickup_date, return_date), 'invalid_input') from t.tb where n = 'change';
select t.expect_error(format($$update bookings set return_date = return_date + 1 where id = %L$$, (select id from t.tb where n = 'change')), 'invalid_transition');

-- 7.2: extending a rental under way, paid on its own
update bookings set status = 'active' where id = (select id from t.tb where n = 'extend');
select t.expect_error(format($$select change_booking(%L, %L, %L, '10:00', %L, '10:00', 0)$$, id, vehicle_id, pickup_date + 1, return_date + 1), 'invalid_transition') from t.tb where n = 'extend';
select change_booking(id, vehicle_id, pickup_date, pickup_time, return_date + 1, return_time, 300, '') from t.tb where n = 'extend';
create temp table due as select b.id, b.total - p.amount as amount, b.daily_rate + b.driver_rate + 300 as expected, p.amount as online from t.tb b join payments p on p.booking_id = b.id where n = 'extend';
select t.ok((select amount = expected from due), '7.3: an extension already paid in full is due on its own, at the booked rates');
select t.expect_error(format('select receive_extra_payment(%L, %s)', id, amount - 1), 'not_payable') from due;
select receive_extra_payment(id, amount) from due;
select t.ok((select p.amount = b.total from t.tb b join payments p on p.booking_id = b.id where n = 'extend'), 'an extra payment is part of what was paid');
select t.expect_error(format('select receive_extra_payment(%L, %s)', id, amount), 'not_payable') from due;
select t.expect_error(format('select booking_refund_quote(%L, ''difference'')', id), 'not_refundable') from due;

-- the price goes down with the number of days, and what was paid above it goes back
select change_booking(id, vehicle_id, pickup_date, pickup_time, return_date - 2, return_time, 0, '') from t.tb where n = 'cheaper';
select t.ok((select b.days = 1 and b.total = o.total - 2 * (o.daily_rate + o.driver_rate) and p.amount = o.total and p.status = 'paid'
  from t.tb b join before o on o.id = b.id join payments p on p.booking_id = b.id where b.n = 'cheaper'), 'fewer days cost less, and what was paid stays recorded');
select t.ok((select booking_refund_quote(b.id, 'difference') @> jsonb_build_object('amount', o.total - b.total, 'online_amount', o.total)
  and booking_refund_quote(b.id, 'customer') ->> 'amount' = (o.total - ceil(b.total * 0.2))::text from t.tb b join before o on o.id = b.id where b.n = 'cheaper'), 'the difference goes back, whatever happens to the booking later');
select t.expect_error(format('select refund_difference(%L, 1)', id), 'invalid_input') from t.tb where n = 'cheaper';
select t.expect_error(format('select refund_booking(%L, ''x'', null, ''difference'')', id), 'invalid_input') from t.tb where n = 'cheaper';
select refund_difference(b.id, o.total - b.total, 'ref_diff') from t.tb b join before o on o.id = b.id where b.n = 'cheaper';
select t.ok((select p.amount = b.total and p.status = 'paid' and p.online_left = b.total and b.status = 'confirmed' from t.tb b join payments p on p.booking_id = b.id where n = 'cheaper'), 'refunding the difference keeps the booking');
select t.expect_error(format('select refund_difference(%L, 1)', id), 'not_refundable') from t.tb where n = 'cheaper';

-- the balance goes down too, until the down payment covers the price
select change_booking(id, vehicle_id, pickup_date, pickup_time, return_date + 7, return_time, 0, '') from t.tb where n = 'shrink';
select t.ok((select p.amount = b.total and b.days = 10 and p.status = 'pending' from t.tb b join payments p on p.booking_id = b.id where n = 'shrink'), 'more days join the balance');
reset role;
update payments set down_payment_amount = amount / 5 where booking_id = (select id from t.tb where n = 'shrink');
delete from email_outbox;
set role authenticated;
select change_booking(id, vehicle_id, pickup_date, pickup_time, pickup_date + 1, pickup_time, 0, '') from t.tb where n = 'shrink';
select t.ok((select p.amount = p.down_payment_amount and p.amount = 2 * b.total and p.status = 'paid' from t.tb b join payments p on p.booking_id = b.id where n = 'shrink'), 'a down payment above the new price leaves no balance');
select refund_difference(id, total) from t.tb where n = 'shrink';
select t.ok((select p.amount = b.total and p.down_payment_amount = b.total and booking_refund_quote(b.id) ->> 'online_amount' = b.total::text from t.tb b join payments p on p.booking_id = b.id where n = 'shrink'), 'a difference refunded by hand');
reset role;
select t.ok(not exists (select 1 from email_outbox where event = 'balance_received'), 'no email about a balance nobody paid');
set role authenticated;

-- a down payment that covered a shorter rental leaves a balance again once the rental is longer
select change_booking(id, vehicle_id, pickup_date, pickup_time, pickup_date + 10, pickup_time, 0, '') from t.tb where n = 'shrink';
select t.ok((select p.amount = b.total and p.status = 'pending' from t.tb b join payments p on p.booking_id = b.id where n = 'shrink'), 'a longer rental has a balance again');
select t.expect_error(format($$update bookings set status = 'active' where id = %L$$, id), 'balance_due') from t.tb where n = 'shrink';
select t.expect_error(format($$select change_booking(%L, %L, %L, '09:00', '9999-01-01', '09:00', 0)$$, id, vehicle_id, pickup_date), 'invalid_input') from t.tb where n = 'shrink';

-- the balance is received once, for the amount staff saw, and never on a cancelled booking
create temp table bal as select b.id, p.amount - p.down_payment_amount as amount from t.tb b join payments p on p.booking_id = b.id where n = 'shrink';
select t.expect_error(format('select receive_balance(%L, %s)', id, amount - 1), 'not_payable') from bal;
select receive_balance(id, amount) from bal;
select t.ok((select p.status = 'paid' and p.amount = b.total from t.tb b join payments p on p.booking_id = b.id where n = 'shrink'), 'the balance is received');
select t.expect_error(format('select receive_balance(%L, %s)', id, amount), 'not_payable') from bal;
select t.expect_error($$insert into booking_changes (booking_id, old_pickup, new_pickup, old_return, new_return, old_days, new_days) values (gen_random_uuid(), now(), now(), now(), now(), 1, 1)$$, 'permission denied');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
set role authenticated;
select t.expect_error(format($$select change_booking(%L, %L, %L, '10:00', %L, '10:00', 0)$$, gen_random_uuid(), gen_random_uuid(), manila_today(), manila_today() + 1), 'forbidden');
select t.expect_error(format($$select refund_no_show(%L, 1, 'x')$$, gen_random_uuid()), 'forbidden');
select t.ok((select count(*) from booking_changes) = 0, 'customers do not see the change log');
reset role;
set role anon;
select t.expect_error(format($$select receive_extra_payment(%L, 1)$$, gen_random_uuid()), 'permission denied');
select t.expect_error(format($$select refund_difference(%L, 1)$$, gen_random_uuid()), 'permission denied');
select t.expect_error(format($$select receive_balance(%L, 1)$$, gen_random_uuid()), 'permission denied');
reset role;

\echo ALL TESTS PASSED
