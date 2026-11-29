// Regression tests: scheduled-pickup slot capacity when a payment is confirmed
// (follow-up to PR #99 / issue #96).
//
// Run:   TEST_DB_NAME=campus_cafeteria_test npm test      (from /backend)
//
// Safety rules (test database only, name must end with "_test", skipped when
// TEST_DB_NAME is unset) are enforced in testSupport/testDb.js.
//
//  - The test database must already have migrations 001-010 applied
//    (see docs/scheduled-pickup.md). Nothing here creates or drops tables.
//  - Each test inserts its own rows and removes only those rows afterwards.
//    The one shared row, pickup_settings, is restored to its original values.
//  - Slots used by the confirmation tests are in the year 2099, so they never
//    collide with real bookings.

const { describe, test, before, after } = require("node:test");
const assert = require("node:assert/strict");

const { SKIP, openTestPool } = require("../testSupport/testDb");
const { confirmPayment, COMMITTED_RESULTS } = require("../services/paymentConfirm");
const { checkScheduledPickup } = require("../services/pickupSchedule");

describe("scheduled pickup: capacity at payment confirmation", { skip: SKIP }, () => {
    let pool;
    let originalSettings;
    const runId = `t${Date.now()}`;
    let counter = 0;
    const created = { orders: [], users: [] };

    // ---------- helpers ----------

    // A slot far in the future, 15 minutes apart. Each test uses its own n.
    const slot = (n) =>
        new Date(Date.UTC(2099, 0, 1, 2, 0) + n * 15 * 60000).toISOString();

    async function setCapacity(capacity) {
        await pool.query("UPDATE pickup_settings SET slot_capacity = $1 WHERE setting_id = 1", [capacity]);
    }

    async function newUser() {
        counter += 1;
        const result = await pool.query(
            `INSERT INTO users (password, role, email, fname, lname)
             VALUES ('x', 'student', $1, 'Test', 'Student') RETURNING user_id`,
            [`pickup-capacity-${runId}-${counter}@example.test`]
        );
        created.users.push(result.rows[0].user_id);
        return result.rows[0].user_id;
    }

    // An unpaid order with a pending payment (what checkout creates).
    //   scheduledAt: ISO string, or null for an ASAP order
    //   minutesOld:  how long ago the order was placed (> 60 = hold expired)
    async function newOrder({ scheduledAt = null, minutesOld = 1, status = "pending" } = {}) {
        const userId = await newUser();
        const order = await pool.query(
            `INSERT INTO orders (user_id, total_amount, status, pickup_type, scheduled_pickup_at, ordered_at)
             VALUES ($1, 50, $2, $3, $4, CURRENT_TIMESTAMP - make_interval(mins => $5))
             RETURNING order_id`,
            [userId, status, scheduledAt ? "scheduled" : "asap", scheduledAt, minutesOld]
        );
        const orderId = order.rows[0].order_id;
        created.orders.push(orderId);
        const sessionId = `cap-${runId}-${orderId}`;
        await pool.query(
            `INSERT INTO payments (order_id, checkout_session_id, reference_number, amount, status)
             VALUES ($1, $2, $3, 50, 'pending')`,
            [orderId, sessionId, `ref-${sessionId}`]
        );
        return { orderId, sessionId };
    }

    // Same call the webhook and verify-payment make: one transaction per confirmation.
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
            `SELECT o.status, o.queue_number, o.pickup_type, o.scheduled_pickup_at,
                    o.resolution_reason, o.resolution_status, o.requested_pickup_at,
                    (SELECT p.status FROM payments p WHERE p.order_id = o.order_id) AS payment_status
             FROM orders o WHERE o.order_id = $1`,
            [orderId]
        );
        return result.rows[0];
    }

    // Paid scheduled orders that HOLD a place in a slot, counted straight from
    // the database. A paid order that is waiting for a resolution has no place.
    async function paidScheduledIn(scheduledAt) {
        const result = await pool.query(
            `SELECT COUNT(*)::int AS count
             FROM orders o
             JOIN payments p ON p.order_id = o.order_id AND p.status = 'paid'
             WHERE o.scheduled_pickup_at = $1 AND o.status <> 'cancelled'
               AND (o.resolution_status IS NULL OR o.resolution_status = 'resolved')`,
            [scheduledAt]
        );
        return result.rows[0].count;
    }

    // ---------- setup / teardown ----------

    before(async () => {
        pool = await openTestPool();

        originalSettings = (await pool.query("SELECT * FROM pickup_settings WHERE setting_id = 1")).rows[0];
        assert.ok(originalSettings, "pickup_settings row is missing (run migration 009)");
    });

    after(async () => {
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

            // Only rows created by this run. payments are removed with their order (ON DELETE CASCADE).
            if (created.orders.length > 0) {
                await pool.query("DELETE FROM orders WHERE order_id = ANY($1::int[])", [created.orders]);
            }
            if (created.users.length > 0) {
                await pool.query("DELETE FROM users WHERE user_id = ANY($1::int[])", [created.users]);
            }
        } finally {
            await pool.end();
        }
    });

    // ---------- successful confirmation ----------

    test("a free slot: payment is confirmed, order stays scheduled and gets a queue number", async () => {
        await setCapacity(2);
        const when = slot(1);
        const a = await newOrder({ scheduledAt: when });

        assert.equal(await confirm(a.sessionId), "paid");

        const row = await orderRow(a.orderId);
        assert.equal(row.payment_status, "paid");
        assert.equal(row.status, "pending");
        assert.equal(row.pickup_type, "scheduled");
        assert.equal(new Date(row.scheduled_pickup_at).toISOString(), when);
        assert.ok(Number.isInteger(row.queue_number) && row.queue_number > 0);
    });

    test("filling the slot exactly to capacity is allowed", async () => {
        await setCapacity(2);
        const when = slot(2);
        const a = await newOrder({ scheduledAt: when });
        const b = await newOrder({ scheduledAt: when });

        assert.equal(await confirm(a.sessionId), "paid");
        assert.equal(await confirm(b.sessionId), "paid");
        assert.equal(await paidScheduledIn(when), 2);
    });

    test("an ASAP order is confirmed as before and ignores slots", async () => {
        await setCapacity(1);
        const a = await newOrder({ scheduledAt: null });

        assert.equal(await confirm(a.sessionId), "paid");

        const row = await orderRow(a.orderId);
        assert.equal(row.pickup_type, "asap");
        assert.equal(row.scheduled_pickup_at, null);
        assert.equal(row.payment_status, "paid");
        assert.ok(row.queue_number > 0);
    });

    test("existing results are unchanged: already paid, unknown payment", async () => {
        await setCapacity(1);
        const when = slot(3);
        const a = await newOrder({ scheduledAt: when });

        assert.equal(await confirm(a.sessionId), "paid");
        assert.equal(await confirm(a.sessionId), "already_paid");
        assert.equal(await confirm(`missing-${runId}`), "not_found");

        const row = await orderRow(a.orderId);
        assert.equal(row.pickup_type, "scheduled");
    });

    // ---------- the overbooking scenario found in the PR #99 audit ----------

    test("OVERBOOKING: late payment of an expired hold cannot exceed capacity", async () => {
        await setCapacity(1);
        const when = slot(4);

        // A booked the slot, never paid, and the hold expired (70 minutes old).
        const a = await newOrder({ scheduledAt: when, minutesOld: 70 });
        // B booked the freed slot and pays first.
        const b = await newOrder({ scheduledAt: when, minutesOld: 5 });
        assert.equal(await confirm(b.sessionId), "paid");

        // A now pays late. The slot is full, so A must not take a second place.
        // The order is flagged for resolution instead of being changed silently.
        assert.equal(await confirm(a.sessionId), "paid_needs_resolution");

        assert.equal(await paidScheduledIn(when), 1, "slot capacity (1) must hold");

        const rowA = await orderRow(a.orderId);
        assert.equal(rowA.payment_status, "paid", "the money was taken, so the payment is recorded");
        assert.equal(rowA.status, "pending", "the order is kept, not cancelled");
        assert.equal(rowA.resolution_reason, "slot_full");
        assert.equal(rowA.resolution_status, "open");
        assert.equal(rowA.pickup_type, "scheduled", "the original pickup is NOT changed silently");
        assert.equal(new Date(rowA.scheduled_pickup_at).toISOString(), when);
        assert.equal(new Date(rowA.requested_pickup_at).toISOString(), when);
        assert.equal(rowA.queue_number, null, "a flagged order is not in the kitchen queue");

        const rowB = await orderRow(b.orderId);
        assert.equal(rowB.pickup_type, "scheduled", "the customer who kept the slot is untouched");
        assert.equal(rowB.resolution_status, null);
    });

    test("a valid (unexpired) reservation of another customer is respected", async () => {
        await setCapacity(1);
        const when = slot(5);

        const stale = await newOrder({ scheduledAt: when, minutesOld: 90 }); // hold expired
        const holder = await newOrder({ scheduledAt: when, minutesOld: 10 }); // valid hold, not paid yet

        // The stale order pays first. The valid hold keeps priority.
        assert.equal(await confirm(stale.sessionId), "paid_needs_resolution");
        assert.equal((await orderRow(stale.orderId)).resolution_reason, "slot_full");

        // The valid holder pays afterwards and still gets its slot.
        assert.equal(await confirm(holder.sessionId), "paid");
        assert.equal((await orderRow(holder.orderId)).pickup_type, "scheduled");
        assert.equal(await paidScheduledIn(when), 1);
    });

    // ---------- expired / cancelled reservations ----------

    test("an expired unpaid reservation does not block another customer's payment", async () => {
        await setCapacity(1);
        const when = slot(6);

        await newOrder({ scheduledAt: when, minutesOld: 120 }); // expired, never paid
        const b = await newOrder({ scheduledAt: when, minutesOld: 5 });

        assert.equal(await confirm(b.sessionId), "paid");
        assert.equal((await orderRow(b.orderId)).pickup_type, "scheduled");
    });

    test("a cancelled order does not count towards capacity", async () => {
        await setCapacity(1);
        const when = slot(7);

        await newOrder({ scheduledAt: when, minutesOld: 5, status: "cancelled" });
        const b = await newOrder({ scheduledAt: when, minutesOld: 5 });

        assert.equal(await confirm(b.sessionId), "paid");
        assert.equal((await orderRow(b.orderId)).pickup_type, "scheduled");
    });

    test("a paid order keeps its place no matter how old it is", async () => {
        await setCapacity(1);
        const when = slot(8);

        const old = await newOrder({ scheduledAt: when, minutesOld: 600 });
        assert.equal(await confirm(old.sessionId), "paid");

        const late = await newOrder({ scheduledAt: when, minutesOld: 5 });
        assert.equal(await confirm(late.sessionId), "paid_needs_resolution");
        assert.equal(await paidScheduledIn(when), 1);
    });

    // ---------- concurrency ----------

    test("CONCURRENT: simultaneous confirmations cannot exceed capacity", async () => {
        await setCapacity(2);
        const when = slot(9);

        // Six customers whose holds all expired, all paying at the same moment.
        const orders = [];
        for (let i = 0; i < 6; i++) {
            orders.push(await newOrder({ scheduledAt: when, minutesOld: 100 }));
        }

        const results = await Promise.all(orders.map((o) => confirm(o.sessionId)));

        assert.ok(results.every((r) => r === "paid" || r === "paid_needs_resolution"), JSON.stringify(results));
        assert.equal(results.filter((r) => r === "paid").length, 2, "exactly the capacity keeps the slot");
        assert.equal(results.filter((r) => r === "paid_needs_resolution").length, 4);
        assert.equal(await paidScheduledIn(when), 2, "database must show no more than the capacity");

        const rows = await Promise.all(orders.map((o) => orderRow(o.orderId)));
        assert.ok(rows.every((r) => r.payment_status === "paid"), "every payment is recorded");
        assert.equal(rows.filter((r) => r.resolution_status === null).length, 2);
        assert.equal(rows.filter((r) => r.resolution_reason === "slot_full").length, 4);

        const queueNumbers = rows.filter((r) => r.resolution_status === null).map((r) => r.queue_number);
        assert.ok(queueNumbers.every((n) => Number.isInteger(n) && n > 0));
        assert.equal(new Set(queueNumbers).size, 2, "queue numbers stay unique");
        assert.ok(
            rows.filter((r) => r.resolution_status === "open").every((r) => r.queue_number === null),
            "flagged orders get no queue number"
        );
    });

    test("CONCURRENT: different slots do not affect each other", async () => {
        await setCapacity(1);
        const slotA = slot(10);
        const slotB = slot(11);

        const a = await newOrder({ scheduledAt: slotA, minutesOld: 100 });
        const b = await newOrder({ scheduledAt: slotB, minutesOld: 100 });

        const results = await Promise.all([confirm(a.sessionId), confirm(b.sessionId)]);

        assert.deepEqual(results, ["paid", "paid"]);
        assert.equal(await paidScheduledIn(slotA), 1);
        assert.equal(await paidScheduledIn(slotB), 1);
    });

    test("CONCURRENT: two confirmations of the same payment record it once", async () => {
        await setCapacity(1);
        const when = slot(12);
        const a = await newOrder({ scheduledAt: when });

        // Webhook and verify-payment arriving together.
        const results = await Promise.all([confirm(a.sessionId), confirm(a.sessionId)]);

        assert.deepEqual([...results].sort(), ["already_paid", "paid"]);
        assert.equal(await paidScheduledIn(when), 1);
        assert.equal((await orderRow(a.orderId)).pickup_type, "scheduled");
    });

    // ---------- booking time (expired holds are reusable) ----------
    // Uses TODAY's slots in Manila, so it is skipped in the last 30 minutes of the day.

    describe("new bookings (checkScheduledPickup) and expired holds", () => {
        let time = null; // "HH:MM" of a slot a few minutes from now
        let scheduledAt = null; // the same slot as a timestamptz string

        before(async () => {
            const parts = new Intl.DateTimeFormat("en-GB", {
                timeZone: "Asia/Manila", hour12: false, hour: "2-digit", minute: "2-digit"
            }).formatToParts(new Date()).reduce((acc, p) => (acc[p.type] = p.value, acc), {});
            const nowMinutes = Number(parts.hour) * 60 + Number(parts.minute);
            const slotMinutes = Math.ceil((nowMinutes + 2) / 15) * 15;

            if (slotMinutes > 23 * 60 + 30) return; // too close to midnight, skip

            time = `${String(Math.floor(slotMinutes / 60)).padStart(2, "0")}:${String(slotMinutes % 60).padStart(2, "0")}`;

            // Open all day with no lead time so the slot above is always bookable.
            await pool.query(
                `UPDATE pickup_settings
                 SET open_time = '00:00', close_time = '23:59', slot_minutes = 15, slot_capacity = 1,
                     prep_lead_minutes = 0, booking_buffer_minutes = 0
                 WHERE setting_id = 1`
            );

            const result = await pool.query(
                `SELECT ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::date + $1::time) AT TIME ZONE 'Asia/Manila' AS ts`,
                [time]
            );
            scheduledAt = result.rows[0].ts.toISOString();
        });

        async function tryBooking() {
            const client = await pool.connect();
            try {
                await client.query("BEGIN");
                return await checkScheduledPickup(client, time);
            } finally {
                await client.query("ROLLBACK");
                client.release();
            }
        }

        test("a fresh unpaid hold blocks a new booking (slot full)", async (t) => {
            if (!time) return t.skip("too close to midnight");
            await newOrder({ scheduledAt, minutesOld: 5 });
            const result = await tryBooking();
            assert.equal(result.full, true, JSON.stringify(result));
        });

        test("an expired unpaid hold frees the slot for a new booking", async (t) => {
            if (!time) return t.skip("too close to midnight");
            await pool.query("UPDATE orders SET status = 'cancelled' WHERE scheduled_pickup_at = $1", [scheduledAt]);
            await newOrder({ scheduledAt, minutesOld: 90 });
            const result = await tryBooking();
            assert.ok(result.scheduledAt, JSON.stringify(result));
            assert.equal(result.error, undefined);
        });

        test("a paid order blocks a new booking even when it is old", async (t) => {
            if (!time) return t.skip("too close to midnight");
            await pool.query("UPDATE orders SET status = 'cancelled' WHERE scheduled_pickup_at = $1", [scheduledAt]);
            const paid = await newOrder({ scheduledAt, minutesOld: 300 });
            await pool.query("UPDATE payments SET status = 'paid' WHERE order_id = $1", [paid.orderId]);
            const result = await tryBooking();
            assert.equal(result.full, true, JSON.stringify(result));
        });
    });
});
