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
