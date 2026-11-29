// API tests for /api/ratings (issue #95) with a fake database.
// They check login, roles, input validation and how results become HTTP
// responses. The real SQL rules are tested in ratingsDb.test.js.
// Run: node --test backend/test/ratingsApi.test.js
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const jwt = require("jsonwebtoken");

const SECRET = "ratings-api-test-secret";
process.env.JWT_SECRET = SECRET;

const dbPath = path.join(__dirname, "..", "db.js");
const routePath = path.join(__dirname, "..", "routes", "ratings.js");

// The fake database answers by looking at the SQL text.
const fake = {
    order: null,          // { status, has_item } or null for "not found / not yours"
    upsertRow: null,      // row returned by the INSERT, or null when the race check fails
    deleted: true,
    mine: [],
    summary: [],
    fail: false,
    calls: []
};

const fakePool = {
    async query(sql, params = []) {
        fake.calls.push({ sql, params });

        if (fake.fail) throw new Error("database is down");

        if (sql.includes("FROM orders o") && sql.includes("has_item")) {
            return { rows: fake.order ? [fake.order] : [] };
        }
        if (sql.includes("INSERT INTO food_ratings")) {
            return { rows: fake.upsertRow ? [fake.upsertRow] : [] };
        }
        if (sql.includes("DELETE FROM food_ratings")) {
            return { rows: fake.deleted ? [{ rating_id: 1 }] : [] };
        }
        if (sql.includes("FROM food_ratings") && sql.includes("WHERE user_id = $1")) {
            return { rows: fake.mine };
        }
        if (sql.includes("GROUP BY menu_item_id")) {
            return { rows: fake.summary };
        }

        throw new Error(`Unexpected query: ${sql}`);
    }
};

let server;
let baseUrl;

before(async () => {
    require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
    delete require.cache[routePath];

    const express = require("express");
    const app = express();
    app.use(express.json());
    app.use("/api/ratings", require(routePath));

    server = app.listen(0);
    baseUrl = `http://127.0.0.1:${server.address().port}/api/ratings`;
});

after(() => {
    server.close();
    delete require.cache[routePath];
    delete require.cache[dbPath];
});

function token(role = "student", userId = 7) {
    return jwt.sign({ user_id: userId, role }, SECRET, { algorithm: "HS256", expiresIn: "1h" });
}

async function call(method, url, { auth = token(), body } = {}) {
    const headers = {};
    if (auth) headers.Authorization = `Bearer ${auth}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";

    const response = await fetch(baseUrl + url, {
        method,
        headers,
        body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body)
    });

    return { status: response.status, body: await response.json() };
}

function reset() {
    fake.order = { status: "picked_up", has_item: true };
    fake.upsertRow = {
        order_id: 10,
        menu_item_id: 3,
        rating: 4,
        edited_at: null,
        created_at: "2026-11-29T10:00:00",
        updated_at: "2026-11-29T10:00:00"
    };
    fake.deleted = true;
    fake.mine = [];
    fake.summary = [];
    fake.fail = false;
    fake.calls = [];
}

const quiet = async (fn) => {
    const original = console.error;
    console.error = () => {};
    try {
        return await fn();
    } finally {
        console.error = original;
    }
};

// ---------- login and roles ----------

test("rating needs a login (401) and the student role (403)", async () => {
    reset();

    assert.equal((await call("PUT", "/orders/10/items/3", { auth: null, body: { rating: 4 } })).status, 401);
    assert.equal((await call("PUT", "/orders/10/items/3", { auth: "not-a-jwt", body: { rating: 4 } })).status, 401);

    for (const role of ["cafeteria_staff", "super_admin", "staff", "admin"]) {
        const result = await call("PUT", "/orders/10/items/3", { auth: token(role), body: { rating: 4 } });
        assert.equal(result.status, 403, role);
    }

    assert.equal(fake.calls.length, 0, "no database call without a valid student login");
});

test("removing and listing your ratings also need a student login", async () => {
    reset();

    assert.equal((await call("DELETE", "/orders/10/items/3", { auth: null })).status, 401);
    assert.equal((await call("GET", "/mine", { auth: null })).status, 401);
    assert.equal((await call("GET", "/mine", { auth: token("cafeteria_staff") })).status, 403);
});

test("the customer is always taken from the login, never from the request", async () => {
    reset();

    await call("PUT", "/orders/10/items/3", { auth: token("student", 42), body: { rating: 5 } });

    const insert = fake.calls.find((entry) => entry.sql.includes("INSERT INTO food_ratings"));
    assert.deepEqual(insert.params, [42, 10, 3, 5]);
});

// ---------- input validation ----------

test("bad order or menu item IDs return 400", async () => {
    reset();

    for (const url of ["/orders/0/items/3", "/orders/abc/items/3", "/orders/10/items/-1", "/orders/10/items/99999999999"]) {
        assert.equal((await call("PUT", url, { body: { rating: 4 } })).status, 400, url);
        assert.equal((await call("DELETE", url)).status, 400, url);
    }
});

test("only a whole number from 1 to 5 is accepted", async () => {
    reset();

    const bad = [{}, { rating: 0 }, { rating: 6 }, { rating: 3.5 }, { rating: "4" }, { rating: null },
        { rating: 4, user_id: 1 }, [4]];

    for (const body of bad) {
        const result = await call("PUT", "/orders/10/items/3", { body });
        assert.equal(result.status, 400, JSON.stringify(body));
    }

    assert.equal(fake.calls.length, 0, "invalid input never reaches the database");
});

// ---------- eligibility results ----------

test("someone else's order (or a missing one) returns 404", async () => {
    reset();
    fake.order = null;

    const result = await call("PUT", "/orders/10/items/3", { body: { rating: 4 } });
    assert.equal(result.status, 404);
    assert.equal(result.body.message, "Order not found.");
});

test("orders that are not picked up yet cannot be rated (409)", async () => {
    for (const status of ["pending", "preparing", "ready", "cancelled", "no_show"]) {
        reset();
        fake.order = { status, has_item: true };

        const result = await call("PUT", "/orders/10/items/3", { body: { rating: 4 } });
        assert.equal(result.status, 409, status);
        assert.ok(!fake.calls.some((entry) => entry.sql.includes("INSERT")), `${status} must not insert`);
    }
});

test("a meal that is not in the order returns 404", async () => {
    reset();
    fake.order = { status: "picked_up", has_item: false };

    const result = await call("PUT", "/orders/10/items/3", { body: { rating: 4 } });
    assert.equal(result.status, 404);
});

test("if the order changes between the check and the save, nothing is saved (409)", async () => {
    reset();
    fake.upsertRow = null;

    const result = await call("PUT", "/orders/10/items/3", { body: { rating: 4 } });
    assert.equal(result.status, 409);
});

test("a saved rating is returned with the edited flag", async () => {
    reset();

    let result = await call("PUT", "/orders/10/items/3", { body: { rating: 4 } });
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.rating, {
        order_id: 10,
        menu_item_id: 3,
        rating: 4,
        edited: false,
        created_at: "2026-11-29T10:00:00",
        updated_at: "2026-11-29T10:00:00"
    });

    fake.upsertRow = { ...fake.upsertRow, rating: 2, edited_at: "2026-11-29T11:00:00" };
    result = await call("PUT", "/orders/10/items/3", { body: { rating: 2 } });
    assert.equal(result.body.rating.edited, true);
});

test("removing a rating: 200 when it existed, 404 when it did not", async () => {
    reset();
    assert.equal((await call("DELETE", "/orders/10/items/3")).status, 200);

    fake.deleted = false;
    assert.equal((await call("DELETE", "/orders/10/items/3")).status, 404);
});

// ---------- read endpoints ----------

test("summary is public and shows only numbers per menu item", async () => {
    reset();
    fake.summary = [{ menu_item_id: 3, average_rating: "4.3", rating_count: 3 }];

    const result = await call("GET", "/summary", { auth: null });

    assert.equal(result.status, 200);
    assert.deepEqual(result.body, { items: [{ menu_item_id: 3, average_rating: 4.3, rating_count: 3 }] });
});

test("my ratings list the customer's own ratings", async () => {
    reset();
    fake.mine = [{ ...fake.upsertRow, edited_at: "2026-11-29T11:00:00" }];

    const result = await call("GET", "/mine");

    assert.equal(result.status, 200);
    assert.equal(result.body.ratings[0].edited, true);
    assert.deepEqual(fake.calls.at(-1).params, [7]);
});

test("database errors return a safe 500 message", async () => {
    reset();
    fake.fail = true;

    await quiet(async () => {
        assert.deepEqual((await call("GET", "/summary", { auth: null })).body, { message: "Unable to load ratings." });
        assert.equal((await call("PUT", "/orders/10/items/3", { body: { rating: 4 } })).status, 500);
        assert.equal((await call("DELETE", "/orders/10/items/3")).status, 500);
        assert.equal((await call("GET", "/mine")).status, 500);
    });
});
