const express = require('express');
const pool = require('../db');
const { verifyWebhookSignature } = require('../services/hitpay');
const { confirmPayment, COMMITTED_RESULTS } = require('../services/paymentConfirm');
const { runInTransaction } = require('../utils/transaction');
const { notifyPaymentOutcome } = require('../services/orderEvents');

const router = express.Router();

router.post('/webhook', async (req, res) => {
    const signatureHeader = req.get('Hitpay-Signature');
    const webhookSalt = process.env.HITPAY_WEBHOOK_SALT || process.env.HITPAY_SALT;

    if (!webhookSalt) {
        console.error('Webhook salt is not configured.');
        return res.status(500).send('Webhook configuration error');
    }

    if (!signatureHeader || !Buffer.isBuffer(req.body) || req.body.length === 0) {
        return res.status(400).send('Missing signature or body');
    }

    const isValid = verifyWebhookSignature(req.body, signatureHeader, webhookSalt);

    if (!isValid) {
        console.error('Invalid HitPay webhook signature');
        return res.status(400).send('Invalid signature');
    }

    let event;
    try {
        event = JSON.parse(req.body.toString('utf8'));
    } catch (error) {
        return res.status(400).send('Invalid JSON payload');
    }

    const eventObject = req.get('Hitpay-Event-Object');
    const paymentRequestId = typeof event?.id === 'string' ? event.id.trim() : '';
    const eventId = `webhook_${paymentRequestId}_${event?.updated_at || event?.status || 'completed'}`.slice(0, 150);

    if (eventObject !== 'payment_request' || event.status !== 'completed' || !paymentRequestId) {
        return res.status(200).send('Event ignored: not a completed payment request');
    }

    try {
        const result = await runInTransaction(pool, async (client) => {
            const outcome = await confirmPayment(
                client,
                paymentRequestId,
                event.amount,
                eventId,
                event.currency ?? null
            );

            return { commit: COMMITTED_RESULTS.includes(outcome), value: outcome };
        });

        notifyPaymentOutcome(paymentRequestId, result);

        if (result === 'paid' || result === 'paid_needs_resolution') {
            return res.status(200).send('Payment processed successfully');
        }

        if (result === 'manual_review') {
            return res.status(200).send('Payment recorded for manual review');
        }

        if (result === 'already_paid' || result === 'already_handled') {
            return res.status(200).send('Already processed');
        }

        return res.status(404).send('Payment record not found');
    } catch (error) {
        console.error('Webhook processing failed:', error.message);
        return res.status(500).send('Internal server error');
    }
});

module.exports = router;
