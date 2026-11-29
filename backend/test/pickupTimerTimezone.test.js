// Regression tests: pickup deadline and no-show timing must not depend on the
// database server's time zone (follow-up to PR #99 / issue #96).
//
// Run:   TEST_DB_NAME=campus_cafeteria_test npm test      (from /backend)
// Safety rules are in testSupport/testDb.js (test database only, "_test" name).
//
// Every test runs inside one transaction that is ROLLED BACK, so nothing is
// left in the database. The connection's time zone is switched with
// SET TIME ZONE for the test and reset afterwards.
//
// These tests check the CURRENT rule for when the timer starts (the later of
// "marked ready" and the chosen pickup time). They do not decide whether that
// rule is the right one - that is an open question for issue #96.

const { describe, test, before, after } = require("node:test");
const assert = require("node:assert/strict");

const { SKIP, openTestPool } = require("../testSupport/testDb");
const { getPolicy, markOrderNoShow } = require("../services/noShow");

// Time zones the database could be running in. Never user input.
const DATABASE_TIME_ZONES = ["Asia/Manila", "UTC", "America/Los_Angeles"];

// "2026-11-29T10:42:04" (Manila wall clock) -> exact moment in milliseconds.
function manilaTextToMs(text) {
    const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)$/.exec(text);
    assert.ok(m, `Expected a Manila time like 2026-11-29T10:42:04, got ${text}`);
    return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 8, +m[5], +m[6]);
}

describe("pickup deadline / no-show times and the database time zone", { skip: SKIP }, () => {
    let pool;

    before(async () => {
        pool = await openTestPool();
    });

    after(async () => {
        if (pool) await pool.end();
    });

    for (const timeZone of DATABASE_TIME_ZONES) {
        test(`database time zone ${timeZone}: same decisions, times reported in Asia/Manila`, async () => {
            const client = await pool.connect();

            try {
                await client.query(`SET TIME ZONE '${timeZone}'`);
                await client.query("BEGIN");

                const policy = await getPolicy(client);
                const windowMs = policy.pickup_window_minutes * 60000;
                const graceEndMs = (policy.pickup_window_minutes + policy.grace_period_minutes) * 60000;
                const nowMs = Number(
                    (await client.query("SELECT EXTRACT(EPOCH FROM CURRENT_TIMESTAMP) * 1000 AS ms")).rows[0].ms
                );

                let counter = 0;
                const staff = (await client.query(
                    `INSERT INTO users (password, role, email, fname, lname)
                     VALUES ('x', 'cafeteria_staff', $1, 'T', 'Staff') RETURNING user_id`,
                    [`timer-tz-staff-${Date.now()}@example.test`]
                )).rows[0].user_id;

                // A ready order. readyMinutesAgo / pickupInMinutes (null = ASAP).
                async function readyOrder(readyMinutesAgo, pickupInMinutes) {
                    counter += 1;
                    const user = (await client.query(
                        `INSERT INTO users (password, role, email, fname, lname)
                         VALUES ('x', 'student', $1, 'T', 'Student') RETURNING user_id`,
                        [`timer-tz-${Date.now()}-${counter}@example.test`]
                    )).rows[0].user_id;

                    const scheduled = pickupInMinutes === null
                        ? null
                        : `CURRENT_TIMESTAMP + make_interval(mins => ${Number(pickupInMinutes)})`;

                    const order = await client.query(
                        `INSERT INTO orders (user_id, queue_number, status, total_amount, pickup_type,
                                             scheduled_pickup_at, ready_at)
                         VALUES ($1, $2, 'ready', 50, $3, ${scheduled || "NULL"},
                                 CURRENT_TIMESTAMP - make_interval(mins => $4))
                         RETURNING order_id`,
                        [user, 900000 + counter, scheduled ? "scheduled" : "asap", readyMinutesAgo]
                    );
                    return order.rows[0].order_id;
                }

                // -- Not yet past the deadline: rejected, and the time we report is Manila time.
                const asapRecent = await readyOrder(10, null);
                let result = await markOrderNoShow(client, asapRecent, staff);
                assert.equal(result.error?.status, 409, "ASAP order ready 10 min ago is not a no-show yet");
                assert.ok(
                    Math.abs(manilaTextToMs(result.error.no_show_after) - (nowMs - 10 * 60000 + graceEndMs)) <= 3000,
                    `no_show_after (ASAP) ${result.error.no_show_after} is not the Manila time of ready+window+grace`
                );

                // Marked ready early, pickup in 2 hours: current rule starts the timer at the pickup time.
                const scheduledEarly = await readyOrder(5, 120);
                result = await markOrderNoShow(client, scheduledEarly, staff);
                assert.equal(result.error?.status, 409, "scheduled order ready early is not a no-show yet");
                assert.ok(
                    Math.abs(manilaTextToMs(result.error.no_show_after) - (nowMs + 120 * 60000 + graceEndMs)) <= 3000,
                    `no_show_after (scheduled) ${result.error.no_show_after} is not the Manila time of pickup+window+grace`
                );

                // Timer started at the pickup time (in 30 min), which is later than "ready 100 min ago".
                const scheduledSoon = await readyOrder(100, 30);
                result = await markOrderNoShow(client, scheduledSoon, staff);
                assert.equal(result.error?.status, 409, "pickup time is still in the future, so not a no-show");

                // -- Past the grace period: allowed.
                const asapOld = await readyOrder(100, null);
                result = await markOrderNoShow(client, asapOld, staff);
                assert.equal(result.error, undefined, "ASAP order ready 100 min ago can be marked no-show");

                // Marked ready after the pickup time: the timer started when it was marked ready.
                const scheduledLate = await readyOrder(100, -180);
                result = await markOrderNoShow(client, scheduledLate, staff);
                assert.equal(result.error, undefined, "scheduled order ready 100 min ago (pickup 3h ago) can be marked no-show");

                assert.ok(windowMs > 0 && graceEndMs > windowMs, "policy values look sane");
            } finally {
                await client.query("ROLLBACK").catch(() => {});
                await client.query("RESET TIME ZONE").catch(() => {});
                client.release();
            }
        });
    }
});
