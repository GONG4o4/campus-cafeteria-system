const BEST_SELLER_DAYS = 30;
const BEST_SELLER_LIMIT = 10;

async function getBestSellers(db) {
    const result = await db.query(
        `SELECT mi.menu_item_id,
                mi.name,
                mi.image_url,
                SUM(oi.quantity)::int AS quantity_sold,
                SUM(oi.subtotal) AS revenue
         FROM order_item_sales oi
         JOIN orders o ON o.order_id = oi.order_id
         JOIN menu_items mi ON mi.menu_item_id = oi.menu_item_id
         WHERE o.status = 'picked_up'
           AND o.order_date > (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::date - $1::int
         GROUP BY mi.menu_item_id, mi.name, mi.image_url
         HAVING SUM(oi.quantity) > 0
         ORDER BY quantity_sold DESC, revenue DESC, mi.menu_item_id ASC
         LIMIT $2`,
        [BEST_SELLER_DAYS, BEST_SELLER_LIMIT]
    );

    const items = [];

    for (let i = 0; i < result.rows.length; i++) {
        const row = result.rows[i];

        items.push({
            menu_item_id: row.menu_item_id,
            name: row.name,
            image_url: row.image_url,
            quantity_sold: row.quantity_sold,
            rank: i + 1
        });
    }

    return items;
}

module.exports = {
    BEST_SELLER_DAYS,
    BEST_SELLER_LIMIT,
    getBestSellers
};
