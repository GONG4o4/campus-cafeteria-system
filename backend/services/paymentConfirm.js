const { placeOrderInTodaysQueue } = require('../utils/queue');
const { checkPickupAtPayment } = require('./pickupSchedule');

// Records a HitPay payment. Used by both the webhook and the "verify payment"
// check, so the result is the same no matter which one runs first.
// The caller must already have started a transaction (BEGIN) on this client.
//
// Returns one of:
//   'not_found'              no payment with this HitPay ID. Nothing changed.
//   'already_paid'           duplicate / retried event. Nothing changed.
//   'already_handled'        payment is already in manual review or refunded.
//                            Nothing changed.
//   'manual_review'          the amount HitPay reported does not match the
//                            order. The payment is RECORDED as manual_review
//                            (not lost) and the order is not confirmed.
//                            Staff must check it in HitPay.
//   'paid'                   payment recorded, order confirmed, queue number given.
//   'paid_needs_resolution'  payment recorded, but the pickup cannot be
//                            honoured. The order is flagged for resolution
//                            (slot_full, time_passed or paid_after_cancel),
//                            gets NO queue number and stays out of the kitchen
//                            queue until the customer or staff resolves it.
//                            See services/orderResolution.js.
//
// The caller must COMMIT for 'paid', 'paid_needs_resolution' and
// 'manual_review' (all three record something), and may ROLLBACK for the rest.
//
// LOCK ORDER (keeps the cancel route and this function from deadlocking):
//   1. the orders row   2. the payments row   3. the slot lock   4. the queue lock
// PATCH /api/orders/:id/cancel takes the orders row first and then the payments
// row, so both always lock in the same order. Anything new that locks several
// of these must keep this order.
const COMMITTED_RESULTS = ['paid', 'paid_needs_resolution', 'manual_review'];

function receivedAmountOrNull(paidAmount) {
    const amount = Number(paidAmount);

    // numeric(10,2) holds up to 99,999,999.99
    if (paidAmount === null || paidAmount === undefined || paidAmount === '' ||
        !Number.isFinite(amount) || Math.abs(amount) >= 1e8) {
        return null;
    }

    return amount.toFixed(2);
}

async function confirmPayment(client, paymentRequestId, paidAmount, eventId) {
    // Find the order without locking anything, so the order can be locked first.
    const link = await client.query(
        'SELECT order_id FROM payments WHERE checkout_session_id = $1',
        [paymentRequestId]
    );

    if (link.rows.length === 0) {
        return 'not_found';
    }

    const orderResult = await client.query(
        `SELECT order_id, status
         FROM orders
         WHERE order_id = $1
         FOR UPDATE`,
        [link.rows[0].order_id]
    );

    const order = orderResult.rows[0];

    if (!order) {
        return 'not_found';
    }

    const paymentResult = await client.query(
        'SELECT * FROM payments WHERE checkout_session_id = $1 FOR UPDATE',
        [paymentRequestId]
    );

    if (paymentResult.rows.length === 0) {
        return 'not_found';
    }

    const payment = paymentResult.rows[0];

    if (payment.status === 'paid') {
        return 'already_paid';
    }

    if (payment.status === 'manual_review' || payment.status === 'refunded') {
        return 'already_handled';
    }

    if (Number(paidAmount) !== Number(payment.amount)) {
        console.error(`Amount mismatch: expected ${payment.amount}, got ${paidAmount}`);

        // Money may have been taken, so this is recorded instead of dropped.
        await client.query(
            `UPDATE payments
             SET status = 'manual_review',
                 review_reason = 'amount_mismatch',
                 received_amount = $1,
                 last_webhook_event_id = $2,
                 updated_at = CURRENT_TIMESTAMP
             WHERE payment_id = $3`,
            [receivedAmountOrNull(paidAmount), eventId, payment.payment_id]
        );

        await client.query(
            `INSERT INTO audit_logs (actor_user_id, action, target_type, target_id, details)
             VALUES (NULL, 'payment_manual_review', 'payment', $1, $2)`,
            [
                payment.payment_id,
                JSON.stringify({
                    order_id: order.order_id,
                    reason: 'amount_mismatch',
                    expected_amount: String(payment.amount),
                    received_amount: receivedAmountOrNull(paidAmount)
                })
            ]
        );

        return 'manual_review';
    }

    // Why the pickup cannot be honoured, if it cannot. A cancelled order comes
    // first: the customer cancelled, so the order is never brought back by a
    // payment. The customer decides what happens (paid_after_cancel).
    // Otherwise a scheduled order is checked against the prep cut-off and the
    // slot capacity (takes the slot lock, held until this transaction ends).
    let reason = null;

    if (order.status === 'cancelled') {
        reason = 'paid_after_cancel';
    } else {
        reason = (await checkPickupAtPayment(client, order.order_id)).reason;
    }

    await client.query(
        `UPDATE payments
         SET status = 'paid', last_webhook_event_id = $1, updated_at = CURRENT_TIMESTAMP
         WHERE payment_id = $2`,
        [eventId, payment.payment_id]
    );

    if (reason) {
        // The original scheduled time is kept in scheduled_pickup_at and copied
        // to requested_pickup_at. Nothing about the pickup is changed here.
        await client.query(
            `UPDATE orders
             SET resolution_reason = $2,
                 resolution_status = 'open',
                 resolution_opened_at = CURRENT_TIMESTAMP,
                 requested_pickup_at = CASE WHEN pickup_type = 'scheduled' THEN scheduled_pickup_at END,
                 updated_at = CURRENT_TIMESTAMP
             WHERE order_id = $1`,
            [order.order_id, reason]
        );

        await client.query(
            `INSERT INTO audit_logs (actor_user_id, action, target_type, target_id, details)
             VALUES (NULL, 'order_resolution_opened', 'order', $1, $2)`,
            [order.order_id, JSON.stringify({ reason, payment_id: payment.payment_id })]
        );

        console.warn(`Order ${order.order_id}: paid, but needs resolution (${reason}).`);
        return 'paid_needs_resolution';
    }

    // Today's queue number (and order_date, see utils/queue.js).
    await placeOrderInTodaysQueue(client, order.order_id);

    return 'paid';
}

module.exports = {
    confirmPayment,
    COMMITTED_RESULTS
};
