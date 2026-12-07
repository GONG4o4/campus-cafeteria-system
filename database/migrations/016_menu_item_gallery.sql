BEGIN;

ALTER TABLE public.menu_items
    ADD COLUMN IF NOT EXISTS gallery_urls text[] NOT NULL DEFAULT '{}';

ALTER TABLE public.menu_items
    DROP CONSTRAINT IF EXISTS menu_items_gallery_urls_max;

ALTER TABLE public.menu_items
    ADD CONSTRAINT menu_items_gallery_urls_max CHECK (cardinality(gallery_urls) <= 4);

COMMIT;
