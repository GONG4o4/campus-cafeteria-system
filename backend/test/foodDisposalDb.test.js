// Database tests for staff-confirmed food disposal (issue #98).
//
// Run:   TEST_DB_NAME=campus_cafeteria_test npm test      (from /backend)
//
// Safety rules (test database only, name must end with "_test", skipped when
// TEST_DB_NAME is unset) are enforced in testSupport/testDb.js.
//  - The test database needs migrations 001-012 applied.
//  - Each test inserts its own users, menu item and orders and removes only those rows.

const { describe, test, before, after } = require("node:test");
const assert = require("node:assert/strict");

const { SKIP, openTestPool } = require("../testSupport/testDb");
const { getPolicy, markOrderNoShow } = require("../services/noShow");
const { confirmDiscarded, listDisposals, getWasteSummary } = require("../services/foodDisposal");

describe("food disposal for no-show orders", { skip: SKIP }, () => {
    let pool;
    let policy;
    let staffId;
    let mealId;
    const runId = `fd${Date.now()}`;
    let counter = 0;
    const created = { users: [], orders: [] };

    async function newUser(role = "student") {
        counter += 1;
        const result = await pool.query(
            `INSERT INTO users (password, role, email, fname, lname)
             VALUES ('x', $1, $2, 'Test', 'User') RETURNING user_id`,
            [role, `disposal-${runId}-${counter}@example.test`]
        );
        created.users.push(result.rows[0].user_id);
        return result.rows[0].user_id;
    }

    // A ready order whose pickup window and grace period are long over.
    async function overdueReadyOrder({ overdue = true } = {}) {
        const customer = await newUser();
        const minutesAgo = overdue ? policy.pickup_window_minutes + policy.grace_period_minutes + 5 : 0;
        const order = await pool.query(
            `INSERT INTO orders (user_id, total_amount, status, ready_at, updated_at)
             VALUES ($1, 120, 'ready', CURRENT_TIMESTAMP - make_interval(mins => $2), CURRENT_TIMESTAMP - make_interval(mins => $2))
             RETURNING order_id`,
            [customer, minutesAgo]
        );
        const orderId = order.rows[0].order_id;
        created.orders.push(orderId);

        // Price snapshot: 2 x 60.00, saved with the order.
        await pool.query(
            `INSERT INTO order_items (order_id, menu_item_id, quantity, unit_price, subtotal)
             VALUES ($1, $2, 2, 60, 120)`,
            [orderId, mealId]
        );

        return { orderId, customer };
    }

    async function inTransaction(work) {
        const client = await pool.connect();
        try {
            await client.query("BEGIN");
            const result = await work(client);
            await client.query(result.error ? "ROLLBACK" : "COMMIT");
            return result;
        } catch (error) {
            await client.query("ROLLBACK").catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    async function disposalRow(orderId) {
        const result = await pool.query(
            "SELECT status, discarded_by, discarded_at FROM food_disposals WHERE order_id = $1",
            [orderId]
        );
        return result.rows;
    }

    before(async () => {
        pool = await openTestPool();
        policy = await getPolicy(pool);
        staffId = await newUser("cafeteria_staff");
        const meal = await pool.query(
            `INSERT INTO menu_items (name, price, is_available) VALUES ($1, 60, true) RETURNING menu_item_id`,
            [`Disposal test meal ${runId}`]
        );
        mealId = meal.rows[0].menu_item_id;
    });

    after(async () => {
        if (!pool) return;
        // food_disposals rows go with their orders (ON DELETE CASCADE).
        if (created.orders.length) {
            await pool.query("DELETE FROM audit_logs WHERE target_type = 'order' AND target_id = ANY($1::int[])", [created.orders]);
            await pool.query("DELETE FROM customer_restrictions WHERE no_show_id IN (SELECT no_show_id FROM no_show_records WHERE order_id = ANY($1::int[]))", [created.orders]);
            await pool.query("DELETE FROM no_show_records WHERE order_id = ANY($1::int[])", [created.orders]);
            await pool.query("DELETE FROM order_items WHERE order_id = ANY($1::int[])", [created.orders]);
            await pool.query("DELETE FROM orders WHERE order_id = ANY($1::int[])", [created.orders]);
        }
        if (mealId) await pool.query("DELETE FROM menu_items WHERE menu_item_id = $1", [mealId]);
        if (created.users.length) {
            await pool.query("DELETE FROM audit_logs WHERE actor_user_id = ANY($1::int[])", [created.users]);
            await pool.query("DELETE FROM users WHERE user_id = ANY($1::int[])", [created.users]);
        }
        await pool.end();
    });

    test("a new no-show order starts with food disposition 'pending'", async () => {
        const { orderId } = await overdueReadyOrder();

        const result = await inTransaction((client) => markOrderNoShow(client, orderId, staffId, { noShowConfirmed: true }));

        assert.equal(result.error, undefined);
        assert.deepEqual(await disposalRow(orderId), [{ status: "pending", discarded_by: null, discarded_at: null }]);
    });

    test("an expired pickup timer alone does not create or discard anything", async () => {
        const { orderId } = await overdueReadyOrder();

        assert.deepEqual(await disposalRow(orderId), []);
        const order = await pool.query("SELECT status FROM orders WHERE order_id = $1", [orderId]);
        assert.equal(order.rows[0].status, "ready");
    });

    test("a cafeteria delay (deadline not passed) is not a no-show and has no disposal record", async () => {
        const { orderId } = await overdueReadyOrder({ overdue: false });

        const result = await inTransaction((client) => markOrderNoShow(client, orderId, staffId, { noShowConfirmed: true }));

        assert.equal(result.error?.status, 409);
        assert.deepEqual(await disposalRow(orderId), []);
    });

    test("staff confirmation records discarded with who and when; the order stays no_show", async () => {
        const { orderId, customer } = await overdueReadyOrder();
        await inTransaction((client) => markOrderNoShow(client, orderId, staffId, { noShowConfirmed: true }));

        const before = await pool.query(
            "SELECT no_show_id, offense_count, policy_result FROM no_show_records WHERE order_id = $1",
            [orderId]
        );
        const restrictionsBefore = await pool.query("SELECT COUNT(*)::int AS n FROM customer_restrictions WHERE user_id = $1", [customer]);

        const result = await inTransaction((client) => confirmDiscarded(client, orderId, staffId));

        assert.equal(result.error, undefined);
        const row = (await disposalRow(orderId))[0];
        assert.equal(row.status, "discarded");
        assert.equal(row.discarded_by, staffId);
        assert.ok(row.discarded_at instanceof Date);

        const order = await pool.query("SELECT status FROM orders WHERE order_id = $1", [orderId]);
        assert.equal(order.rows[0].status, "no_show");

        const after = await pool.query(
            "SELECT no_show_id, offense_count, policy_result FROM no_show_records WHERE order_id = $1",
            [orderId]
        );
        assert.deepEqual(after.rows, before.rows, "penalty history is unchanged");
        const restrictionsAfter = await pool.query("SELECT COUNT(*)::int AS n FROM customer_restrictions WHERE user_id = $1", [customer]);
        assert.equal(restrictionsAfter.rows[0].n, restrictionsBefore.rows[0].n);

        const log = await pool.query(
            "SELECT actor_user_id, details FROM audit_logs WHERE action = 'food_discarded' AND target_id = $1",
            [orderId]
        );
        assert.equal(log.rows.length, 1);
        assert.equal(log.rows[0].actor_user_id, staffId);
        assert.equal(log.rows[0].details.quantity, 2);
        assert.equal(log.rows[0].details.value, "120.00");
    });

    test("a repeated confirmation is refused and changes nothing", async () => {
        const { orderId } = await overdueReadyOrder();
        await inTransaction((client) => markOrderNoShow(client, orderId, staffId, { noShowConfirmed: true }));
        await inTransaction((client) => confirmDiscarded(client, orderId, staffId));
        const first = await disposalRow(orderId);

        const otherStaff = await newUser("cafeteria_staff");
        const again = await inTransaction((client) => confirmDiscarded(client, orderId, otherStaff));

        assert.equal(again.error?.status, 409);
        assert.deepEqual(await disposalRow(orderId), first);
        const logs = await pool.query("SELECT 1 FROM audit_logs WHERE action = 'food_discarded' AND target_id = $1", [orderId]);
        assert.equal(logs.rows.length, 1);
    });

    test("two staff confirming at the same time: exactly one succeeds", async () => {
        const { orderId } = await overdueReadyOrder();
        await inTransaction((client) => markOrderNoShow(client, orderId, staffId, { noShowConfirmed: true }));
        const otherStaff = await newUser("cafeteria_staff");

        const results = await Promise.all([
            inTransaction((client) => confirmDiscarded(client, orderId, staffId)),
            inTransaction((client) => confirmDiscarded(client, orderId, otherStaff))
        ]);

        assert.equal(results.filter((result) => !result.error).length, 1);
        assert.equal(results.filter((result) => result.error?.status === 409).length, 1);
    });

    test("orders that are not no-shows cannot use this workflow", async () => {
        const { orderId } = await overdueReadyOrder();

        const result = await inTransaction((client) => confirmDiscarded(client, orderId, staffId));

        assert.equal(result.error?.status, 404);
        assert.deepEqual(await disposalRow(orderId), []);
    });

    test("waste value uses the price saved with the order, not the current menu price", async () => {
        const { orderId } = await overdueReadyOrder();
        await inTransaction((client) => markOrderNoShow(client, orderId, staffId, { noShowConfirmed: true }));

        const before = await getWasteSummary(pool);
        await pool.query("UPDATE menu_items SET price = 999 WHERE menu_item_id = $1", [mealId]);
        await inTransaction((client) => confirmDiscarded(client, orderId, staffId));
        const after = await getWasteSummary(pool);

        assert.equal(after.discarded_orders, before.discarded_orders + 1);
        assert.equal(after.discarded_quantity, before.discarded_quantity + 2);
        assert.equal(Number(after.discarded_value) - Number(before.discarded_value), 120);

        const listed = (await listDisposals(pool, "discarded")).find((row) => row.order_id === orderId);
        assert.equal(listed.total_value, "120.00");
        assert.equal(listed.total_quantity, 2);
        assert.equal(listed.discarded_by, staffId);
    });

    test("pending food is not counted as waste", async () => {
        const before = await getWasteSummary(pool);
        const { orderId } = await overdueReadyOrder();
        await inTransaction((client) => markOrderNoShow(client, orderId, staffId, { noShowConfirmed: true }));
        const after = await getWasteSummary(pool);

        assert.equal(after.pending_orders, before.pending_orders + 1);
        assert.equal(after.discarded_value, before.discarded_value);
    });

    test("the table refuses a discarded row without who and when", async () => {
        const { orderId } = await overdueReadyOrder();
        await inTransaction((client) => markOrderNoShow(client, orderId, staffId, { noShowConfirmed: true }));

        await assert.rejects(
            pool.query("UPDATE food_disposals SET status = 'discarded' WHERE order_id = $1", [orderId]),
            /food_disposals_details_check/
        );
        await assert.rejects(
            pool.query("UPDATE food_disposals SET status = 'resold' WHERE order_id = $1", [orderId]),
            /food_disposals_status_check/
        );
    });
});
