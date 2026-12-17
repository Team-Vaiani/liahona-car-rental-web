# Emails (Resend)

Every email the website sends goes through [Resend](https://resend.com), with the website's own
templates (`frontend/src/emails`, previewed at **Admin → Emails**): booking emails, receipts, the
contact form, and the account emails (sign-up confirmation, login code, staff invitation, password
reset) that Supabase used to send with its own plain templates.

Resend is its own company; Vercel's Marketplace has a Resend integration that adds the API key to the
project for you.

## How it works

```
 Booking / payment / contact form ──► database queues the email (email_outbox)
                                          │  right away (pg_net), and every minute to retry (pg_cron)
                                          ▼
                       POST /api/emails/send ──► renders the template ──► Resend ──► inbox
                                                                          
 Sign up / staff invite / passwords ──► the website asks Supabase Auth for a one-time token
                                       (auth.admin.generateLink, which sends nothing) ──► Resend ──► inbox

 Login code / email change ──► Supabase Auth ──► POST /api/auth/send-email ──► Resend ──► inbox
                                          (Send Email Hook)
```

- **Booking and contact-form emails** are queued by the **database**, in the same transaction as the
  change (`backend/supabase/migrations/…_email_outbox.sql`): nothing is lost if a browser closes or
  Resend is briefly down, and nothing is sent for a change that was not saved. The database then calls
  the website's `/api/emails/send`, which renders each email and sends it. Failed ones are tried again
  every minute, up to 5 times. Admin → Emails lists the latest 50 with their status.
- **Sign-up, staff invitation and password emails** are sent by the website itself
  (`frontend/src/api/account-emails.ts`). It asks Supabase only for the one-time token
  (`auth.admin.generateLink`, which never emails anyone) and puts it in a link to the website's own
  `/auth/callback?token_hash=…`, which signs the person in and opens the right page. So these emails
  always arrive in the website's design, whatever Supabase's email settings are, and the links do not
  depend on Supabase's Redirect URLs.
- **The other account emails** (customers' login code, email change) come from Supabase Auth's **Send
  Email Hook**: Supabase calls `/api/auth/send-email` (signed, so nobody else can) instead of sending its
  own, and the website sends them with its templates. Until the hook is on, Supabase sends those two
  with its own plain templates.
- **Sending** is one function, `sendEmail` in `frontend/src/api/email.ts`. `EMAIL_TRANSPORT` decides
  where emails go: `resend` (the live site), `mailpit` (the local stack's test inbox), or nothing set:
  only logged, so Vercel previews and local development never email real people.

## Which emails

| Email | When | To |
| --- | --- | --- |
| Request received, with a **payment receipt** | A booking request is paid (or the customer says they paid by your QR code) | Customer |
| Documents to check | A booking request is paid | Your team |
| New photos to check | The customer sends new photos | Your team |
| Pay now | Staff approve the documents of a booking not paid yet | Customer |
| New photos needed (with the reason) | Staff reject the documents | Customer |
| Booking confirmed, with a **payment receipt** | The booking is paid and its documents are approved | Customer |
| Payment to check | A customer says they paid by your QR code | Your team |
| Balance received, with a receipt | Staff record the balance of a "Pay at pick-up" booking | Customer |
| Payment reminder | 6 hours before the payment deadline, if still unpaid | Customer |
| Booking cancelled (with the refund, if any) | Cancelled by the customer, by staff (Decline and refund), or for not paying in time | Customer |
| Cancelled by the customer (with their reason) | The customer cancels on the website | Your team |
| New message / Message received | Someone sends the contact form | Your team / the visitor |
| Confirm sign-up | A customer creates an account (when "Confirm email" is on in Supabase) | The customer |
| Staff invitation | The Owner adds a staff member, or presses **Resend invitation** in Users | The staff member |
| Reset password | "Forgot your password?" on the staff login page | The staff member |
| Password change code | A staff member changes their password under **Your account** | The staff member |
| Login code, Email change | Supabase Auth (Send Email Hook) | The account |

**Receipts, not invoices.** The receipt in the payment emails has its own number (the booking
reference plus `-1` for the first payment, `-2` for the balance), the date, method and amount, and says
it is **not an official BIR invoice**. In the Philippines official invoices must follow BIR rules (the
business's registered name, address and TIN, an approved number series, VAT); ask the accountant before
calling it an invoice. The wording is in `content.emails.receipt` (`frontend/src/content/index.ts`).

## Changing an email

Each email is a function in `frontend/src/emails/templates.ts`, its wording is in `content.emails`, and
a sample in `frontend/src/emails/preview.ts` shows it at Admin → Emails. Edit, look at it there, done:
there is no copy in Resend to keep in step. (Resend's own template editor is not used, on purpose: the
emails would then live in two places.)

The design (header, colors, button) is `frontend/src/emails/layout.ts`. It uses tables and inline styles
because email apps ignore most modern CSS; test changes in a real inbox (Gmail, Outlook, Apple Mail, on a
phone too).

---

## Setting it up

### 1. Resend: verify the domain

1. Create a Resend account, then **Domains → Add domain**. Use a sending subdomain, e.g.
   `mail.yourdomain.ph`, so your main domain's reputation stays separate.
2. Add the DNS records Resend shows (MX, and TXT for SPF and DKIM) wherever the domain's DNS is managed
   (the registrar, Cloudflare, or Vercel), then **Verify**. Minutes to a few hours.
3. Add a **DMARC** record on the main domain if there is none: TXT `_dmarc` =
   `v=DMARC1; p=none; rua=mailto:dmarc@yourdomain.ph` (tighten later).
4. Decide the addresses: From `Liahona Tours & Car Rental <bookings@mail.yourdomain.ph>`, and a real mailbox someone
   reads for replies and team notifications, e.g. `bookings@yourdomain.ph`.

### 2. Vercel: the settings

Connect Resend from the project's **Integrations** (adds `RESEND_API_KEY`), or create an API key in
Resend with sending access to your domain only. Then, under **Project Settings → Environment
Variables**:

| Variable | Production | Preview | What it is |
| --- | --- | --- | --- |
| `EMAIL_TRANSPORT` | `resend` | (leave empty) | Where emails go. Empty = only logged, so previews email nobody. |
| `RESEND_API_KEY` | `re_…` | | **Secret.** |
| `EMAIL_FROM` | `Liahona Tours & Car Rental <bookings@mail.yourdomain.ph>` | | The sender, on the verified domain. |
| `EMAIL_REPLY_TO` | `bookings@yourdomain.ph` | | Where customers' replies go. |
| `EMAIL_STAFF_INBOX` | `bookings@yourdomain.ph` | | Where your team's notifications go. |
| `EMAIL_SEND_SECRET` | a long random string | | **Secret.** The database proves it is calling (step 3). |
| `SEND_EMAIL_HOOK_SECRET` | `v1,whsec_…` from step 4 | | **Secret.** Supabase proves it is calling. |
| `NEXT_PUBLIC_SITE_URL` | `https://yourdomain.ph` | | Every link in the emails is built from it. |

Redeploy after changing them. (`openssl rand -hex 32` makes a good random string.)

### 3. Supabase: let the database ask the website to send

1. **Database → Extensions**: make sure **pg_net** and **pg_cron** are on (the migration turns them on
   where it can).
2. Run the migrations (`npx supabase db push` from `backend/`, or the GitHub integration).
3. In the **SQL editor**, store the website's address and the same `EMAIL_SEND_SECRET` in Vault:

   ```sql
   select vault.create_secret('https://yourdomain.ph/api/emails/send', 'email_send_url');
   select vault.create_secret('<the EMAIL_SEND_SECRET value>', 'email_send_secret');
   ```

   To change one later: `select vault.update_secret((select id from vault.secrets where name = 'email_send_url'), 'https://…');`

**If the site is behind Vercel's Deployment Protection** (a `*.vercel.app` address that asks visitors
to log in to Vercel), the database's call is redirected to Vercel's login page and nothing is sent. Use
the custom domain once it serves the site (production custom domains are not protected), or until then
let the call through: Vercel → Project → **Settings → Deployment Protection → Protection Bypass for
Automation** → add a secret, and put it at the end of the address stored in Vault:

```sql
select vault.create_secret(
  'https://<project>.vercel.app/api/emails/send?x-vercel-protection-bypass=<bypass secret>', 'email_send_url');
```

The same goes for the Send Email Hook's URL in step 4.

Until these are set, emails wait in the outbox (Admin → Emails shows them as "Waiting") and go out as
soon as they are. Check **Integrations → Cron** shows `send-pending-emails` (every minute) and
`queue-payment-reminders` (every 15 minutes).

### 4. Supabase: send the remaining account emails through the website

Sign-up, staff invitations and passwords already go out in the website's design without this step.
It is needed for the customers' **login code** and **email change** emails.


1. **Authentication → Hooks → Add a new hook → Send Email**, type **HTTPS**, URL
   `https://yourdomain.ph/api/auth/send-email`. Generate the secret there and put it in Vercel as
   `SEND_EMAIL_HOOK_SECRET` (step 2), then redeploy.
2. Save and enable the hook. From now on Supabase no longer sends its own emails (its SMTP settings and
   templates are not used).
3. **Authentication → URL Configuration**: Site URL `https://yourdomain.ph`, and
   `https://yourdomain.ph/auth/callback**` in the Redirect URLs (and the same for the `*.vercel.app`
   address while it is in use), or the links in these emails go to the wrong place: Supabase falls back
   to the Site URL when the website's `/auth/callback` address is not in the list.
4. **Authentication → Rate Limits**: raise "emails per hour" to suit the business (e.g. 100).

If the website cannot send an account email, Supabase shows the person an error ("We could not send
the email. Please try again in a moment.") rather than pretending it was sent.

### 5. Test it

- Sign up on the website with a real address, add a staff member from Users, use "Forgot your
  password?" on the staff login page, and change your password under Your account: four emails from
  your domain, in the website's design.
- Make a booking with your own email and pay (the demo payment page, or PayMongo in test mode): "Request
  received" arrives (and "Documents to check" in your team's inbox). Approve the documents: "Booking
  confirmed" arrives, and Admin → Emails shows them as Sent.
- Check spam placement with [mail-tester.com](https://www.mail-tester.com) and look at the emails on a
  phone.

### Before going live

- [ ] Domain verified in Resend (SPF, DKIM), DMARC added.
- [ ] Vercel settings above, `EMAIL_TRANSPORT=resend` in **Production only**.
- [ ] Vault secrets set, the two cron jobs listed, the Send Email Hook on.
- [ ] The reply-to inbox exists and someone reads it.
- [ ] The receipt wording checked with the accountant.
- [ ] The privacy notice mentions the booking emails.
- [ ] Watch bounces and complaints in Resend's dashboard.

## Developing locally

Put `EMAIL_TRANSPORT=mailpit` in `frontend/.env.local`: every email lands in the local stack's
Mailpit (<http://127.0.0.1:54324>), never in a real inbox. The browser tests do this themselves
(`playwright.config.ts`, `E2E_EMAIL_ENV`) and read the emails there (`frontend/e2e/emails.spec.ts`).

Locally the database cannot call the website by itself until you add the Vault secrets (step 3) with
`http://host.docker.internal:3000/api/emails/send`; otherwise send the waiting emails by hand:

```bash
curl -X POST http://localhost:3000/api/emails/send -H "Authorization: Bearer $EMAIL_SEND_SECRET"
```

The local stack sends its own account emails to Mailpit unless you turn on the hook in
`backend/supabase/config.toml` (`[auth.hook.send_email]`, see the comment there).

## Diagnosing "an email did not arrive"

1. **Admin → Emails → Sent emails**, or in the SQL editor:
   `select event, created_at, attempts, sent_at, last_error from email_outbox order by created_at desc limit 20;`
   - Not there: the change did not queue it (account emails never are: see step 4 above).
   - **Waiting, 0 attempts**: nothing has asked the website to send. Check the two Vault secrets exist
     (`select name from vault.secrets where name like 'email_%';`), then what the website answered:
     `select status_code, left(content, 200), error_msg from net._http_response order by created desc limit 5;`
     A 302 means Vercel's Deployment Protection (above), 401 a secret that does not match `EMAIL_SEND_SECRET`.
   - **Failed**: `last_error` says why (e.g. Resend refused the sender: the domain is not verified).
   - **Sent**: look in Resend's dashboard → Emails, and the recipient's spam folder.
2. Account emails whose link starts `https://<project>.supabase.co/auth/v1/verify` were sent by Supabase
   itself (its SMTP settings and templates), not by the website: the Send Email Hook is not on. (Older
   staff invitations were sent this way, and their link never worked: it brought the sign-in back in a
   form `/auth/callback` cannot read. Use **Resend invitation** in Users for anyone still waiting.)
3. Sign-up, invitation and password emails are not queued: when one cannot be sent, the page says so,
   and the website's logs (Vercel → Logs) show "Could not send an account email" with Resend's reason.

## Not built yet

- **Forgot password for customers.** Staff have "Forgot your password?" on `/admin/login`; customers
  can log in with an email code instead, but there is no page yet for them to choose a new password.
- **Signed links.** The pay and new-photos links still ask the customer to type their email; a signed,
  expiring token in the link would skip that.
- **Bounces.** A Resend webhook could mark addresses that bounce or complain, and stop emailing them.
- **The site address in emails, from the admin.** Today the links in the account emails follow Supabase's
  Site URL and Redirect URLs, and the booking emails `NEXT_PUBLIC_SITE_URL` (both set by a developer).
  The Owner could set the address (e.g. moving from the `vercel.app` address to `yourdomain.ph`) in a
  settings page instead.
