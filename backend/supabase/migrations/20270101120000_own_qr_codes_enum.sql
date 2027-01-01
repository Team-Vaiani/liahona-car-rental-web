-- "other": paid by a QR code the company added itself (…_own_qr_codes.sql uses it; payments.method_name says
-- which one). In a file of its own: Postgres only lets a new enum value be used once the transaction adding it
-- has committed.
alter type public.payment_method add value if not exists 'other';
