-- Migration 011: 1-5 star food ratings (issue #95)
--
-- Adds food_ratings: one row per customer, order and menu item.
--
--   rating      whole stars, 1 to 5
--   edited_at   NULL until the customer changes the star value; then the
--               time of the latest change. The app shows an "Edited" label
--               only when this is set.
--
-- Rules enforced by the database:
--   - rating must be 1 to 5
--   - one rating per (user_id, order_id, menu_item_id), so a double click or
--     a repeated request cannot create a duplicate
--   - the order and the menu item must exist
--
-- Rules enforced by the backend (routes/ratings.js):
--   - the order belongs to the logged-in customer (user_id comes from the JWT)
--   - the order status is picked_up
--   - the menu item is part of that order
--
-- Customers can remove their rating (the row is deleted). Rating again later
-- creates a new row without the "Edited" label.
-- No existing rows are changed. Safe to run more than once. Run it after 010:
--   psql -U postgres -d campus_cafeteria -f database/migrations/011_food_ratings.sql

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

-- Menu averages are grouped by menu item.
CREATE INDEX IF NOT EXISTS food_ratings_menu_item_idx
    ON public.food_ratings (menu_item_id);

COMMIT;
