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

async function resolveOrder(client, orderId, actor, input) {
    const isStaff = actor.role === 'cafeteria_staff';
    const allowed = isStaff ? ['slot', 'asap', 'refunded'] : ['slot', 'asap', 'refund'];

    if (!input || !allowed.includes(input.choice)) {
        return fail(400, `Choose one of: ${allowed.join(', ')}.`);
    }

    const orderResult = await client.query(
        `SELECT order_id, user_id, status, pickup_type, resolution_reason, resolution_status
         FROM orders
         WHERE order_id = $1
         FOR UPDATE`,
        [orderId]
    );

    const order = orderResult.rows[0];

    if (!order || (!isStaff && order.user_id !== actor.userId)) {
        return fail(404, 'Order not found.');
    }

    if (order.resolution_status !== 'open' && order.resolution_status !== 'refund_requested') {
        return fail(409, 'This order does not need a pickup decision.');
    }

    if (!isStaff && order.resolution_status !== 'open') {
        return fail(409, 'Your refund request has been sent. Please wait for the cafeteria staff.');
    }

    if (isStaff && order.resolution_status === 'refund_requested' && input.choice !== 'refunded') {
        return fail(409, 'The customer asked for a refund, so this order cannot be sent to the queue.');
    }

    const audit = { reason: order.resolution_reason, by_role: actor.role };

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

    if (input.choice === 'refunded') {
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

    if (input.choice === 'slot') {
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

async function resolvePaymentReview(client, paymentId, staffUserId) {
    const link = await client.query(
        'SELECT order_id FROM payments WHERE payment_id = $1',
        [paymentId]
    );

    if (link.rows.length === 0) {
        return fail(404, 'Payment not found.');
    }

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

async function listPendingResolutions(db) {
    await db.query(`ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS cancellation_reason TEXT`);
    const orders = await db.query(
        `SELECT o.order_id,
                o.total_amount,
                o.status AS order_status,
                o.pickup_type,
                o.resolution_reason,
                o.resolution_status,
                o.cancellation_reason,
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
                TO_CHAR((p.updated_at AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'Asia/Manila', ${ISO}) AS opened_at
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
