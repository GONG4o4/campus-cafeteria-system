BEGIN;

CREATE TABLE IF NOT EXISTS public.food_ratings (
    rating_id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id integer NOT NULL REFERENCES public.users (user_id) ON DELETE CASCADE,
    order_id integer NOT NULL REFERENCES public.orders (order_id) ON DELETE CASCADE,
    menu_item_id integer NOT NULL REFERENCES public.menu_items (menu_item_id) ON DELETE CASCADE,
    rating smallint NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    edited_at timestamp without time zone,
    CONSTRAINT food_ratings_rating_check CHECK (rating BETWEEN 1 AND 5),
    CONSTRAINT food_ratings_one_per_order_item UNIQUE (user_id, order_id, menu_item_id)
);

CREATE INDEX IF NOT EXISTS food_ratings_menu_item_idx
    ON public.food_ratings (menu_item_id);

COMMIT;
