const pool = require('../db');
const { getPaymentRequest } = require('./hitpay');
const { confirmPayment, COMMITTED_RESULTS } = require('./paymentConfirm');
const { runInTransaction } = require('../utils/transaction');
const { notifyPaymentOutcome } = require('./orderEvents');

// Asks HitPay whether the latest payment for an order is completed and records
// it if so. Used when the customer returns from HitPay, as a fallback for
// the webhook. Pass userId to limit the lookup to that customer's orders.
// Returns { found: false } or { found: true, outcome } where outcome is
// 'pending', 'paid', 'paid_needs_resolution', 'manual_review',
// 'already_paid', 'already_handled', 'not_found', or another payment status.
async function verifyLatestPayment(orderId, userId = null) {
    const params = [orderId];
    let ownerFilter = '';

    if (userId !== null) {
        params.push(userId);
        ownerFilter = 'AND o.user_id = $2';
    }

    const paymentResult = await pool.query(
        `SELECT p.checkout_session_id, p.status
         FROM payments p
         JOIN orders o ON o.order_id = p.order_id
         WHERE o.order_id = $1 ${ownerFilter}
         ORDER BY p.payment_id DESC
         LIMIT 1`,
        params
    );

    if (paymentResult.rows.length === 0) {
        return { found: false };
    }

    const payment = paymentResult.rows[0];

    if (payment.status !== 'pending') {
        return { found: true, outcome: payment.status };
    }

    const hitpayPayment = await getPaymentRequest(payment.checkout_session_id);

    if (hitpayPayment.status !== 'completed') {
        return { found: true, outcome: 'pending' };
    }

    const outcome = await runInTransaction(pool, async (client) => {
        const result = await confirmPayment(
            client,
            payment.checkout_session_id,
            hitpayPayment.amount,
            `verify_${payment.checkout_session_id}`.slice(0, 150),
            hitpayPayment.currency ?? null
        );

        return { commit: COMMITTED_RESULTS.includes(result), value: result };
    });

    notifyPaymentOutcome(payment.checkout_session_id, outcome);

    return { found: true, outcome };
}

module.exports = { verifyLatestPayment };
