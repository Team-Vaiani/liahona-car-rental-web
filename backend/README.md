# Backend (Supabase)

This folder is the Supabase project for the car rental site. It holds everything that lives in the
database: tables, row-level security policies, database functions, seed data and edge functions.
It does not depend on anything in `frontend/`.

```
backend/
├── supabase/
│   ├── config.toml     # Supabase settings (used by the CLI and the local stack)
│   ├── migrations/     # SQL migrations, applied in filename order
│   ├── templates/      # Auth emails: the 6-digit login code and the staff invitation
│   ├── seed.sql        # Demo data for the LOCAL database only (generated, see below)
│   └── functions/      # Edge functions — none yet (the payment webhook is a website route)
└── tests/              # Runs the migrations on plain Postgres and checks the business rules
```

## The database

The website (`frontend/src/api`) reads and writes these tables and calls these functions.

| Migration | What it does |
| --- | --- |
| `…_initial_schema.sql` | Enums and tables: `settings`, `vehicles`, `staff`, `profiles`, `customers`, `leads`, `contact_details`, `activities`, `tasks`, `bookings`, `booking_documents`, `payments`, `reviews` |
| `…_business_rules.sql` | Rules the database enforces whoever writes: booking status flow, locked booking price, booking references, at least one active staff account, no deleting customers with bookings (delete the bookings first), lower-case emails, a profile for every new user, and a job (pg_cron, every 15 min) that cancels approved bookings not paid within the deadline |
| `…_row_level_security.sql` | Who sees what: visitors read the catalog and settings only; signed-in customers read their own profile, bookings and payments; active staff read and change everything |
| `…_public_functions.sql` | Functions the website calls with `supabase.rpc(...)` (below) |
| `…_storage.sql` | The private `booking-documents` bucket for ID photos: visitors can only upload, staff can read |
| `…_catalog_data.sql` | The 8 vehicle types and the rates (driver ₱1,000/day, 10% down payment, raised to 20% later; 24 hours to pay) |
| `…_account_access.sql` | A deactivated staff member can read their own row (so the login can say so), and a customer can read their own customer record (for My bookings) |
| `…_table_privileges.sql` | Gives `anon`, `authenticated` and `service_role` access to the tables and functions explicitly (newer Supabase projects no longer do this automatically; without it every request fails with "permission denied for table …") |
| `…_qr_payment_sessions.sql` | QR payments (GCash): the `payment_sessions` table (a QR code waiting to be paid: amount, expiry, gateway reference) and its server-only functions. `record_booking_payment` gets a `paid_at` argument, so a QR code paid just before the deadline still counts when the webhook arrives after it. The overdue job waits 30 minutes after a booking's last QR code expires |
| `…_staff_roles.sql` | Roles and permissions for the staff panel (below): the `staff_roles` table, `staff.role_id`, and row-level security that follows each role's pages instead of "every staff member may do everything" |
| `…_payment_options_permission.sql` | Adds the `payment_options` permission (on its own, because a new enum value can only be used after it is committed) |
| `…_email_outbox.sql` | Emails: the `email_outbox` table, the triggers that queue an email at each step of a booking, a payment or the contact form, the payment reminders, `claim_pending_emails` (the website's send run), and pg_net + pg_cron calling the website to send (address and secret in Vault). See [`../EMAILS.md`](../EMAILS.md) |
| `…_delivery_zones.sql` | Delivery and collection fees by area, with **PostGIS** (installed in the `extensions` schema): the `delivery_zones` table (the city ₱300 each way, the airport ₱600, with their outlines from OpenStreetMap), `delivery_quote(lat, lng)`, and `create_booking_request` taking the places' pins and adding the fees to the locked price (the booking keeps `pickup_area`, `return_area`, `delivery_fee` and `collection_fee`) |
| `…_booking_pins.sql` | The bookings keep the exact pins of the pick-up and return places (`pickup_lat`/`pickup_lng`, `return_lat`/`return_lng`), locked with the fees |
| `…_paymongo_checkout_enums.sql` | The `qrph` payment method and the `refunded` payment status (on their own, like the permission above) |
| `…_pay_before_review.sql` | **Pay first, then the document check**: a pending request can be paid (it stays pending), verifying the documents of a paid booking confirms it, unpaid requests are cancelled at the deadline (24 hours after they were sent), payment sessions become PayMongo checkout sessions (`checkout_url`, `payment_ref`), payments keep their `gateway` and refund, `booking_refund_quote` / `refund_booking` (below), and the "request received" emails go out once a request is paid |
| `…_payment_options.sql` | Payment options: the `payment_options` table (each method switched on or off, and the company's own QR code and instructions), the public `payment-qr-codes` bucket, and paying by hand: `report_manual_payment` and `mark_booking_paid` (below). Owner and Co-Owner get the new permission |
| `…_review_photos.sql` | Reviews staff add on the Reviews page: `reviews.photo_path` (a photo in the public `review-photos` bucket, which only roles with `reviews` add to or delete from), a review without a `booking_reference` (one staff wrote), and `list_published_reviews()` returning the photo |
| `…_website_permission.sql` | Adds the `website` permission (on its own, like the other permissions) |
| `…_site_content.sql` | The Website editor: the `site_content` table (one row per part of the website, `general`, `about`, `contact`, `privacy`, `terms`, holding its fields as JSON; everyone reads it, roles with `website` change it, and who saved last is kept), and the public `site-images` bucket for the team and office photos. Owner and Co-Owner get the permission |
| `…_optional_license_number.sql` | The booking form no longer asks for the driver's license number (the license photo shows it): `create_booking_request` takes `license_number` as optional, and a number already on the customer or the account is kept |
| `…_rental_photos.sql` | Renter photos for the home page carousel (Website editor → Renter photos): the `rental_photos` table (a photo in the `site-images` bucket under `rentals/`, an optional description and a show/hide switch; visitors read only the ones switched on, roles with `website` add, switch and delete them) |
| `…_trips.sql` | Tours & Transfers trips (Website editor → Tours & transfers): the `trips` table, one row per transfer, tour package or the van with driver with everything its page shows (name, price, the price card's rows, the write-ups, reasons to book, itinerary, inclusions, closing banner, photos in order with the card photo first, and the route map; the lists are JSON in the shapes of `frontend/src/lib/trips.ts`). It starts with the trips the website had built in. Visitors read only the ones switched on, roles with `website` add, change, reorder, switch and delete them; uploaded photos go in the `site-images` bucket under `trips/` |
| `…_down_payment_twenty_percent.sql` | "Pay at pick-up" takes a 20% down payment instead of 10% (`settings.down_payment_rate`; the website's copy is `DOWN_PAYMENT_RATE` in `frontend/src/lib/pricing.ts`) |
| `…_delete_bookings.sql` | Staff delete a booking (Admin → Bookings → a booking → Delete booking), for test, spam or fraudulent bookings: `delete_booking(booking_id)` checks the Bookings permission, deletes the payment record and the booking (its documents, checkout sessions and queued emails go with it), logs it on the customer and returns the document photos' paths for the website to remove from Storage. No money is refunded. A customer whose bookings are all deleted can then be deleted |
| `…_guest_review_photos.sql` | Customers add an optional photo on the public review form: visitors may add (never read back, overwrite or delete) files under `website/` in the `review-photos` bucket, and `submit_review` takes a `photo_path`, checks the file was uploaded and is no other review's, and keeps it on the review. Needs `…_optional_review_reference.sql` first |
| `…_vehicles_in_website_editor.sql` | Vehicle types in the Website editor (Website editor → Vehicles): `vehicles.description` and `vehicles.details`, `trips.description`, and roles with `website` add, change and delete vehicle types (daily rates included) |
| `…_delivery_fees_in_website_editor.sql` | The admin's Pricing page is gone: roles with `website` change the delivery and collection fees (Website editor → Delivery fees). The old `pricing` permission stays in the enum, but the website no longer offers or uses it |
| `…_trip_bookings.sql` | **Tours & Transfers bookings**: a customer books and pays for a trip on its page, the same way as a car. A trip booking is a `bookings` row with no `vehicle_id`: `trip_id` (set to null if the trip is deleted), a copy of the trip's `trip_name` and `trip_kind`, and `passengers`. It has a date and pick-up time but no return (`return_date`/`return_time` null); a transfer's drop-off place is `return_location`. The price is the trip's price (times the days for the van hire). It needs only the valid ID photo (`attach_booking_documents`), and pays, is checked, confirmed, declined and refunded like a car. `booking_details` returns `vehicle: null` and `trip: {id, slug}` for it. New: `create_trip_booking(...)` |
| `…_granular_permissions.sql` | **Discord-style permissions** (see Roles below): `staff_roles.permissions` becomes a list of action permissions (old page permissions are converted, `pricing` is dropped), roles get a rank (`position`), new `staff_has`, `my_staff_permissions`, `outranks_role`, `my_role_position`, `reorder_staff_roles`, `can_manage_staff_member`, the `staff_rank_guard` trigger, and every staff policy rewritten per permission. `delete_booking` now needs `delete_bookings` |
| `…_rental_photo_sections.sql` | Renter photos in two home page sections: `rental_photos.section` (`tours` = "Group Tours & Guests", `renters` = "Car Renters with Actual Units"; the photos already added start under `renters`). Staff pick or change it in Website editor → Renter photos |
| `…_vehicles_per_car.sql` | **One row per car**: each `vehicles` row is now one car (Toyota Vios, Toyota Fortuner…) with its own card and page, copying its type's rate, seats and write-ups. The old type rows (`sedan`, `suv`…) are set to `inactive`, which hides them; they stay because old bookings point at them. The motorcycles (`125cc`, `150cc`) stay as they are |
| `…_featured_vehicles.sql` | Featured cars on the home page (Website editor → Featured vehicles): `vehicles.featured_position` (1 = the large card, 0 = not featured), `set_featured_vehicles(ids)` and the `manage_featured_vehicles` permission |
| `…_documents_self_drive_only.sql` | Only a self-drive booking ("Vehicle only") sends the valid ID, proof of billing and driver's license; a booking with a driver (and a trip) takes no photos, and staff approve it without a document check. `booking_needs_documents(booking)` |
| `…_down_payment_or_full.sql` | **Down payment or full**: customers only choose a 20% down payment (saved as `pay_at_pickup`) or the full total, and pick card, GCash or Maya on PayMongo's page. `complete_payment_session` takes a third argument, `paid_with`, and records the payment with it (the full payment's method, or the down payment's `down_payment_method`). Paying by the company's QR code and staff marking bookings paid are unchanged |
| `…_vehicle_tags.sql` | **Vehicle tags** (Website editor → Vehicles → Tags): the `vehicle_tags` table (`label`, an optional `symbol` or emoji shown in front, a `color` name from a fixed set whose shades live in the website's design tokens, and `sort_order`, the order every car shows them in) and `vehicles.tag_ids`, the tags each car has. Deleting a tag takes it off every car. Visitors read every tag; `manage_vehicles` changes them. Starts with Automatic, Manual, Gasoline, Diesel, Hybrid and Electric when there are no tags yet |
| `…_liahona_palawan.sql` | **Liahona, Palawan**: the delivery areas become Puerto Princesa City (8 km around the centre) and Puerto Princesa International Airport (the grounds plus 1.5 km); the built-in trips and the "Manage tours and transfers" permission go (Liahona takes tour requests through the contact form); the reference business's vehicle photos are cleared. |
| `…_liahona_vehicle_photos.sql` | **Liahona vehicle photos**: each car gets its white-background model shot back, now with the Liahona logo on the number plate; the motorcycles get their studio cutouts. Cars that already have staff uploads are left alone. |
| `…_liahona_transparent_vehicle_photos.sql` | **Transparent vehicle photos**: the cars' model shots are now transparent cutouts, so the `original` flag (a photo with its own white background) is dropped from them and they sit on the vehicle stage like the motorcycles. Staff uploads are left alone. |
| `…_liahona_tours.sql` | **Liahona's tours** (Website editor → Tours): the four tours on the Tours page, as `trips` rows (`tagline`, `photos` = the card photo, `itinerary` = the places to visit with their photos, `price` 0 = "Contact Us for Rates"). The `manage_trips` permission ("Manage tours") is back, given to every role that edits the website's pages. Guests ask through the contact form, so `create_trip_booking` can no longer be called from the website |
| `…_form_safeguards.sql` | **Safeguards for the public forms**: hourly limits per visitor on bookings, messages, reviews and photo uploads (`limit_requests`, `request_log`); photos go in a folder given out by `start_upload()`; bookings keep the name and phone they were sent with (`contact_name`, `contact_phone`) and an existing customer's record only changes for the signed-in owner of its email; the same request sent twice in 10 minutes is one booking; checks on pick-up time, rental length and phone. **Deploy the website before applying it.** |
| `…_follow_rental_terms.sql` | **The Rental Terms** (`frontend/src/content/legal.ts`), section numbers in brackets: why a booking is cancelled (`bookings.cancellation_kind`) decides what goes back. The customer cancels: 20% of the total is kept (4.2, `settings.cancellation_fee_rate`), never less than the down payment (4.1). No-show or balance unpaid: nothing goes back (4.3, 3.1 B d), with an exception staff can record (4.3 d). The company cancels: everything goes back. A rental starts only once its balance is paid (3.1 B c, error `balance_due`). Rentals of one month or longer are not booked online (3.2, error `long_term`). Approved changes and extensions go through `change_booking` and are logged in `booking_changes`; the price follows the vehicle and the number of days, and other charges are in `bookings.extra_charges` (4.4, 7.2). `bookings.terms_accepted_at` keeps when the customer agreed (22). **Apply it before the website version that uses it goes live** |
| `…_balance_safeguards.sql` | **Balances of "Pay at pick-up" bookings**: staff record one with `receive_balance`, only for the amount they saw and only while it is due (error `not_payable`). `change_booking` brings the balance back when a booking gets longer again after its down payment covered a shorter one, and refuses dates too far ahead. Customers can read the vehicles they booked, also ones no longer listed. **Apply it before the website version that uses it goes live** |
| `…_confirm_qr_payments.sql` | **Checking payments by QR code**: the customer's screenshot of the payment (`payments.proof_path`, private like the documents). `mark_booking_paid` records a down payment also when the customer did not report one, and `payment_not_received` puts a booking back to waiting for payment when the reported money did not arrive |
| `…_record_payment_once.sql` | **A payment is recorded once**: `mark_booking_paid` refuses a payment staff have already recorded, so an old page cannot turn a down payment into a full payment |
| `…_own_qr_codes_enum.sql` | The payment method `other`: paid by a QR code the company added itself |
| `…_own_qr_codes.sql` | **The company's own QR codes** (`own_qr_codes`): added, renamed and deleted on the Payment Options page, besides the built-in GCash, Maya, PayPal and Wise. A payment keeps the name of the code it was paid with (`payments.method_name`) |
| `…_confirm_only_paid.sql` | The database refuses to confirm an approved booking before its payment is recorded, or to remove the check of a booking |

**New tables and functions need grants.** Add `grant …` statements for them in the same migration, as
in `…_table_privileges.sql`; row-level security then decides which rows each role sees.

**Conventions.** Columns are `snake_case` (the front end's `src/api` maps them to its camelCase types).
Enum values match `frontend/src/lib/constants.ts` exactly. Money is whole pesos. When a rule is broken,
the error *message* is one of the front end's `ApiErrorCode` values (`price_changed`, `not_found`,
`invalid_transition`, …) and the *detail* explains it; `invalid_input` is new and covers missing or bad form
values.

**Functions for the website** (callable with the public anon key):

| Function | Replaces (frontend/src/api) |
| --- | --- |
| `create_trip_booking(trip_slug, pickup_location, dropoff_location, pickup_date, pickup_time, days, passengers, ...)` | `createTripBooking`: **not used by Liahona, nobody may call it** (`…_liahona_tours.sql`). books a published trip with a price (the van hire for 1 to 30 days, a transfer with a drop-off place), checks `expected_total`, reuses the customer by email, attaches the valid ID photo |
| `create_booking_request(...)` | `createBooking`: prices the booking from the current rates (plus the delivery and collection fees of the places' pins, `pickup_lat`/`pickup_lng`/`return_lat`/`return_lng`), checks `expected_total`, reuses the customer by email, attaches the uploaded photos |
| `start_upload()` | A new folder id for the document or review photos a visitor is about to upload |
| `delivery_quote(lat, lng)` | `getDeliveryQuote`: the delivery area of a pin and its fees, for the booking form |
| `get_booking_by_reference(reference)` | `getBookingByReference` (shows only the customer's name) |
| `get_own_booking(reference, email)` | `getOwnBooking` |
| `cancel_own_booking(reference, email, reason)` | `cancelOwnBooking` |
| `resubmit_documents(reference, email, documents)` | `resubmitDocuments` |
| `submit_inquiry(...)` | `submitInquiry` (contact form → new lead) |
| `submit_review(...)`, `list_published_reviews()` | `submitReview`, `listPublishedReviews` |

`record_booking_payment(...)` replaces the saving part of `payForBooking`. Only the service-role key may call
it: the payment server calls it after the gateway confirms the charge.

Online payments (PayMongo's checkout page) go through **payment sessions**, also service-role only:

| Function | Called when |
| --- | --- |
| `start_payment_session(session_id, booking_id, ...)` | The website created a checkout session at PayMongo. Checks the booking can be paid (pending or approved, unpaid, before the deadline) and the amount is right (total, or the down payment for "Pay at pick-up"), and retires the booking's earlier session |
| `complete_payment_session(provider_ref, payment_ref)` | PayMongo says it was paid: records the payment (with PayMongo's payment id, for refunds). An approved booking is confirmed; a pending one waits for the document check. Safe to repeat. If the booking was cancelled or already paid meanwhile, the session is marked paid and a note tells staff to refund it |
| `close_payment_session(provider_ref, status)` | The gateway says the payment failed or expired |

Declining a paid booking (signed-in staff whose role has `bookings`; the website refunds at PayMongo in between):

| Function | What it does |
| --- | --- |
| `booking_refund_quote(booking_id, kind)` | What a refund would send back, by why it is cancelled (`customer`, `company`, `no_show`, `balance_unpaid`, `exception` after a no-show, or `difference` after a change made it cheaper), the amount paid (the down payment for "Pay at pick-up"), the method, the gateway and its payment id |
| `refund_booking(booking_id, reason, refund_ref, kind)` | Cancels the booking with the reason and `kind`, marks the payment `refunded` when something goes back (`refund_ref` null = refunded by hand), and emails the customer |
| `refund_no_show(booking_id, amount, reason, refund_ref)` | Records a refund after a no-show, at the company's discretion |
| `change_booking(booking_id, vehicle_id, pickup_date, pickup_time, return_date, return_time, charge, note, keep_rate)` | An approved change or extension. The price follows the number of days at the booked rates, up or down, plus any agreed `charge`; another vehicle comes at its own rate, unless `keep_rate`. A balance still due follows it; a booking already paid keeps what was paid, and the difference is received or refunded |
| `receive_extra_payment(booking_id, amount)` | Staff received what a change left to pay on a booking already paid in full |
| `refund_difference(booking_id, amount, refund_ref)` | Records that what was paid above the new, lower price went back to the customer. The booking goes on |

Paying by the company's own QR code (a method with a picture in `payment_options`):

| Function | Who calls it | What it does |
| --- | --- | --- |
| `report_manual_payment(booking_id, method, down_payment_method, provider_ref, proof_path)` | The payment server (service-role key), after checking reference + email | The customer says they paid. Checks the method is switched on and has a QR code, and saves a payment with status `processing`. The booking keeps its status; the overdue job leaves it alone |
| `mark_booking_paid(booking_id, method, down_payment_only)` | Signed-in staff whose role has `bookings` | Staff saw the money arrive. Marks the payment paid in full (or, with `down_payment_only`, the down payment received, whatever the customer chose; the balance is due at pick-up); an approved booking is confirmed, a pending one once its documents are verified. Works without a reported payment too (`method` is then required), and after the deadline, as long as the booking is still waiting for payment |
| `payment_not_received(booking_id)` | Signed-in staff with `manage_bookings` | The money the customer reported did not arrive. Removes the `processing` payment (its details stay in the log) and returns the screenshot's path, so the website removes the file: the booking waits for payment again, until its payment deadline |

Staff screens read and write the tables directly; the rules above apply to them too. Approving documents
is `update bookings set documents_status = 'verified'` (the booking becomes `confirmed` by itself if it is paid, else `approved`);
rejecting them needs a `rejection_reason`.

### Delivery areas (PostGIS)

`delivery_zones` holds one row per area: its fees (`delivery_fee` for bringing the car to a pick-up place
there, `collection_fee` for fetching it from a return place there), a `priority` (lower wins where areas
overlap) and its outline (`area`, a MultiPolygon in WGS 84). The outlines are from OpenStreetMap
(© OpenStreetMap contributors, ODbL 1.0): the reference city's boundary, simplified to about 20 m (replaced by Puerto Princesa's areas in `…_liahona_palawan.sql`), and the
airport's grounds plus 1 km. To add an area or change an outline, insert or update a row in the SQL editor,
e.g. from a GeoJSON polygon drawn on [geojson.io](https://geojson.io):

```sql
insert into public.delivery_zones (id, name, delivery_fee, collection_fee, priority, area)
values ('oton', 'Oton', 400, 400, 3,
  extensions.st_multi(extensions.st_setsrid(extensions.st_geomfromgeojson('{"type":"Polygon","coordinates":[...]}'), 4326)));
```

The website names the areas from `name`, and in the saved booking's summary from `content.delivery.areas`
in `frontend/src/content/index.ts` (add the new id there too).

## Accounts

Everyone signs in with Supabase Auth. A **staff member** is an auth user with an active row in `staff`;
anyone else is a website customer with a row in `profiles`.

### Roles

Each staff member has one **role** (`staff.role_id` → `staff_roles`). Since `…_granular_permissions.sql`
a role holds Discord-style **permissions** (`permissions text[]`, ids from `staff_permission_nodes()`, the
same list as `STAFF_PERMISSIONS` in `frontend/src/lib/constants.ts`): one per action, such as
`view_customers`, `add_customers`, `delete_customers`, `view_bookings`, `review_bookings`,
`manage_bookings`, `delete_bookings`, one per Website editor tab, and the Users page's `manage_permissions`,
`manage_users`, `add_users` and `remove_users`. `administrator` gives every permission. Everyone may open
the Dashboard, and someone without a role sees only that. Row-level security checks the same permissions
with `staff_has('{…}')`: e.g. only `review_bookings` reads booking documents and only `manage_bookings`
changes bookings, and a page that shows another page's records (a customer's bookings, the names on a
task) may read them but not change them.

Roles are **ranked** (`staff_roles.position`: 0 = the Owner, then 1 = highest). From the website, people
only add, change, reorder (`reorder_staff_roles`) and delete roles ranked below their own, only give or
take away permissions they have themselves (`staff_roles_guard`), and only add, change, deactivate or give
roles to people ranked below them (`staff_rank_guard`). `outranks_role(role_id)` and
`can_manage_staff_member(staff_id)` answer the same questions for the website.

- **Owner** (`is_owner`): every permission, always ranked first. It is given and taken away **in Supabase
  only** (the SQL editor or the service-role key); the database refuses to give it, take it away, change
  it or deactivate an Owner from the website.
- **Co-Owner**: built in, ranked just below the Owner, with every permission except `administrator` and
  the Users ones. Staff who existed before roles were added became Co-Owners, so nobody lost access.

To make someone the Owner (or to give any role) in the SQL editor:

```sql
update public.staff set role_id = (select id from public.staff_roles where is_owner)
where email = 'you@example.com';
```

**First admin.** The sign-in account comes first: a `staff` row only adds the staff details to an
existing account (its `id` is the account's id).

1. In the dashboard, open **Authentication → Users → Add user → Create new user**, enter the email and a
   password, and tick **Auto Confirm User**.
2. Then run in the SQL editor, with the same email:

   ```sql
   insert into public.staff (id, name, email, role_id)
   select id, 'Your Name', email, (select id from public.staff_roles where is_owner)
   from auth.users where email = 'you@example.com';
   ```

   It should say one row was inserted. "No rows returned" means no account has that email yet (step 1).
3. Sign in at `/admin/login`.

This makes you the Owner. After that, the Owner adds colleagues on the website's Users screen and
gives each one a role: it emails them an invitation, and the link lets them choose a password at
`/admin/set-password`.

A customer sees their bookings once their email is **confirmed**: keep "Confirm email" switched on under
Authentication → Providers → Email on the hosted project.

### Settings for a hosted project

The local stack takes these from `config.toml`; on a hosted project set them in the dashboard:

1. **Authentication → URL Configuration**: Site URL = the website's address. Redirect URLs: add
   `https://<your site>/auth/callback**` (and `http://localhost:3000/**` for development).
2. **Authentication → Email Templates**:
   - *Magic Link*: the website asks for a **6-digit code**, so the email must show it. Use the text of
     `supabase/templates/magic-link.html` (it contains `{{ .Token }}`).
   - *Invite user*: use `supabase/templates/invite.html`, whose link goes through the website's
     `/auth/callback` so the new staff member is signed in and can choose their password.
3. **Authentication → Providers**: turn on Google and/or Apple if you want those buttons to work (each
   needs that provider's own client id and secret). Leave Email on with "Confirm email" on.
4. Supabase's built-in email sender is only for testing (a few emails per hour). Before going live, turn
   on the **Send Email Hook** so the website sends the account emails through Resend with its own
   templates, and store the email send address and secret in **Vault**: see [`../EMAILS.md`](../EMAILS.md)
   (steps 3 and 4). The Email Templates above are then no longer used.

## Working on it

You need the [Supabase CLI](https://supabase.com/docs/guides/cli). Run every command from this
`backend/` folder. `npx supabase` works without installing it.

| Command | What it does |
| --- | --- |
| `npx supabase migration new <name>` | Create a new, empty migration file in `supabase/migrations/` |
| `npx supabase start` | Run a local Supabase stack (needs Docker) |
| `npx supabase db reset` | Rebuild the local database from the migrations and `seed.sql` (the demo data) |
| `npx supabase status -o env` | Show the local stack's URL and keys (for `frontend/.env.local`) |
| `npx supabase link --project-ref <ref>` | Connect this folder to your hosted Supabase project |
| `npx supabase db push` | Apply new migrations to the linked hosted project |

## Testing the migrations

`tests/run.sh` applies every migration to a throwaway database on any Postgres 15+ server with PostGIS
installed (e.g. `apt install postgresql-16-postgis-3`; small stand-ins replace Supabase's `auth` and `storage` schemas) and checks the business rules: pricing, the
status flow, row-level security per role, document uploads, payments and the overdue job.

```bash
PGHOST=127.0.0.1 PGPORT=5432 PGUSER=postgres ./tests/run.sh
```

It should end with `ALL TESTS PASSED`. Add a check to `tests/business-rules.test.sql` with every new rule, and run
it before every pull request that touches `supabase/`. `npx supabase start` (or `db reset`) is the full check: it
applies the migrations and the demo data on the real Supabase images.

The website's browser tests (`frontend/e2e`) run against the local stack too, with the demo data.

## Demo data

`supabase/seed.sql` fills the **local** database with demo data: 15 bookings,
20 customers, 15 leads, tasks, reviews, 6 staff accounts (one deactivated) with demo roles, and one website
customer, all signing in with the password `demo1234` (`admin@carrental.example` is the Owner). It is generated from the
website's test fixtures, so edit those and regenerate it:

```bash
cd ../frontend && node scripts/generate-seed.mjs
```

The seed is never applied to a hosted project (`supabase db push` only applies migrations).

## Not done yet

- Testing PayMongo with a real account (see `frontend/README.md`, section 6). Until `PAYMENT_GATEWAY=paymongo`
  is set, the website's demo payment page records payments without taking money.
- Cleaning up uploaded photos that never got attached to a booking.

## Connecting to Supabase from GitHub

In the Supabase dashboard, open **Project Settings → Integrations → GitHub**, connect this repository,
and set **Supabase directory** (working directory) to `backend`. Supabase then applies the migrations
in `backend/supabase/migrations/` when they are merged into the production branch.

## Secrets

Never commit keys. The frontend only ever gets the public URL and the anon (publishable) key. The
service-role key and the database password stay in Supabase, Vercel or a local `.env` file.
