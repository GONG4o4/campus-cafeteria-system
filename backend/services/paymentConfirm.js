const { placeOrderInTodaysQueue } = require('../utils/queue');
const { checkPickupAtPayment } = require('./pickupSchedule');

const COMMITTED_RESULTS = ['paid', 'paid_needs_resolution', 'manual_review'];

function receivedAmountOrNull(paidAmount) {
    const amount = Number(paidAmount);

    if (paidAmount === null || paidAmount === undefined || paidAmount === '' ||
        !Number.isFinite(amount) || Math.abs(amount) >= 1e8) {
        return null;
    }

    return amount.toFixed(2);
}

function parseCents(value) {
    if (value === null || value === undefined || value === '') {
        return null;
    }

    const text = String(value).trim();
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(text)) {
        return null;
    }

    const [whole, fraction = ''] = text.split('.');
    return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
}

async function confirmPayment(client, paymentRequestId, paidAmount, eventId, paidCurrency = null) {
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

    const expectedCurrency = String(payment.currency || process.env.HITPAY_CURRENCY || 'PHP').trim().toUpperCase();
    if (paidCurrency !== null && paidCurrency !== undefined) {
        const reportedCurrency = String(paidCurrency).trim().toUpperCase();
        if (!reportedCurrency || reportedCurrency !== expectedCurrency) {
            console.error(`Currency mismatch: expected ${expectedCurrency}, got ${paidCurrency}`);

            await client.query(
                `UPDATE payments
                 SET status = 'manual_review',
                     review_reason = 'currency_mismatch',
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
                        reason: 'currency_mismatch',
                        expected_currency: expectedCurrency,
                        received_currency: String(paidCurrency),
                        expected_amount: String(payment.amount),
                        received_amount: receivedAmountOrNull(paidAmount)
                    })
                ]
            );

            return 'manual_review';
        }
    }

    const paidCents = parseCents(paidAmount);
    const expectedCents = parseCents(payment.amount);

    if (paidCents === null || expectedCents === null || paidCents !== expectedCents) {
        console.error(`Amount mismatch: expected ${payment.amount}, got ${paidAmount}`);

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

    await placeOrderInTodaysQueue(client, order.order_id);

    return 'paid';
}

module.exports = {
    confirmPayment,
    COMMITTED_RESULTS
};
