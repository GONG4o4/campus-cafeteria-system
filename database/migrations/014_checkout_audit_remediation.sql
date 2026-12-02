BEGIN;

ALTER TABLE public.orders
    DROP CONSTRAINT IF EXISTS orders_resolution_check;

ALTER TABLE public.orders
    ADD CONSTRAINT orders_resolution_check CHECK (
        (
            resolution_reason IS NULL
            AND resolution_status IS NULL
            AND resolution_outcome IS NULL
        )
        OR (
            resolution_reason IN ('slot_full', 'time_passed', 'paid_after_cancel', 'customer_cancelled')
            AND resolution_status IN ('open', 'refund_requested')
            AND resolution_outcome IS NULL
        )
        OR (
            resolution_reason IN ('slot_full', 'time_passed', 'paid_after_cancel', 'customer_cancelled')
            AND resolution_status = 'resolved'
            AND resolution_outcome IN ('slot', 'asap', 'refunded')
        )
    );

ALTER TABLE public.payments
    DROP CONSTRAINT IF EXISTS payments_review_reason_check;

ALTER TABLE public.payments
    ADD CONSTRAINT payments_review_reason_check CHECK (
        review_reason IS NULL OR review_reason IN ('amount_mismatch', 'currency_mismatch')
    );

COMMIT;
