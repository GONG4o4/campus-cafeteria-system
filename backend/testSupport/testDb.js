// Shared by the tests in /test. Not a test itself (it lives outside /test so
// `node --test` does not run it).
//
// SAFETY: tests write to the database, so they only run against a database
// named by TEST_DB_NAME, and that name must end with "_test". The DB_NAME in
// backend/.env is never used. Without TEST_DB_NAME every test is skipped, so a
// plain `npm test` cannot touch the development database.
//
// Host, port, user and password come from TEST_DB_HOST / TEST_DB_PORT /
// TEST_DB_USER / TEST_DB_PASSWORD, falling back to DB_* from backend/.env.

const assert = require("node:assert/strict");
const path = require("node:path");
const { Pool } = require("pg");

require("dotenv").config({ path: path.join(__dirname, "..", ".env"), quiet: true });

const TEST_DB_NAME = process.env.TEST_DB_NAME;

const SKIP = TEST_DB_NAME
    ? false
    : "TEST_DB_NAME is not set (use a database whose name ends with _test)";

// Opens a pool on the test database after checking every safety rule.
async function openTestPool() {
    assert.ok(
        /_test$/.test(TEST_DB_NAME),
        `Refusing to run: TEST_DB_NAME must end with "_test" (got "${TEST_DB_NAME}")`
    );

    const pool = new Pool({
        host: process.env.TEST_DB_HOST || process.env.DB_HOST,
        port: process.env.TEST_DB_PORT || process.env.DB_PORT,
        user: process.env.TEST_DB_USER || process.env.DB_USER,
        password: process.env.TEST_DB_PASSWORD || process.env.DB_PASSWORD,
        database: TEST_DB_NAME,
        max: 12
    });

    try {
        const current = await pool.query("SELECT current_database() AS name");
        assert.equal(current.rows[0].name, TEST_DB_NAME);

        const tables = await pool.query(
            `SELECT to_regclass('public.pickup_settings') AS settings,
                    to_regclass('public.payments') AS payments,
                    to_regclass('public.no_show_policy') AS policy,
                    to_regclass('public.food_disposals') AS disposals,
                    to_regclass('public.order_item_sales') AS sales_view`
        );
        assert.ok(
            tables.rows[0].settings && tables.rows[0].payments && tables.rows[0].policy &&
                tables.rows[0].disposals && tables.rows[0].sales_view,
            "Test database is missing tables. Apply migrations 001-013 first (see docs/scheduled-pickup.md)."
        );
    } catch (error) {
        await pool.end();
        throw error;
    }

    return pool;
}

module.exports = { SKIP, TEST_DB_NAME, openTestPool };
