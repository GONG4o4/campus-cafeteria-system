BEGIN;

ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS picked_up_at timestamp without time zone;

CREATE TABLE IF NOT EXISTS public.order_issue_settings (
    setting_id integer PRIMARY KEY DEFAULT 1,
    report_window_minutes integer DEFAULT 30 NOT NULL,
    CONSTRAINT order_issue_settings_one_row CHECK (setting_id = 1),
    CONSTRAINT order_issue_settings_window_check CHECK (report_window_minutes BETWEEN 1 AND 1440)
);

INSERT INTO public.order_issue_settings (setting_id, report_window_minutes)
VALUES (1, 30)
ON CONFLICT (setting_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.order_issues (
    issue_id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id integer NOT NULL REFERENCES public.orders (order_id) ON DELETE CASCADE,
    order_item_id integer NOT NULL REFERENCES public.order_items (order_item_id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES public.users (user_id) ON DELETE CASCADE,
    issue_type character varying(20) NOT NULL,
    quantity integer NOT NULL,
    description character varying(500),
    status character varying(20) DEFAULT 'open' NOT NULL,
    resolution_type character varying(20),
    alternative_menu_item_id integer REFERENCES public.menu_items (menu_item_id) ON DELETE RESTRICT,
    staff_note character varying(500),
    rejection_reason character varying(500),
    customer_response character varying(20),
    refund_status character varying(20),
    refund_amount numeric(10, 2),
    handled_by integer REFERENCES public.users (user_id) ON DELETE RESTRICT,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    closed_at timestamp without time zone,
    CONSTRAINT order_issues_type_check CHECK (issue_type IN ('missing', 'incorrect')),
    CONSTRAINT order_issues_quantity_check CHECK (quantity > 0),
    CONSTRAINT order_issues_status_check CHECK (
        status IN ('open', 'under_review', 'awaiting_customer', 'resolved', 'rejected')
    ),
    CONSTRAINT order_issues_resolution_check CHECK (
        resolution_type IS NULL OR resolution_type IN ('replacement', 'alternative', 'refund')
    ),
    CONSTRAINT order_issues_response_check CHECK (
        customer_response IS NULL OR customer_response IN ('accepted', 'declined')
    ),
    CONSTRAINT order_issues_refund_check CHECK (
        refund_status IS NULL OR refund_status IN ('pending', 'completed')
    ),
    CONSTRAINT order_issues_rejection_reason_check CHECK (
        status <> 'rejected' OR (rejection_reason IS NOT NULL AND length(trim(rejection_reason)) >= 5)
    ),
    CONSTRAINT order_issues_alternative_check CHECK (
        resolution_type IS DISTINCT FROM 'alternative' OR alternative_menu_item_id IS NOT NULL
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS order_issues_one_active_idx
    ON public.order_issues (order_item_id, issue_type)
    WHERE status IN ('open', 'under_review', 'awaiting_customer');

CREATE INDEX IF NOT EXISTS order_issues_user_idx
    ON public.order_issues (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS order_issues_status_idx
    ON public.order_issues (status, created_at);

CREATE TABLE IF NOT EXISTS public.order_issue_events (
    event_id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    issue_id integer NOT NULL REFERENCES public.order_issues (issue_id) ON DELETE CASCADE,
    actor_user_id integer REFERENCES public.users (user_id) ON DELETE RESTRICT,
    actor_role character varying(30) NOT NULL,
    event_type character varying(40) NOT NULL,
    from_status character varying(20),
    to_status character varying(20) NOT NULL,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS order_issue_events_issue_idx
    ON public.order_issue_events (issue_id, event_id);

CREATE TABLE IF NOT EXISTS public.order_issue_photos (
    photo_id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    issue_id integer NOT NULL REFERENCES public.order_issues (issue_id) ON DELETE CASCADE,
    file_name character varying(100) NOT NULL UNIQUE,
    mime_type character varying(20) NOT NULL,
    size_bytes integer NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT order_issue_photos_type_check CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
    CONSTRAINT order_issue_photos_size_check CHECK (size_bytes > 0 AND size_bytes <= 3145728)
);

CREATE INDEX IF NOT EXISTS order_issue_photos_issue_idx
    ON public.order_issue_photos (issue_id);

CREATE OR REPLACE VIEW public.order_item_issue_totals AS
SELECT oi.order_item_id,
       oi.order_id,
       LEAST(SUM(i.quantity), oi.quantity)::int AS issue_quantity,
       (LEAST(SUM(i.quantity), oi.quantity) * oi.unit_price)::numeric(10, 2) AS issue_value
FROM public.order_issues i
JOIN public.order_items oi ON oi.order_item_id = i.order_item_id
WHERE i.status = 'resolved'
GROUP BY oi.order_item_id, oi.order_id, oi.quantity, oi.unit_price;

CREATE OR REPLACE VIEW public.order_item_sales AS
SELECT oi.order_item_id,
       oi.order_id,
       oi.menu_item_id,
       oi.unit_price,
       (oi.quantity - COALESCE(t.issue_quantity, 0))::int AS quantity,
       GREATEST(oi.subtotal - COALESCE(t.issue_value, 0), 0)::numeric(10, 2) AS subtotal
FROM public.order_items oi
LEFT JOIN public.order_item_issue_totals t ON t.order_item_id = oi.order_item_id;

CREATE OR REPLACE VIEW public.order_issue_adjustments AS
SELECT order_id, SUM(issue_value)::numeric(10, 2) AS issue_value
FROM public.order_item_issue_totals
GROUP BY order_id;

COMMIT;
