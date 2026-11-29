async function assignQueueNumber(client, orderDate) {
    await client.query("SELECT pg_advisory_xact_lock(34034, 1)");

    const queueResult = await client.query(
        `SELECT COALESCE(MAX(queue_number), 0) + 1 AS next_number 
         FROM orders 
         WHERE order_date = $1::date`,
        [orderDate]
    );

    return Number(queueResult.rows[0].next_number);
}

// Puts a paid order into TODAY's kitchen queue: gives it the next queue number
// of today and sets status 'pending'. Must be called inside a transaction.
//
// order_date moves to today as well, because orders are unique on
// (order_date, queue_number). For an order paid on the day it was placed
// nothing changes. For an order placed before midnight and paid after it, the
// order joins the day it entered the queue instead of colliding with a number
// that was already used on the day it was placed.
async function placeOrderInTodaysQueue(client, orderId) {
    const dateResult = await client.query(
        `SELECT TO_CHAR((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::date, 'YYYY-MM-DD') AS order_date`
    );
    const orderDate = dateResult.rows[0].order_date;

    const queueNumber = await assignQueueNumber(client, orderDate);

    await client.query(
        `UPDATE orders
         SET queue_number = $1, order_date = $2::date, status = 'pending', updated_at = CURRENT_TIMESTAMP
         WHERE order_id = $3`,
        [queueNumber, orderDate, orderId]
    );

    return { queueNumber, orderDate };
}

module.exports = {
    assignQueueNumber,
    placeOrderInTodaysQueue
};
