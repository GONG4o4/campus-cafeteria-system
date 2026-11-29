# Food ratings (Issue #95)

Customers can give each meal 1 to 5 stars **after they pick up their order**.
The menu shows the average and the number of ratings for each meal.

## Setup (every teammate)

Run the migration once, after migration 010. It only adds a new table and is safe to run again:

```
psql -U postgres -d campus_cafeteria -f database/migrations/011_food_ratings.sql
```

## Rules

- Only the customer who placed the order can rate it, and only when the order is **picked up**.
  Pending, preparing, ready, cancelled and no-show orders cannot be rated.
- Only meals that are part of that order can be rated.
- Whole stars from 1 to 5.
- One rating per customer, order and meal. Rating again changes the same rating instead of adding a new one.
- **Edit:** customers can change their stars. If the stars changed, the rating shows an **Edited** label.
  Sending the same stars again is not an edit.
- **Remove:** customers can remove their rating. If they rate again later, it is a new rating without the Edited label.
- The backend and the database enforce these rules. Hiding buttons in the app is not relied on.
- The customer always comes from the login (JWT), never from the request.
- Public data shows only the average and count per meal, never who rated.
- Ratings are not used for Top Picks.

## Where it shows

- **Order history:** each picked-up order has a "Rate your meals" section. Choose the stars, then **Save rating**.
  After that there are **Update rating** and **Remove rating** buttons.
- **Menu:** each card shows, for example, "★ 4.3 (12 ratings)", or "No ratings yet".
  A note says ratings are customer feedback, not a guarantee of quality.

## API

| Method | Path | Who | What |
| --- | --- | --- | --- |
| GET | `/api/ratings/summary` | Anyone | `{ "items": [{ "menu_item_id": 3, "average_rating": 4.3, "rating_count": 12 }] }`. Unrated meals are not listed. |
| GET | `/api/ratings/mine` | Student | `{ "ratings": [{ "order_id", "menu_item_id", "rating", "edited", "created_at", "updated_at" }] }` |
| PUT | `/api/ratings/orders/:orderId/items/:menuItemId` | Student | Body `{ "rating": 4 }`. Creates or changes the rating. Returns `{ "rating": { ... } }`. |
| DELETE | `/api/ratings/orders/:orderId/items/:menuItemId` | Student | Removes the customer's rating. |

Errors:

| Status | When |
| --- | --- |
| 400 | Invalid IDs, or the body is not exactly `{ "rating": 1-5 }` |
| 401 / 403 | Not logged in / not a student account |
| 404 | Order not found (or not yours), meal not in the order, or no rating to remove |
| 409 | The order is not picked up |

## Database

Table `food_ratings` (migration 011): `user_id`, `order_id`, `menu_item_id`, `rating` (1-5),
`created_at`, `updated_at`, `edited_at` (NULL until the stars are changed).
Constraints: `rating BETWEEN 1 AND 5` and `UNIQUE (user_id, order_id, menu_item_id)`.

## Tests

```
cd backend && npm test      # API tests always run; database tests need TEST_DB_NAME
cd frontend && npm test
```

The database tests (`backend/test/ratingsDb.test.js`) only run against a test database whose name ends
with `_test`, with migrations 001-011 applied:

```
TEST_DB_NAME=campus_cafeteria_test npm test
```
