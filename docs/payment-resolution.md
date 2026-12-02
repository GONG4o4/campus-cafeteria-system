# Payment resolution workflow

Follow-up to PR #99 (issue #96, scheduled pickup). It covers what happens when a
**payment arrives but the order cannot go to the kitchen as planned**, plus the
payment safety fixes found in the audit.

Setup (after migration 009, safe to run more than once):

```powershell
psql -U postgres -d campus_cafeteria -f database/migrations/010_payment_resolution.sql
```

Migration 010 adds the `orders.resolution_*` columns and `orders.requested_pickup_at`,
the `payments` statuses `manual_review` and `refunded` (+ review columns), and sets
the no-show policy to 15 + 5 minutes (only if it still has the 30 / 15 placeholders).
Nothing is deleted. Existing orders get `NULL` in every new column.

## Why

The HitPay payment request has no expiry we can rely on, so a customer can pay at any
time. Three things can then be wrong **after the money is already taken**:

| Reason | Meaning |
|---|---|
| `slot_full` | The scheduled slot filled up while the order was unpaid (unpaid holds last 60 minutes). |
| `time_passed` | The payment arrived after the preparation cut-off: `scheduled time - prep_lead_minutes` (the existing setting, no new value). |
| `paid_after_cancel` | The customer cancelled the order, then the payment still arrived. |
| `customer_cancelled` | The customer requested cancellation of an already-paid `pending` order (`resolution_status = 'refund_requested'`). |

The payment is always recorded. The pickup is **never changed silently**.

## What happens to a flagged order

`confirmPayment` (`services/paymentConfirm.js`) returns `paid_needs_resolution`:

- `orders.resolution_reason` = the reason, `resolution_status` = `open`,
  `resolution_opened_at` set.
- The original scheduled time stays in `scheduled_pickup_at` and is copied to
  `requested_pickup_at`.
- **No queue number** is given and the order is **not in the kitchen queue**:
  `GET /api/staff/orders` leaves it out and `PATCH /api/staff/orders/:id/status`
  refuses it (`409`). A `paid_after_cancel` order keeps status `cancelled` and is
  **not revived**.
- It does not count against any pickup slot.
- **Nothing moves it automatically.** There is no timeout and it is never turned
  into an ASAP order on its own. Only the customer or a staff member can resolve it.
- The customer cannot cancel it with the normal cancel button (`409`): they choose below.

Reason priority: `paid_after_cancel` first, then `time_passed`, then `slot_full`.

## Resolving it

`resolution_status`: `open` → `refund_requested` or `resolved`.
`resolution_outcome` (when resolved): `slot`, `asap` or `refunded`.

| Choice | Who | Effect |
|---|---|---|
| `slot` + `time` | customer, staff | Another open pickup time **today**. Validated and capacity-checked under the slot lock (the same rules as a new booking). The order enters today's queue and gets a queue number. |
| `asap` | customer, staff | Normal queue, no scheduled time. Gets a queue number. |
| `refund` | customer | Refund **request**. Status becomes `refund_requested`. Still outside the queue. The customer cannot change their mind while it is pending. |
| `refunded` | staff | Staff **already refunded the payment by hand in the HitPay dashboard** and record it. Payment becomes `refunded`, the order `cancelled`. |

**Refunds stay manual.** The app never calls a HitPay refund API. The staff screen
shows the HitPay payment request ID so staff can find the payment, and the
"Record refund" button needs a confirmation ("I already refunded this payment in the
HitPay dashboard"), which the backend also requires (`confirm_refund_done: true`).

The original requested time is kept in `requested_pickup_at` after resolution.
Every step writes an `audit_logs` row (`order_resolution_opened`,
`order_resolution_resolved`, `order_resolution_refund_requested`,
`order_resolution_refunded`).

## Amount mismatch → manual review

If the amount HitPay reports differs from the order, the payment used to be dropped
(the webhook answered `400` and HitPay kept retrying). Now `confirmPayment` records
it:

- `payments.status = 'manual_review'`, `review_reason = 'amount_mismatch'`,
  `received_amount` = what HitPay reported (if readable), audit log
  `payment_manual_review`.
- The order is **not** confirmed (no queue number).
- The webhook answers **`200`** (received, recorded) so HitPay stops retrying.
  Duplicates change nothing (`already_handled`).
- Staff see it in the "Needs attention" list and close it with
  `POST /api/staff/payments/:id/review-resolution` after refunding by hand.
  The payment becomes `refunded` and the unconfirmed order is cancelled.

There is no "accept the payment anyway" action: the only outcome is a refund. If
accepting an over/under-payment should be possible, that is a business rule for the
owner to decide.

## Cross-midnight queue number fix

Queue numbers are unique per `(order_date, queue_number)` and are given **when the
payment is confirmed**, from **today's** counter. An order placed before midnight and
paid after it kept yesterday's `order_date`, so its new number could collide with a
number already used yesterday (`23505`, payment unconfirmed). Now, when an order
enters the queue (`placeOrderInTodaysQueue` in `utils/queue.js`), `order_date` is set to
the day it entered the queue. For an order paid on the day it was placed nothing changes.
Yesterday's orders are untouched. Reports that group by `order_date` count such an
order on the day it entered the queue.

## Locking (cancel and confirm no longer deadlock)

The customer cancel route locked the order and then the payment; payment
confirmation locked the payment and then the order. Run together they could
deadlock. Everything now locks in one fixed order:

1. the `orders` row  2. the `payments` row  3. the slot advisory lock (`34035`)
4. the queue advisory lock (`34034`)

`utils/transaction.js` (`runInTransaction`) additionally re-runs a whole transaction
(up to 3 times) if PostgreSQL still reports a deadlock (`40P01`) or serialization
failure (`40001`). Keep this order in any new code that locks several of them.

## API

### Customer

`POST /api/orders/:id/resolution` (`student`, own orders only)

```json
{ "choice": "slot", "time": "10:30" }
{ "choice": "asap" }
{ "choice": "refund" }
```

Returns `{ "order_id", "resolution_status", "outcome" }`. `409` when the order does
not need a decision, the refund is already requested, or the chosen slot is full /
not bookable. `404` for someone else's order. Unknown keys → `400`.

The order payloads (`GET /api/orders`, `GET /api/orders/:id`) now include
`resolution_reason`, `resolution_status`, `resolution_outcome` and
`requested_pickup_at` (Asia/Manila time). `POST /api/orders/:id/verify-payment`
returns `{ "payment_status": "paid", "resolution_status": "open" }` for a flagged
order and `{ "payment_status": "manual_review" }` for a mismatch.

### Staff (`cafeteria_staff`; `super_admin` can only view)

- `GET /api/staff/resolutions` → `{ "orders": [...], "payment_reviews": [...] }`.
  No customer names or contact details, only what is needed to act (order, reason,
  requested time, items, HitPay payment request ID).
- `POST /api/staff/orders/:id/resolution` with `{ "choice": "slot", "time" }`,
  `{ "choice": "asap" }` or `{ "choice": "refunded", "confirm_refund_done": true }`.
- `POST /api/staff/payments/:id/review-resolution` with `{ "confirm_refund_done": true }`.

## Screens

- **Customer:** a yellow "Action needed" notice with the three choices, in Order
  history and on the payment success page. The order shows "Action needed" instead of a
  queue number. Manual review shows a "Payment received, staff will check it" message.
- **Staff:** a "Needs attention (n)" panel at the top of the Order queue, and a
  count badge on the "Order queue" menu link (checked when the layout opens and every
  minute). Flagged orders are not in the queue cards.

## Staff confirmation before a no-show (food disposal)

See [no-show-penalties.md](no-show-penalties.md): recording a no-show needs
`{ "confirm_no_show": true }`. The food is then pending until staff confirm it was
thrown away (two separate steps, see [food-disposal.md](food-disposal.md), issue #98).
The earlier one-checkbox `confirm_disposal` step was replaced.

## Limitations

- **No email / SMS / push.** The "notification" is an in-app notice that appears
  wherever the order is shown, until it is resolved. A customer who never opens the
  app will not see it, and nothing expires it.
- **Paid `pending` cancellation requests (`customer_cancelled`, migration 014):** When a customer clicks **Request cancellation** on a paid `pending` order (before preparation starts), `PATCH /api/orders/:id/cancel` sets `resolution_reason = 'customer_cancelled'` and `resolution_status = 'refund_requested'` instead of cancelling directly. The order leaves the kitchen queue and appears in Staff "Needs attention" so staff can refund it manually in HitPay and close it.
- `verify-payment` only asks HitPay while the payment is `pending`. A payment for
  an order that was cancelled first is picked up by the **webhook** (the normal path
  in production). On a machine HitPay cannot reach (localhost) it is not picked up.
- HitPay's `expiry_date` is not used: the documentation ties it to repeated payments
  and does not describe the behaviour. The 60-minute hold and the checks above are what
  protect the schedule.
- Refunds, and closing a manual review, are recorded by hand. A refund done in HitPay
  but not recorded here leaves the order open.
