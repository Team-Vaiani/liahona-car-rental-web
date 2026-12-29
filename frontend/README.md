# Liahona Tours & Car Rental — website (frontend) 

A car rental website for **Liahona Tours & Car Rental**, with a booking flow for visitors and a built-in admin area
(a small CRM) for staff.

- **Data lives in Supabase** (the database, sign-in and photo storage), set up in [`../backend`](../backend).
  The screens reach it only through `src/api` (see [section 5](#5-how-the-data-flows)).
- **Grayscale wireframe.** The look is a placeholder until the designer's design arrives. The look and
  the function are kept separate, so the design can be applied without breaking anything. See
  [`docs/DESIGN-HANDOFF.md`](docs/DESIGN-HANDOFF.md).

Built with Next.js (App Router), TypeScript, Tailwind CSS, Radix UI, React Hook Form and Zod, and
TanStack Query. Currency is Philippine pesos (PHP) and times are Manila time.

---

## 1. Run it

You need [Node.js](https://nodejs.org) 20 or newer, and a Supabase database with the migrations from
[`../backend`](../backend) applied: your hosted staging project, or a local one (`npx supabase start` in
`backend/`, which needs Docker and loads the demo data). Run every command below from this `frontend/` folder.

```bash
cd frontend
npm install
cp .env.example .env.local   # then fill in the Supabase settings (section 8)
npm run dev
```

Open <http://localhost:3000>.

> **Windows PowerShell says "running scripts is disabled"?** Use `npm.cmd` instead of `npm`
> (for example `npm.cmd run dev`), or run the commands in Command Prompt.

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the site while you work (port 3000). Changes show up as you save. |
| `npm run build` then `npm start` | Build and run the fast production version |
| `npm run verify` | The full check: types, lint, design-token check, then build. **Run before every commit.** |
| `npm run typecheck` | Type errors only |
| `npm run lint` | Code style problems only |
| `npm run check:tokens` | Fails if a color or size is typed outside the design tokens |
| `npm run test:e2e` | Automated browser tests (see [`e2e/README.md`](e2e/README.md)) |

### Things to look at

| Address | What you will find |
| --- | --- |
| `/` | Public home page |
| `/vehicles` | Catalog with filters |
| `/book/dates` | The six-step booking flow |
| `/contact` | Contact form (each message becomes a lead in the admin) |
| `/review` | Leave a review (private; staff choose which ones show on the home page) |
| `/privacy`, `/terms` | Placeholder Privacy Policy and Rental Terms (linked from the footer, the payment step and the forms). **Replace them before going live.** |
| `/login`, `/signup` | Customer accounts. A signed-in customer is asked whether to fill in their saved details when booking |
| `/admin` | Admin area (sign in first) |
| `/styleguide` | Every reusable component in one page (for developers) |

### Signing in to the admin

A staff member is a Supabase sign-in account with an active row in the `staff` table. Each one has a
**role**, and the role's **permissions** decide what they can see and do, Discord-style: one permission per
action, grouped by page (for example *See customers*, *Add and edit customers*, *Delete customers*; *See the
bookings list*, *Review bookings*, *Manage bookings*, *Delete bookings*; one per Website Editor tab). The full
list is `STAFF_PERMISSIONS` in `src/lib/constants.ts`. Everyone can open the Dashboard.
Sales (`/admin/bookings`) lists car bookings; a booking's own page needs *Review bookings*. Tours are not booked
online: each tour on the Tours page (`/tours`) opens the contact form with that tour filled in, so tour requests arrive
as leads. Staff edit the tours in Website editor → Tours (*Manage tours*).

- Every staff member can change their own password under **Change password** in the sidebar
  (`/admin/account`), with a 6-digit code emailed to them, and has **Forgot your password?** on the login page.
- Roles are **ranked** (Users → Roles, ↑ and ↓). People only change roles and people ranked below their own
  role, and only give or take away permissions they have themselves. The **Owner** role is always ranked
  first, can do everything, and is only given in Supabase (see [`../backend/README.md`](../backend/README.md)).
- **Administrator** gives every permission, including the Users page (still only below its own rank).
- The Users page has its own permissions: *Manage permissions* (roles), *Manage users* (details and role),
  *Add users* (they get an invitation email and choose their password at `/admin/set-password`; **Resend
  invitation** sends a new link) and *Remove users* (deactivate and reactivate).
- **Co-Owner** comes built in, ranked just below the Owner, with everything except Administrator and Users.
- Someone with no role sees only the Dashboard.

The sidebar, the pages and their buttons follow `src/lib/permissions.ts`; the database applies the same
permissions and ranks to the data (`…_granular_permissions.sql`), so a role cannot read or change records
it is not allowed to through the API either.

With the **local** database, the demo data includes staff accounts and a customer (`maria.santos@example.com`),
all with the password **`demo1234`**: `admin@carrental.example` is the Owner, `enzo.carreon@carrental.example`
a Co-Owner, and `liza.manalo@…` (Sales), `accounting@…` and `operations@…` show smaller roles.

The payment "demo controls" only show while `NEXT_PUBLIC_SHOW_MOCK_CONTROLS` is `true`, and never on Vercel.

---

## 2. What is in it

**Public site:** home page with quick search, vehicle catalog and detail pages, a Tours page (at /tours: the tours with their places and photos, each with a button that starts a request for it on the contact form),
about page, contact form, and a six-step booking flow (dates and place, vehicle, driver details, check,
payment, confirmation) with a **mock payment** that can succeed or be declined. The last step pays and
confirms the booking in one action. Booking is open — every vehicle can be booked for any dates.

**Admin area:** dashboard, customers, leads, a drag-and-drop pipeline, tasks, bookings, reports,
customer reviews (staff can also add their own, with a photo and stars), email previews, payment options, the
**Website editor** (below), and staff users with roles. The complete list of
pages and components is in [`docs/DESIGN-HANDOFF.md`](docs/DESIGN-HANDOFF.md).

**How it stays organized.** Three layers, and a file only belongs in one of them:

| Layer | Where | What it may contain |
| --- | --- | --- |
| **Logic** | `src/features/*/hooks`, `src/api`, `src/lib` | Data, forms, rules. **No styling at all.** |
| **UI kit** | `src/components/ui` | The only place where things get their look. Every value comes from `src/styles/tokens.css`. |
| **Pages** | `src/app`, `src/features/*/components` | Layout only: what goes where. |

Other folders worth knowing:

| Folder | Purpose |
| --- | --- |
| `src/content/index.ts` | **All wording.** Nothing else contains text that visitors read, except what staff change in the Website editor (whose built-in text also comes from here). |
| `src/assets/config.ts` | The logo and every image |
| `src/components/ui/loading-screen.tsx` | The placeholder loading screen, shown on every refresh of the public site (minimum time: `SPLASH_MIN_MS` in `src/lib/site.ts`). Put the company loading animation in its `LoadingAnimation` function (see `docs/DESIGN-HANDOFF.md`) |
| `src/api` | The only door to the data (Supabase). Every function is `async`. |
| `src/app/api` | What only the server may do: take and record payments (including the GCash QR code and its webhook), invite or edit staff accounts (Owner only), create customer accounts and send the password emails (`auth/signup`, `auth/password-reset`, `auth/password-code`), and send emails (`emails/send`, and Supabase's Send Email Hook at `auth/send-email`; see [`../EMAILS.md`](../EMAILS.md)) |
| `src/proxy.ts` | Guards `/admin`, except the login and forgot-password pages (Next.js 16 calls this file a "proxy"; older versions call it "middleware") |
| `src/lib/permissions.ts` | Which permissions open each admin page, plus the rank check (the sidebar, the page guard and the buttons use it) |
| `e2e` | The automated browser tests, and in `e2e/fixtures` the demo data they expect |
| `scripts/generate-seed.mjs` | Turns `e2e/fixtures` into the local demo database (`../backend/supabase/seed.sql`) |
| `docs` | The design handoff guide |

---

## 3. Changing the look (theme)

Open **`src/styles/tokens.css`**. Every color, font, size, corner radius, shadow and spacing value in the
whole site is defined there once, with a comment. Change a value and the whole site follows:

```css
--accent: #fd802b;   /* try a different orange and every call-to-action button changes */
```

Colors have two layers: plain semantic variables (`--bg-main`, `--card`, `--text-primary`, `--primary`,
`--accent` ...) written once per theme, and Tailwind names (`bg-background`, `text-foreground` ...) that
just point at them. Only the first layer ever holds a color.

**Light and dark mode are both live.** The light values are the base block at the top of the file; the
dark ones are in `[data-theme="dark"]` (only the values that change need to be listed). In dark mode
cards are light with dark text: card-like components carry `data-surface="card"`, which switches the light
values back on inside them. The comment at the top of `tokens.css` lists the measured contrast results and
which colors were added because the brand palette did not have them. A `ThemeToggle` button (top right of every page, public and admin) switches between them; the
choice is remembered per browser (`src/lib/theme.ts`), and a small inline script in
`src/app/layout.tsx` applies it before the page paints, so there is no flash of the wrong theme.

How things *look* (padding, borders, hover) is in `src/components/ui`. Pages never contain colors. The
command `npm run check:tokens` enforces this. For the full design-arrival process, use
[`docs/DESIGN-HANDOFF.md`](docs/DESIGN-HANDOFF.md).

**Wording** is in `src/content/index.ts`. **Logo and images** are in `src/assets/config.ts`: put the file
in `public/images/` and set its `src`.

---

## 4. Changing the demo data

The **local** database (`npx supabase start` in `backend/`) is filled with demo data: 8 vehicle types,
20 customers, 15 bookings, 15 leads and more, plus demo sign-in accounts. It comes from
`../backend/supabase/seed.sql`, which is generated from the test fixtures in `e2e/fixtures`:

1. Edit the files in `e2e/fixtures`.
2. Run `node scripts/generate-seed.mjs` (here, in `frontend/`).
3. Run `npx supabase db reset` in `backend/` to rebuild the local database with it.

Dates in the demo data are relative to the day it is loaded, so it always looks current. The demo data is
never loaded into a hosted project.

---

## 5. How the data flows

Screens never talk to the database directly. They call functions in `src/api` (for example
`listVehicles()`), which use Supabase (`src/api/supabase.ts`) and convert the rows into the types in
`src/types/index.ts` (`src/api/rows.ts`).

- **Who may do what is decided by the database**, not the screens: its row-level security lets visitors
  read the catalog only, signed-in customers see their own bookings, and active staff do everything. The
  business rules (prices, the booking status flow, the "last active account" protection) are enforced there
  too; see [`../backend/README.md`](../backend/README.md).
- **Visitors' actions** (booking requests, the contact form, reviews, paying, cancelling) call database
  functions that check everything themselves. The price is always worked out by the database from the
  current rates.
- **Booking photos** are uploaded from the browser to a private Storage bucket that only staff can read.
  Staff see them through links that expire after 10 minutes.
- **Payment QR codes** (the company's own, uploaded on Payment options) go to a public Storage bucket,
  since customers must see them; only roles with the Payment options page can add or remove them.
- **Two things run on the Next.js server** with the secret service-role key, in `src/app/api`: recording a
  payment (`payments`) and inviting or editing staff accounts (`staff`). Nothing else needs that key.
- **Errors**: a broken rule comes back as an `ApiError` whose `code` the screens understand (for example
  `price_changed`, `duplicate_email`, `last_admin`); the list is in `src/api/client.ts`.
- **Public pages** (home, catalog, vehicle pages) also load data on the server with the public key, and
  refresh in the browser. The home page and the vehicle pages are pre-built when the site is deployed, so
  the HTML search engines read shows the prices of that moment; visitors' browsers always load the
  current ones. **The build needs the Supabase settings**, because it reads the vehicles.

### The Website editor

**Admin → Website editor** (Owner, Co-Owner, or any role given the "Website editor" page) changes parts of the public
website without a developer, in five tabs, each saved on its own:

- **Whole website:** the phone number under "Call us" (footer, Contact page, emails, and the home page's search-engine
  details) and the footer's tagline.
- **About page:** the story's opening line and the text beside it, the team (names, roles, photos, where neighbours in the same photo share a card; add, remove,
  reorder) and "What we stand for".
- **Contact page:** its phone number (the one under "Call us", or its own), opening hours, address, and beside them an
  empty frame, a photo of the office, or a map with the office's pin (needs the Geoapify key, section 8;
  without it the page links to Google Maps).
- **Privacy Policy** and **Rental terms:** the whole text. Until saved, the pages keep the built-in placeholder and
  say so.
- **Renter photos:** the home page's renters and guests carousel; each photo is added, shown or hidden on its own.

How it works:

- The texts are kept in the `site_content` table, one row per tab (`…_site_content.sql`); a part with no row shows
  the built-in text from `src/content/index.ts` (`src/lib/site-content.ts`). Photos go to the public `site-images`
  bucket.
- Formatted texts (bold, italic, underline, strikethrough, lists, quotes, links, and headings on the legal pages) are
  edited with [Tiptap](https://tiptap.dev) (`src/features/website/components/rich-text-editor.tsx`) and saved as
  HTML. **The website cleans them again before showing them** (`src/lib/rich-text.ts`, sanitize-html): only that
  formatting and links to `https:`, `mailto:` and `tel:` get through, even if someone writes to the table directly.
- The public pages keep a copy of the content (`src/api/site-content-cache.ts`) and stay pre-built and fast. Saving
  refreshes them at once (`POST /api/site-content/revalidate`); otherwise they refresh within the hour. After
  changing `site_content` in the SQL editor, call that address with `Authorization: Bearer <EMAIL_SEND_SECRET>`, or
  wait up to an hour.

### Sign-in

Staff and website customers both sign in with **Supabase Auth**; the session is kept in cookies.

- `src/api/auth.ts`: staff login. Only an active row in `staff` lets someone into `/admin`; `src/proxy.ts`
  checks this before every admin page, and the database checks it again on every request.
- `src/api/account.ts`: customer sign-up, password login, a 6-digit email code, and Google / Apple.
- `src/app/auth/callback`: where Google, Apple and Supabase's emails send people back to.

One browser has one session: signing in as a customer on the public site signs a staff member out of the
admin area, and the other way round.

---

## 6. Payments (PayMongo)

The booking flow is **Browse → Book → Pay → staff check the documents → confirmed**:

1. Step 5 saves the booking request (status **Pending**) and opens the pay page,
   `/book/pay/<reference>`. Nothing is paid yet, and staff are not told about the request yet.
2. The customer chooses one of two options: **Pay 20% Down Payment Now** (the balance at pick-up) or
   **Pay in Full**. Nothing else is chosen on the website: they pay on **PayMongo's own checkout page**,
   picking card, GCash or Maya there, and are sent back to the pay page. If that does not work, they can
   pay by the company's own QR code instead (below).
3. The payment is recorded (the booking stays Pending), and the customer gets "Request received" with a
   receipt, and your team gets "Documents to check".
4. Staff check the documents on the booking page. **Approving them confirms the booking.** Rejecting them
   asks the customer for new photos, as before. If the booking cannot go ahead, **Decline and refund**
   sends the money back through PayMongo and cancels it.

A request not paid within 24 hours (`settings.payment_deadline_hours`) is cancelled automatically; the
customer is reminded 6 hours before. A booking staff approve before it is paid (or one made the old way)
can still be paid afterwards and is then confirmed straight away.

### How it works

All gateway code is in **`src/api/payments.ts`** (and the PayMongo calls in `src/api/paymongo.ts`). The
site never sees card numbers: cards are typed on PayMongo's page.

1. "Pay" calls `POST /api/payments` (`src/app/api/payments/route.ts`), which checks the booking is the
   customer's (reference + email), unpaid and not overdue, then creates a PayMongo **Checkout Session**
   for the exact amount (card, GCash and Maya offered on it), saves it as a **payment session** (database function
   `start_payment_session`) and sends the customer to PayMongo's page.
2. PayMongo sends the customer back to `/book/pay/<reference>?session=<id>` (or `&cancelled=1` if they
   gave up: nothing is charged and they can try again).
3. PayMongo calls `POST /api/payments/webhook` (event `checkout_session.payment.paid`). `verifyWebhook`
   checks the `Paymongo-Signature` header with `PAYMENT_WEBHOOK_SECRET`, and `complete_payment_session`
   records the payment, with PayMongo's payment id (needed for refunds) and how the customer paid
   (`paid_with`: card, GCash or Maya). Repeated webhooks change nothing.
4. Meanwhile the pay page asks `POST /api/payments/sessions/<id>` every few seconds, and that check also
   asks PayMongo directly, so a late or lost webhook (or a computer the webhook cannot reach) does not
   leave the customer waiting.

A payment that arrives for a booking that was cancelled meanwhile (or already paid) is not lost: it is
noted on the customer's activity log, for staff to refund from the PayMongo Dashboard.

**Refunds.** On a paid booking, staff with the Bookings page click **Decline and refund** (or **Cancel and
refund** once confirmed) and give a reason, which is emailed to the customer.
`POST /api/bookings/<id>/refund` refunds the full amount paid (only the down payment, if that is what was paid)
through PayMongo, then records it (`refund_booking`) and cancels the booking. Payments made by the
company's own QR code, or ones PayMongo refuses to refund (for example after its refund window: 30 days
for QR Ph, 60 for cards), are refunded by hand: tick "I will refund the customer myself" and the site only
records it.

### Setting up PayMongo

1. Create a PayMongo account and activate cards, GCash and Maya in the Dashboard. The checkout page
   offers those three (`CHECKOUT_METHODS` in `src/lib/constants.ts`).
2. In the PayMongo Dashboard, copy the secret key (Developers → API Keys) into `PAYMONGO_SECRET_KEY`. Use
   the `sk_test_…` key until you go live.
3. Under Developers → Webhooks, add the endpoint `https://<your site>/api/payments/webhook` with the event
   **`checkout_session.payment.paid`**. Copy the endpoint's secret key into `PAYMENT_WEBHOOK_SECRET`. Test
   and live mode each have their own keys and webhook.
4. Set `PAYMENT_GATEWAY=paymongo` and redeploy.

**Testing.** With the test key, PayMongo's checkout page lists test cards and lets e-wallet payments be
approved or failed, so no real money moves. A test event never confirms a booking when the site uses the
live key, and a live event never does with the test key.

**Going live.** Switch to the `sk_live_…` key and the live webhook's secret, and redeploy.

**Without PayMongo, the live site takes no online payments.** The pay page then offers the company's QR codes
(Payment options), or, when none is uploaded, asks the customer to call, text or email. Staff mark the booking paid.

**Mock (`PAYMENT_GATEWAY=mock` with `NEXT_PUBLIC_SHOW_MOCK_CONTROLS=true`).** For development only: it never runs on
Vercel, live or preview (`next.config.ts`). No PayMongo account needed: "Pay" opens the site's own
**demo payment page** (`/book/pay/<reference>/mock-checkout`), whose Pay button records the payment the
way PayMongo's webhook would. It only exists while the demo controls are shown. **Anyone with a booking's
reference and email can "pay" for it with the mock**, so never take real bookings with it.

### Payment Options, and paying by the company's own QR code (the fallback)

On **Admin → Payment Options** (Owner, Co-Owner, or any role given the "Payment options" page):

- **Pay 20% down payment now** can be switched off (stored as the `pay_at_pickup` row of
  `payment_options`). **Pay in full** is always offered. The payment server
  (`src/app/api/payments/route.ts`) refuses a choice that is switched off (`method_unavailable`).
- **QR codes for paying by hand**: upload the company's own QR code for GCash, Maya, PayPal or Wise
  (`QR_METHODS`), with optional instructions such as the account name. They are the **fallback**: the pay
  page only offers them once paying online did not work (PayMongo's page could not be opened, or the
  customer came back without paying).
  1. The customer picks a QR code and sees it, the amount (the down payment or the total) and the
     instructions (`src/features/booking/components/manual-payment.tsx`). They pay in their app,
     optionally type the receipt's reference number, and click **Submit for Approval**.
  2. The payment server saves it with the database function `report_manual_payment`: a payment with status
     **processing**. Customer and team are emailed as for any payment; the booking is no longer cancelled
     at the deadline, and the customer can no longer cancel it online.
  3. Staff check the money arrived, open the booking and click **Mark as paid in full** (or **Mark down
     payment received** for a down payment). The database function `mark_booking_paid` marks the
     payment paid; the booking is confirmed once its documents are approved too.

Staff with the Bookings page can also click **Mark as paid in full** on any booking waiting for payment,
for example when the customer paid by bank transfer without saying so; they choose how it was paid.

Nothing checks the customer's "I have paid" automatically: only mark a booking paid once you have seen the
money arrive.

---

## 7. Tests

`npm run test:e2e` opens the real site in a real browser and clicks through it: all six booking steps
(including paying on the demo payment page and a refund), the contact form, admin login and the admin sign-in, every admin
screen, keyboard-only use, and an **accessibility scan (axe)** of every main page. They run against the
**local** Supabase database and put the demo data back before every test, so never point them at a real
project. Details, and how to run just one file, are in [`e2e/README.md`](e2e/README.md). The first time,
run `npm run test:e2e:install` to download the test browser.

---

## 8. Settings (environment variables)

Copy `.env.example` to `.env.local`.

| Variable | Default | What it does |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | on Vercel, the production address; else `http://localhost:3000` | The real address of the site. Used in search engine links, the sitemap, sharing previews and emails. On Vercel it can stay empty: the custom domain is picked up on the next deploy. |
| `NEXT_PUBLIC_SUPABASE_URL` | (none, required) | The Supabase project's URL (Project Settings → API). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | (none, required) | The project's public **anon** (publishable) key. Safe in the browser: the database's security rules decide what it can do. |
| `SUPABASE_SERVICE_ROLE_KEY` | (none, required on the server) | The **secret** service-role key, used only by `src/app/api` (payments, staff invitations). Never prefix it with `NEXT_PUBLIC_`, never commit it. |
| `NEXT_PUBLIC_SHOW_MOCK_CONTROLS` | off | `true` turns on the demo payment page and its note while `PAYMENT_GATEWAY` is not `paymongo`. Ignored on Vercel. |
| `PAYMENT_GATEWAY` | `mock` | Who takes online payments (section 6): `paymongo`, or `mock` for demos (the site's own demo payment page). |
| `PAYMONGO_SECRET_KEY` | (none) | **Secret.** PayMongo's secret API key (`sk_test_…` or `sk_live_…`). Needed when `PAYMENT_GATEWAY=paymongo`. |
| `NEXT_PUBLIC_GEOAPIFY_API_KEY` | (none) | Optional. Shows a map above the pick-up and return location fields and suggests places (in the Philippines) as visitors type; tapping the map or picking a suggestion fills the field. Also turns on the delivery fees and the maps on the Contact page and staff booking pages. Without it the fields are plain text boxes. See "Maps" below. |
| `EMAIL_TRANSPORT` | (none: only logged) | Where emails go: `resend` (the live site), `mailpit` (the local stack's test inbox). Leave empty on Vercel previews. See [`../EMAILS.md`](../EMAILS.md). |
| `RESEND_API_KEY` | (none) | **Secret.** Resend's API key, for `EMAIL_TRANSPORT=resend`. |
| `EMAIL_FROM`, `EMAIL_REPLY_TO`, `EMAIL_STAFF_INBOX` | (placeholders) | The sender (on the domain verified in Resend), where replies go, and where your team's notifications go. |
| `EMAIL_SEND_SECRET` | (none) | **Secret.** The database's key to `/api/emails/send` (also stored in Supabase Vault). |
| `SEND_EMAIL_HOOK_SECRET` | (none) | **Secret.** Supabase's Send Email Hook secret (`v1,whsec_…`), for `/api/auth/send-email`. |
| `PAYMENT_WEBHOOK_SECRET` | (none) | **Secret.** The PayMongo webhook endpoint's secret key: proves that webhooks really come from PayMongo. Without it every webhook is refused. |

### Maps: place suggestions and the map

The pick-up and return location fields (home page search and booking step 1) get a map above them and
suggest places as the visitor types:

- Picking a suggestion (mouse, or arrow keys and Enter) fills the field with the full address and moves
  the map's pin there.
- Tapping the map, or dragging the pin, fills the field with that spot's nearest address, else the
  coordinates.
- Visitors can still type anything or paste a Google Maps link. Whatever is in the field is what is saved.

The maps are drawn with [Leaflet](https://leafletjs.com) from [OpenStreetMap](https://www.openstreetmap.org)'s
tiles, and [Geoapify](https://www.geoapify.com) (a search service built on OpenStreetMap) suggests places
and finds the address of a tapped spot. The code is in `src/lib/maps.ts` (everything that talks to these
services), `src/features/shared/place-input.tsx` (the field) and `src/features/shared/location-map.tsx` (the
map). The map opens on Puerto Princesa (`DEFAULT_MAP_CENTER`). "Open in Google Maps" links stay: they are plain
links, free and with no key.

To switch it on:

1. Sign up at [myprojects.geoapify.com](https://myprojects.geoapify.com/), create a project and copy its
   API key. The free plan is enough to start, and allows commercial use.
2. In the key's settings, restrict it to your site's addresses (for example `https://example.com`, plus
   `http://localhost:3000` for development). The key is visible to every visitor, so this is what stops
   others from using it.
3. Set `NEXT_PUBLIC_GEOAPIFY_API_KEY` (locally in `.env.local`, on Vercel in the project's environment
   variables) and redeploy: like every `NEXT_PUBLIC_` value, it is built into the site.

**Cost.** OpenStreetMap's tiles are free for a site of this size, as long as the map's credit line stays
visible ([tile usage policy](https://operations.osmfoundation.org/policies/tiles/)); there is no guarantee,
and a busier site should move to a paid tile service (one line in `src/lib/maps.ts`). Geoapify counts each
batch of suggestions and each address looked up for a tap on the map; the free plan allows 3,000 a day
(check [Geoapify's pricing](https://www.geoapify.com/pricing/)). The site asks for suggestions only after a
short pause in typing and from the third character, never for a pasted link, and remembers recent answers.
If Geoapify stops answering, the fields keep working as plain text boxes.

On Vercel, add the same variables under Project Settings → Environment Variables (the service-role key
for the server only). In the Supabase project, set **Authentication → URL Configuration**: the Site URL to
the website's address, and add `https://<your site>/auth/callback` (and `http://localhost:3000/**` for
development) to the Redirect URLs.

---

## 9. Assumptions

Decisions made where the brief did not say. Each is easy to change; please check them with the client.

**The business**

- One company only, with no multiple branches or accounts. Prices are in **PHP**, formatted in one place
  (`src/lib/currency.ts`), which also shows the rough **USD** equivalent next to every price using a fixed
  placeholder exchange rate (`PHP_PER_USD` in that same file). All dates and times are **Manila time** (UTC+8,
  no daylight saving).
- **A rental day is a 24-hour block, rounded up.** Two days and one hour is three days. The minimum is one day.
- **Prices are a flat daily rate**, with no seasonal or weekend pricing. Staff can change a vehicle type's rate
  in Website editor → Vehicles. **New bookings use the new rate; existing bookings keep the price they were made at.**
- The one add-on is **"With a driver"** (cars and vans only; motorcycles are always "Vehicle only"): a licensed driver
  comes with the vehicle at a flat daily rate (`DRIVER_DAILY_RATE` in `src/lib/pricing.ts`, the only place it is set),
  charged for every rental day, so the total is (vehicle daily rate + driver rate) × days. The booking keeps the
  driver rate it was made at, like the vehicle rate. There are no other add-ons (no child seats, GPS and the like).
  Without a driver, a booking's price is just the vehicle's daily rate times the number of days, plus any
  delivery and collection fees (below).
- **Booking is open:** any vehicle can be booked for any dates. There is no double-booking check and no
  "unavailable for these dates" state. The only thing that stops a vehicle being booked is its own status
  (a vehicle marked "in maintenance" or "inactive" cannot be selected).
- **Vehicles are types, not particular cars.** The types are SUV (up to 8 seats), Multi-purpose vehicle (MPV, 7-8
  seaters), Sedan, Hatchback, Van, Pick-up truck, 125cc and below, and 150cc–160cc motorcycles. Each has an example shown as "Toyota
  Vios or similar", the most it seats, and a daily price. There are no plate numbers or model years. **Motorcycles (125cc and below, 150cc–160cc) don't carry a seat count** — `seats` is optional on the
  `Vehicle` type, and every screen that shows seats just leaves that part out for them. There is no
  transmission, fuel type, year, description or feature list. The vehicle detail
  page shows the photos, those specs, and the price — no other text.
- **Vehicle photos are transparent cutouts** (a soft floor shadow, no background), all framed to the same size and
  floor line, and drawn on the shared vehicle stage backdrop (`.vehicle-stage`), so cars and motorcycles match.
  The stock car photos are in `public/images/vehicles/photos/` and show the Liahona logo on the plate.
- Adding, editing or removing vehicles is **not** built (only the price). This was a deliberate scope
  decision. The 8 vehicle types are added by the database migration `…_catalog_data.sql` in `../backend`.
- **There is no preset list of pick-up/return locations.** The visitor always types or pastes where they
  mean — an address, or a Google Maps link — in a text field (`src/features/booking/components/dates-step.tsx`).
  With a Geoapify key, the field has a map and suggests places as they type (section 8), but a suggestion is only a
  help: whatever is in the field is saved as text. Nothing checks that the text is a real place or a valid link.
- **Delivery and collection fees by area.** The company brings the car to the pick-up place (delivery)
  and fetches it from the return place (collection), each for a flat fee by area: **Puerto Princesa City ₱300**,
  **Puerto Princesa International Airport ₱600** (the airport grounds plus 1.5 km). Staff change the fees in
  Website editor → Delivery fees. The fee comes from the place's **pin on the map** (a suggestion picked, a tap on the map,
  or a pin in the home search link): the database checks which area the pin is in with PostGIS
  (`delivery_zones`, `…_delivery_zones.sql`), adds the fees to the locked price, and keeps the area on the
  booking. Returning to the pick-up place pays both fees there. A place **outside both areas, or typed
  without a pin** (also every place when there is no Geoapify key), gets no fee: the summary says our
  team arranges it, so staff should check those bookings. The pin comes from the visitor's browser, so a
  determined visitor could fake one; staff see the typed address with every booking.
- **Staff see the pins.** The booking keeps the pins' coordinates (`pickup_lat`/`pickup_lng`,
  `return_lat`/`return_lng`, `…_booking_pins.sql`), and the admin booking page shows each one on a small
  map above its address, with a link that opens it in Google Maps (for directions). The maps and the link
  are free. The coordinates of a picked suggestion come from OpenStreetMap's data (through Geoapify), which
  has no time limit on keeping them; check Geoapify's terms if that matters.

**Bookings and payment**

- Payment options offered: Pay 20% Down Payment Now or Pay in Full, paid on the **mock** checkout page
  (PayMongo when set up). The company's QR codes are the fallback, paid by hand and confirmed by staff
  (section 6). A down payment shows as pending until staff use "Mark payment received".
- The visitor checks the booking first and pays last. **Paying and confirming are one action:** the car and
  price are checked before anything is charged, and a failed payment books nothing.
- Booking statuses only move **forward**: pending, confirmed, active, completed. **Cancelling** is allowed
  only while pending or confirmed, and asks first.
- A confirmed booking **reuses the customer with the same email address**, or creates a new customer, and
  writes an entry in that customer's activity log.
- **Revenue in reports** counts confirmed, active and completed bookings, by the month of pick-up.
- The booking confirmation page is reachable by its reference. A real server should also check ownership
  (for example email plus reference), so strangers cannot read other people's bookings.

**CRM**

- There is **no separate "contact" record.** Customers and leads each have extra phone numbers and
  emails that can be added, edited and removed.
- A contact-form message creates a lead with the stage **New**. Leads move through New, Contacted,
  Qualified, Won and Lost. Converting a lead creates a customer.
- **There are no roles.** Every staff account is an admin. The system will not let the last active account be
  deactivated, and nobody can deactivate themselves.
- How long staff stay signed in is a Supabase Auth setting (Authentication → Sessions).

---

## 10. What is left

**For the design phase:**

- Real colors, fonts, spacing, logo and photos, and final wording. See
  [`docs/DESIGN-HANDOFF.md`](docs/DESIGN-HANDOFF.md).
- A social-sharing image (`openGraph.images`), and a favicon and app icons in the final brand.
- Placeholder wording is everywhere in `src/content/index.ts` (about text, terms, phone,
  email, address). It needs the client's real details.
- Real terms and conditions and a privacy notice (placeholder pages exist and are already linked from the footer, the payment step and the forms).

**To do next (asked for, not built yet):**

- **Let the Owner change the site address used in emails** (e.g. from the `vercel.app` address to
  `yourdomain.ph`) from the admin, instead of Supabase's URL settings and `NEXT_PUBLIC_SITE_URL`
  (see [`../EMAILS.md`](../EMAILS.md), "Not built yet").

**For going live:**

- Replace the placeholder Privacy Policy and Rental Terms with versions approved by the client.
- A real payment gateway (section 6). Until then, payments are not real.
- Emails: set up Resend, the Vercel settings and the Supabase hook and Vault secrets
  ([`../EMAILS.md`](../EMAILS.md)). Until then nothing is emailed (the emails wait in Admin → Emails).
- Setting up hosting and the real `NEXT_PUBLIC_SITE_URL`.
- **Pick-up/return locations are free text today** (an address or a Google Maps link), with nothing checking
  that they are real. A backend could validate them and, if useful, price a delivery/collection fee based
  on distance from a branch.

**Not built, on purpose or by scope:** adding and editing vehicles (only prices), invoices and receipts,
multiple languages (the wording is already in one file, so this is possible), and maps.

**Checked and not checked.** The accessibility scan and the keyboard tests pass. Automated scanning
finds many, but not all, accessibility problems. Before launch, also try the site with a screen reader
(such as NVDA, which is free), with the browser at 200% zoom, and on a real phone.
