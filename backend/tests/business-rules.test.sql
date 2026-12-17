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
select t.ok((select count(*) from vehicles) = 8, 'visitor sees 8 vehicle types');
select t.expect_error($$select count(*) from customers$$, 'permission denied');
select t.ok((select count(*) from storage.objects) = 0, 'visitor cannot list uploads');
select t.expect_error($$insert into leads (name) values ('x')$$, 'permission denied');
select t.ok((select count(*) from vehicles where price_per_day = 1) = 0, 'visitor cannot change prices');
insert into storage.objects (bucket_id, name) values ('booking-documents', 'uploads/44444444-4444-4444-4444-444444444444/validId.jpg');
select t.expect_error($$insert into storage.objects (bucket_id, name) values ('booking-documents', 'elsewhere/x.jpg')$$, 'row-level security');

-- contact form
select t.ok(submit_inquiry('Ben', 'BEN@example.com', '0917', null, 'Do you have vans?') is not null, 'inquiry accepted');
select t.expect_error($$select submit_inquiry('Ben', 'not-an-email', '', null, 'hi')$$, 'invalid_input');

-- booking request: SUV 4000/day, 3 days (+1h => 3 days? 2 days 1 hour => 3), with driver 1000/day
\set docs1 '''{"validId":{"path":"uploads/11111111-1111-1111-1111-111111111111/validId.jpg","fileName":"id.jpg"},"proofOfBilling":{"path":"uploads/11111111-1111-1111-1111-111111111111/proofOfBilling.jpg"},"driversLicense":{"path":"uploads/11111111-1111-1111-1111-111111111111/driversLicense.jpg"}}'''
select t.expect_error(format($$select create_booking_request((select id from vehicles where slug='suv'), 'Makati', 'Makati', %L, '10:00', %L, '11:00', true, 'Ana Cruz', 'ana@example.com', '0917', 'N01', '', %L, 1)$$,
  manila_today() + 1, manila_today() + 3, :docs1), 'price_changed');
select t.expect_error(format($$select create_booking_request((select id from vehicles where slug='suv'), 'Makati', 'Makati', %L, '10:00', %L, '11:00', true, 'Ana Cruz', 'ana@example.com', '0917', 'N01', '', %L, 15000)$$,
  manila_today() - 1, manila_today() + 3, :docs1), 'invalid_input');
select t.expect_error(format($$select create_booking_request((select id from vehicles where slug='suv'), 'Makati', 'Makati', %L, '10:00', %L, '11:00', true, 'Ana Cruz', 'ana@example.com', '0917', 'N01', '', '{}', 15000)$$,
  manila_today() + 1, manila_today() + 3), 'invalid_input');
insert into t.ids select 'b1', create_booking_request((select id from vehicles where slug='suv'), 'Makati', 'Makati', manila_today() + 1, '10:00', manila_today() + 3, '11:00', true, 'Ana Cruz', 'Ana@Example.com', '0917', 'N01', 'Child seat?', :docs1::jsonb, 15000) -> 'booking' ->> 'reference';
select t.ok((select v from t.ids where k='b1') ~ '^RC-[A-HJ-NP-Z2-9]{6}$', 'booking reference generated');
select t.expect_error(format($$select create_booking_request((select id from vehicles where slug='sedan'), 'A', 'B', %L, '10:00', %L, '10:00', false, 'Ana', 'ana@example.com', '0917', 'N01', '', %L, 1800)$$,
  manila_today() + 1, manila_today() + 2, :docs1), 'invalid_input');
-- motorcycle with driver => driver ignored; 125cc 550/day, 1 day; no license number (the website no longer asks)
insert into t.ids select 'b2', create_booking_request((select id from vehicles where slug='125cc'), 'A', 'B', manila_today() + 1, '10:00', manila_today() + 2, '10:00', true, 'Ana', 'ana@example.com', '0999', null, '',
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

select t.ok((select count(*) from customers) = 1 and (select phone from customers) = '0999', 'customer reused by email, phone updated');
select t.ok((select license_number from customers) = 'N01', 'license number on file kept when none is given');
select t.ok((select days || '/' || driver_rate || '/' || total from bookings where reference = (select v from t.ids where k='b1')) = '3/1000/15000', 'price: 3 days with driver');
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

-- roles: the Owner creates roles and gives them out; a role only opens its own pages
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select t.ok(is_owner() and staff_can('{bookings}'), 'owner can do everything');
insert into staff_roles (name, permissions) values (' Front desk ', '{tasks,tasks}');
select t.ok((select name || permissions::text from staff_roles where name = 'Front desk') = 'Front desk{tasks}', 'role saved trimmed, permissions once');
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
select t.ok(staff_can('{tasks}') and not staff_can('{bookings,reviews}') and not is_owner(), 'role has only its permissions');
select t.ok((select count(*) from leads) > 0 and (select count(*) from bookings) = 0 and (select count(*) from reviews) = 0
  and (select count(*) from storage.objects) = 0, 'tasks role reads leads but no bookings, reviews or photos');
select t.ok((select count(*) from staff) = 3 and (select count(*) from staff_roles) = 3, 'every staff member reads staff and roles');
update vehicles set price_per_day = 1;
update staff set name = 'Hacked';
reset role;
select t.ok((select count(*) from vehicles where price_per_day = 1) = 0, 'tasks role cannot change prices');
select t.ok((select count(*) from staff where name = 'Hacked') = 0, 'only the owner changes staff');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
select t.ok(not is_owner() and staff_can('{bookings}') and (select count(*) from bookings) > 0, 'co-owner opens every page');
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
select t.ok((select status::text || amount || '/' || down_payment_amount from payments) = 'pending15000/3000', 'pay at pick-up: 20% down payment, pending');
select t.ok((select status::text from bookings where reference = (select v from t.ids where k='b1')) = 'confirmed', 'payment confirms the booking');

set role anon;
select t.expect_error(format($$select cancel_own_booking(%L, 'ana@example.com', 'changed plans')$$, (select v from t.ids where k='b1')), 'not_cancellable');
select t.ok(cancel_own_booking((select v from t.ids where k='b2'), 'ana@example.com', 'changed plans') -> 'booking' ->> 'status' = 'cancelled', 'customer cancels unpaid booking');
reset role;

-- staff move confirmed -> active -> completed; no way back
set role authenticated;
update bookings set status = 'active' where reference = (select v from t.ids where k='b1');
select t.expect_error(format($$update bookings set status = 'confirmed' where reference = %L$$, (select v from t.ids where k='b1')), 'invalid_transition');
update bookings set status = 'completed' where reference = (select v from t.ids where k='b1');
-- a phone booking entered by staff gets a reference too
insert into bookings (customer_id, vehicle_id, pickup_location, return_location, pickup_date, pickup_time, return_date, return_time,
  days, daily_rate, vehicle_total, total)
select c.id, v.id, 'Office', 'Office', current_date + 5, '09:00', current_date + 6, '09:00', 1, v.price_per_day, v.price_per_day, v.price_per_day
from customers c, vehicles v where v.slug = 'van' limit 1;
select t.ok((select count(*) from bookings where pickup_location = 'Office' and reference ~ '^RC-') = 1, 'staff enter a booking directly');
update payments set status = 'paid';
select t.expect_error($$delete from customers$$, 'has_bookings');
reset role;

-- website customer accounts: confirmed email sees own bookings, unconfirmed sees none
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
set role authenticated;
select t.ok(not is_staff(), 'customer is not staff');
select t.ok((select count(*) from bookings) = 3 and (select count(*) from payments) = 1, 'customer sees own bookings and payment');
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
insert into t.ids select 'b3', create_booking_request((select id from vehicles where slug='sedan'), 'A', 'B', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Cara', 'cara@example.com', '0917', 'N03', '',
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
insert into t.ids select 'b4', create_booking_request((select id from vehicles where slug='sedan'), 'A', 'B', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Dan', 'dan@example.com', '0917', 'N04', '',
  '{"validId":{"path":"uploads/66666666-6666-6666-6666-666666666666/validId.jpg"},"proofOfBilling":{"path":"uploads/66666666-6666-6666-6666-666666666666/proofOfBilling.jpg"},"driversLicense":{"path":"uploads/66666666-6666-6666-6666-666666666666/driversLicense.jpg"}}', 1800) -> 'booking' ->> 'reference';
insert into t.ids select 'b5', create_booking_request((select id from vehicles where slug='sedan'), 'A', 'B', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Eve', 'eve@example.com', '0917', 'N05', '',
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
select t.ok((select 'payment_options' = any (permissions) from staff_roles where name = 'Co-Owner'), 'co-owner gets the payment options page');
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
insert into t.ids select 'b6id', create_booking_request((select id from vehicles where slug='sedan'), 'A', 'B', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Fe', 'fe@example.com', '0917', 'N06', '',
  '{"validId":{"path":"uploads/cdcdcdcd-cdcd-cdcd-cdcd-cdcdcdcdcdcd/validId.jpg"},"proofOfBilling":{"path":"uploads/cdcdcdcd-cdcd-cdcd-cdcd-cdcdcdcdcdcd/proofOfBilling.jpg"},"driversLicense":{"path":"uploads/cdcdcdcd-cdcd-cdcd-cdcd-cdcdcdcdcdcd/driversLicense.jpg"}}', 1800) -> 'booking' ->> 'id';
insert into t.ids select 'b7id', create_booking_request((select id from vehicles where slug='sedan'), 'A', 'B', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Gil', 'gil@example.com', '0917', 'N07', '',
  '{"validId":{"path":"uploads/99999999-9999-9999-9999-999999999999/validId.jpg"},"proofOfBilling":{"path":"uploads/99999999-9999-9999-9999-999999999999/proofOfBilling.jpg"},"driversLicense":{"path":"uploads/99999999-9999-9999-9999-999999999999/driversLicense.jpg"}}', 1800) -> 'booking' ->> 'id';
insert into t.ids select 'b8id', create_booking_request((select id from vehicles where slug='sedan'), 'A', 'B', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Hal', 'hal@example.com', '0917', 'N08', '',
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
select t.expect_error(format($$select mark_booking_paid(%L, 'card', true)$$, (select v from t.ids where k='b8id')), 'invalid_input');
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

-- delivery and collection fees by area (PostGIS)
set role anon;
select t.ok(delivery_quote(10.7202, 122.5621) = '{"area":"city","name":"Iloilo City","delivery_fee":300,"collection_fee":300}'::jsonb, 'city centre: ₱300 each way');
select t.ok(delivery_quote(10.8354, 122.4945) ->> 'area' = 'airport' and (delivery_quote(10.8354, 122.4945) ->> 'delivery_fee')::int = 600, 'airport: ₱600');
select t.ok(delivery_quote(10.8420, 122.4945) ->> 'area' = 'airport', 'just outside the airport grounds still counts as the airport');
select t.ok(delivery_quote(10.6950, 122.4700) ->> 'area' = 'city', 'Oton, next to the city, gets the city fee');
select t.ok(delivery_quote(10.822262, 122.529001) ->> 'area' = 'airport', 'the Iloilo Airport Passenger Terminal shuttle stop in Santa Barbara counts as the airport');
select t.ok(delivery_quote(10.8272, 122.5315) ->> 'area' = 'city', 'Santa Barbara town, near the airport, gets the city fee');
select t.ok(delivery_quote(10.8799, 122.4819) ->> 'area' = 'city', 'Cabatuan town, near the airport, gets the city fee');
select t.ok(delivery_quote(10.7757, 122.5447) ->> 'area' = 'city', 'Pavia, next to the city, gets the city fee');
select t.ok(delivery_quote(10.7865, 122.5893) ->> 'area' = 'city', 'Leganes gets the city fee');
select t.ok(delivery_quote(10.7806, 122.4658) ->> 'area' = 'city', 'San Miguel gets the city fee');
select t.ok(delivery_quote(10.7449, 122.5302) ->> 'area' = 'city', 'the strip of north Iloilo City missing from the old outline gets the city fee');
select t.ok(delivery_quote(10.6747, 122.3776) ->> 'area' = 'outside', 'Tigbauan is outside the delivery areas');
select t.ok(delivery_quote(10.8217, 122.6075) ->> 'area' = 'outside', 'Zarraga is outside the delivery areas');
select t.ok(delivery_quote(11.1077, 122.6414) ->> 'area' = 'outside', 'Passi is outside the delivery areas');
select t.ok(delivery_quote(null, null) is null, 'no pin, no quote');
select t.expect_error($$select delivery_quote(95, 122)$$, 'invalid_input');
select t.expect_error($$select delivery_zone_at_point(10.7, 122.5)$$, 'permission denied');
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
select t.expect_error(format($$select create_booking_request((select id from vehicles where slug='sedan'), 'SM City Iloilo', 'Iloilo Airport', %L, '10:00', %L, '10:00', false, 'Gina', 'gina@example.com', '0917', 'N09', '', %L, 1800, 10.7202, 122.5621, 10.8354, 122.4945)$$,
  manila_today() + 1, manila_today() + 2, :docs_b), 'price_changed');
select t.ok(create_booking_request((select id from vehicles where slug='sedan'), 'SM City Iloilo', 'Iloilo Airport', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Gina', 'gina@example.com', '0917', 'N09', '',
  :docs_b::jsonb, 2700, 10.7202, 122.5621, 10.8354, 122.4945) -> 'booking' @> '{"pickup_area":"city","return_area":"airport","delivery_fee":300,"collection_fee":600,"total":2700,"pickup_lat":10.7202,"pickup_lng":122.5621,"return_lat":10.8354,"return_lng":122.4945}', 'pins add the delivery and collection fees to the total, and are kept on the booking');
-- A typed place (no pin) and a pin outside both areas add nothing.
select t.ok(create_booking_request((select id from vehicles where slug='sedan'), 'Somewhere typed', 'Oton', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Hugo', 'hugo@example.com', '0917', 'N10', '',
  :docs_c::jsonb, 1800, null, null, 10.6747, 122.3776) -> 'booking' @> '{"pickup_area":null,"return_area":"outside","delivery_fee":0,"collection_fee":0,"total":1800,"pickup_lat":null,"pickup_lng":null,"return_lat":10.6747}', 'no pin or outside the areas: no fee');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select t.expect_error($$update bookings set delivery_fee = 0, total = total - 300 where pickup_area = 'city'$$, 'invalid_transition');
select t.expect_error($$update bookings set pickup_lat = 10.7, pickup_lng = 122.5 where pickup_area = 'city'$$, 'invalid_transition');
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
select t.ok((select count(*) from email_outbox where event = 'staff_payment_reported') = 2, 'a customer saying they paid by QR code tells the team');
select t.ok((select string_agg(event, ',' order by event) from email_outbox where lead_id is not null) = 'message_received,staff_new_message', 'the contact form tells the team and the visitor');
select t.ok((select count(*) from email_outbox o join bookings b on b.id = o.booking_id where b.pickup_location = 'Office') = 0, 'bookings staff enter by hand send nothing');

-- payment reminders: once, a few hours before the deadline
insert into storage.objects (bucket_id, name) values
  ('booking-documents', 'uploads/dddddddd-dddd-dddd-dddd-dddddddddddd/validId.jpg'),
  ('booking-documents', 'uploads/dddddddd-dddd-dddd-dddd-dddddddddddd/proofOfBilling.jpg'),
  ('booking-documents', 'uploads/dddddddd-dddd-dddd-dddd-dddddddddddd/driversLicense.jpg');
insert into t.ids select 'b9', create_booking_request((select id from vehicles where slug='sedan'), 'A', 'B', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Ivy', 'ivy@example.com', '0917', 'N11', '',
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
insert into t.ids select 'b10id', create_booking_request((select id from vehicles where slug='sedan'), 'A', 'B', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Jo', 'jo@example.com', '0917', 'N12', '',
  '{"validId":{"path":"uploads/eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee/validId.jpg"},"proofOfBilling":{"path":"uploads/eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee/proofOfBilling.jpg"},"driversLicense":{"path":"uploads/eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee/driversLicense.jpg"}}', 1800) -> 'booking' ->> 'id';
insert into t.ids select 'b11id', create_booking_request((select id from vehicles where slug='sedan'), 'A', 'B', manila_today() + 1, '10:00', manila_today() + 2, '10:00', false, 'Kai', 'kai@example.com', '0917', 'N13', '',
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
select t.ok(booking_refund_quote((select v from t.ids where k='b10id')::uuid) = '{"amount":1800,"method":"card","gateway":"paymongo","payment_ref":"pay_10"}', 'the refund quote names the payment');
select t.expect_error(format($$select refund_booking(%L, ' ')$$, (select v from t.ids where k='b10id')), 'invalid_input');
select t.ok(refund_booking((select v from t.ids where k='b10id')::uuid, 'The ID does not match', 'ref_10') -> 'booking' ->> 'status' = 'cancelled', 'declining refunds and cancels');
select t.expect_error(format($$select refund_booking(%L, 'again')$$, (select v from t.ids where k='b10id')), 'not_refundable');
select t.expect_error(format($$select booking_refund_quote(%L)$$, (select v from t.ids where k='b11id')), 'not_refundable');
reset role;
select set_config('request.jwt.claim.sub', '', false);
select t.ok((select status::text || refunded_amount || refund_ref || (refunded_at is not null) from payments where booking_id = (select v from t.ids where k='b10id')::uuid) = 'refunded1800ref_10true',
  'the refund is recorded');
select t.ok((select payload from email_outbox o where o.booking_id = (select v from t.ids where k='b10id')::uuid and o.event = 'booking_cancelled') = '{"by":"staff","refund":1800}',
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
select t.ok((select 'website' = any (permissions) from staff_roles where name = 'Co-Owner'), 'co-owner gets the website editor');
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

-- trips: the built-in ones are there; the Website editor adds, changes and hides them; visitors see only the ones shown
select t.ok((select count(*) from trips) = 8, 'the trips start with the built-in ones');
select t.ok((select jsonb_array_length(photos) from trips where slug = 'iloilo-city-to-caticlan') = 6, 'a built-in trip keeps its photos');
set role anon;
select t.expect_error($$insert into trips (slug, kind, name, price) values ('x', 'tours', 'X', 1)$$, 'row-level security');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
set role authenticated;
select t.expect_error($$insert into trips (slug, kind, name, price) values ('x', 'tours', 'X', 1)$$, 'row-level security');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
insert into trips (slug, kind, name, price, published) values ('sunset-cruise', 'tours', 'Sunset cruise', 5000, false);
select t.ok((select count(*) from trips) = 9, 'the website editor sees every trip');
select t.expect_error($$insert into trips (slug, kind, name, price) values ('sunset-cruise', 'tours', 'Again', 1)$$, 'trips_slug_key');
select t.expect_error($$insert into trips (slug, kind, name, price) values ('Bad Slug', 'tours', 'X', 1)$$, 'trips_slug_check');
select t.expect_error($$insert into trips (slug, kind, name, price) values ('boat', 'boat', 'X', 1)$$, 'trips_kind_check');
update trips set published = false where slug = 'city-tour';
reset role;
set role anon;
select t.ok((select count(*) from trips) = 7 and not exists (select 1 from trips where slug in ('city-tour', 'sunset-cruise')), 'visitors see only the trips shown');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
delete from trips where slug = 'sunset-cruise';
select t.ok((select count(*) from trips) = 8, 'the website editor deletes trips');
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- trip bookings: book a transfer or the van hire with a valid ID, pay, staff check the ID, decline and refund
insert into storage.objects (bucket_id, name) values
  ('booking-documents', 'uploads/71717171-7171-7171-7171-717171717171/validId.jpg'),
  ('booking-documents', 'uploads/72727272-7272-7272-7272-727272727272/validId.jpg');
\set tripdocs1 '''{"validId":{"path":"uploads/71717171-7171-7171-7171-717171717171/validId.jpg","fileName":"id.jpg"}}'''
\set tripdocs2 '''{"validId":{"path":"uploads/72727272-7272-7272-7272-727272727272/validId.jpg"}}'''
set role anon;
select t.expect_error(format($$select create_trip_booking('airport-to-hotel', 'Iloilo Airport', 'Hotel', %L, '09:00', 1, 4, 'Tess', 'tess@example.com', '0917', '', %L, 1999)$$,
  manila_today() + 2, :tripdocs1), 'price_changed');
select t.expect_error(format($$select create_trip_booking('airport-to-hotel', 'Iloilo Airport', ' ', %L, '09:00', 1, 4, 'Tess', 'tess@example.com', '0917', '', %L, 2000)$$,
  manila_today() + 2, :tripdocs1), 'invalid_input');
select t.expect_error(format($$select create_trip_booking('city-tour', 'Hotel', null, %L, '09:00', 1, 4, 'Tess', 'tess@example.com', '0917', '', %L, 9000)$$,
  manila_today() + 2, :tripdocs1), 'not_found');
select t.expect_error(format($$select create_trip_booking('airport-to-hotel', 'Iloilo Airport', 'Hotel', %L, '09:00', 1, 4, 'Tess', 'tess@example.com', '0917', '', '{}', 2000)$$,
  manila_today() + 2), 'invalid_input');
insert into t.ids select 'tr1id', create_trip_booking('airport-to-hotel', 'Iloilo Airport', 'Days Hotel', manila_today() + 2, '09:00', 5, 4, 'Tess', 'Tess@example.com', '0917', 'Flight PR 2141', :tripdocs1::jsonb, 2000) -> 'booking' ->> 'id';
select t.expect_error(format($$select create_trip_booking('private-van-with-driver', 'Hotel', null, %L, '08:00', 31, 10, 'Tess', 'tess@example.com', '0917', '', %L, 201500)$$,
  manila_today() + 2, :tripdocs2), 'invalid_input');
insert into t.ids select 'tr2id', create_trip_booking('private-van-with-driver', 'Hotel', 'ignored', manila_today() + 2, '08:00', 2, 10, 'Tess', 'tess@example.com', '0917', '', :tripdocs2::jsonb, 13000) -> 'booking' ->> 'id';
reset role;
select t.ok((select trip_name || '|' || trip_kind || '|' || days || '|' || total || '|' || return_location || '|' || (vehicle_id is null) || '|' || (return_date is null) || '|' || passengers
  from bookings where id = (select v from t.ids where k='tr1id')::uuid) = 'Airport to Hotel (City Area)|transfers|1|2000|Days Hotel|true|true|4', 'a transfer is booked for one trip, with its drop-off place');
select t.ok((select days || '|' || total || '|' || return_location from bookings where id = (select v from t.ids where k='tr2id')::uuid) = '2|13000|Hotel', 'the van hire is by the day and ends where it started');
select t.ok((select array_agg(kind::text) from booking_documents where booking_id = (select v from t.ids where k='tr1id')::uuid) = '{validId}', 'a trip takes only the valid ID');
select t.ok(booking_details((select v from t.ids where k='tr1id')::uuid, true) -> 'trip' ->> 'slug' = 'airport-to-hotel'
  and jsonb_typeof(booking_details((select v from t.ids where k='tr1id')::uuid, true) -> 'vehicle') = 'null', 'trip booking details name the trip and no vehicle');
select t.expect_error(format($$update bookings set passengers = 9 where id = %L$$, (select v from t.ids where k='tr1id')), 'invalid_transition');
select t.expect_error($$insert into bookings (customer_id, pickup_location, return_location, pickup_date, pickup_time, days, daily_rate, vehicle_total, total)
  select id, 'A', 'A', current_date, '10:00', 1, 100, 100, 100 from customers limit 1$$, 'check constraint');
-- paid online, then staff verify the ID: confirmed
set role service_role;
select start_payment_session(gen_random_uuid(), (select v from t.ids where k='tr1id')::uuid, 'qrph', 'qrph', 2000, 'paymongo', 'cs_tr1', 'https://checkout.paymongo.com/cs_tr1', now() + interval '1 hour');
select t.ok(complete_payment_session('cs_tr1', 'pay_tr1') -> 'booking' ->> 'status' = 'pending', 'a paid trip waits for the ID check');
select start_payment_session(gen_random_uuid(), (select v from t.ids where k='tr2id')::uuid, 'card', 'card', 13000, 'paymongo', 'cs_tr2', 'https://checkout.paymongo.com/cs_tr2', now() + interval '1 hour');
select complete_payment_session('cs_tr2', 'pay_tr2');
reset role;
select t.ok(t.events((select reference from bookings where id = (select v from t.ids where k='tr1id')::uuid)) = 'request_received,staff_new_request', 'paying for a trip sends the request emails');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
update bookings set documents_status = 'verified' where id = (select v from t.ids where k='tr1id')::uuid;
select t.ok((select status::text from bookings where id = (select v from t.ids where k='tr1id')::uuid) = 'confirmed', 'verifying the ID of a paid trip confirms it');
-- staff decline the other trip with their own reason: refunded and cancelled
select t.ok(booking_refund_quote((select v from t.ids where k='tr2id')::uuid) ->> 'amount' = '13000', 'a paid trip can be refunded');
select t.ok(refund_booking((select v from t.ids where k='tr2id')::uuid, 'No van free that day', 'ref_tr2') -> 'booking' ->> 'status' = 'cancelled', 'declining a trip refunds and cancels it');
reset role;
select set_config('request.jwt.claim.sub', '', false);
select t.ok((select cancellation_reason from bookings where id = (select v from t.ids where k='tr2id')::uuid) = 'No van free that day', 'the reason staff typed is kept');
-- deleting a trip keeps its bookings (with the trip's name)
delete from trips where slug = 'private-van-with-driver';
select t.ok((select trip_id is null and trip_name = 'Private van with driver' from bookings where id = (select v from t.ids where k='tr2id')::uuid), 'a deleted trip''s bookings keep its name');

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

\echo ALL TESTS PASSED
