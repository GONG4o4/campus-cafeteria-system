BEGIN;

ALTER TABLE public.menu_items
    ADD COLUMN IF NOT EXISTS category character varying(30) DEFAULT 'rice_meals' NOT NULL;

ALTER TABLE public.menu_items
    DROP CONSTRAINT IF EXISTS menu_items_category_check;

ALTER TABLE public.menu_items
    ADD CONSTRAINT menu_items_category_check
    CHECK (category IN ('rice_meals', 'snacks', 'drinks', 'desserts'));

COMMIT;
