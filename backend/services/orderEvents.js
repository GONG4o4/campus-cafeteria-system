// Turns committed order changes into real-time events. Call these helpers only
// AFTER the database transaction has committed. They never throw: a failed
// notification must not turn a successful order or status change into an
// error, because clients always catch up from the REST API.

const pool = require("../db");
const realtime = require("./realtime");

const BOARD_STATUSES = new Set(["pending", "preparing", "ready", "picked_up", "no_show", "cancelled"]);

const orderSnapshotSql = `
    SELECT o.order_id,
           o.user_id,
           o.queue_number,
           o.status,
           o.pickup_type,
           TO_CHAR(o.scheduled_pickup_at AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD"T"HH24:MI:SS') AS scheduled_pickup_at,
           TO_CHAR(o.order_date, 'YYYY-MM-DD') AS order_date,
           o.resolution_status,
           (EXTRACT(EPOCH FROM o.updated_at) * 1000)::bigint AS version,
           EXISTS (
               SELECT 1 FROM payments p
               WHERE p.order_id = o.order_id AND p.status = 'paid'
           ) AS is_paid,
           COALESCE((
               SELECT json_agg(json_build_object('name', m.name, 'quantity', i.quantity) ORDER BY i.order_item_id)
               FROM order_items i
               JOIN menu_items m ON m.menu_item_id = i.menu_item_id
               WHERE i.order_id = o.order_id
           ), '[]'::json) AS items
    FROM orders o`;

async function loadOrderSnapshot(where, params) {
    const result = await pool.query(`${orderSnapshotSql} WHERE ${where}`, params);
    return result.rows[0] || null;
}

function isOnStaffBoard(order) {
    return order.is_paid &&
        (order.resolution_status === null || order.resolution_status === "resolved") &&
        BOARD_STATUSES.has(order.status);
}

function basePayload(order, occurredAt) {
    return {
        order_id: order.order_id,
        reference: `Order #${order.order_id}`,
        queue_number: order.queue_number,
        status: order.status,
        pickup_type: order.pickup_type || "asap",
        scheduled_pickup_at: order.scheduled_pickup_at,
        order_date: order.order_date,
        occurred_at: occurredAt,
    };
}

function staffPayload(order, occurredAt, extra = {}) {
    return {
        ...basePayload(order, occurredAt),
        items: order.items,
        item_count: order.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
        ...extra,
    };
}

function eventId(type, order) {
    return `${type}:${order.order_id}:${order.status}:${order.resolution_status || "none"}:${order.version}`;
}

function safely(label, work) {
    return Promise.resolve()
        .then(work)
        .catch((error) => {
            console.error(`Realtime ${label} failed:`, error.message);
        });
}

// A payment was confirmed and the order joined today's queue.
function emitOrderConfirmed(order) {
    const occurredAt = new Date().toISOString();
    const id = eventId("order.confirmed", order);

    realtime.publish(`user:${order.user_id}`, "order.confirmed", id, basePayload(order, occurredAt));

    if (isOnStaffBoard(order)) {
        realtime.publish("staff", "order.confirmed", id, staffPayload(order, occurredAt));
    }
}

// Any later change. A transition to "ready" is sent as order.ready so the
// customer gets a pickup alert; staff only need their board refreshed.
function emitOrderChanged(order, { actorUserId = null, previousStatus = null } = {}) {
    const occurredAt = new Date().toISOString();
    const type = order.status === "ready" && order.resolution_status !== "open" ? "order.ready" : "order.status_changed";
    const id = eventId(type, order);

    realtime.publish(`user:${order.user_id}`, type, id, {
        ...basePayload(order, occurredAt),
        previous_status: previousStatus,
        resolution_status: order.resolution_status,
    });

    if (order.is_paid) {
        realtime.publish("staff", type, id, staffPayload(order, occurredAt, {
            previous_status: previousStatus,
            resolution_status: order.resolution_status,
            on_board: isOnStaffBoard(order),
            actor_user_id: actorUserId,
        }));
    }
}

// After a payment confirmation transaction commits. outcome is the value
// confirmPayment returned; duplicates ('already_paid', ...) emit nothing.
function notifyPaymentOutcome(paymentRequestId, outcome) {
    if (!["paid", "paid_needs_resolution", "manual_review"].includes(outcome)) {
        return Promise.resolve();
    }

    return safely("payment notification", async () => {
        const order = await loadOrderSnapshot(
            "o.order_id = (SELECT order_id FROM payments WHERE checkout_session_id = $1 LIMIT 1)",
            [paymentRequestId]
        );

        if (!order) return;

        if (outcome === "paid" && order.queue_number !== null) {
            emitOrderConfirmed(order);
        } else {
            emitOrderChanged(order);
        }
    });
}

// After any other committed change to an order (staff status update,
// cancellation, no-show, pickup decision).
function notifyOrderChanged(orderId, options = {}) {
    return safely("order notification", async () => {
        const order = await loadOrderSnapshot("o.order_id = $1", [orderId]);
        if (!order) return;

        // A pickup decision that put a paid order back in the queue is, for the
        // kitchen, a newly confirmed order.
        if (options.requeued && isOnStaffBoard(order) && order.status === "pending") {
            emitOrderConfirmed(order);
            return;
        }

        emitOrderChanged(order, options);
    });
}

module.exports = {
    notifyPaymentOutcome,
    notifyOrderChanged,
    emitOrderConfirmed,
    emitOrderChanged,
    isOnStaffBoard,
};
