const { createPendingDisposal } = require("./foodDisposal");

const TIME_FORMAT = `'YYYY-MM-DD"T"HH24:MI:SS'`;
let unpaidViolationsReady = false;

async function ensureUnpaidViolationsTable(db) {
    if (unpaidViolationsReady) return;
    await db.query(`
        CREATE TABLE IF NOT EXISTS public.unpaid_violations (
            violation_id SERIAL PRIMARY KEY,
            order_id INTEGER NOT NULL UNIQUE REFERENCES public.orders(order_id) ON DELETE CASCADE,
            user_id INTEGER NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
            reason TEXT NOT NULL DEFAULT 'Order left unpaid past the end of the day',
            recorded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `);
    unpaidViolationsReady = true;
}

async function cancelExpiredUnpaidOrders(db, userId) {
    await ensureUnpaidViolationsTable(db);

    const expiredOrders = await db.query(
        `UPDATE orders o
         SET status = 'cancelled',
             updated_at = CURRENT_TIMESTAMP
         WHERE o.user_id = $1
           AND o.status = 'pending'
           AND o.order_date < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::date
           AND NOT EXISTS (
               SELECT 1
               FROM payments p
               WHERE p.order_id = o.order_id
                 AND p.status = 'paid'
           )
         RETURNING o.order_id, o.user_id`,
        [userId]
    );

    if (expiredOrders.rows.length === 0) {
        return [];
    }

    const orderIds = expiredOrders.rows.map((row) => row.order_id);

    await db.query(
        `UPDATE payments
         SET status = 'expired',
             updated_at = CURRENT_TIMESTAMP
         WHERE order_id = ANY($1::int[])
           AND status IN ('unpaid', 'pending')`,
        [orderIds]
    );

    for (const row of expiredOrders.rows) {
        await db.query(
            `INSERT INTO unpaid_violations (order_id, user_id, reason)
             VALUES ($1, $2, 'Order left unpaid past the end of the day')
             ON CONFLICT (order_id) DO NOTHING`,
            [row.order_id, row.user_id]
        );
    }

    return expiredOrders.rows;
}

function timerStartSql(alias = "") {
    const p = alias ? `${alias}.` : "";
    return `GREATEST(COALESCE(${p}ready_at, ${p}updated_at)::timestamptz, ${p}scheduled_pickup_at)`;
}

function manilaTimeSql(instantSql, format = TIME_FORMAT) {
    return `TO_CHAR((${instantSql}) AT TIME ZONE 'Asia/Manila', ${format})`;
}

async function getPolicy(db) {
    const result = await db.query(
        `SELECT pickup_window_minutes, grace_period_minutes, offense_threshold,
                offense_window_days, restriction_days, policy_version
         FROM no_show_policy
         WHERE policy_id = 1`
    );

    if (result.rows.length === 0) {
        throw new Error("No-show policy is not configured");
    }

    return result.rows[0];
}

async function findActiveRestriction(db, userId) {
    const result = await db.query(
        `SELECT restriction_id, reason,
                TO_CHAR((starts_at AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'Asia/Manila', ${TIME_FORMAT}) AS starts_at,
                TO_CHAR((ends_at AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'Asia/Manila', ${TIME_FORMAT}) AS ends_at
         FROM customer_restrictions
         WHERE user_id = $1
           AND status = 'active'
           AND ends_at > CURRENT_TIMESTAMP
         ORDER BY ends_at DESC
         LIMIT 1`,
        [userId]
    );

    if (result.rows.length === 0) {
        return null;
    }

    return result.rows[0];
}

function decidePolicyResult(offenseCount, policy) {
    if (offenseCount >= policy.offense_threshold) {
        return "restricted";
    }

    return "warning";
}

async function markOrderNoShow(client, orderId, staffUserId, options = {}) {
    const policy = await getPolicy(client);
    const deadlineMinutes = policy.pickup_window_minutes;
    const graceEndMinutes = policy.pickup_window_minutes + policy.grace_period_minutes;

    const timerStart = timerStartSql();
    const orderResult = await client.query(
        `SELECT order_id, user_id, queue_number, status,
                ${manilaTimeSql(`${timerStart} + make_interval(mins => $2)`)} AS pickup_deadline,
                ${manilaTimeSql(`${timerStart} + make_interval(mins => $3)`)} AS no_show_after,
                CURRENT_TIMESTAMP >= ${timerStart} + make_interval(mins => $2) AS deadline_passed,
                CURRENT_TIMESTAMP >= ${timerStart} + make_interval(mins => $3) AS grace_passed
         FROM orders
         WHERE order_id = $1
         FOR UPDATE`,
        [orderId, deadlineMinutes, graceEndMinutes]
    );

    if (orderResult.rows.length === 0) {
        return { error: { status: 404, message: "Order not found." } };
    }

    const order = orderResult.rows[0];

    if (order.status === "no_show") {
        return { error: { status: 409, message: "This order is already marked as a no-show." } };
    }

    if (order.status !== "ready") {
        return {
            error: {
                status: 409,
                message: `Only orders that are ready for pickup can be marked as a no-show. This order is ${order.status}.`
            }
        };
    }

    if (!order.deadline_passed) {
        return {
            error: {
                status: 409,
                message: "The pickup deadline has not passed yet.",
                no_show_after: order.no_show_after
            }
        };
    }

    if (!order.grace_passed) {
        return {
            error: {
                status: 409,
                message: "The grace period has not ended yet.",
                no_show_after: order.no_show_after
            }
        };
    }

    await client.query(
        "SELECT user_id FROM users WHERE user_id = $1 FOR UPDATE",
        [order.user_id]
    );

    const updated = await client.query(
        `UPDATE orders
         SET status = 'no_show',
             updated_at = CURRENT_TIMESTAMP
         WHERE order_id = $1
           AND status = 'ready'
         RETURNING order_id, queue_number, status`,
        [orderId]
    );

    if (updated.rows.length === 0) {
        return { error: { status: 409, message: "Order status changed. Refresh and try again." } };
    }

    const countResult = await client.query(
        `SELECT COUNT(*)::int AS total
         FROM no_show_records
         WHERE user_id = $1
           AND recorded_at >= CURRENT_TIMESTAMP - make_interval(days => $2)`,
        [order.user_id, policy.offense_window_days]
    );

    const offenseCount = countResult.rows[0].total + 1;
    const policyResult = decidePolicyResult(offenseCount, policy);

    const recordResult = await client.query(
        `INSERT INTO no_show_records (order_id, user_id, recorded_by, offense_count, policy_result)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (order_id) DO NOTHING
         RETURNING no_show_id, TO_CHAR((recorded_at AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'Asia/Manila', ${TIME_FORMAT}) AS recorded_at`,
        [orderId, order.user_id, staffUserId, offenseCount, policyResult]
    );

    if (recordResult.rows.length === 0) {
        return { error: { status: 409, message: "This order is already marked as a no-show." } };
    }

    const noShow = {
        no_show_id: recordResult.rows[0].no_show_id,
        order_id: orderId,
        customer_id: order.user_id,
        recorded_by: staffUserId,
        recorded_at: recordResult.rows[0].recorded_at,
        offense_count: offenseCount,
        offense_threshold: policy.offense_threshold,
        offense_window_days: policy.offense_window_days,
        policy_result: policyResult
    };

    let restriction = null;

    if (policyResult === "restricted") {
        const reason = `${offenseCount} uncollected orders within ${policy.offense_window_days} days`;

        const restrictionResult = await client.query(
            `INSERT INTO customer_restrictions (user_id, no_show_id, reason, starts_at, ends_at)
             VALUES ($1, $2, $3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + make_interval(days => $4))
             RETURNING restriction_id, reason,
                       TO_CHAR((starts_at AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'Asia/Manila', ${TIME_FORMAT}) AS starts_at,
                       TO_CHAR((ends_at AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'Asia/Manila', ${TIME_FORMAT}) AS ends_at`,
            [order.user_id, noShow.no_show_id, reason, policy.restriction_days]
        );

        restriction = restrictionResult.rows[0];
    }

    await createPendingDisposal(client, orderId);

    await client.query(
        `INSERT INTO audit_logs (actor_user_id, action, target_type, target_id, details)
         VALUES ($1, 'order_marked_no_show', 'order', $2, $3)`,
        [
            staffUserId,
            orderId,
            JSON.stringify({
                customer_id: order.user_id,
                no_show_id: noShow.no_show_id,
                offense_count: offenseCount,
                policy_result: policyResult,
                restriction_id: restriction ? restriction.restriction_id : null,
                restriction_ends_at: restriction ? restriction.ends_at : null,
                no_show_confirmed: options.noShowConfirmed === true,
                food_disposition: "pending"
            })
        ]
    );

    return {
        order: updated.rows[0],
        no_show: noShow,
        restriction
    };
}

async function getPenaltySummary(db, userId) {
    await cancelExpiredUnpaidOrders(db, userId);
    const policy = await getPolicy(db);

    const historyResult = await db.query(
        `SELECT n.no_show_id, n.order_id, o.queue_number,
                TO_CHAR(o.order_date, 'YYYY-MM-DD') AS order_date,
                TO_CHAR((n.recorded_at AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'Asia/Manila', ${TIME_FORMAT}) AS recorded_at,
                n.offense_count, n.policy_result,
                n.recorded_at >= CURRENT_TIMESTAMP - make_interval(days => $2) AS counts_toward_policy
         FROM no_show_records n
         JOIN orders o ON o.order_id = n.order_id
         WHERE n.user_id = $1
         ORDER BY n.recorded_at DESC`,
        [userId, policy.offense_window_days]
    );

    const unpaidResult = await db.query(
        `SELECT v.violation_id, v.order_id, v.reason,
                TO_CHAR(o.order_date, 'YYYY-MM-DD') AS order_date,
                TO_CHAR((v.recorded_at AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'Asia/Manila', ${TIME_FORMAT}) AS recorded_at,
                v.recorded_at >= CURRENT_TIMESTAMP - make_interval(days => $2) AS counts_toward_policy
         FROM unpaid_violations v
         JOIN orders o ON o.order_id = v.order_id
         WHERE v.user_id = $1
         ORDER BY v.recorded_at DESC`,
        [userId, policy.offense_window_days]
    );

    let recentCount = 0;

    for (const row of historyResult.rows) {
        if (row.counts_toward_policy) {
            recentCount++;
        }
    }

    let unpaidViolationCount = 0;
    for (const row of unpaidResult.rows) {
        if (row.counts_toward_policy) {
            unpaidViolationCount++;
        }
    }

    const activeRestriction = await findActiveRestriction(db, userId);

    return {
        recent_no_show_count: recentCount,
        unpaid_violation_count: unpaidViolationCount,
        offense_threshold: policy.offense_threshold,
        offense_window_days: policy.offense_window_days,
        restriction_days: policy.restriction_days,
        active_restriction: activeRestriction,
        history: historyResult.rows,
        unpaid_violations: unpaidResult.rows
    };
}

module.exports = {
    getPolicy,
    findActiveRestriction,
    decidePolicyResult,
    markOrderNoShow,
    getPenaltySummary,
    cancelExpiredUnpaidOrders,
    timerStartSql,
    manilaTimeSql
};
