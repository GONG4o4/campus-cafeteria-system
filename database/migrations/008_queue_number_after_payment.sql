BEGIN;

ALTER TABLE public.orders
    ALTER COLUMN queue_number DROP NOT NULL;

COMMIT;
