const crypto = require('crypto');

// Signs the order ID that goes into HitPay's redirect URL, so the payment
// success page can check one order's payment without a login (for example
// when the customer paid on their phone, which is not logged in), while
// nobody can look up other orders by changing the number in the address.
function getSecret() {
    const secret = (process.env.PAYMENT_LINK_SECRET || process.env.JWT_SECRET || '').trim();

    if (!secret) {
        throw new Error('PAYMENT_LINK_SECRET (or JWT_SECRET) is missing in .env');
    }

    return secret;
}

function signOrderId(orderId) {
    return crypto
        .createHmac('sha256', getSecret())
        .update(`payment-return:${orderId}`)
        .digest('hex');
}

function isValidOrderSignature(orderId, signature) {
    if (typeof signature !== 'string' || !/^[0-9a-f]{64}$/i.test(signature)) {
        return false;
    }

    const expected = Buffer.from(signOrderId(orderId), 'hex');
    const received = Buffer.from(signature, 'hex');

    return expected.length === received.length && crypto.timingSafeEqual(expected, received);
}

function buildPaymentReturnUrl(orderId) {
    const clientUrl = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '');

    return `${clientUrl}/payment/success?order_id=${orderId}&sig=${signOrderId(orderId)}`;
}

module.exports = {
    signOrderId,
    isValidOrderSignature,
    buildPaymentReturnUrl
};
