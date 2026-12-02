BEGIN;

ALTER TABLE public.menu_items
    ADD COLUMN IF NOT EXISTS image_url character varying(500);

COMMIT;
