const express = require('express');
const pool = require('../db');
const { isValidOrderSignature } = require('../services/paymentLink');
const { verifyLatestPayment } = require('../services/paymentVerify');

const router = express.Router();

// Public endpoint for the page HitPay sends the customer back to. It needs no
// login (the customer may have paid on a different device), so it only
// accepts an order ID signed by the backend and returns a short summary.
router.post('/', async (req, res) => {
    const orderIdText = String(req.body?.order_id ?? '');
    const orderId = Number(orderIdText);

    if (!/^[1-9]\d*$/.test(orderIdText) || !Number.isSafeInteger(orderId) || orderId > 2147483647) {
        return res.status(400).json({ message: 'Invalid order ID' });
    }

    if (!isValidOrderSignature(orderId, req.body?.sig)) {
        return res.status(403).json({ message: 'This payment link is not valid.' });
    }

    try {
        const verified = await verifyLatestPayment(orderId);

        if (!verified.found) {
            return res.status(404).json({ message: 'Payment not found for this order' });
        }

        const orderResult = await pool.query(
            `SELECT o.order_id, o.queue_number, o.total_amount, o.pickup_type,
                    TO_CHAR(o.scheduled_pickup_at AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD"T"HH24:MI:SS') AS scheduled_pickup_at,
                    o.resolution_status,
                    COALESCE((
                        SELECT p.status FROM payments p
                        WHERE p.order_id = o.order_id
                        ORDER BY p.payment_id DESC
                        LIMIT 1
                    ), 'unpaid') AS payment_status
             FROM orders o
             WHERE o.order_id = $1`,
            [orderId]
        );

        const order = orderResult.rows[0];

        if (!order) {
            return res.status(404).json({ message: 'Order not found' });
        }

        return res.json({
            order_id: order.order_id,
            payment_status: order.payment_status,
            queue_number: order.queue_number,
            total_amount: order.total_amount,
            pickup_type: order.pickup_type,
            scheduled_pickup_at: order.scheduled_pickup_at,
            needs_decision: ['open', 'refund_requested'].includes(order.resolution_status)
        });
    } catch (error) {
        console.error('Payment return check failed:', error.message);
        return res.status(500).json({ message: 'Unable to check payment status. Please try again.' });
    }
});

module.exports = router;
