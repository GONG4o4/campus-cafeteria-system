# Food disposal for no-show orders (Issue #98)

Prepared meals from a confirmed no-show order are **thrown away**. They are never resold,
given away or returned to the menu. The system now keeps two separate steps:

1. **Mark the no-show.** Staff mark an overdue ready order as a no-show (same rules as
   before: only after the pickup window and grace period). The order's food is saved as
   **pending disposal**.
2. **Confirm the food was discarded.** After physically throwing the food away, staff press
   **Confirm food discarded**. The system saves **who** did it and **when**. After that the
   record cannot be changed by staff.

Nothing is marked as discarded automatically, not when the timer runs out and not when the
order is marked as a no-show.

## Setup (every teammate)

Run the migration once, after migration 011:

```
psql -U postgres -d campus_cafeteria -f database/migrations/012_food_disposal.sql
```

**Required:** without migration 012, marking a no-show fails, because it now also creates the
disposal record.

Existing no-show orders get a **pending** record, because nobody confirmed their disposal in
the system yet. Staff can confirm them from the list.

## Where it shows

**Order queue → "Food to discard"** (staff):

- **Waiting** tab: no-show orders whose food is still pending, oldest first, with the items,
  quantity, value and when the no-show was recorded. Button: **Confirm food discarded**, then a
  confirmation step.
- **Discarded** tab: the latest 50 confirmed records, with who and when.
- A line with the confirmed food-waste totals (orders, items, value).

Super admins can see the list but cannot confirm.

## Rules

- Only orders with status `no_show` have a disposal record. Other orders cannot use this workflow.
- The order stays `no_show` after disposal. The customer's no-show history and restrictions
  are not changed.
- One record per order. A second confirmation is refused (`409`), also when two staff click at
  the same time.
- The staff member always comes from the login (JWT), never from the request.
- Each confirmation is saved in the audit log (`food_discarded`) with the quantity and value.
- Corrections, if ever needed, are done by an administrator directly in the database and are
  visible in the audit log. There is no edit or undo button.

## Food-waste values

Quantities and values come from `order_items` (`quantity`, `unit_price`, `subtotal`), which are
saved when the order is placed. Later menu price changes do not affect them. Only food whose
disposal was **confirmed** counts as waste; pending food is not counted.

## API

| Method | Path | Who | What |
| --- | --- | --- | --- |
| GET | `/api/staff/food-disposals?status=pending` (default) or `discarded` | Cafeteria staff, super admin | `{ status, disposals: [...], summary }` |
| POST | `/api/staff/food-disposals/:orderId/discard` | Cafeteria staff | Body exactly `{ "confirm_discarded": true }` |

Each disposal: `order_id`, `status`, `queue_number`, `order_date`, `no_show_recorded_at`,
`discarded_at`, `discarded_by`, `discarded_by_name`, `items` (`menu_item_id`, `name`,
`quantity`, `unit_price`, `subtotal`), `total_quantity`, `total_value`.

`summary`: `pending_orders`, `discarded_orders`, `discarded_quantity`, `discarded_value`.

| Status (POST) | When |
| --- | --- |
| 200 | Recorded as discarded. Returns `disposal` |
| 400 | Invalid order ID, or the body is not exactly `{ "confirm_discarded": true }` |
| 401 / 403 | Not logged in / not cafeteria staff |
| 404 | No disposal record (the order is not a no-show) |
| 409 | Already discarded, or the order is no longer a no-show |

## Database

Table `food_disposals` (migration 012): `order_id` (unique), `status` (`pending` or `discarded`),
`created_at`, `discarded_at`, `discarded_by`. A check makes sure a `discarded` row always has
`discarded_at` and `discarded_by`, and a `pending` row has neither.

## Tests

```
cd backend && npm test      # API tests always run; database tests need TEST_DB_NAME
cd frontend && npm test
```

The database tests (`backend/test/foodDisposalDb.test.js`) only run against a test database
whose name ends with `_test`, with migrations 001-012 applied.
