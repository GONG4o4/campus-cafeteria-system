# Real-time order events (Issues #108 and #109)

Customers and cafeteria staff see order activity without refreshing. The
backend pushes events over **Server-Sent Events (SSE)**; the frontend listens
and refetches from the REST API whenever it reconnects.

## Why SSE instead of Socket.IO

Events only flow server → browser, so SSE fits and needs **no new packages**
on either side (plain Express response + `fetch` streaming). It runs through
Render and Vercel unchanged. Moving to Socket.IO later only means swapping
`backend/services/realtime.js` and `frontend/src/realtime/orderEventStream.js`;
event names and payloads stay the same.

## Endpoint

`GET /api/realtime/orders` with `Authorization: Bearer <JWT>` (the same token
as every other request; never in the URL).

| Account            | Result                                   |
|--------------------|------------------------------------------|
| No / invalid / expired token | `401`                          |
| Deactivated account | `403` (existing auth middleware)        |
| `student`          | Stream of **their own** orders only      |
| `cafeteria_staff`  | Stream of every order on the staff board |
| Any other role     | `403`                                    |
| 6th open stream for one account | `429`                       |

Channels are chosen by the server from the verified token
(`user:<user_id>` or `staff`); the client cannot pick or join one. The stream
closes when the JWT expires; the client then gets `401` and stops.

The server sends `retry: 5000`, a `ready` event on connect and a `: ping`
comment every 25 s.

## Events

Every event has an SSE `id` that identifies the persisted change
(`<type>:<order_id>:<status>:<resolution_status>:<updated_at ms>`). The server
drops repeats of the same id and the client ignores ids it has already seen, so
retried webhooks or requests never notify twice.

### `order.confirmed`
Sent once the payment is confirmed **and** the order has a queue number
(after the payment transaction commits). Unpaid/pending-payment orders send
nothing: they are not confirmed and the kitchen does not see them.
Also sent to staff when a pickup decision puts a paid order back in the queue.

Customer payload:
```json
{ "order_id": 42, "reference": "Order #42", "queue_number": 7, "status": "pending",
  "pickup_type": "asap", "scheduled_pickup_at": null, "order_date": "2026-12-07",
  "occurred_at": "2026-12-07T15:30:00.000Z" }
```
Staff payload adds `items: [{ "name", "quantity" }]` and `item_count`.

### `order.ready`
Sent after a staff member's `preparing → ready` update commits. The customer
gets a pickup alert; staff boards refresh silently (no alert, so the staff
member who clicked is not notified about their own action). Adds
`previous_status`, `resolution_status`; staff copy adds `actor_user_id` and
`on_board`.

### `order.status_changed`
Any other committed change: `preparing`, `picked_up`, `cancelled`, `no_show`,
a payment sent to manual review, a pickup decision opened or resolved. Same
fields as `order.ready`. Staff only receive changes for paid orders.

No event contains tokens, passwords, emails, payment IDs or amounts.

## When events are emitted

All calls happen **after** the database commit and never throw, so a failed
notification can't break ordering or status updates:

| Where | Event |
|-------|-------|
| `routes/payments.js` webhook, `services/paymentVerify.js` return check | `order.confirmed` (or `status_changed` for manual review / needs decision) |
| `PATCH /api/staff/orders/:id/status` | `order.ready` / `order.status_changed` |
| `POST /api/staff/orders/:id/no-show`, cancel, pickup decisions, payment review | `order.status_changed` (or `order.confirmed` to staff when re-queued) |

Rolled-back transactions and invalid transitions return before the notify
call, so they emit nothing.

## Frontend

- `realtime/orderEventStream.js` – one shared connection, started in `App.jsx`
  on sign-in and stopped on sign-out or account change. Exponential backoff
  (1 s → 30 s), reconnects immediately when the browser comes back online,
  treats 60 s of silence as a dead connection.
- `hooks/useOrderEvents.js` – `useOrderEvents`, `useLiveRefresh`,
  `useStreamState`. Subscriptions are removed on unmount.
- `components/LiveOrderNotifications.jsx` – toasts (confirmation = green,
  ready = red and announced assertively, new order for staff = blue),
  screen-reader live regions, and a small "reconnecting / offline" pill.
  Browser notifications show only if the site already has permission and the
  tab is hidden; the app never asks for permission.
- Pages that refetch live: Order History, Order Confirmation, Staff Order
  Queue, Staff Dashboard, and the staff "needs attention" badge. Each
  refetches after every reconnect, so missed events are caught up from REST.
  The Staff Dashboard keeps its 10-second polling as a fallback.

## Deployment

- No new environment variables. CORS already allows the `Authorization`
  header for `CORS_ORIGINS`.
- Render web services support long-lived HTTP responses; the 25-second ping
  keeps idle proxies from closing the stream. Behind nginx, the response sets
  `X-Accel-Buffering: no`; don't enable gzip for `text/event-stream`.
- **Single instance only.** Connections are kept in memory. If the API ever
  runs on more than one instance, publish through a shared broker (Redis
  pub/sub, or Postgres `LISTEN/NOTIFY` on a direct, non-pooled connection)
  so every instance can deliver to its own clients.

## Tests run for this change

Run outside the repo (the team removed test scripts in #106), against the real
modules with a stubbed database:

- Customer A gets their confirmation; Customer B never sees it.
- Staff get new orders with items; customer payload stays minimal.
- Duplicate webhook / `already_paid` / missing payment emit nothing.
- `ready` reaches the customer as `order.ready`; all staff boards update.
- Unpaid cancellation reaches only the customer.
- Database failure in the notifier never throws.
- No token → 401, admin → 403, expired token closes the stream, 6th stream → 429.
- Disconnects are cleaned up.
- Client: header auth, chunked/CRLF parsing, duplicate + unknown events
  dropped, reconnect triggers a catch-up resync, offline state, logout removes
  listeners, 401 stops retrying.
