// Missing and incorrect item reports (issue #101). Tables: migration 013.
//
// Customer: report an item from their own picked-up order within the report
// window (order_issue_settings.report_window_minutes, default 30, counted from
// orders.picked_up_at). Then follow the report and accept or decline an offer.
//
// Staff: start review, offer the same meal again (replacement), offer a
// different meal (alternative), start a refund (done by hand in HitPay, then
// confirmed here) or reject with a reason.
//
// Lifecycle (checked here, never only in the browser):
//   open -> under_review -> awaiting_customer -> resolved
//   open / under_review / awaiting_customer -> rejected (reason required)
//   awaiting_customer -> under_review when the customer declines
//
// Orders, order items, payments and no-show records are never changed here.
// Every change is saved in order_issue_events, and staff actions also in audit_logs.

const TIME_FORMAT = `'YYYY-MM-DD"T"HH24:MI:SS'`;
const ACTIVE_STATUSES = ["open", "under_review", "awaiting_customer"];
const CLOSED_STATUSES = ["resolved", "rejected"];
const ISSUE_TYPES = ["missing", "incorrect"];
const MAX_TEXT = 500;
const MIN_REJECTION_REASON = 5;

function problem(status, message, extra = {}) {
    return { error: { status, message, ...extra } };
}

function cleanText(value) {
    if (value === undefined || value === null) return null;
    if (typeof value !== "string") return undefined;
    const text = value.trim();
    return text === "" ? null : text;
}

async function getReportWindowMinutes(db) {
    const result = await db.query(
        "SELECT report_window_minutes FROM order_issue_settings WHERE setting_id = 1"
    );
    return result.rows.length ? result.rows[0].report_window_minutes : 30;
}

// ---------------------------------------------------------------------------
// Reading reports
// ---------------------------------------------------------------------------

const issueSelect = `
    SELECT i.issue_id,
           i.order_id,
           o.queue_number,
           i.order_item_id,
           oi.menu_item_id,
           COALESCE(mi.name, 'Menu item #' || oi.menu_item_id) AS item_name,
           oi.quantity AS ordered_quantity,
           oi.unit_price,
           i.issue_type,
           i.quantity,
           i.description,
           i.status,
           i.resolution_type,
           i.alternative_menu_item_id,
           alt.name AS alternative_name,
           i.staff_note,
           i.rejection_reason,
           i.customer_response,
           i.refund_status,
           i.refund_amount,
           i.handled_by,
           NULLIF(TRIM(CONCAT(h.fname, ' ', h.lname)), '') AS handled_by_name,
           i.user_id AS customer_id,
           NULLIF(TRIM(CONCAT(c.fname, ' ', c.lname)), '') AS customer_name,
           TO_CHAR(i.created_at, ${TIME_FORMAT}) AS created_at,
           TO_CHAR(i.updated_at, ${TIME_FORMAT}) AS updated_at,
           TO_CHAR(i.closed_at, ${TIME_FORMAT}) AS closed_at,
           COALESCE((
               SELECT json_agg(p.photo_id ORDER BY p.photo_id)
               FROM order_issue_photos p WHERE p.issue_id = i.issue_id
           ), '[]'::json) AS photo_ids
    FROM order_issues i
    JOIN orders o ON o.order_id = i.order_id
    JOIN order_items oi ON oi.order_item_id = i.order_item_id
    LEFT JOIN menu_items mi ON mi.menu_item_id = oi.menu_item_id
    LEFT JOIN menu_items alt ON alt.menu_item_id = i.alternative_menu_item_id
    LEFT JOIN users h ON h.user_id = i.handled_by
    LEFT JOIN users c ON c.user_id = i.user_id`;

// Customers never see other customers' names or internal IDs of staff.
function forCustomer(issue) {
    const { customer_id, customer_name, handled_by, handled_by_name, ...rest } = issue;
    return rest;
}

async function getEvents(db, issueId) {
    const result = await db.query(
        `SELECT event_type, from_status, to_status, actor_role, details,
                TO_CHAR(created_at, ${TIME_FORMAT}) AS created_at
         FROM order_issue_events
         WHERE issue_id = $1
         ORDER BY event_id ASC`,
        [issueId]
    );
    return result.rows;
}

async function listMyIssues(db, userId) {
    const result = await db.query(
        `${issueSelect} WHERE i.user_id = $1 ORDER BY i.created_at DESC, i.issue_id DESC`,
        [userId]
    );
    return result.rows.map(forCustomer);
}

// Customers can open only their own report; others get "not found".
async function getIssueForCustomer(db, userId, issueId) {
    const result = await db.query(`${issueSelect} WHERE i.issue_id = $1 AND i.user_id = $2`, [issueId, userId]);
    if (result.rows.length === 0) return null;

    const issue = forCustomer(result.rows[0]);
    issue.events = (await getEvents(db, issueId)).map(({ actor_role, ...event }) => event);
    return issue;
}

async function getIssueForStaff(db, issueId) {
    const result = await db.query(`${issueSelect} WHERE i.issue_id = $1`, [issueId]);
    if (result.rows.length === 0) return null;

    const issue = result.rows[0];
    issue.events = await getEvents(db, issueId);
    return issue;
}

// view: 'active' (oldest first) or 'closed' (latest 50)
async function listIssuesForStaff(db, view) {
    const query = view === "active"
        ? `${issueSelect} WHERE i.status = ANY($1::text[]) ORDER BY i.created_at ASC, i.issue_id ASC`
        : `${issueSelect} WHERE i.status = ANY($1::text[]) ORDER BY i.closed_at DESC NULLS LAST, i.issue_id DESC LIMIT 50`;

    const result = await db.query(query, [view === "active" ? ACTIVE_STATUSES : CLOSED_STATUSES]);
    return result.rows;
}

// For the order history page: when each picked-up order can still be reported.
async function getReportDeadlines(db, userId) {
    const minutes = await getReportWindowMinutes(db);
    const result = await db.query(
        `SELECT order_id,
                TO_CHAR(picked_up_at + make_interval(mins => $2), ${TIME_FORMAT}) AS report_until,
                CURRENT_TIMESTAMP::timestamp <= picked_up_at + make_interval(mins => $2) AS can_report
         FROM orders
         WHERE user_id = $1 AND status = 'picked_up' AND picked_up_at IS NOT NULL`,
        [userId, minutes]
    );
    return { report_window_minutes: minutes, orders: result.rows };
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

async function addEvent(client, issueId, actor, eventType, fromStatus, toStatus, details = {}) {
    await client.query(
        `INSERT INTO order_issue_events (issue_id, actor_user_id, actor_role, event_type, from_status, to_status, details)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [issueId, actor.userId, actor.role, eventType, fromStatus, toStatus, JSON.stringify(details)]
    );

    if (actor.role !== "student") {
        await client.query(
            `INSERT INTO audit_logs (actor_user_id, action, target_type, target_id, details)
             VALUES ($1, $2, 'order_issue', $3, $4)`,
            [actor.userId, `order_issue_${eventType}`.slice(0, 50), issueId,
                JSON.stringify({ from_status: fromStatus, to_status: toStatus, ...details })]
        );
    }
}

// ---------------------------------------------------------------------------
// Customer: report an item
// ---------------------------------------------------------------------------

// Validates the body. Returns { value } or { error }.
function readReport(body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return problem(400, "Send the report details.");
    }

    const allowed = ["order_item_id", "issue_type", "quantity", "description"];
    if (Object.keys(body).some((key) => !allowed.includes(key))) {
        return problem(400, "The report has fields that are not allowed.");
    }

    if (!Number.isInteger(body.order_item_id) || body.order_item_id < 1 || body.order_item_id > 2147483647) {
        return problem(400, "Choose the item you want to report.");
    }

    if (!ISSUE_TYPES.includes(body.issue_type)) {
        return problem(400, "Choose whether the item was missing or incorrect.");
    }

    if (!Number.isInteger(body.quantity) || body.quantity < 1 || body.quantity > 1000) {
        return problem(400, "Enter how many of this item were affected.");
    }

    const description = cleanText(body.description);
    if (description === undefined || (description && description.length > MAX_TEXT)) {
        return problem(400, `The description must be text of up to ${MAX_TEXT} characters.`);
    }

    return {
        value: {
            orderItemId: body.order_item_id,
            issueType: body.issue_type,
            quantity: body.quantity,
            description
        }
    };
}

// Must run in a transaction. userId always comes from the JWT.
async function createIssue(client, userId, orderId, report) {
    const minutes = await getReportWindowMinutes(client);

    // Lock the order so two quick submissions are handled one after the other.
    const order = await client.query(
        `SELECT o.order_id, o.status, o.picked_up_at,
                TO_CHAR(o.picked_up_at + make_interval(mins => $3), ${TIME_FORMAT}) AS report_until,
                CURRENT_TIMESTAMP::timestamp <= o.picked_up_at + make_interval(mins => $3) AS in_window
         FROM orders o
         WHERE o.order_id = $1 AND o.user_id = $2
         FOR UPDATE`,
        [orderId, userId, minutes]
    );

    if (order.rows.length === 0) {
        return problem(404, "Order not found.");
    }

    const row = order.rows[0];

    if (row.status !== "picked_up") {
        return problem(409, "You can report a problem only after the order is picked up.");
    }

    if (!row.picked_up_at || !row.in_window) {
        return problem(409, `The time to report a problem with this order has ended. Reports are accepted for ${minutes} minutes after pickup.`, {
            report_until: row.report_until
        });
    }

    const item = await client.query(
        "SELECT order_item_id, quantity, unit_price FROM order_items WHERE order_item_id = $1 AND order_id = $2",
        [report.orderItemId, orderId]
    );

    if (item.rows.length === 0) {
        return problem(404, "That item is not part of this order.");
    }

    if (report.quantity > item.rows[0].quantity) {
        return problem(400, `You ordered ${item.rows[0].quantity} of this item, so you can report at most ${item.rows[0].quantity}.`);
    }

    const active = await client.query(
        `SELECT issue_id FROM order_issues
         WHERE order_item_id = $1 AND issue_type = $2 AND status = ANY($3::text[])`,
        [report.orderItemId, report.issueType, ACTIVE_STATUSES]
    );

    if (active.rows.length > 0) {
        return problem(409, "You already have an open report for this item. You can follow it in My reports.", {
            issue_id: active.rows[0].issue_id
        });
    }

    let inserted;

    try {
        inserted = await client.query(
            `INSERT INTO order_issues (order_id, order_item_id, user_id, issue_type, quantity, description)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING issue_id`,
            [orderId, report.orderItemId, userId, report.issueType, report.quantity, report.description]
        );
    } catch (error) {
        // The unique index caught a parallel duplicate.
        if (error.code === "23505") {
            return problem(409, "You already have an open report for this item. You can follow it in My reports.");
        }
        throw error;
    }

    const issueId = inserted.rows[0].issue_id;

    await addEvent(client, issueId, { userId, role: "student" }, "created", null, "open", {
        issue_type: report.issueType,
        quantity: report.quantity
    });

    return { issueId };
}

// ---------------------------------------------------------------------------
// Customer: answer an offer
// ---------------------------------------------------------------------------

async function lockIssue(client, issueId) {
    const result = await client.query(
        `SELECT i.*, oi.unit_price, oi.quantity AS ordered_quantity, oi.menu_item_id
         FROM order_issues i
         JOIN order_items oi ON oi.order_item_id = i.order_item_id
         WHERE i.issue_id = $1
         FOR UPDATE OF i`,
        [issueId]
    );
    return result.rows[0] || null;
}

// answer: 'accept' or 'decline'. Repeating the same answer is safe.
async function respondToOffer(client, userId, issueId, answer) {
    const issue = await lockIssue(client, issueId);

    if (!issue || issue.user_id !== userId) {
        return problem(404, "Report not found.");
    }

    if (answer === "accept" && issue.status === "resolved" && issue.customer_response === "accepted") {
        return { unchanged: true };
    }

    if (issue.status !== "awaiting_customer") {
        return problem(409, "There is no offer waiting for your answer on this report.");
    }

    if (answer === "accept") {
        await client.query(
            `UPDATE order_issues
             SET status = 'resolved', customer_response = 'accepted',
                 updated_at = CURRENT_TIMESTAMP, closed_at = CURRENT_TIMESTAMP
             WHERE issue_id = $1`,
            [issueId]
        );
        await addEvent(client, issueId, { userId, role: "student" }, "offer_accepted", "awaiting_customer", "resolved", {
            resolution_type: issue.resolution_type,
            alternative_menu_item_id: issue.alternative_menu_item_id
        });
        return { changed: true };
    }

    // Declined: back to staff, who must decide again. The declined offer stays in the history.
    await client.query(
        `UPDATE order_issues
         SET status = 'under_review', customer_response = 'declined',
             resolution_type = NULL, alternative_menu_item_id = NULL,
             updated_at = CURRENT_TIMESTAMP
         WHERE issue_id = $1`,
        [issueId]
    );
    await addEvent(client, issueId, { userId, role: "student" }, "offer_declined", "awaiting_customer", "under_review", {
        resolution_type: issue.resolution_type,
        alternative_menu_item_id: issue.alternative_menu_item_id
    });
    return { changed: true };
}

// ---------------------------------------------------------------------------
// Staff actions
// ---------------------------------------------------------------------------

const STAFF_ACTIONS = ["start_review", "offer_replacement", "offer_alternative", "start_refund", "confirm_refund", "reject"];

// Checks the body for each action. Returns { value } or { error }.
function readStaffAction(body) {
    if (!body || typeof body !== "object" || Array.isArray(body) || !STAFF_ACTIONS.includes(body.action)) {
        return problem(400, `Action must be one of: ${STAFF_ACTIONS.join(", ")}.`);
    }

    const allowedKeys = {
        start_review: ["action"],
        offer_replacement: ["action", "note"],
        offer_alternative: ["action", "menu_item_id", "note"],
        start_refund: ["action", "note"],
        confirm_refund: ["action", "confirm_refund_done"],
        reject: ["action", "reason"]
    }[body.action];

    if (Object.keys(body).some((key) => !allowedKeys.includes(key))) {
        return problem(400, `This action only accepts: ${allowedKeys.join(", ")}.`);
    }

    const note = cleanText(body.note);
    if (note === undefined || (note && note.length > MAX_TEXT)) {
        return problem(400, `The note must be text of up to ${MAX_TEXT} characters.`);
    }

    if (body.action === "offer_alternative" &&
        (!Number.isInteger(body.menu_item_id) || body.menu_item_id < 1 || body.menu_item_id > 2147483647)) {
        return problem(400, "Choose the meal to offer instead.");
    }

    if (body.action === "confirm_refund" && body.confirm_refund_done !== true) {
        return problem(400, "Refund the customer in the HitPay dashboard first, then confirm with { \"confirm_refund_done\": true }.");
    }

    if (body.action === "reject") {
        const reason = cleanText(body.reason);
        if (!reason || reason.length < MIN_REJECTION_REASON || reason.length > MAX_TEXT) {
            return problem(400, `A reason of ${MIN_REJECTION_REASON} to ${MAX_TEXT} characters is required to reject a report.`);
        }
        return { value: { action: "reject", reason } };
    }

    return { value: { action: body.action, note, menuItemId: body.menu_item_id } };
}

// Must run in a transaction. staffUserId always comes from the JWT.
// Returns { changed: true } / { unchanged: true } or { error }.
async function applyStaffAction(client, issueId, staffUserId, input) {
    const issue = await lockIssue(client, issueId);

    if (!issue) {
        return problem(404, "Report not found.");
    }

    const actor = { userId: staffUserId, role: "cafeteria_staff" };
    const from = issue.status;
    const closed = CLOSED_STATUSES.includes(from);

    async function update(fields, toStatus, eventType, details = {}) {
        const sets = Object.keys(fields).map((key, index) => `${key} = $${index + 2}`);
        sets.push("handled_by = $" + (sets.length + 2));
        sets.push("updated_at = CURRENT_TIMESTAMP");
        if (CLOSED_STATUSES.includes(toStatus)) sets.push("closed_at = CURRENT_TIMESTAMP");

        await client.query(
            `UPDATE order_issues SET status = '${toStatus}', ${sets.join(", ")} WHERE issue_id = $1`,
            [issueId, ...Object.values(fields), staffUserId]
        );
        await addEvent(client, issueId, actor, eventType, from, toStatus, details);
        return { changed: true };
    }

    switch (input.action) {
        case "start_review":
            if (from === "under_review") return { unchanged: true };
            if (from !== "open") return problem(409, `This report is ${from.replace("_", " ")}; it cannot be moved to review.`);
            return update({}, "under_review", "review_started");

        case "offer_replacement":
        case "offer_alternative": {
            const type = input.action === "offer_replacement" ? "replacement" : "alternative";

            if (from === "awaiting_customer" && issue.resolution_type === type &&
                (type === "replacement" || issue.alternative_menu_item_id === input.menuItemId)) {
                return { unchanged: true };
            }
            if (from !== "open" && from !== "under_review") {
                return problem(409, closed
                    ? "This report is already closed."
                    : "An offer is already waiting for the customer's answer.");
            }
            if (issue.refund_status === "pending") {
                return problem(409, "A refund was started for this report. Confirm it or reject the report.");
            }

            let alternative = null;
            if (type === "alternative") {
                const meal = await client.query(
                    "SELECT menu_item_id, name, is_available FROM menu_items WHERE menu_item_id = $1",
                    [input.menuItemId]
                );
                if (meal.rows.length === 0) return problem(404, "That meal was not found.");
                if (meal.rows[0].is_available !== true) return problem(409, "That meal is not available right now.");
                if (meal.rows[0].menu_item_id === issue.menu_item_id) {
                    return problem(400, "To give the same meal again, offer a replacement instead.");
                }
                alternative = meal.rows[0].menu_item_id;
            }

            return update(
                {
                    resolution_type: type,
                    alternative_menu_item_id: alternative,
                    staff_note: input.note,
                    customer_response: null
                },
                "awaiting_customer",
                `${type}_offered`,
                { alternative_menu_item_id: alternative, note: input.note }
            );
        }

        case "start_refund": {
            if (issue.refund_status === "pending" && from === "under_review") return { unchanged: true };
            if (closed) return problem(409, "This report is already closed.");

            // Value saved with the order (unit price x reported quantity), never the current menu price.
            const amount = (Number(issue.unit_price) * issue.quantity).toFixed(2);

            return update(
                {
                    resolution_type: "refund",
                    alternative_menu_item_id: null,
                    refund_status: "pending",
                    refund_amount: amount,
                    staff_note: input.note,
                    customer_response: null
                },
                "under_review",
                "refund_started",
                { refund_amount: amount, note: input.note }
            );
        }

        case "confirm_refund":
            if (from === "resolved" && issue.refund_status === "completed") return { unchanged: true };
            if (issue.refund_status !== "pending" || closed) {
                return problem(409, "Start a refund for this report first.");
            }
            return update({ refund_status: "completed" }, "resolved", "refund_confirmed", {
                refund_amount: issue.refund_amount
            });

        case "reject":
            if (from === "rejected" && issue.rejection_reason === input.reason) return { unchanged: true };
            if (closed) return problem(409, "This report is already closed.");
            if (issue.refund_status === "pending") {
                return problem(409, "A refund was started for this report. Confirm the refund instead of rejecting it.");
            }
            return update({ rejection_reason: input.reason }, "rejected", "rejected", { reason: input.reason });

        default:
            return problem(400, "Unknown action.");
    }
}

module.exports = {
    ACTIVE_STATUSES,
    CLOSED_STATUSES,
    getReportWindowMinutes,
    getReportDeadlines,
    listMyIssues,
    getIssueForCustomer,
    getIssueForStaff,
    listIssuesForStaff,
    readReport,
    createIssue,
    respondToOffer,
    readStaffAction,
    applyStaffAction
};
