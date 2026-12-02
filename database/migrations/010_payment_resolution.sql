BEGIN;

ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS requested_pickup_at timestamp with time zone;

ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS resolution_reason character varying(20);

ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS resolution_status character varying(20);

ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS resolution_outcome character varying(20);

ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS resolution_opened_at timestamp with time zone;

ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS resolution_resolved_at timestamp with time zone;

ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS resolution_resolved_by integer
        REFERENCES public.users (user_id) ON DELETE RESTRICT;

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
            resolution_reason IN ('slot_full', 'time_passed', 'paid_after_cancel')
            AND resolution_status IN ('open', 'refund_requested')
            AND resolution_outcome IS NULL
        )
        OR (
            resolution_reason IN ('slot_full', 'time_passed', 'paid_after_cancel')
            AND resolution_status = 'resolved'
            AND resolution_outcome IN ('slot', 'asap', 'refunded')
        )
    );

CREATE INDEX IF NOT EXISTS orders_open_resolution_idx
    ON public.orders (resolution_opened_at)
    WHERE resolution_status IN ('open', 'refund_requested');

ALTER TABLE public.payments
    DROP CONSTRAINT IF EXISTS payments_status_check;

ALTER TABLE public.payments
    ADD CONSTRAINT payments_status_check CHECK (
        status IN ('pending', 'paid', 'cancelled', 'failed', 'manual_review', 'refunded')
    );

ALTER TABLE public.payments
    ADD COLUMN IF NOT EXISTS review_reason character varying(30);

ALTER TABLE public.payments
    ADD COLUMN IF NOT EXISTS received_amount numeric(10, 2);

ALTER TABLE public.payments
    ADD COLUMN IF NOT EXISTS review_resolved_at timestamp with time zone;

ALTER TABLE public.payments
    ADD COLUMN IF NOT EXISTS review_resolved_by integer
        REFERENCES public.users (user_id) ON DELETE RESTRICT;

ALTER TABLE public.payments
    DROP CONSTRAINT IF EXISTS payments_review_reason_check;

ALTER TABLE public.payments
    ADD CONSTRAINT payments_review_reason_check CHECK (
        review_reason IS NULL OR review_reason IN ('amount_mismatch')
    );

CREATE INDEX IF NOT EXISTS payments_manual_review_idx
    ON public.payments (updated_at)
    WHERE status = 'manual_review';

UPDATE public.no_show_policy
SET pickup_window_minutes = 15,
    grace_period_minutes = 5,
    policy_version = policy_version + 1,
    updated_at = CURRENT_TIMESTAMP
WHERE policy_id = 1
  AND pickup_window_minutes = 30
  AND grace_period_minutes = 15;

COMMIT;
