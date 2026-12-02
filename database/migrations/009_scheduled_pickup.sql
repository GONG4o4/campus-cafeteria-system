BEGIN;

CREATE TABLE IF NOT EXISTS public.pickup_settings (
    setting_id integer DEFAULT 1 PRIMARY KEY CHECK (setting_id = 1),
    open_time time NOT NULL,
    close_time time NOT NULL,
    slot_minutes integer NOT NULL CHECK (slot_minutes BETWEEN 5 AND 120),
    slot_capacity integer NOT NULL CHECK (slot_capacity > 0),
    prep_lead_minutes integer NOT NULL CHECK (prep_lead_minutes >= 0),
    booking_buffer_minutes integer NOT NULL CHECK (booking_buffer_minutes >= 0),
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CHECK (open_time < close_time)
);

INSERT INTO public.pickup_settings (
    setting_id, open_time, close_time, slot_minutes, slot_capacity,
    prep_lead_minutes, booking_buffer_minutes
)
VALUES (1, '07:00', '17:00', 15, 10, 20, 10)
ON CONFLICT (setting_id) DO NOTHING;

ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS pickup_type character varying(10) DEFAULT 'asap' NOT NULL;

ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS scheduled_pickup_at timestamp with time zone;

ALTER TABLE public.orders
    DROP CONSTRAINT IF EXISTS orders_pickup_type_check;

ALTER TABLE public.orders
    ADD CONSTRAINT orders_pickup_type_check CHECK (
        (pickup_type = 'asap' AND scheduled_pickup_at IS NULL)
        OR (pickup_type = 'scheduled' AND scheduled_pickup_at IS NOT NULL)
    );

CREATE INDEX IF NOT EXISTS orders_scheduled_pickup_idx
    ON public.orders (scheduled_pickup_at)
    WHERE scheduled_pickup_at IS NOT NULL;

COMMIT;
