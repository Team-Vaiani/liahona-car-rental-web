-- The "Payment options" page gets its own role permission (STAFF_PERMISSIONS in
-- frontend/src/lib/constants.ts). Kept in a migration of its own: a new enum value can only be used
-- once the transaction that adds it has committed (…_payment_options.sql uses it).
alter type public.staff_permission add value if not exists 'payment_options';
