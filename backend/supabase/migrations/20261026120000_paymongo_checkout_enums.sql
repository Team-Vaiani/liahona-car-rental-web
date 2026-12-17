-- New values for paying through PayMongo's hosted checkout (…_pay_before_review.sql uses them). In a
-- file of their own: Postgres only lets a new enum value be used once the transaction adding it has
-- committed.

-- QR Ph: the national QR code standard, paid with any bank or e-wallet app (GCash, Maya, BPI, …).
alter type public.payment_method add value if not exists 'qrph' after 'maya';

-- Money sent back to the customer (a booking declined after paying, see refund_booking).
alter type public.payment_status add value if not exists 'refunded';
