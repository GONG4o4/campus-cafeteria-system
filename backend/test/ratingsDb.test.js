// Database tests for food ratings (issue #95): eligibility, duplicates, edits,
// removal, averages and the table constraints.
//
// Run:   TEST_DB_NAME=campus_cafeteria_test npm test      (from /backend)
//
// Safety rules (test database only, name must end with "_test", skipped when
// TEST_DB_NAME is unset) are enforced in testSupport/testDb.js.
//  - The test database needs migrations 001-011 applied.
//  - Each test inserts its own users, menu item and orders and removes only those rows.

const { describe, test, before, after } = require("node:test");
const assert = require("node:assert/strict");

const { SKIP, openTestPool } = require("../testSupport/testDb");
const { saveRating, removeRating, getMyRatings, getRatingSummary } = require("../services/ratings");

describe("food ratings in the database", { skip: SKIP }, () => {
    let pool;
    const runId = `r${Date.now()}`;
    let counter = 0;
    const created = { users: [], orders: [], menuItems: [] };

    async function newUser() {
        counter += 1;
        const result = await pool.query(
            `INSERT INTO users (password, role, email, fname, lname)
             VALUES ('x', 'student', $1, 'Test', 'Rater') RETURNING user_id`,
            [`ratings-${runId}-${counter}@example.test`]
        );
        created.users.push(result.rows[0].user_id);
        return result.rows[0].user_id;
    }

    async function newMenuItem() {
        counter += 1;
        const result = await pool.query(
            `INSERT INTO menu_items (name, price, is_available)
             VALUES ($1, 50, true) RETURNING menu_item_id`,
            [`Rating test meal ${runId}-${counter}`]
        );
        created.menuItems.push(result.rows[0].menu_item_id);
        return result.rows[0].menu_item_id;
    }

    async function newOrder(userId, menuItemIds, status = "picked_up") {
        const order = await pool.query(
            `INSERT INTO orders (user_id, total_amount, status) VALUES ($1, 50, $2) RETURNING order_id`,
            [userId, status]
        );
        const orderId = order.rows[0].order_id;
        created.orders.push(orderId);

        for (const menuItemId of menuItemIds) {
            await pool.query(
                `INSERT INTO order_items (order_id, menu_item_id, quantity, unit_price, subtotal)
                 VALUES ($1, $2, 1, 50, 50)`,
                [orderId, menuItemId]
            );
        }

        return orderId;
    }

    async function countRows(userId, orderId, menuItemId) {
        const result = await pool.query(
            `SELECT COUNT(*)::int AS count FROM food_ratings
             WHERE user_id = $1 AND order_id = $2 AND menu_item_id = $3`,
            [userId, orderId, menuItemId]
        );
        return result.rows[0].count;
    }

    before(async () => {
        pool = await openTestPool();
        const table = await pool.query("SELECT to_regclass('public.food_ratings') AS name");
        assert.ok(table.rows[0].name, "Apply migration 011_food_ratings.sql to the test database first.");
    });

    after(async () => {
        if (!pool) return;
        // food_ratings rows go with their orders and users (ON DELETE CASCADE).
        if (created.orders.length) {
            await pool.query("DELETE FROM order_items WHERE order_id = ANY($1::int[])", [created.orders]);
            await pool.query("DELETE FROM orders WHERE order_id = ANY($1::int[])", [created.orders]);
        }
        if (created.menuItems.length) {
            await pool.query("DELETE FROM menu_items WHERE menu_item_id = ANY($1::int[])", [created.menuItems]);
        }
        if (created.users.length) {
            await pool.query("DELETE FROM users WHERE user_id = ANY($1::int[])", [created.users]);
        }
        await pool.end();
    });

    test("a customer can rate a meal from their own picked-up order", async () => {
        const user = await newUser();
        const meal = await newMenuItem();
        const order = await newOrder(user, [meal]);

        const result = await saveRating(pool, user, order, meal, 4);

        assert.equal(result.error, undefined);
        assert.equal(result.rating.rating, 4);
        assert.equal(result.rating.edited, false);
    });

    test("orders that are not picked up cannot be rated", async () => {
        const user = await newUser();
        const meal = await newMenuItem();

        for (const status of ["pending", "preparing", "ready", "cancelled", "no_show"]) {
            const order = await newOrder(user, [meal], status);
            const result = await saveRating(pool, user, order, meal, 5);

            assert.equal(result.error?.status, 409, status);
            assert.equal(await countRows(user, order, meal), 0, status);
        }
    });

    test("another customer's order cannot be rated", async () => {
        const owner = await newUser();
        const other = await newUser();
        const meal = await newMenuItem();
        const order = await newOrder(owner, [meal]);

        const result = await saveRating(pool, other, order, meal, 5);

        assert.equal(result.error?.status, 404);
        assert.equal(await countRows(other, order, meal), 0);
    });

    test("a meal that was not in the order cannot be rated", async () => {
        const user = await newUser();
        const ordered = await newMenuItem();
        const notOrdered = await newMenuItem();
        const order = await newOrder(user, [ordered]);

        const result = await saveRating(pool, user, order, notOrdered, 3);

        assert.equal(result.error?.status, 404);
        assert.equal(await countRows(user, order, notOrdered), 0);
    });

    test("rating twice keeps one row; changing the stars marks it edited", async () => {
        const user = await newUser();
        const meal = await newMenuItem();
        const order = await newOrder(user, [meal]);

        await saveRating(pool, user, order, meal, 4);
        const same = await saveRating(pool, user, order, meal, 4);
        assert.equal(same.rating.edited, false, "same stars again is not an edit");

        const changed = await saveRating(pool, user, order, meal, 2);
        assert.equal(changed.rating.rating, 2);
        assert.equal(changed.rating.edited, true);
        assert.equal(await countRows(user, order, meal), 1);
    });

    test("parallel submissions still create only one rating", async () => {
        const user = await newUser();
        const meal = await newMenuItem();
        const order = await newOrder(user, [meal]);

        await Promise.all([1, 2, 3, 4, 5].map((stars) => saveRating(pool, user, order, meal, stars)));

        assert.equal(await countRows(user, order, meal), 1);
    });

    test("removing deletes the rating; rating again starts without the edited label", async () => {
        const user = await newUser();
        const meal = await newMenuItem();
        const order = await newOrder(user, [meal]);

        await saveRating(pool, user, order, meal, 5);
        await saveRating(pool, user, order, meal, 3);

        assert.equal(await removeRating(pool, user, order, meal), true);
        assert.equal(await countRows(user, order, meal), 0);
        assert.equal(await removeRating(pool, user, order, meal), false);

        const again = await saveRating(pool, user, order, meal, 4);
        assert.equal(again.rating.edited, false);
    });

    test("a customer cannot remove someone else's rating", async () => {
        const owner = await newUser();
        const other = await newUser();
        const meal = await newMenuItem();
        const order = await newOrder(owner, [meal]);

        await saveRating(pool, owner, order, meal, 5);

        assert.equal(await removeRating(pool, other, order, meal), false);
        assert.equal(await countRows(owner, order, meal), 1);
    });

    test("my ratings only list the customer's own ratings", async () => {
        const user = await newUser();
        const other = await newUser();
        const meal = await newMenuItem();
        const mine = await newOrder(user, [meal]);
        const theirs = await newOrder(other, [meal]);

        await saveRating(pool, user, mine, meal, 4);
        await saveRating(pool, other, theirs, meal, 1);

        const list = await getMyRatings(pool, user);
        assert.deepEqual(list.map((item) => item.order_id), [mine]);
    });

    test("the menu average is rounded to one decimal and counts every rating", async () => {
        const meal = await newMenuItem();

        for (const stars of [5, 4, 4]) {
            const user = await newUser();
            const order = await newOrder(user, [meal]);
            await saveRating(pool, user, order, meal, stars);
        }

        const summary = await getRatingSummary(pool);
        const row = summary.find((item) => item.menu_item_id === meal);

        assert.deepEqual(row, { menu_item_id: meal, average_rating: 4.3, rating_count: 3 });
        assert.equal(Object.keys(row).length, 3, "no customer details in the public summary");
    });

    test("the table rejects stars outside 1-5 and duplicate rows", async () => {
        const user = await newUser();
        const meal = await newMenuItem();
        const order = await newOrder(user, [meal]);

        await assert.rejects(
            pool.query("INSERT INTO food_ratings (user_id, order_id, menu_item_id, rating) VALUES ($1, $2, $3, 6)", [user, order, meal]),
            /food_ratings_rating_check/
        );

        await pool.query("INSERT INTO food_ratings (user_id, order_id, menu_item_id, rating) VALUES ($1, $2, $3, 3)", [user, order, meal]);
        await assert.rejects(
            pool.query("INSERT INTO food_ratings (user_id, order_id, menu_item_id, rating) VALUES ($1, $2, $3, 4)", [user, order, meal]),
            /food_ratings_one_per_order_item/
        );
    });
});
