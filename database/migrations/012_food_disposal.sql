-- Migration 012: Staff-confirmed food disposal for no-show orders (issue #98)
--
-- Prepared meals from a confirmed no-show order are never resold, given away
-- or put back into the menu. They are thrown away by staff. This table keeps
-- that step separate from the no-show itself:
--
--   1. Staff mark the order as no_show (orders.status). In the same
--      transaction a food_disposals row is created with status 'pending'.
--   2. After physically throwing the food away, staff confirm it. The row
--      becomes 'discarded' with discarded_by (staff user) and discarded_at.
--      Ordinary staff cannot change it after that.
--
-- The order stays no_show and the customer's penalty history is not touched.
-- Food is never marked discarded automatically (not when the pickup timer
-- runs out, and not when the order is marked no_show).
--
-- Quantities and values for food-waste reports come from order_items
-- (quantity, unit_price, subtotal), which were saved when the order was
-- placed, so later menu price changes do not affect them.
--
-- Existing no-show orders get a 'pending' row, because nobody has confirmed
-- their disposal in the system yet. No other rows are changed.
-- Safe to run more than once. Run it after migration 011:
--   psql -U postgres -d campus_cafeteria -f database/migrations/012_food_disposal.sql

BEGIN;

CREATE TABLE IF NOT EXISTS public.food_disposals (
    disposal_id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id integer NOT NULL REFERENCES public.orders (order_id) ON DELETE CASCADE,
    status character varying(20) DEFAULT 'pending' NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    discarded_at timestamp without time zone,
    discarded_by integer REFERENCES public.users (user_id) ON DELETE RESTRICT,
    CONSTRAINT food_disposals_one_per_order UNIQUE (order_id),
    CONSTRAINT food_disposals_status_check CHECK (status IN ('pending', 'discarded')),
    -- A pending row has no disposal details; a discarded row must have both.
    CONSTRAINT food_disposals_details_check CHECK (
        (status = 'pending' AND discarded_at IS NULL AND discarded_by IS NULL)
        OR (status = 'discarded' AND discarded_at IS NOT NULL AND discarded_by IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS food_disposals_status_idx
    ON public.food_disposals (status, created_at);

INSERT INTO public.food_disposals (order_id, status)
SELECT o.order_id, 'pending'
FROM public.orders o
WHERE o.status = 'no_show'
ON CONFLICT (order_id) DO NOTHING;

COMMIT;
