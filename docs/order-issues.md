# Missing and incorrect item reports (Issue #101)

After pickup, customers can report that an item was **missing** or **incorrect**.
Cafeteria staff check the report and fix it. A report never changes the order,
the payment or the customer's no-show record.

## Setup (every teammate)

Run the migration once, after migration 012:

```
psql -U postgres -d campus_cafeteria -f database/migrations/013_order_issues.sql
```

**Required:** the sales pages (Sales statistics, Sales insights, best sellers, admin reports)
read the new views from this migration, so they fail without it.

## Customer

On **Order history**, a picked-up order shows **Problem with your order?**

- **Report an issue** is available for **30 minutes after pickup** (the time staff press
  "Mark as Picked up"). After that the page explains that the time has ended.
- The customer chooses the item, **missing** or **incorrect**, how many, an optional
  description and an optional photo.
- The report shows its status: Sent, Being checked, Waiting for your answer, Resolved, Rejected.
- If staff offer the same item again or a different item, the customer must press
  **Accept** or **Decline**. Nothing is swapped without their answer.

Orders picked up before this change have no pickup time saved, so they cannot be reported.

## Staff

**Order queue → Order issues** (Open / Closed tabs). Each report shows the order, queue number,
customer, item, issue type, quantity, description, photos, time and history.

| Action | When | Result |
| --- | --- | --- |
| Start review | New report | Under review |
| Offer same item again | New / under review | Waiting for customer |
| Offer a different item | New / under review (meal must be available) | Waiting for customer |
| Refund | Any open report | Shows the amount (price paid × quantity). Staff refund **by hand in the HitPay dashboard** |
| Refund done in HitPay | After "Refund" | Resolved |
| Reject | Any open report, **reason required** (5+ characters) | Rejected |

- Customer **accepts** → Resolved. Customer **declines** → back to Under review, and staff choose again.
- Super admins can view reports but not act on them.
- Every change is saved in the report history (`order_issue_events`) and staff actions also in `audit_logs`.

## Rules

- Customers can report only their own orders, only picked-up ones, only items in that order,
  and only within the window. The backend checks all of this; the customer comes from the login.
- One **active** report per item and issue type (missing / incorrect are separate).
  After a report is resolved or rejected, the same item can be reported again **only while the
  window is still open**. Old reports are kept.
- Repeated requests are safe: accepting twice or confirming a refund twice changes nothing.
  If two staff act at once, one wins and the other gets "already closed" or a similar message.
- A report never sets an order to `no_show` and never changes no-show penalties.
- Refunds are **not automatic**. The app records the amount and waits for staff to confirm that
  they refunded it in HitPay (the same approach as payment resolution, migration 010).

## Report window

`order_issue_settings.report_window_minutes` (default **30**, allowed 1–1440). To change it:

```sql
UPDATE order_issue_settings SET report_window_minutes = 45 WHERE setting_id = 1;
```

## Photos (optional)

- JPG, PNG or WebP, up to **3 MB**, up to **3 per report**. The type is checked from the file
  contents, not the name.
- Saved in `backend/private_uploads/order-issues` with random names. This folder is **not**
  public (it is not served by `/uploads`) and is git-ignored.
- Only the customer who reported and cafeteria staff / super admins can open them, through
  `GET /api/order-issues/:issueId/photos/:photoId` with their login.
- Photos can be added while the report is new or under review.

## Sales numbers (agreed rule)

When a report is **resolved** (replacement or different item accepted, or refund confirmed), that
item quantity is **not counted as a successful sale**:

- best sellers and Top Picks ranking, Sales statistics, Sales insights and admin reports use
  the views `order_item_sales` and `order_issue_adjustments` (migration 013);
- sales value goes down by price paid × confirmed quantity;
- order counts do not change (the order still happened);
- open and rejected reports do not change the numbers.

To change this rule later, edit the views in one place.

## API

Customer (student login):

| Method | Path | Body / result |
| --- | --- | --- |
| GET | `/api/order-issues/mine` | `{ issues }` |
| GET | `/api/order-issues/deadlines` | `{ report_window_minutes, orders: [{ order_id, report_until, can_report }] }` |
| POST | `/api/order-issues/orders/:orderId` | `{ order_item_id, issue_type: "missing" \| "incorrect", quantity, description? }` |
| GET | `/api/order-issues/:issueId` | `{ issue }` with `events` |
| POST | `/api/order-issues/:issueId/response` | `{ "answer": "accept" \| "decline" }` |
| POST | `/api/order-issues/:issueId/photos` | image file as the body (`Content-Type: image/jpeg`, `image/png` or `image/webp`) |
| GET | `/api/order-issues/:issueId/photos/:photoId` | the image (customer who reported, or staff) |

Staff:

| Method | Path | Who | Body |
| --- | --- | --- | --- |
| GET | `/api/staff/order-issues?view=active\|closed` | cafeteria staff, super admin | |
| GET | `/api/staff/order-issues/:issueId` | cafeteria staff, super admin | |
| POST | `/api/staff/order-issues/:issueId/actions` | cafeteria staff | `{ "action": "start_review" }`, `{ "action": "offer_replacement", "note"? }`, `{ "action": "offer_alternative", "menu_item_id", "note"? }`, `{ "action": "start_refund", "note"? }`, `{ "action": "confirm_refund", "confirm_refund_done": true }`, `{ "action": "reject", "reason" }` |

Errors: `400` invalid input, `401`/`403` login or role, `404` not found (also for other customers'
orders and reports), `409` not allowed now (window ended, not picked up, already active, wrong status),
`413` photo too large.

## Database (migration 013)

- `orders.picked_up_at` – set when staff mark an order picked up.
- `order_issue_settings` – one row with the report window.
- `order_issues` – the reports. Checks: issue type, quantity > 0, status values, a rejection always
  has a reason, an alternative always names the meal. Unique index: one active report per item and type.
- `order_issue_events` – history of every change.
- `order_issue_photos` – photo file names, type and size (files are on disk, not in the database).
- Views `order_item_issue_totals`, `order_item_sales`, `order_issue_adjustments` – for sales numbers.

## Tests

```
cd backend && npm test      # API tests always run; database tests need TEST_DB_NAME
cd frontend && npm test
```

`backend/test/orderIssuesDb.test.js` needs a test database whose name ends with `_test`, with
migrations 001-013 applied.
