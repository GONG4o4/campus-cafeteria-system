// Database tests for missing / incorrect item reports (issue #101).
//
// Run:   TEST_DB_NAME=campus_cafeteria_test npm test      (from /backend)
//
// Safety rules (test database only, name must end with "_test", skipped when
// TEST_DB_NAME is unset) are enforced in testSupport/testDb.js.
//  - The test database needs migrations 001-013 applied.
//  - Each test inserts its own users, menu items and orders and removes only those rows.
//  - Photos are written to a temporary folder, not backend/private_uploads.

const { describe, test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { SKIP, openTestPool } = require("../testSupport/testDb");
const issues = require("../services/orderIssues");
const photos = require("../services/orderIssuePhotos");
const { getBestSellers } = require("../services/bestSellers");

describe("order issue reports in the database", { skip: SKIP }, () => {
    let pool;
    let staffId;
    let mealId;
    let otherMealId;
    let photoFolder;
    const runId = `oi${Date.now()}`;
    let counter = 0;
    const created = { users: [], orders: [], meals: [] };

    async function newUser(role = "student") {
        counter += 1;
        const result = await pool.query(
            `INSERT INTO users (password, role, email, fname, lname)
             VALUES ('x', $1, $2, 'Test', 'User') RETURNING user_id`,
            [role, `issues-${runId}-${counter}@example.test`]
        );
        created.users.push(result.rows[0].user_id);
        return result.rows[0].user_id;
    }

    async function newMeal(available = true) {
        counter += 1;
        const result = await pool.query(
            "INSERT INTO menu_items (name, price, is_available) VALUES ($1, 50, $2) RETURNING menu_item_id",
            [`Issue test meal ${runId}-${counter}`, available]
        );
        created.meals.push(result.rows[0].menu_item_id);
        return result.rows[0].menu_item_id;
    }

    // A picked-up order. minutesAgo: how long ago it was picked up (null = no time saved).
    async function pickedUpOrder({ minutesAgo = 5, status = "picked_up", quantity = 2 } = {}) {
        const customer = await newUser();
        const order = await pool.query(
            `INSERT INTO orders (user_id, total_amount, status, picked_up_at)
             VALUES ($1, $2, $3, CASE WHEN $4::int IS NULL THEN NULL
                                      ELSE CURRENT_TIMESTAMP::timestamp - make_interval(mins => $4::int) END)
             RETURNING order_id`,
            [customer, quantity * 50, status, minutesAgo]
        );
        const orderId = order.rows[0].order_id;
        created.orders.push(orderId);

        const item = await pool.query(
            `INSERT INTO order_items (order_id, menu_item_id, quantity, unit_price, subtotal)
             VALUES ($1, $2, $3, 50, $4) RETURNING order_item_id`,
            [orderId, mealId, quantity, quantity * 50]
        );

        return { orderId, customer, orderItemId: item.rows[0].order_item_id };
    }

    async function tx(work) {
        const client = await pool.connect();
        try {
            await client.query("BEGIN");
            const result = await work(client);
            await client.query(result && result.error ? "ROLLBACK" : "COMMIT");
            return result;
        } catch (error) {
            await client.query("ROLLBACK").catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    const report = (orderItemId, extra = {}) => ({ orderItemId, issueType: "missing", quantity: 1, description: null, ...extra });
    const create = (userId, orderId, value) => tx((c) => issues.createIssue(c, userId, orderId, value));
    const act = (issueId, input, who = staffId) => tx((c) => issues.applyStaffAction(c, issueId, who, input));
    const answer = (userId, issueId, choice) => tx((c) => issues.respondToOffer(c, userId, issueId, choice));
    const status = async (issueId) => (await pool.query("SELECT * FROM order_issues WHERE issue_id = $1", [issueId])).rows[0];

    before(async () => {
        pool = await openTestPool();
        const table = await pool.query("SELECT to_regclass('public.order_issues') AS t");
        assert.ok(table.rows[0].t, "Apply migration 013_order_issues.sql to the test database first.");
        staffId = await newUser("cafeteria_staff");
        mealId = await newMeal();
        otherMealId = await newMeal();
        photoFolder = fs.mkdtempSync(path.join(os.tmpdir(), "issue-photos-"));
    });

    after(async () => {
        if (!pool) return;
        if (created.orders.length) {
            await pool.query("DELETE FROM audit_logs WHERE target_type = 'order_issue' AND target_id IN (SELECT issue_id FROM order_issues WHERE order_id = ANY($1::int[]))", [created.orders]);
            await pool.query("DELETE FROM order_issues WHERE order_id = ANY($1::int[])", [created.orders]);
            await pool.query("DELETE FROM no_show_records WHERE order_id = ANY($1::int[])", [created.orders]);
            await pool.query("DELETE FROM order_items WHERE order_id = ANY($1::int[])", [created.orders]);
            await pool.query("DELETE FROM orders WHERE order_id = ANY($1::int[])", [created.orders]);
        }
        if (created.meals.length) await pool.query("DELETE FROM menu_items WHERE menu_item_id = ANY($1::int[])", [created.meals]);
        if (created.users.length) {
            await pool.query("DELETE FROM audit_logs WHERE actor_user_id = ANY($1::int[])", [created.users]);
            await pool.query("DELETE FROM users WHERE user_id = ANY($1::int[])", [created.users]);
        }
        fs.rmSync(photoFolder, { recursive: true, force: true });
        await pool.end();
    });

    // ---------- reporting ----------

    test("a customer can report a missing item from their own picked-up order", async () => {
        const o = await pickedUpOrder();
        const result = await create(o.customer, o.orderId, report(o.orderItemId));

        assert.ok(result.issueId);
        const row = await status(result.issueId);
        assert.equal(row.status, "open");
        assert.equal(row.user_id, o.customer);
    });

    test("a customer can report an incorrect item, with no photo or description", async () => {
        const o = await pickedUpOrder();
        const result = await create(o.customer, o.orderId, report(o.orderItemId, { issueType: "incorrect" }));

        assert.ok(result.issueId);
        const photosSaved = await pool.query("SELECT 1 FROM order_issue_photos WHERE issue_id = $1", [result.issueId]);
        assert.equal(photosSaved.rows.length, 0);
    });

    test("another customer's order cannot be reported", async () => {
        const o = await pickedUpOrder();
        const stranger = await newUser();

        const result = await create(stranger, o.orderId, report(o.orderItemId));
        assert.equal(result.error?.status, 404);
    });

    test("an item that is not in the order cannot be reported", async () => {
        const o = await pickedUpOrder();
        const other = await pickedUpOrder();

        const result = await create(o.customer, o.orderId, report(other.orderItemId));
        assert.equal(result.error?.status, 404);
    });

    test("reports after the window, or without a saved pickup time, are refused", async () => {
        const window = await issues.getReportWindowMinutes(pool);

        const late = await pickedUpOrder({ minutesAgo: window + 1 });
        assert.equal((await create(late.customer, late.orderId, report(late.orderItemId))).error?.status, 409);

        const noTime = await pickedUpOrder({ minutesAgo: null });
        assert.equal((await create(noTime.customer, noTime.orderId, report(noTime.orderItemId))).error?.status, 409);
    });

    test("orders that are not picked up cannot be reported", async () => {
        for (const orderStatus of ["pending", "preparing", "ready", "cancelled", "no_show"]) {
            const o = await pickedUpOrder({ status: orderStatus });
            const result = await create(o.customer, o.orderId, report(o.orderItemId));
            assert.equal(result.error?.status, 409, orderStatus);
        }
    });

    test("the quantity cannot be more than was ordered", async () => {
        const o = await pickedUpOrder({ quantity: 2 });
        const result = await create(o.customer, o.orderId, report(o.orderItemId, { quantity: 3 }));
        assert.equal(result.error?.status, 400);
    });

    test("duplicate active reports are refused, also when sent at the same time", async () => {
        const o = await pickedUpOrder();
        const results = await Promise.all([1, 2, 3].map(() => create(o.customer, o.orderId, report(o.orderItemId))));

        assert.equal(results.filter((r) => r.issueId).length, 1);
        assert.equal(results.filter((r) => r.error?.status === 409).length, 2);

        // A different issue type for the same item is a separate report.
        const incorrect = await create(o.customer, o.orderId, report(o.orderItemId, { issueType: "incorrect" }));
        assert.ok(incorrect.issueId);
    });

    test("after a rejection, the same item can be reported again inside the window", async () => {
        const o = await pickedUpOrder();
        const first = await create(o.customer, o.orderId, report(o.orderItemId));
        await act(first.issueId, { action: "reject", reason: "Checked the tray photo" });

        const second = await create(o.customer, o.orderId, report(o.orderItemId));
        assert.ok(second.issueId);
        assert.equal((await status(first.issueId)).status, "rejected", "the old report is kept");
    });

    // ---------- staff decisions ----------

    test("rejection needs a reason, and the reason is saved", async () => {
        const o = await pickedUpOrder();
        const { issueId } = await create(o.customer, o.orderId, report(o.orderItemId));

        await assert.rejects(
            pool.query("UPDATE order_issues SET status = 'rejected' WHERE issue_id = $1", [issueId]),
            /order_issues_rejection_reason_check/
        );

        const result = await act(issueId, { action: "reject", reason: "Customer received it at the counter" });
        assert.equal(result.changed, true);
        const row = await status(issueId);
        assert.equal(row.status, "rejected");
        assert.equal(row.rejection_reason, "Customer received it at the counter");
        assert.equal(row.handled_by, staffId);
    });

    test("an alternative counts only after the customer accepts it", async () => {
        const o = await pickedUpOrder();
        const { issueId } = await create(o.customer, o.orderId, report(o.orderItemId, { issueType: "incorrect" }));

        await act(issueId, { action: "offer_alternative", menuItemId: otherMealId, note: null });
        let row = await status(issueId);
        assert.equal(row.status, "awaiting_customer");
        assert.equal(row.customer_response, null);

        const stranger = await newUser();
        assert.equal((await answer(stranger, issueId, "accept")).error?.status, 404, "only the reporter can answer");

        await answer(o.customer, issueId, "accept");
        row = await status(issueId);
        assert.equal(row.status, "resolved");
        assert.equal(row.customer_response, "accepted");
        assert.equal(row.alternative_menu_item_id, otherMealId);

        const again = await answer(o.customer, issueId, "accept");
        assert.equal(again.unchanged, true, "accepting twice is safe");
    });

    test("declining sends the report back to staff and keeps the history", async () => {
        const o = await pickedUpOrder();
        const { issueId } = await create(o.customer, o.orderId, report(o.orderItemId));

        await act(issueId, { action: "offer_replacement", note: null });
        await answer(o.customer, issueId, "decline");

        const row = await status(issueId);
        assert.equal(row.status, "under_review");
        assert.equal(row.resolution_type, null);
        const events = (await issues.getIssueForStaff(pool, issueId)).events.map((e) => e.event_type);
        assert.deepEqual(events, ["created", "replacement_offered", "offer_declined"]);
    });

    test("an unavailable meal cannot be offered as the alternative", async () => {
        const o = await pickedUpOrder();
        const { issueId } = await create(o.customer, o.orderId, report(o.orderItemId));
        const offMeal = await newMeal(false);

        assert.equal((await act(issueId, { action: "offer_alternative", menuItemId: offMeal })).error?.status, 409);
    });

    test("a refund is completed only after staff confirm it was done in HitPay", async () => {
        const o = await pickedUpOrder({ quantity: 2 });
        const { issueId } = await create(o.customer, o.orderId, report(o.orderItemId, { quantity: 2 }));

        await act(issueId, { action: "start_refund", note: null });
        let row = await status(issueId);
        assert.equal(row.refund_status, "pending");
        assert.equal(row.status, "under_review");
        assert.equal(Number(row.refund_amount), 100, "price paid x reported quantity");

        assert.equal((await act(issueId, { action: "reject", reason: "changed mind" })).error?.status, 409);

        await act(issueId, { action: "confirm_refund" });
        row = await status(issueId);
        assert.equal(row.status, "resolved");
        assert.equal(row.refund_status, "completed");

        assert.equal((await act(issueId, { action: "confirm_refund" })).unchanged, true, "confirming twice is safe");
    });

    test("repeated or late staff actions are safe", async () => {
        const o = await pickedUpOrder();
        const { issueId } = await create(o.customer, o.orderId, report(o.orderItemId));

        assert.equal((await act(issueId, { action: "start_review" })).changed, true);
        assert.equal((await act(issueId, { action: "start_review" })).unchanged, true);

        await act(issueId, { action: "reject", reason: "Not a cafeteria error" });
        assert.equal((await act(issueId, { action: "offer_replacement" })).error?.status, 409);
    });

    test("two staff acting at the same time: one decision wins", async () => {
        const o = await pickedUpOrder();
        const { issueId } = await create(o.customer, o.orderId, report(o.orderItemId));
        const otherStaff = await newUser("cafeteria_staff");

        const results = await Promise.all([
            act(issueId, { action: "offer_replacement", note: null }, staffId),
            act(issueId, { action: "reject", reason: "Duplicate report" }, otherStaff)
        ]);

        const succeeded = results.filter((r) => r.changed);
        assert.equal(succeeded.length, 1);
        const row = await status(issueId);
        assert.ok(["awaiting_customer", "rejected"].includes(row.status));
    });

    // ---------- other records stay untouched ----------

    test("reports never change the order, payment or no-show records", async () => {
        const o = await pickedUpOrder();
        const before = (await pool.query("SELECT status, total_amount FROM orders WHERE order_id = $1", [o.orderId])).rows[0];
        const { issueId } = await create(o.customer, o.orderId, report(o.orderItemId));
        await act(issueId, { action: "start_refund", note: null });
        await act(issueId, { action: "confirm_refund" });

        const after = (await pool.query("SELECT status, total_amount FROM orders WHERE order_id = $1", [o.orderId])).rows[0];
        assert.deepEqual(after, before);
        const noShows = await pool.query("SELECT 1 FROM no_show_records WHERE order_id = $1", [o.orderId]);
        assert.equal(noShows.rows.length, 0);
        const item = await pool.query("SELECT quantity, subtotal FROM order_items WHERE order_item_id = $1", [o.orderItemId]);
        assert.equal(item.rows[0].quantity, 2);
    });

    test("customers only see their own reports, without staff or customer details", async () => {
        const o = await pickedUpOrder();
        const other = await pickedUpOrder();
        await create(o.customer, o.orderId, report(o.orderItemId));
        await create(other.customer, other.orderId, report(other.orderItemId));

        const mine = await issues.listMyIssues(pool, o.customer);
        assert.ok(mine.every((issue) => issue.order_id === o.orderId));
        assert.ok(mine.every((issue) => !("customer_name" in issue) && !("handled_by" in issue)));
    });

    // ---------- analytics ----------

    test("confirmed issues are left out of item sales; open or rejected ones are not", async () => {
        const o = await pickedUpOrder({ quantity: 2 });
        const sold = async () => {
            const row = await pool.query(
                "SELECT quantity, subtotal FROM order_item_sales WHERE order_item_id = $1",
                [o.orderItemId]
            );
            return row.rows[0];
        };

        const { issueId } = await create(o.customer, o.orderId, report(o.orderItemId, { quantity: 1 }));
        assert.equal((await sold()).quantity, 2, "an open report does not change sales yet");

        await act(issueId, { action: "offer_replacement", note: null });
        await answer(o.customer, issueId, "accept");
        assert.deepEqual(await sold(), { quantity: 1, subtotal: "50.00" });

        const adjustment = await pool.query("SELECT issue_value FROM order_issue_adjustments WHERE order_id = $1", [o.orderId]);
        assert.equal(adjustment.rows[0].issue_value, "50.00");

        const best = await getBestSellers(pool);
        const entry = best.find((item) => item.menu_item_id === mealId);
        if (entry) {
            const total = await pool.query(
                `SELECT SUM(oi.quantity)::int AS q FROM order_item_sales oi JOIN orders o2 ON o2.order_id = oi.order_id
                 WHERE oi.menu_item_id = $1 AND o2.status = 'picked_up'`,
                [mealId]
            );
            assert.equal(entry.quantity_sold, total.rows[0].q, "best sellers use the adjusted quantities");
        }
    });

    // ---------- photos ----------

    test("photos are optional, private and checked", async () => {
        const o = await pickedUpOrder();
        const { issueId } = await create(o.customer, o.orderId, report(o.orderItemId));
        const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

        const stranger = await newUser();
        assert.equal((await tx((c) => photos.savePhoto(c, stranger, issueId, png, photoFolder))).error?.status, 404);
        assert.equal((await tx((c) => photos.savePhoto(c, o.customer, issueId, Buffer.from("text"), photoFolder))).error?.status, 400);

        const saved = await tx((c) => photos.savePhoto(c, o.customer, issueId, png, photoFolder));
        assert.ok(saved.photoId);

        assert.ok(await photos.findPhoto(pool, { userId: o.customer, role: "student" }, issueId, saved.photoId, photoFolder));
        assert.ok(await photos.findPhoto(pool, { userId: staffId, role: "cafeteria_staff" }, issueId, saved.photoId, photoFolder));
        assert.equal(await photos.findPhoto(pool, { userId: stranger, role: "student" }, issueId, saved.photoId, photoFolder), null);

        const found = await photos.findPhoto(pool, { userId: o.customer, role: "student" }, issueId, saved.photoId, photoFolder);
        assert.ok(found.filePath.startsWith(photoFolder), "stored in the private folder");
        assert.ok(!found.filePath.includes(`${path.sep}uploads${path.sep}`), "never in the public uploads folder");
    });
});
