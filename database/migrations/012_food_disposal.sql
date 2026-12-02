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
