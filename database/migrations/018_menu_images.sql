BEGIN;

CREATE TABLE IF NOT EXISTS public.menu_images (
    image_id character varying(64) PRIMARY KEY,
    content_type character varying(32) NOT NULL,
    data bytea NOT NULL,
    created_at timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
);

COMMIT;
