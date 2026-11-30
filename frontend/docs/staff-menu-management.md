# Staff menu management

Implements [Issue #57](https://github.com/GONG4o4/campus-cafeteria-system/issues/57) at `/staff/menu`, using the existing cafeteria staff navigation, red/cream/white styling, shared buttons, loading messages, and alerts.

## What staff can do

- View current meals in a table with their descriptions, prices, and availability.
- Add a meal with a required name and price, an optional description, and availability.
- Edit a meal's name, description, price, and availability.
- Mark meals unavailable or available without deleting them.
- Refresh the list and retry failed loads or saves.

The table scrolls inside its container on small screens. The page and form fit the screen at 320px, 390px, 768px, and desktop sizes. New styles use ordinary widths, Flexbox, and media queries, with no `:root`, `grid-template-columns`, or `min()`/`calc()` width formulas.

## Existing backend integration

No new backend routes or schema changes are needed. The page uses these existing routes:

| Method | Path | Purpose | Access |
| --- | --- | --- | --- |
| GET | `/api/menu` | List all meals, including unavailable meals. | Public |
| POST | `/api/menu` | Add a meal. | JWT with `cafeteria_staff` role |
| PUT | `/api/menu/:id` | Update meal details, price, or availability. | JWT with `cafeteria_staff` role |

Writes send `name`, `description`, `price`, and `is_available`, plus the bearer token. They do not send a user ID or role. Availability uses the existing full-item PUT endpoint. This page does not call DELETE.

The backend already validates these fields and rejects student, general staff, admin, and unauthenticated mutation requests. Its authorization remains unchanged; frontend role checks do not replace backend authorization.

## Validation and save behavior

Names are trimmed, required, and limited to 100 characters. Prices must be between 0 and 99,999,999.99, with at most two decimal places. Negative, blank, non-numeric, scientific-notation, and oversized prices are rejected. Zero is accepted by the existing API. Availability is a boolean.

Client validation shows errors beside the fields. The backend repeats validation before issuing SQL. Form input remains visible after rejected saves. Buttons are disabled during a save, and a ref prevents duplicate submits before React updates the screen.

Only a confirmed successful API response updates the table. Connection failures, unreadable responses, or incomplete receipts show an uncertain-save message and block another save until a successful menu refresh, so the user can check whether the first attempt saved. Saves are not automatically retried.

## Student menu and historical orders

Successful changes notify other tabs using a timestamp in local storage and notify the current window with a `menu-updated` event. The student menu also refreshes when its window regains focus or becomes visible, and includes a manual Refresh menu button. Each refresh reads the existing backend menu endpoint. Unavailable meals remain visible with disabled add-to-cart controls.

Menu updates do not alter `orders.total_amount`, `order_items.unit_price`, or `order_items.subtotal`. Saved order prices and totals remain independent of the current menu price. A real PostgreSQL test placed a two-item order at 75 each, changed the current meal price, and marked the meal unavailable; the saved unit price remained 75 and the order total remained 150. Meal names in existing history still follow the existing backend join to the current menu name.

## Screenshots

![Desktop meal table](screenshots/staff-menu-desktop.png)

![Mobile meal table](screenshots/staff-menu-mobile.png)

![Mobile add meal form](screenshots/staff-menu-form-mobile.png)
