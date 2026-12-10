const MIN_RATING = 1;
const MAX_RATING = 5;
const MAX_COMMENT_LENGTH = 400;

let commentColumnReady = false;
async function ensureCommentColumn(db) {
    if (commentColumnReady) return;
    await db.query("ALTER TABLE public.food_ratings ADD COLUMN IF NOT EXISTS comment text");
    commentColumnReady = true;
}

function cleanComment(value) {
    if (value === undefined || value === null) return null;
    if (typeof value !== "string") return undefined;
    const trimmed = value.trim();
    if (trimmed.length > MAX_COMMENT_LENGTH) return undefined;
    return trimmed === "" ? null : trimmed;
}

function isValidRating(value) {
    return Number.isInteger(value) && value >= MIN_RATING && value <= MAX_RATING;
}

function parseId(value) {
    if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
        return null;
    }

    const id = Number(value);
    return Number.isSafeInteger(id) && id <= 2147483647 ? id : null;
}

function toRating(row) {
    return {
        order_id: row.order_id,
        menu_item_id: row.menu_item_id,
        rating: row.rating,
        comment: row.comment || "",
        edited: row.edited_at !== null,
        created_at: row.created_at,
        updated_at: row.updated_at
    };
}

const ratingColumns = `
    order_id,
    menu_item_id,
    rating,
    comment,
    edited_at,
    TO_CHAR((created_at AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD"T"HH24:MI:SS') AS created_at,
    TO_CHAR((updated_at AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD"T"HH24:MI:SS') AS updated_at`;

async function checkEligibility(db, userId, orderId, menuItemId) {
    const order = await db.query(
        `SELECT o.status,
                EXISTS (
                    SELECT 1 FROM order_items oi
                    WHERE oi.order_id = o.order_id AND oi.menu_item_id = $3
                ) AS has_item
         FROM orders o
         WHERE o.order_id = $1 AND o.user_id = $2`,
        [orderId, userId, menuItemId]
    );

    if (order.rows.length === 0) {
        return { status: 404, message: "Order not found." };
    }

    if (order.rows[0].status !== "picked_up") {
        return { status: 409, message: "You can rate meals only after you have picked up your order." };
    }

    if (!order.rows[0].has_item) {
        return { status: 404, message: "This meal is not part of that order." };
    }

    return null;
}

async function saveRating(db, userId, orderId, menuItemId, rating, comment = null) {
    const problem = await checkEligibility(db, userId, orderId, menuItemId);

    if (problem) {
        return { error: problem };
    }

    await ensureCommentColumn(db);

    const result = await db.query(
        `INSERT INTO food_ratings (user_id, order_id, menu_item_id, rating, comment)
         SELECT $1, $2, $3, $4, $5
         WHERE EXISTS (
             SELECT 1
             FROM orders o
             JOIN order_items oi ON oi.order_id = o.order_id AND oi.menu_item_id = $3
             WHERE o.order_id = $2 AND o.user_id = $1 AND o.status = 'picked_up'
         )
         ON CONFLICT (user_id, order_id, menu_item_id) DO UPDATE
         SET rating = EXCLUDED.rating,
             comment = EXCLUDED.comment,
             updated_at = CURRENT_TIMESTAMP,
             edited_at = CASE
                 WHEN food_ratings.rating <> EXCLUDED.rating
                   OR COALESCE(food_ratings.comment, '') <> COALESCE(EXCLUDED.comment, '')
                 THEN CURRENT_TIMESTAMP
                 ELSE food_ratings.edited_at
             END
         RETURNING ${ratingColumns}`,
        [userId, orderId, menuItemId, rating, comment]
    );

    if (result.rows.length === 0) {
        return { error: { status: 409, message: "This order can no longer be rated." } };
    }

    return { rating: toRating(result.rows[0]) };
}

async function removeRating(db, userId, orderId, menuItemId) {
    const result = await db.query(
        `DELETE FROM food_ratings
         WHERE user_id = $1 AND order_id = $2 AND menu_item_id = $3
         RETURNING rating_id`,
        [userId, orderId, menuItemId]
    );

    return result.rows.length > 0;
}

async function getMyRatings(db, userId) {
    await ensureCommentColumn(db);
    const result = await db.query(
        `SELECT ${ratingColumns}
         FROM food_ratings
         WHERE user_id = $1
         ORDER BY order_id DESC, menu_item_id ASC`,
        [userId]
    );

    return result.rows.map(toRating);
}

async function getRatingSummary(db) {
    const result = await db.query(
        `SELECT menu_item_id,
                ROUND(AVG(rating)::numeric, 1)::text AS average_rating,
                COUNT(*)::int AS rating_count
         FROM food_ratings
         GROUP BY menu_item_id
         ORDER BY menu_item_id`
    );

    return result.rows.map((row) => ({
        menu_item_id: row.menu_item_id,
        average_rating: Number(row.average_rating),
        rating_count: row.rating_count
    }));
}

module.exports = {
    MIN_RATING,
    MAX_RATING,
    isValidRating,
    cleanComment,
    parseId,
    checkEligibility,
    saveRating,
    removeRating,
    getMyRatings,
    getRatingSummary
};
