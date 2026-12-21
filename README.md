# Liahona Tours & Car Rental — website 

The website and booking system for **Liahona Tours & Car Rental** in Puerto Princesa, Palawan: a public site where
visitors browse cars and vans, book and pay online, and ask for a personalized tour, plus an admin area (a small
CRM) where staff manage bookings, customers, leads, reviews and the website's content.

The repository has two parts. Each one is a separate project with its own dependencies, so you can work on or
deploy one without the other.

| Folder | What it is | Deploys to |
| --- | --- | --- |
| [`frontend/`](frontend) | The Next.js website and admin area. See [`frontend/README.md`](frontend/README.md). | Vercel, with **Root Directory** set to `frontend` |
| [`backend/`](backend) | The Supabase project: database migrations, seed data and edge functions. See [`backend/README.md`](backend/README.md). | Supabase, with the GitHub integration's **Working directory** set to `backend` |

Setting up real emails (Resend, the sending domain, Supabase's account emails) is described in [`EMAILS.md`](EMAILS.md).

## Brand

Colours, fonts and the logo come from Liahona's logo (`frontend/public/images/brand/liahona-logo.jpg`):
navy `#2a2f3a`, gold `#d4a46a`, cream `#e8e4da` and near-black `#302c2a`, with Jost (a Futura-like geometric sans)
for headings. Every colour lives in `frontend/src/styles/tokens.css`. Titles and buttons use Title Case.

## Before going live 

These are placeholders that need Liahona's real details:

- Office address: `frontend/src/content/index.ts` (`contact.details.addressValue`), or Admin → Website editor → Contact.
  (The phone numbers, email, Facebook, Instagram and TikTok links are Liahona's own since December 2026.)
- The fleet, rates and vehicle photos: Admin → Website editor → Vehicles (the built-in list is a starting point).
- The About page story and team photos: Admin → Website editor → About (the team's names and roles are in).
- Delivery areas and fees: Admin → Website editor → Delivery fees (they start as circles around Puerto Princesa
  City and the airport; see `backend/supabase/migrations/20261217120000_liahona_palawan.sql`).
- Privacy Policy and Rental Terms: Admin → Website editor.
