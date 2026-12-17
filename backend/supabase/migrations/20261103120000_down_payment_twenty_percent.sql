-- "Pay at pick-up" now takes a 20% down payment instead of 10%. The website's own copy of the rate is
-- DOWN_PAYMENT_RATE in frontend/src/lib/pricing.ts; keep the two the same.
-- Bookings already paid keep the down payment they paid (payments.down_payment_amount).

update public.settings set down_payment_rate = 0.20;
