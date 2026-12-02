BEGIN;

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_status_check;

ALTER TABLE public.orders
    ADD CONSTRAINT orders_status_check CHECK (
        (status)::text = ANY (ARRAY[
            'pending'::character varying,
            'preparing'::character varying,
            'ready'::character varying,
            'picked_up'::character varying,
            'cancelled'::character varying,
            'no_show'::character varying
        ]::text[])
    );

ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS ready_at timestamp without time zone;

UPDATE public.orders
SET ready_at = updated_at
WHERE status = 'ready'
  AND ready_at IS NULL;

CREATE TABLE IF NOT EXISTS public.no_show_policy (
    policy_id integer DEFAULT 1 PRIMARY KEY CHECK (policy_id = 1),
    pickup_window_minutes integer NOT NULL CHECK (pickup_window_minutes > 0),
    grace_period_minutes integer NOT NULL CHECK (grace_period_minutes >= 0),
    offense_threshold integer NOT NULL CHECK (offense_threshold > 0),
    offense_window_days integer NOT NULL CHECK (offense_window_days > 0),
    restriction_days integer NOT NULL CHECK (restriction_days > 0),
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_by integer REFERENCES public.users(user_id) ON DELETE RESTRICT
);

INSERT INTO public.no_show_policy (
    policy_id,
    pickup_window_minutes,
    grace_period_minutes,
    offense_threshold,
    offense_window_days,
    restriction_days
)
VALUES (1, 30, 15, 3, 30, 7)
ON CONFLICT (policy_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.no_show_records (
    no_show_id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id integer NOT NULL UNIQUE REFERENCES public.orders(order_id) ON DELETE RESTRICT,
    user_id integer NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
    recorded_by integer NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
    recorded_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    offense_count integer NOT NULL CHECK (offense_count > 0),
    policy_result character varying(20) NOT NULL
        CHECK (policy_result IN ('warning', 'restricted'))
);

CREATE INDEX IF NOT EXISTS no_show_records_user_idx
    ON public.no_show_records (user_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS public.customer_restrictions (
    restriction_id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id integer NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
    no_show_id integer NOT NULL UNIQUE REFERENCES public.no_show_records(no_show_id) ON DELETE RESTRICT,
    reason text NOT NULL,
    starts_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    ends_at timestamp without time zone NOT NULL,
    status character varying(20) DEFAULT 'active' NOT NULL
        CHECK (status IN ('active', 'lifted')),
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS customer_restrictions_user_idx
    ON public.customer_restrictions (user_id, ends_at DESC);

COMMIT;
