-- Migration 010: Payment resolution workflow, payment manual review, no-show policy 15 + 5
--
-- Follow-up to PR #99 (issue #96). Adds:
--
--   1. orders: resolution columns. A PAID order whose pickup cannot be honoured
--      is flagged instead of being changed silently. The reasons are:
--        slot_full        the scheduled slot filled up while the order was unpaid
--        time_passed      payment arrived after (scheduled time - prep lead time)
--        paid_after_cancel the customer cancelled, then the payment still arrived
--      resolution_status: 'open' (customer must choose), 'refund_requested'
--      (customer chose a refund, staff refund it by hand in HitPay) or
--      'resolved' (with resolution_outcome 'slot', 'asap' or 'refunded').
--      Orders that are 'open' or 'refund_requested' are NOT in the food
--      preparation queue and have no queue number yet.
--      requested_pickup_at keeps the original scheduled pickup time.
--
--   2. payments: two new statuses and the manual-review columns.
--        manual_review  money arrived but the amount did not match the order
--        refunded       staff refunded the payment by hand in HitPay
--
--   3. no_show_policy: the pickup window becomes 15 minutes and the grace
--      period 5 minutes (issue #96). Only the untouched placeholder values
--      from migration 003 (30 / 15) are replaced, so values that someone
--      already changed in the admin settings are never overwritten. The
--      policy_version goes up so the new wording applies to new orders.
--
-- No rows are deleted. Existing orders get NULL in every new column.
-- Safe to run more than once. Run it after migration 009:
--   psql -U postgres -d campus_cafeteria -f database/migrations/010_payment_resolution.sql

BEGIN;

-- 1. Orders ------------------------------------------------------------------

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

-- The customer or the staff member who resolved it.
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

-- Staff screen: the orders that still need a decision.
CREATE INDEX IF NOT EXISTS orders_open_resolution_idx
    ON public.orders (resolution_opened_at)
    WHERE resolution_status IN ('open', 'refund_requested');

-- 2. Payments ----------------------------------------------------------------

ALTER TABLE public.payments
    DROP CONSTRAINT IF EXISTS payments_status_check;

ALTER TABLE public.payments
    ADD CONSTRAINT payments_status_check CHECK (
        status IN ('pending', 'paid', 'cancelled', 'failed', 'manual_review', 'refunded')
    );

-- Why the payment is in manual review, and the amount HitPay actually reported.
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

-- 3. No-show policy: 15 minute pickup window + 5 minute grace (issue #96) -----
-- Only replaces the placeholder values from migration 003.
UPDATE public.no_show_policy
SET pickup_window_minutes = 15,
    grace_period_minutes = 5,
    policy_version = policy_version + 1,
    updated_at = CURRENT_TIMESTAMP
WHERE policy_id = 1
  AND pickup_window_minutes = 30
  AND grace_period_minutes = 15;

COMMIT;
