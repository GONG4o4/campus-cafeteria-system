// Payment resolution workflow.
//
// A PAID order whose pickup cannot be honoured is flagged by
// services/paymentConfirm.js instead of being changed silently:
//
//   slot_full          the scheduled slot filled up while the order was unpaid
//   time_passed        payment arrived after (scheduled time - prep lead time)
//   paid_after_cancel  the customer cancelled, then the payment still arrived
//
// While the flag is open (resolution_status 'open' or 'refund_requested'):
//   * the order has NO queue number and is NOT in the kitchen queue
//     (the staff order list leaves it out and the status update refuses it)
//   * the original scheduled time is kept (scheduled_pickup_at and
//     requested_pickup_at)
//   * it does not count against any pickup slot
//   * NOTHING moves it automatically. There is no timeout and it is never
//     turned into an ASAP order on its own.
//
// The customer (or a staff member for them) then chooses:
//   slot    another available pickup time today
//   asap    normal queue
//   refund  a refund request. Refunds are done BY HAND in the HitPay
//           dashboard; staff then mark the order as refunded here.
//
// Locks are taken in the same order everywhere (see paymentConfirm.js):
// orders row, payments row, slot lock, queue lock.

const { checkScheduledPickup } = require('./pickupSchedule');
const { placeOrderInTodaysQueue } = require('../utils/queue');

const ISO = `'YYYY-MM-DD"T"HH24:MI:SS'`;

function fail(status, message) {
    return { error: { status, message } };
}

async function writeAudit(client, actorUserId, action, targetType, targetId, details) {
    await client.query(
        `INSERT INTO audit_logs (actor_user_id, action, target_type, target_id, details)
         VALUES ($1, $2, $3, $4, $5)`,
        [actorUserId, action, targetType, targetId, JSON.stringify(details)]
    );
}

// Resolves a flagged order. Must be called inside a transaction.
//
//   actor.role 'student'          the order's own customer. Choices: slot, asap,
//                                 refund. Only while the status is 'open'.
//   actor.role 'cafeteria_staff'  any flagged order, for the customer. Choices:
//                                 slot, asap, refunded (after refunding in HitPay).
//
// input: { choice, time }   time ("HH:MM") is only used for choice 'slot'.
// Returns { error: { status, message } } or { order_id, resolution_status, outcome }.
async function resolveOrder(client, orderId, actor, input) {
    const isStaff = actor.role === 'cafeteria_staff';
    const allowed = isStaff ? ['slot', 'asap', 'refunded'] : ['slot', 'asap', 'refund'];

    if (!input || !allowed.includes(input.choice)) {
        return fail(400, `Choose one of: ${allowed.join(', ')}.`);
    }

    // 1. The orders row first.
    const orderResult = await client.query(
        `SELECT order_id, user_id, status, pickup_type, resolution_reason, resolution_status
         FROM orders
         WHERE order_id = $1
         FOR UPDATE`,
        [orderId]
    );

    const order = orderResult.rows[0];

    // A customer only ever sees their own orders.
    if (!order || (!isStaff && order.user_id !== actor.userId)) {
        return fail(404, 'Order not found.');
    }

    if (order.resolution_status !== 'open' && order.resolution_status !== 'refund_requested') {
        return fail(409, 'This order does not need a pickup decision.');
    }

    if (!isStaff && order.resolution_status !== 'open') {
        return fail(409, 'Your refund request has been sent. Please wait for the cafeteria staff.');
    }

    const audit = { reason: order.resolution_reason, by_role: actor.role };

    // Customer asks for a refund. Nothing else changes.
    if (input.choice === 'refund') {
        await client.query(
            `UPDATE orders
             SET resolution_status = 'refund_requested', updated_at = CURRENT_TIMESTAMP
             WHERE order_id = $1`,
            [orderId]
        );

        await writeAudit(client, actor.userId, 'order_resolution_refund_requested', 'order', orderId, audit);

        return { order_id: orderId, resolution_status: 'refund_requested', outcome: null };
    }

    // Staff recorded that the refund was done by hand in HitPay.
    if (input.choice === 'refunded') {
        // 2. The payments row.
        const payment = await client.query(
            `UPDATE payments
             SET status = 'refunded', updated_at = CURRENT_TIMESTAMP
             WHERE order_id = $1
               AND status = 'paid'
             RETURNING payment_id`,
            [orderId]
        );

        if (payment.rows.length === 0) {
            return fail(409, 'No paid payment was found for this order.');
        }

        await client.query(
            `UPDATE orders
             SET status = 'cancelled',
                 resolution_status = 'resolved',
                 resolution_outcome = 'refunded',
                 resolution_resolved_at = CURRENT_TIMESTAMP,
                 resolution_resolved_by = $2,
                 updated_at = CURRENT_TIMESTAMP
             WHERE order_id = $1`,
            [orderId, actor.userId]
        );

        await writeAudit(client, actor.userId, 'order_resolution_refunded', 'order', orderId, {
            ...audit,
            payment_id: payment.rows[0].payment_id
        });

        return { order_id: orderId, resolution_status: 'resolved', outcome: 'refunded' };
    }

    // Another slot or ASAP: the order enters today's kitchen queue.
    if (input.choice === 'slot') {
        // Validates the time, takes the slot lock and checks the capacity.
        // This order does not count against the slot while it is flagged.
        const slot = await checkScheduledPickup(client, input.time);

        if (slot.error) {
            return fail(409, slot.error);
        }

        await client.query(
            `UPDATE orders
             SET pickup_type = 'scheduled', scheduled_pickup_at = $2
             WHERE order_id = $1`,
            [orderId, slot.scheduledAt]
        );
    } else {
        await client.query(
            `UPDATE orders
             SET pickup_type = 'asap', scheduled_pickup_at = NULL
             WHERE order_id = $1`,
            [orderId]
        );
    }

    const placed = await placeOrderInTodaysQueue(client, orderId);

    await client.query(
        `UPDATE orders
         SET resolution_status = 'resolved',
             resolution_outcome = $2,
             resolution_resolved_at = CURRENT_TIMESTAMP,
             resolution_resolved_by = $3
         WHERE order_id = $1`,
        [orderId, input.choice, actor.userId]
    );

    await writeAudit(client, actor.userId, 'order_resolution_resolved', 'order', orderId, {
        ...audit,
        choice: input.choice,
        queue_number: placed.queueNumber
    });

    return { order_id: orderId, resolution_status: 'resolved', outcome: input.choice };
}

// Staff: a payment that arrived with the wrong amount was refunded by hand in
// HitPay. Closes the manual review. Must be called inside a transaction.
async function resolvePaymentReview(client, paymentId, staffUserId) {
    const link = await client.query(
        'SELECT order_id FROM payments WHERE payment_id = $1',
        [paymentId]
    );

    if (link.rows.length === 0) {
        return fail(404, 'Payment not found.');
    }

    // Same lock order as everywhere else: the orders row, then the payments row.
    await client.query(
        'SELECT order_id FROM orders WHERE order_id = $1 FOR UPDATE',
        [link.rows[0].order_id]
    );

    const updated = await client.query(
        `UPDATE payments
         SET status = 'refunded',
             review_resolved_at = CURRENT_TIMESTAMP,
             review_resolved_by = $2,
             updated_at = CURRENT_TIMESTAMP
         WHERE payment_id = $1
           AND status = 'manual_review'
         RETURNING payment_id, order_id`,
        [paymentId, staffUserId]
    );

    if (updated.rows.length === 0) {
        return fail(409, 'This payment is not waiting for a review.');
    }

    // The order was never confirmed (no queue number). It is closed so it does
    // not keep holding a pickup slot. A refunded order is a cancelled order.
    await client.query(
        `UPDATE orders
         SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
         WHERE order_id = $1
           AND status = 'pending'
           AND queue_number IS NULL`,
        [updated.rows[0].order_id]
    );

    await writeAudit(client, staffUserId, 'payment_review_refunded', 'payment', paymentId, {
        order_id: updated.rows[0].order_id
    });

    return { payment_id: paymentId, order_id: updated.rows[0].order_id, status: 'refunded' };
}

// Staff list: every order that still needs a decision and every payment that
// is waiting for a manual review. No customer names or contact details.
// checkout_session_id is the HitPay payment request ID, needed to find the
// payment in the HitPay dashboard when refunding.
async function listPendingResolutions(db) {
    const orders = await db.query(
        `SELECT o.order_id,
                o.total_amount,
                o.status AS order_status,
                o.pickup_type,
                o.resolution_reason,
                o.resolution_status,
                TO_CHAR(o.requested_pickup_at AT TIME ZONE 'Asia/Manila', ${ISO}) AS requested_pickup_at,
                TO_CHAR(o.resolution_opened_at AT TIME ZONE 'Asia/Manila', ${ISO}) AS opened_at,
                p.checkout_session_id,
                p.reference_number,
                COALESCE((
                    SELECT json_agg(json_build_object(
                        'name', m.name,
                        'quantity', i.quantity,
                        'subtotal', i.subtotal
                    ) ORDER BY i.order_item_id)
                    FROM order_items i
                    JOIN menu_items m ON m.menu_item_id = i.menu_item_id
                    WHERE i.order_id = o.order_id
                ), '[]'::json) AS items
         FROM orders o
         LEFT JOIN LATERAL (
             SELECT checkout_session_id, reference_number
             FROM payments
             WHERE order_id = o.order_id AND status = 'paid'
             ORDER BY payment_id DESC
             LIMIT 1
         ) p ON true
         WHERE o.resolution_status IN ('open', 'refund_requested')
         ORDER BY (o.resolution_status = 'refund_requested') DESC, o.resolution_opened_at ASC`
    );

    const reviews = await db.query(
        `SELECT p.payment_id,
                p.order_id,
                p.amount AS expected_amount,
                p.received_amount,
                p.review_reason,
                p.checkout_session_id,
                p.reference_number,
                TO_CHAR(p.updated_at, ${ISO}) AS opened_at
         FROM payments p
         WHERE p.status = 'manual_review'
         ORDER BY p.updated_at ASC`
    );

    return { orders: orders.rows, payment_reviews: reviews.rows };
}

module.exports = {
    resolveOrder,
    resolvePaymentReview,
    listPendingResolutions
};
