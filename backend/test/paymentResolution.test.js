// Regression tests: payment resolution workflow (follow-up to PR #99 / issue #96).
//
// Run:   TEST_DB_NAME=campus_cafeteria_test npm test      (from /backend)
//
// What is covered:
//   * slot_full, time_passed and paid_after_cancel orders are flagged, not changed
//   * flagged orders are outside the kitchen queue and have no queue number
//   * customer and staff resolution (slot / asap / refund / refunded), incl. races
//   * amount mismatch is recorded as manual_review, never lost
//   * payment webhook idempotency (duplicate and concurrent deliveries)
//   * cross-midnight payment no longer collides on the queue number
//   * cancel and confirm cannot deadlock (they lock in the same order)
//   * staff must confirm before a no-show is recorded
//
// Safety: same rules as the other tests (testSupport/testDb.js). The routes
// under test are pointed at TEST_DB_NAME before they are loaded, so the
// development database in backend/.env is never touched. Each test creates its
// own rows and only those rows are removed at the end. pickup_settings is
// restored to its original values.
//
// The HTTP tests start the real Express routers on a random local port. HitPay
// itself is never called: the webhook is signed with a throw-away salt and the
// HitPay "get payment request" lookup is replaced by a stub.

const { describe, test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const { SKIP, TEST_DB_NAME, openTestPool } = require("../testSupport/testDb");

const WEBHOOK_SALT = "test-webhook-salt";

describe("payment resolution workflow", { skip: SKIP }, () => {
    let pool;
    let server;
    let base;
    let confirmPayment;
    let COMMITTED_RESULTS;
    let originalSettings;
    let jwt;
    let hitpayStub = { status: "completed", amount: "50.00" };

    const runId = `r${Date.now()}`;
    let counter = 0;
    const created = { orders: [], users: [] };
    let student;
    let otherStudent;
    let staff;

    // ---------- helpers ----------

    const slot = (n) => new Date(Date.UTC(2099, 1, 1, 2, 0) + n * 15 * 60000).toISOString();

    async function newUser(role = "student") {
        counter += 1;
        const result = await pool.query(
            `INSERT INTO users (password, role, email, fname, lname)
             VALUES ('x', $1, $2, 'Test', 'User') RETURNING user_id`,
            [role, `resolution-${runId}-${counter}@example.test`]
        );
        created.users.push(result.rows[0].user_id);
        return result.rows[0].user_id;
    }

    const token = (userId, role) =>
        jwt.sign({ user_id: userId, role }, process.env.JWT_SECRET, { expiresIn: "1h", algorithm: "HS256" });

    async function api(method, path, who, body) {
        const headers = { Authorization: `Bearer ${token(who.id, who.role)}` };
        if (body !== undefined) headers["Content-Type"] = "application/json";
        const response = await fetch(`${base}${path}`, {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body)
        });
        let data = null;
        try { data = await response.json(); } catch { /* no body */ }
        return { status: response.status, data };
    }

    async function webhook(sessionId, amount = 50) {
        const body = JSON.stringify({ id: sessionId, status: "completed", amount: String(amount) });
        const signature = crypto.createHmac("sha256", WEBHOOK_SALT).update(body).digest("hex");
        const response = await fetch(`${base}/api/payments/webhook`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Hitpay-Signature": signature,
                "Hitpay-Event-Object": "payment_request"
            },
            body
        });
        return { status: response.status, text: await response.text() };
    }

    // An unpaid order with a pending payment (what checkout creates).
    async function newOrder({ userId = student.id, scheduledAt = null, minutesOld = 1,
        status = "pending", orderDate = null } = {}) {
        const order = await pool.query(
            `INSERT INTO orders (user_id, total_amount, status, pickup_type, scheduled_pickup_at, ordered_at, order_date)
             VALUES ($1, 50, $2, $3, $4, CURRENT_TIMESTAMP - make_interval(mins => $5),
                     COALESCE($6::date, (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::date))
             RETURNING order_id`,
            [userId, status, scheduledAt ? "scheduled" : "asap", scheduledAt, minutesOld, orderDate]
        );
        const orderId = order.rows[0].order_id;
        created.orders.push(orderId);
        const sessionId = `res-${runId}-${orderId}`;
        await pool.query(
            `INSERT INTO payments (order_id, checkout_session_id, reference_number, amount, status)
             VALUES ($1, $2, $3, 50, $4)`,
            [orderId, sessionId, `ref-${sessionId}`, status === "cancelled" ? "cancelled" : "pending"]
        );
        return { orderId, sessionId };
    }

    // Same as the webhook and verify-payment: one transaction per confirmation.
    // No retry here on purpose, so a deadlock would show up as a thrown error.
    async function confirm(sessionId, amount = 50) {
        const client = await pool.connect();
        try {
            await client.query("BEGIN");
            const result = await confirmPayment(client, sessionId, amount, `evt-${sessionId}`);
            await client.query(COMMITTED_RESULTS.includes(result) ? "COMMIT" : "ROLLBACK");
            return result;
        } catch (error) {
            await client.query("ROLLBACK").catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    async function orderRow(orderId) {
        const result = await pool.query(
            `SELECT o.status, o.queue_number, o.pickup_type, o.scheduled_pickup_at, o.requested_pickup_at,
                    o.order_date::text AS order_date, o.resolution_reason, o.resolution_status,
                    o.resolution_outcome, o.resolution_resolved_by,
                    (SELECT p.status FROM payments p WHERE p.order_id = o.order_id
                      ORDER BY p.payment_id DESC LIMIT 1) AS payment_status
             FROM orders o WHERE o.order_id = $1`,
            [orderId]
        );
        return result.rows[0];
    }

    // A paid order flagged slot_full (capacity 1, an older customer holds the slot).
    let slotCounter = 100;
    async function flaggedSlotFull() {
        await pool.query("UPDATE pickup_settings SET slot_capacity = 1 WHERE setting_id = 1");
        const when = slot(slotCounter++);
        const holder = await newOrder({ userId: otherStudent.id, scheduledAt: when, minutesOld: 5 });
        assert.equal(await confirm(holder.sessionId), "paid");
        const late = await newOrder({ scheduledAt: when, minutesOld: 70 });
        assert.equal(await confirm(late.sessionId), "paid_needs_resolution");
        return { ...late, when };
    }

    // A paid order flagged paid_after_cancel (cancelled through the real route).
    async function flaggedAfterCancel(scheduledAt = null) {
        const o = await newOrder({ scheduledAt });
        const cancelled = await api("PATCH", `/api/orders/${o.orderId}/cancel`, student);
        assert.equal(cancelled.status, 200, JSON.stringify(cancelled.data));
        const hook = await webhook(o.sessionId);
        assert.equal(hook.status, 200, hook.text);
        return o;
    }

    // "HH:MM" of today's slot `ahead` slots after the next one, or null near midnight.
    function todaySlot(ahead = 0) {
        const parts = new Intl.DateTimeFormat("en-GB", {
            timeZone: "Asia/Manila", hour12: false, hour: "2-digit", minute: "2-digit"
        }).formatToParts(new Date()).reduce((acc, p) => (acc[p.type] = p.value, acc), {});
        const nowMinutes = Number(parts.hour) * 60 + Number(parts.minute);
        const minutes = Math.ceil((nowMinutes + 2) / 15) * 15 + ahead * 15;
        if (minutes > 23 * 60) return null;
        return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    }

    async function staffQueueIds() {
        const list = await api("GET", "/api/staff/orders", staff);
        assert.equal(list.status, 200);
        return list.data.map((o) => o.order_id);
    }

    // ---------- setup / teardown ----------

    before(async () => {
        process.env.DB_NAME = TEST_DB_NAME;
        if (process.env.TEST_DB_HOST) process.env.DB_HOST = process.env.TEST_DB_HOST;
        if (process.env.TEST_DB_PORT) process.env.DB_PORT = process.env.TEST_DB_PORT;
        if (process.env.TEST_DB_USER) process.env.DB_USER = process.env.TEST_DB_USER;
        if (process.env.TEST_DB_PASSWORD) process.env.DB_PASSWORD = process.env.TEST_DB_PASSWORD;
        process.env.JWT_SECRET = `test-secret-${runId}`;
        process.env.HITPAY_WEBHOOK_SALT = WEBHOOK_SALT;

        pool = await openTestPool();

        const migrated = await pool.query(
            `SELECT 1 FROM information_schema.columns
             WHERE table_name = 'orders' AND column_name = 'resolution_status'`
        );
        assert.ok(migrated.rows.length > 0, "Apply migration 010 to the test database first.");

        originalSettings = (await pool.query("SELECT * FROM pickup_settings WHERE setting_id = 1")).rows[0];

        // HitPay is never called: replace the lookup before the routes are loaded.
        const hitpay = require("../services/hitpay");
        hitpay.getPaymentRequest = async () => hitpayStub;

        jwt = require("jsonwebtoken");
        ({ confirmPayment, COMMITTED_RESULTS } = require("../services/paymentConfirm"));

        const express = require("express");
        const app = express();
        app.use("/api/payments", express.raw({ type: "application/json" }), require("../routes/payments"));
        app.use(express.json());
        app.use("/api/orders", require("../routes/orders"));
        app.use("/api/staff", require("../routes/staffOrders"));
        server = await new Promise((resolve) => {
            const s = app.listen(0, "127.0.0.1", () => resolve(s));
        });
        base = `http://127.0.0.1:${server.address().port}`;

        student = { id: await newUser("student"), role: "student" };
        otherStudent = { id: await newUser("student"), role: "student" };
        staff = { id: await newUser("cafeteria_staff"), role: "cafeteria_staff" };

        // Open all day, no lead time: any near-future slot today is bookable.
        await pool.query(
            `UPDATE pickup_settings
             SET open_time = '00:00', close_time = '23:59', slot_minutes = 15, slot_capacity = 10,
                 prep_lead_minutes = 20, booking_buffer_minutes = 0
             WHERE setting_id = 1`
        );
    });

    after(async () => {
        if (server) await new Promise((resolve) => server.close(resolve));
        if (!pool) return;

        try {
            if (originalSettings) {
                await pool.query(
                    `UPDATE pickup_settings
                     SET open_time = $1, close_time = $2, slot_minutes = $3, slot_capacity = $4,
                         prep_lead_minutes = $5, booking_buffer_minutes = $6
                     WHERE setting_id = 1`,
                    [
                        originalSettings.open_time, originalSettings.close_time, originalSettings.slot_minutes,
                        originalSettings.slot_capacity, originalSettings.prep_lead_minutes,
                        originalSettings.booking_buffer_minutes
                    ]
                );
            }

            // Only rows created by this run, children first.
            const payments = await pool.query(
                "SELECT payment_id FROM payments WHERE order_id = ANY($1::int[])", [created.orders]
            );
            const paymentIds = payments.rows.map((r) => r.payment_id);

            await pool.query(
                `DELETE FROM audit_logs
                 WHERE actor_user_id = ANY($1::int[])
                    OR (target_type = 'order' AND target_id = ANY($2::int[]))
                    OR (target_type = 'payment' AND target_id = ANY($3::int[]))`,
                [created.users, created.orders, paymentIds]
            );
            await pool.query("DELETE FROM customer_restrictions WHERE user_id = ANY($1::int[])", [created.users]);
            await pool.query(
                "DELETE FROM no_show_records WHERE order_id = ANY($1::int[]) OR user_id = ANY($2::int[])",
                [created.orders, created.users]
            );
            await pool.query("DELETE FROM orders WHERE order_id = ANY($1::int[])", [created.orders]);
            await pool.query("DELETE FROM users WHERE user_id = ANY($1::int[])", [created.users]);
        } finally {
            await pool.end();
        }
    });

    // ---------- B: late payment (time_passed) ----------

    describe("late payment (time_passed)", () => {
        test("preparation cut-off already passed: flagged, original time kept, no queue number", async () => {
            // Pickup was 10 minutes ago. Cut-off = pickup - 20 min prep lead: long gone.
            const past = (await pool.query("SELECT CURRENT_TIMESTAMP - interval '10 minutes' AS t")).rows[0].t.toISOString();
            const o = await newOrder({ scheduledAt: past });

            assert.equal(await confirm(o.sessionId), "paid_needs_resolution");

            const row = await orderRow(o.orderId);
            assert.equal(row.payment_status, "paid");
            assert.equal(row.resolution_reason, "time_passed");
            assert.equal(row.resolution_status, "open");
            assert.equal(row.pickup_type, "scheduled", "an unservable time is flagged, not silently changed");
            assert.equal(new Date(row.scheduled_pickup_at).toISOString(), past);
            assert.equal(new Date(row.requested_pickup_at).toISOString(), past);
            assert.equal(row.queue_number, null);
        });

        test("the existing prep lead time is the cut-off (no new value): 19 min late, 30 min ok", async () => {
            // prep_lead_minutes = 20. Pickup in 19 minutes: cut-off passed 1 minute ago.
            const tooLate = (await pool.query("SELECT CURRENT_TIMESTAMP + interval '19 minutes' AS t")).rows[0].t.toISOString();
            const a = await newOrder({ scheduledAt: tooLate });
            assert.equal(await confirm(a.sessionId), "paid_needs_resolution");
            assert.equal((await orderRow(a.orderId)).resolution_reason, "time_passed");

            // Pickup in 30 minutes: cut-off is 10 minutes away, still servable.
            const fine = (await pool.query("SELECT CURRENT_TIMESTAMP + interval '30 minutes' AS t")).rows[0].t.toISOString();
            const b = await newOrder({ scheduledAt: fine });
            assert.equal(await confirm(b.sessionId), "paid");
            const row = await orderRow(b.orderId);
            assert.equal(row.resolution_status, null);
            assert.equal(row.pickup_type, "scheduled");
            assert.ok(row.queue_number > 0);
        });

        test("ASAP orders are never flagged for time", async () => {
            const o = await newOrder({ scheduledAt: null, minutesOld: 600 });
            assert.equal(await confirm(o.sessionId), "paid");
            assert.equal((await orderRow(o.orderId)).resolution_status, null);
        });
    });

    // ---------- D: cancelled orders are not revived (paid_after_cancel) ----------

    describe("paid after cancel", () => {
        test("a late payment does not revive the cancelled order; it is flagged", async () => {
            const o = await flaggedAfterCancel();

            const row = await orderRow(o.orderId);
            assert.equal(row.status, "cancelled", "the cancelled order stays cancelled");
            assert.equal(row.payment_status, "paid", "the money was taken, so it is recorded");
            assert.equal(row.resolution_reason, "paid_after_cancel");
            assert.equal(row.resolution_status, "open");
            assert.equal(row.queue_number, null);
            assert.ok(!(await staffQueueIds()).includes(o.orderId), "not in the kitchen queue");
        });

        test("customer chooses ASAP: the order enters today's queue", async () => {
            const o = await flaggedAfterCancel();

            const result = await api("POST", `/api/orders/${o.orderId}/resolution`, student, { choice: "asap" });
            assert.equal(result.status, 200, JSON.stringify(result.data));

            const row = await orderRow(o.orderId);
            assert.equal(row.status, "pending");
            assert.equal(row.pickup_type, "asap");
            assert.ok(row.queue_number > 0);
            assert.equal(row.resolution_status, "resolved");
            assert.equal(row.resolution_outcome, "asap");
            assert.equal(row.resolution_resolved_by, student.id);
            assert.ok((await staffQueueIds()).includes(o.orderId), "now in the kitchen queue");
        });
    });

    // ---------- A: resolution workflow ----------

    describe("resolution workflow", () => {
        test("a flagged order is outside the kitchen queue and cannot be prepared or cancelled", async () => {
            const o = await flaggedSlotFull();

            assert.ok(!(await staffQueueIds()).includes(o.orderId));

            const listed = await api("GET", "/api/staff/resolutions", staff);
            assert.equal(listed.status, 200);
            const found = listed.data.orders.find((r) => r.order_id === o.orderId);
            assert.ok(found, "listed for staff resolution");
            assert.equal(found.resolution_reason, "slot_full");
            assert.equal(found.resolution_status, "open");
            assert.equal(found.checkout_session_id, o.sessionId, "staff need the HitPay ID to refund");
            assert.equal(found.customer_name, undefined, "no customer details are sent");

            const prepare = await api("PATCH", `/api/staff/orders/${o.orderId}/status`, staff, { status: "preparing" });
            assert.equal(prepare.status, 409, JSON.stringify(prepare.data));
            assert.equal((await orderRow(o.orderId)).status, "pending");

            const cancel = await api("PATCH", `/api/orders/${o.orderId}/cancel`, student);
            assert.equal(cancel.status, 409);
            assert.equal((await orderRow(o.orderId)).status, "pending");
        });

        test("a flagged order is never moved automatically (stays open, scheduled time kept)", async () => {
            const o = await flaggedSlotFull();
            // Make the order look as if it had been waiting for a long time.
            await pool.query(
                `UPDATE orders SET resolution_opened_at = CURRENT_TIMESTAMP - interval '3 days',
                                   ordered_at = CURRENT_TIMESTAMP - interval '3 days' WHERE order_id = $1`,
                [o.orderId]
            );
            // Other activity: a normal payment is confirmed and the lists are read.
            const other = await newOrder({ scheduledAt: null });
            assert.equal(await confirm(other.sessionId), "paid");
            await api("GET", "/api/staff/resolutions", staff);

            const row = await orderRow(o.orderId);
            assert.equal(row.resolution_status, "open");
            assert.equal(row.pickup_type, "scheduled");
            assert.equal(new Date(row.scheduled_pickup_at).toISOString(), o.when);
            assert.equal(row.queue_number, null);
        });

        test("customer chooses another slot: validated, capacity re-checked, enters the queue", async (t) => {
            const first = todaySlot(0);
            const second = todaySlot(1);
            if (!first || !second) return t.skip("too close to midnight");

            const o = await flaggedSlotFull();
            await pool.query("UPDATE pickup_settings SET slot_capacity = 1, prep_lead_minutes = 0 WHERE setting_id = 1");

            // The first slot is taken by a paid order: the choice is refused, nothing changes.
            const when = (await pool.query(
                `SELECT ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::date + $1::time) AT TIME ZONE 'Asia/Manila' AS ts`,
                [first]
            )).rows[0].ts.toISOString();
            const taker = await newOrder({ userId: otherStudent.id, scheduledAt: when });
            assert.equal(await confirm(taker.sessionId), "paid");

            const refused = await api("POST", `/api/orders/${o.orderId}/resolution`, student, { choice: "slot", time: first });
            assert.equal(refused.status, 409, JSON.stringify(refused.data));
            let row = await orderRow(o.orderId);
            assert.equal(row.resolution_status, "open");
            assert.equal(row.queue_number, null);

            // The next slot is free.
            const accepted = await api("POST", `/api/orders/${o.orderId}/resolution`, student, { choice: "slot", time: second });
            assert.equal(accepted.status, 200, JSON.stringify(accepted.data));
            row = await orderRow(o.orderId);
            assert.equal(row.resolution_status, "resolved");
            assert.equal(row.resolution_outcome, "slot");
            assert.equal(row.pickup_type, "scheduled");
            assert.notEqual(new Date(row.scheduled_pickup_at).toISOString(), o.when);
            assert.equal(new Date(row.requested_pickup_at).toISOString(), o.when, "the original time is still on record");
            assert.ok(row.queue_number > 0);
            assert.ok((await staffQueueIds()).includes(o.orderId));

            await pool.query("UPDATE pickup_settings SET prep_lead_minutes = 20 WHERE setting_id = 1");
        });

        test("customer asks for a refund: stays out of the queue; staff refund by hand and confirm", async () => {
            const o = await flaggedSlotFull();

            const asked = await api("POST", `/api/orders/${o.orderId}/resolution`, student, { choice: "refund" });
            assert.equal(asked.status, 200, JSON.stringify(asked.data));
            let row = await orderRow(o.orderId);
            assert.equal(row.resolution_status, "refund_requested");
            assert.equal(row.queue_number, null);
            assert.ok(!(await staffQueueIds()).includes(o.orderId));

            // The customer cannot change their mind while the refund is pending.
            const again = await api("POST", `/api/orders/${o.orderId}/resolution`, student, { choice: "asap" });
            assert.equal(again.status, 409);

            // Staff must confirm that the refund was really made in HitPay.
            const unconfirmed = await api("POST", `/api/staff/orders/${o.orderId}/resolution`, staff, { choice: "refunded" });
            assert.equal(unconfirmed.status, 400);
            assert.equal((await orderRow(o.orderId)).resolution_status, "refund_requested");

            const done = await api("POST", `/api/staff/orders/${o.orderId}/resolution`, staff,
                { choice: "refunded", confirm_refund_done: true });
            assert.equal(done.status, 200, JSON.stringify(done.data));
            row = await orderRow(o.orderId);
            assert.equal(row.status, "cancelled");
            assert.equal(row.payment_status, "refunded");
            assert.equal(row.resolution_status, "resolved");
            assert.equal(row.resolution_outcome, "refunded");
            assert.equal(row.resolution_resolved_by, staff.id);
        });

        test("staff can resolve for the customer (ASAP)", async () => {
            const o = await flaggedSlotFull();

            const done = await api("POST", `/api/staff/orders/${o.orderId}/resolution`, staff, { choice: "asap" });
            assert.equal(done.status, 200, JSON.stringify(done.data));

            const row = await orderRow(o.orderId);
            assert.equal(row.resolution_outcome, "asap");
            assert.equal(row.resolution_resolved_by, staff.id);
            assert.ok(row.queue_number > 0);
        });

        test("choices are limited by role, and customers only reach their own orders", async () => {
            const o = await flaggedSlotFull();

            assert.equal((await api("POST", `/api/orders/${o.orderId}/resolution`, otherStudent, { choice: "asap" })).status, 404);
            assert.equal((await api("POST", `/api/orders/${o.orderId}/resolution`, student, { choice: "refunded" })).status, 400);
            assert.equal((await api("POST", `/api/staff/orders/${o.orderId}/resolution`, staff, { choice: "refund" })).status, 400);
            assert.equal((await api("POST", `/api/staff/orders/${o.orderId}/resolution`, student, { choice: "asap" })).status, 403);
            assert.equal((await api("POST", `/api/orders/${o.orderId}/resolution`, student, { choice: "asap", extra: 1 })).status, 400);
            assert.equal((await orderRow(o.orderId)).resolution_status, "open", "nothing changed");

            const ordinary = await newOrder({ scheduledAt: null });
            assert.equal(await confirm(ordinary.sessionId), "paid");
            assert.equal((await api("POST", `/api/orders/${ordinary.orderId}/resolution`, student, { choice: "asap" })).status, 409,
                "an ordinary order does not need a decision");
        });

        test("CONCURRENT: simultaneous choices resolve the order exactly once", async () => {
            const o = await flaggedSlotFull();

            const results = await Promise.all([
                api("POST", `/api/orders/${o.orderId}/resolution`, student, { choice: "asap" }),
                api("POST", `/api/orders/${o.orderId}/resolution`, student, { choice: "asap" }),
                api("POST", `/api/orders/${o.orderId}/resolution`, student, { choice: "refund" }),
                api("POST", `/api/staff/orders/${o.orderId}/resolution`, staff, { choice: "asap" }),
                api("POST", `/api/staff/orders/${o.orderId}/resolution`, staff, { choice: "asap" })
            ]);

            const statuses = results.map((r) => r.status).sort();
            assert.ok(statuses.every((s) => s === 200 || s === 409), JSON.stringify(statuses));

            const row = await orderRow(o.orderId);
            assert.ok(["resolved", "refund_requested"].includes(row.resolution_status));
            if (row.resolution_status === "resolved") {
                assert.ok(row.queue_number > 0, "an order that entered the queue has one number");
            } else {
                assert.equal(row.queue_number, null);
            }
        });
    });

    // ---------- D: amount mismatch -> manual review ----------

    describe("amount mismatch (manual review)", () => {
        test("is recorded, not lost; the order is not confirmed; duplicates change nothing", async () => {
            const o = await newOrder({ scheduledAt: null });

            const first = await webhook(o.sessionId, 49);
            assert.equal(first.status, 200, "200 so HitPay stops retrying; the payment is recorded");
            const duplicate = await webhook(o.sessionId, 49);
            assert.equal(duplicate.status, 200);

            const payment = (await pool.query(
                "SELECT status, review_reason, received_amount::text AS received FROM payments WHERE checkout_session_id = $1",
                [o.sessionId]
            )).rows[0];
            assert.equal(payment.status, "manual_review");
            assert.equal(payment.review_reason, "amount_mismatch");
            assert.equal(payment.received, "49.00");

            const row = await orderRow(o.orderId);
            assert.equal(row.queue_number, null);
            assert.ok(!(await staffQueueIds()).includes(o.orderId));

            // Even the correct amount arriving later does not confirm a payment under review.
            assert.equal(await confirm(o.sessionId), "already_handled");
            assert.equal((await orderRow(o.orderId)).payment_status, "manual_review");
        });

        test("staff see it and close the review after refunding by hand", async () => {
            const o = await newOrder({ scheduledAt: null });
            await webhook(o.sessionId, 10);

            const listed = await api("GET", "/api/staff/resolutions", staff);
            const review = listed.data.payment_reviews.find((r) => r.order_id === o.orderId);
            assert.ok(review);
            assert.equal(review.received_amount, "10.00");
            assert.equal(review.expected_amount, "50.00");

            const refused = await api("POST", `/api/staff/payments/${review.payment_id}/review-resolution`, staff, {});
            assert.equal(refused.status, 400, "needs the refund confirmation");

            const closed = await api("POST", `/api/staff/payments/${review.payment_id}/review-resolution`, staff,
                { confirm_refund_done: true });
            assert.equal(closed.status, 200, JSON.stringify(closed.data));
            const row = await orderRow(o.orderId);
            assert.equal(row.payment_status, "refunded");
            assert.equal(row.status, "cancelled");

            const second = await api("POST", `/api/staff/payments/${review.payment_id}/review-resolution`, staff,
                { confirm_refund_done: true });
            assert.equal(second.status, 409, "cannot be closed twice");
        });

        test("verify-payment reports the review and the resolution to the customer", async () => {
            const mismatch = await newOrder({ scheduledAt: null });
            hitpayStub = { status: "completed", amount: "12.00" };
            const a = await api("POST", `/api/orders/${mismatch.orderId}/verify-payment`, student);
            assert.equal(a.status, 200, JSON.stringify(a.data));
            assert.equal(a.data.payment_status, "manual_review");

            const full = await flaggedSlotFull(); // paid already; build another unpaid one for verify
            const when = full.when;
            const late = await newOrder({ scheduledAt: when, minutesOld: 80 });
            hitpayStub = { status: "completed", amount: "50.00" };
            const b = await api("POST", `/api/orders/${late.orderId}/verify-payment`, student);
            assert.equal(b.status, 200, JSON.stringify(b.data));
            assert.equal(b.data.payment_status, "paid");
            assert.equal(b.data.resolution_status, "open");

            const detail = await api("GET", `/api/orders/${late.orderId}`, student);
            assert.equal(detail.data.resolution_reason, "slot_full");
            assert.equal(detail.data.resolution_status, "open");
            assert.ok(detail.data.requested_pickup_at, "the customer is told which time they asked for");
        });
    });

    // ---------- webhook idempotency ----------

    describe("webhook idempotency", () => {
        test("CONCURRENT duplicate deliveries record the payment once and give one queue number", async () => {
            const o = await newOrder({ scheduledAt: null });

            const results = await Promise.all(Array.from({ length: 6 }, () => webhook(o.sessionId)));
            assert.ok(results.every((r) => r.status === 200), JSON.stringify(results));

            const payments = await pool.query("SELECT status FROM payments WHERE order_id = $1", [o.orderId]);
            assert.deepEqual(payments.rows.map((r) => r.status), ["paid"]);
            const row = await orderRow(o.orderId);
            assert.ok(row.queue_number > 0);
        });

        test("CONCURRENT duplicate deliveries of a flagged payment open one resolution", async () => {
            const o = await newOrder({ scheduledAt: (await pool.query("SELECT CURRENT_TIMESTAMP - interval '5 minutes' AS t")).rows[0].t.toISOString() });

            const results = await Promise.all(Array.from({ length: 6 }, () => webhook(o.sessionId)));
            assert.ok(results.every((r) => r.status === 200));

            const logs = await pool.query(
                "SELECT COUNT(*)::int AS n FROM audit_logs WHERE action = 'order_resolution_opened' AND target_id = $1",
                [o.orderId]
            );
            assert.equal(logs.rows[0].n, 1, "one flag, one log entry");
            assert.equal((await orderRow(o.orderId)).resolution_reason, "time_passed");
        });

        test("an unknown payment is acknowledged and ignored", async () => {
            const result = await webhook(`missing-${runId}`);
            assert.equal(result.status, 200);
        });
    });

    // ---------- D: cross-midnight ----------

    describe("cross-midnight payment", () => {
        test("an order placed yesterday and paid today joins today's queue without a collision", async () => {
            const yesterday = (await pool.query(
                "SELECT ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::date - 1)::text AS d"
            )).rows[0].d;

            // Yesterday's queue already used number 1 for another customer.
            const used = await newOrder({ userId: otherStudent.id, orderDate: yesterday });
            await pool.query("UPDATE orders SET queue_number = 1 WHERE order_id = $1", [used.orderId]);
            await pool.query("UPDATE payments SET status = 'paid' WHERE order_id = $1", [used.orderId]);

            // This order was placed yesterday evening and is paid after midnight.
            const late = await newOrder({ orderDate: yesterday, minutesOld: 30 });
            assert.equal(await confirm(late.sessionId), "paid");

            const row = await orderRow(late.orderId);
            const today = (await pool.query("SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::date::text AS d")).rows[0].d;
            assert.equal(row.order_date, today, "the order joins the day it entered the queue");
            assert.ok(row.queue_number > 0);

            const untouched = await orderRow(used.orderId);
            assert.equal(untouched.order_date, yesterday, "yesterday's orders are not changed");
            assert.equal(untouched.queue_number, 1);
        });
    });

    // ---------- D: cancel and confirm cannot deadlock ----------

    describe("cancel and confirm lock in the same order", () => {
        test("CONCURRENT: cancel + payment confirmation never deadlock (30 rounds)", async () => {
            for (let round = 0; round < 30; round++) {
                const o = await newOrder({ scheduledAt: null });

                // The confirmation runs WITHOUT the retry helper, so a deadlock
                // (40P01) would be thrown here, and the cancel route has no retry
                // either, so it would answer 500.
                const [confirmed, cancelled] = await Promise.all([
                    confirm(o.sessionId).then((r) => ({ ok: true, r }), (error) => ({ ok: false, error })),
                    api("PATCH", `/api/orders/${o.orderId}/cancel`, student)
                ]);

                assert.ok(confirmed.ok, `confirmation failed in round ${round}: ${confirmed.error && confirmed.error.message}`);
                assert.ok([200, 409].includes(cancelled.status), `cancel answered ${cancelled.status} in round ${round}`);
                assert.ok(["paid", "paid_needs_resolution"].includes(confirmed.r), confirmed.r);

                const row = await orderRow(o.orderId);
                assert.equal(row.payment_status, "paid", "the payment is always recorded");
            }
        });
    });

    // ---------- C: staff confirmation before a no-show ----------

    describe("no-show needs staff confirmation", () => {
        async function readyOverdueOrder() {
            const policy = (await pool.query(
                "SELECT pickup_window_minutes AS w, grace_period_minutes AS g FROM no_show_policy WHERE policy_id = 1"
            )).rows[0];
            const o = await newOrder({ scheduledAt: null });
            assert.equal(await confirm(o.sessionId), "paid");
            await pool.query(
                `UPDATE orders SET status = 'ready',
                        ready_at = CURRENT_TIMESTAMP - make_interval(mins => $2),
                        updated_at = CURRENT_TIMESTAMP - make_interval(mins => $2)
                 WHERE order_id = $1`,
                [o.orderId, policy.w + policy.g + 1]
            );
            return o;
        }

        test("without the confirmation nothing is recorded", async () => {
            const o = await readyOverdueOrder();

            // The old checkbox field (confirm_disposal) is no longer accepted (issue #98).
            for (const body of [undefined, {}, { confirm_no_show: false }, { confirm_no_show: "yes" }, { confirm_disposal: true }]) {
                const result = await api("POST", `/api/staff/orders/${o.orderId}/no-show`, staff, body);
                assert.equal(result.status, 400, JSON.stringify(body));
            }
            const extra = await api("POST", `/api/staff/orders/${o.orderId}/no-show`, staff, { confirm_no_show: true, x: 1 });
            assert.equal(extra.status, 400);

            assert.equal((await orderRow(o.orderId)).status, "ready");
            const records = await pool.query("SELECT 1 FROM no_show_records WHERE order_id = $1", [o.orderId]);
            assert.equal(records.rows.length, 0);
            const disposals = await pool.query("SELECT 1 FROM food_disposals WHERE order_id = $1", [o.orderId]);
            assert.equal(disposals.rows.length, 0);
        });

        test("with the confirmation it is recorded, and the food starts as pending (not discarded)", async () => {
            const o = await readyOverdueOrder();

            const result = await api("POST", `/api/staff/orders/${o.orderId}/no-show`, staff, { confirm_no_show: true });
            assert.equal(result.status, 200, JSON.stringify(result.data));
            assert.equal((await orderRow(o.orderId)).status, "no_show");

            const log = await pool.query(
                `SELECT details FROM audit_logs WHERE action = 'order_marked_no_show' AND target_id = $1`,
                [o.orderId]
            );
            assert.equal(log.rows[0].details.no_show_confirmed, true);
            assert.equal(log.rows[0].details.food_disposition, "pending");

            const disposal = await pool.query(
                "SELECT status, discarded_at, discarded_by FROM food_disposals WHERE order_id = $1",
                [o.orderId]
            );
            assert.deepEqual(disposal.rows, [{ status: "pending", discarded_at: null, discarded_by: null }]);
        });

        test("the existing timing rule still applies (15 + 5 comes from the policy row)", async () => {
            const o = await newOrder({ scheduledAt: null });
            assert.equal(await confirm(o.sessionId), "paid");
            await pool.query("UPDATE orders SET status = 'ready', ready_at = CURRENT_TIMESTAMP WHERE order_id = $1", [o.orderId]);

            const result = await api("POST", `/api/staff/orders/${o.orderId}/no-show`, staff, { confirm_no_show: true });
            assert.equal(result.status, 409, "just marked ready: the deadline has not passed");
        });
    });
});
