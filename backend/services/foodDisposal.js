// Staff-confirmed food disposal for no-show orders (issue #98). Table: food_disposals (migration 012).
//
// Step 1: markOrderNoShow (services/noShow.js) calls createPendingDisposal in
//         the same transaction, so every no-show order starts as 'pending'.
// Step 2: staff throw the food away and call confirmDiscarded. The row becomes
//         'discarded' with who and when, and cannot be changed by staff again.
//
// Prepared no-show meals are never resold, given away or returned to the menu.
// Nothing here changes the order status or the customer's no-show history.

const TIME_FORMAT = `'YYYY-MM-DD"T"HH24:MI:SS'`;

// Called inside the no-show transaction. ON CONFLICT keeps it to one row per order.
async function createPendingDisposal(client, orderId) {
    await client.query(
        `INSERT INTO food_disposals (order_id, status)
         VALUES ($1, 'pending')
         ON CONFLICT (order_id) DO NOTHING`,
        [orderId]
    );
}

const listSelect = `
    SELECT d.order_id,
           d.status,
           o.queue_number,
           TO_CHAR(o.order_date, 'YYYY-MM-DD') AS order_date,
           TO_CHAR(n.recorded_at, ${TIME_FORMAT}) AS no_show_recorded_at,
           TO_CHAR(d.discarded_at, ${TIME_FORMAT}) AS discarded_at,
           d.discarded_by,
           NULLIF(TRIM(CONCAT(s.fname, ' ', s.lname)), '') AS discarded_by_name,
           COALESCE((
               SELECT json_agg(json_build_object(
                   'menu_item_id', oi.menu_item_id,
                   'name', mi.name,
                   'quantity', oi.quantity,
                   'unit_price', oi.unit_price,
                   'subtotal', oi.subtotal
               ) ORDER BY oi.order_item_id)
               FROM order_items oi
               JOIN menu_items mi ON mi.menu_item_id = oi.menu_item_id
               WHERE oi.order_id = d.order_id
           ), '[]'::json) AS items,
           COALESCE((SELECT SUM(oi.quantity) FROM order_items oi WHERE oi.order_id = d.order_id), 0)::int AS total_quantity,
           COALESCE((SELECT SUM(oi.subtotal) FROM order_items oi WHERE oi.order_id = d.order_id), 0)::numeric(12,2)::text AS total_value
    FROM food_disposals d
    JOIN orders o ON o.order_id = d.order_id
    LEFT JOIN no_show_records n ON n.order_id = d.order_id
    LEFT JOIN users s ON s.user_id = d.discarded_by`;

// status: 'pending' (oldest first, so the longest-waiting food is on top)
//      or 'discarded' (newest first, latest 50)
async function listDisposals(db, status) {
    const query = status === "pending"
        ? `${listSelect} WHERE d.status = 'pending' ORDER BY d.created_at ASC, d.order_id ASC`
        : `${listSelect} WHERE d.status = 'discarded' ORDER BY d.discarded_at DESC, d.order_id DESC LIMIT 50`;

    const result = await db.query(query);
    return result.rows;
}

// Totals for food-waste reports. Only food whose disposal was confirmed counts,
// and the value uses the prices saved with the order (order_items.subtotal).
async function getWasteSummary(db) {
    const result = await db.query(
        `SELECT
             COUNT(*) FILTER (WHERE d.status = 'pending')::int AS pending_orders,
             COUNT(*) FILTER (WHERE d.status = 'discarded')::int AS discarded_orders,
             COALESCE(SUM(t.quantity) FILTER (WHERE d.status = 'discarded'), 0)::int AS discarded_quantity,
             COALESCE(SUM(t.value) FILTER (WHERE d.status = 'discarded'), 0)::numeric(12,2)::text AS discarded_value
         FROM food_disposals d
         LEFT JOIN (
             SELECT order_id, SUM(quantity) AS quantity, SUM(subtotal) AS value
             FROM order_items
             GROUP BY order_id
         ) t ON t.order_id = d.order_id`
    );

    return result.rows[0];
}

// Records that staff threw the food away. Must run inside a transaction (the
// caller does BEGIN/COMMIT). FOR UPDATE stops two staff confirming at once.
// Returns { disposal } or { error: { status, message } }.
async function confirmDiscarded(client, orderId, staffUserId) {
    const current = await client.query(
        `SELECT d.status, o.status AS order_status
         FROM food_disposals d
         JOIN orders o ON o.order_id = d.order_id
         WHERE d.order_id = $1
         FOR UPDATE OF d`,
        [orderId]
    );

    if (current.rows.length === 0) {
        return { error: { status: 404, message: "There is no food disposal record for this order. Only no-show orders have one." } };
    }

    if (current.rows[0].order_status !== "no_show") {
        return { error: { status: 409, message: "Only food from no-show orders can be recorded as discarded." } };
    }

    if (current.rows[0].status === "discarded") {
        return { error: { status: 409, message: "This food was already recorded as discarded." } };
    }

    const updated = await client.query(
        `UPDATE food_disposals
         SET status = 'discarded',
             discarded_at = CURRENT_TIMESTAMP,
             discarded_by = $2
         WHERE order_id = $1 AND status = 'pending'
         RETURNING order_id, status, discarded_by,
                   TO_CHAR(discarded_at, ${TIME_FORMAT}) AS discarded_at`,
        [orderId, staffUserId]
    );

    if (updated.rows.length === 0) {
        return { error: { status: 409, message: "This food was already recorded as discarded." } };
    }

    const totals = await client.query(
        `SELECT COALESCE(SUM(quantity), 0)::int AS quantity,
                COALESCE(SUM(subtotal), 0)::numeric(12,2)::text AS value
         FROM order_items WHERE order_id = $1`,
        [orderId]
    );

    await client.query(
        `INSERT INTO audit_logs (actor_user_id, action, target_type, target_id, details)
         VALUES ($1, 'food_discarded', 'order', $2, $3)`,
        [
            staffUserId,
            orderId,
            JSON.stringify({
                discarded_at: updated.rows[0].discarded_at,
                quantity: totals.rows[0].quantity,
                value: totals.rows[0].value
            })
        ]
    );

    return { disposal: updated.rows[0] };
}

module.exports = {
    createPendingDisposal,
    listDisposals,
    getWasteSummary,
    confirmDiscarded
};
