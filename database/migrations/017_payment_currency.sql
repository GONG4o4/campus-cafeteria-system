BEGIN;

-- The checkout code stores the HitPay currency on each payment (orders.js,
-- paymentConfirm.js) and 014 allows a 'currency_mismatch' review reason,
-- but no earlier migration added the column.
ALTER TABLE public.payments
    ADD COLUMN IF NOT EXISTS currency character varying(10);

COMMIT;
