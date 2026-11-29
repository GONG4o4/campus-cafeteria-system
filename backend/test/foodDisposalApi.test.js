// API tests for food disposal (issue #98) with a fake database.
// They check login, roles, input validation and how results become HTTP
// responses. The real SQL rules are tested in foodDisposalDb.test.js.
// Run: node --test backend/test/foodDisposalApi.test.js
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const jwt = require("jsonwebtoken");

const SECRET = "food-disposal-api-test-secret";
process.env.JWT_SECRET = SECRET;

const dbPath = path.join(__dirname, "..", "db.js");
const disposalRoutePath = path.join(__dirname, "..", "routes", "foodDisposals.js");
const staffRoutePath = path.join(__dirname, "..", "routes", "staffOrders.js");

const fake = {
    current: null,        // row for the FOR UPDATE check: { status, order_status } or null
    updatedRow: null,     // row returned by the UPDATE, or null (someone else confirmed first)
    list: [],
    fail: false,
    calls: []
};

function handle(sql, params) {
    fake.calls.push({ sql, params });

    if (/^(BEGIN|COMMIT|ROLLBACK)/.test(sql)) return { rows: [] };
    if (fake.fail) throw new Error("database is down");

    if (sql.includes("FOR UPDATE OF d")) return { rows: fake.current ? [fake.current] : [] };
    if (sql.includes("UPDATE food_disposals")) return { rows: fake.updatedRow ? [fake.updatedRow] : [] };
    if (sql.includes("FROM order_items WHERE order_id = $1")) return { rows: [{ quantity: 2, value: "150.00" }] };
    if (sql.includes("INSERT INTO audit_logs")) return { rows: [] };
    if (sql.includes("FILTER (WHERE d.status = 'pending')")) {
        return { rows: [{ pending_orders: 1, discarded_orders: 2, discarded_quantity: 3, discarded_value: "225.00" }] };
    }
    if (sql.includes("FROM food_disposals d")) return { rows: fake.list };

    throw new Error(`Unexpected query: ${sql}`);
}

const fakePool = {
    async query(sql, params = []) {
        return handle(sql, params);
    },
    async connect() {
        return {
            async query(sql, params = []) {
                return handle(sql, params);
            },
            release() {}
        };
    }
};

let server;
let baseUrl;

before(() => {
    require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
    delete require.cache[disposalRoutePath];
    delete require.cache[staffRoutePath];

    const express = require("express");
    const app = express();
    app.use(express.json());
    app.use("/api/staff", require(staffRoutePath));
    app.use("/api/staff", require(disposalRoutePath));

    server = app.listen(0);
    baseUrl = `http://127.0.0.1:${server.address().port}/api/staff`;
});

after(() => {
    server.close();
    delete require.cache[disposalRoutePath];
    delete require.cache[staffRoutePath];
    delete require.cache[dbPath];
});

function token(role = "cafeteria_staff", userId = 9) {
    return jwt.sign({ user_id: userId, role }, SECRET, { algorithm: "HS256", expiresIn: "1h" });
}

async function call(method, url, { auth = token(), body } = {}) {
    const headers = {};
    if (auth) headers.Authorization = `Bearer ${auth}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";

    const response = await fetch(baseUrl + url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
    });

    return { status: response.status, body: await response.json() };
}

function reset() {
    fake.current = { status: "pending", order_status: "no_show" };
    fake.updatedRow = { order_id: 20, status: "discarded", discarded_by: 9, discarded_at: "2026-11-29T15:00:00" };
    fake.list = [];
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

const confirmBody = { confirm_discarded: true };

// ---------- login and roles ----------

test("confirming disposal needs a login and the cafeteria_staff role", async () => {
    reset();

    assert.equal((await call("POST", "/food-disposals/20/discard", { auth: null, body: confirmBody })).status, 401);

    for (const role of ["student", "super_admin", "staff", "admin"]) {
        const result = await call("POST", "/food-disposals/20/discard", { auth: token(role), body: confirmBody });
        assert.equal(result.status, 403, role);
    }

    assert.ok(!fake.calls.some((entry) => entry.sql.includes("food_disposals")), "nothing touched without permission");
});

test("staff and super admins can view the list; students cannot", async () => {
    reset();

    assert.equal((await call("GET", "/food-disposals", { auth: token("cafeteria_staff") })).status, 200);
    assert.equal((await call("GET", "/food-disposals", { auth: token("super_admin") })).status, 200);
    assert.equal((await call("GET", "/food-disposals", { auth: token("student") })).status, 403);
    assert.equal((await call("GET", "/food-disposals", { auth: null })).status, 401);
});

test("the staff member is taken from the login, never from the request", async () => {
    reset();

    await call("POST", "/food-disposals/20/discard", { auth: token("cafeteria_staff", 31), body: confirmBody });

    const update = fake.calls.find((entry) => entry.sql.includes("UPDATE food_disposals"));
    assert.deepEqual(update.params, [20, 31]);
    const audit = fake.calls.find((entry) => entry.sql.includes("INSERT INTO audit_logs"));
    assert.equal(audit.params[0], 31);
});

// ---------- input validation ----------

test("disposal needs exactly { confirm_discarded: true }", async () => {
    reset();

    for (const body of [undefined, {}, { confirm_discarded: false }, { confirm_discarded: "yes" },
        { confirm_discarded: true, discarded_by: 1 }, [true]]) {
        const result = await call("POST", "/food-disposals/20/discard", { body });
        assert.equal(result.status, 400, JSON.stringify(body));
    }

    assert.ok(!fake.calls.some((entry) => entry.sql.includes("food_disposals")));
});

test("bad order IDs and list filters return 400", async () => {
    reset();

    for (const id of ["0", "abc", "-3", "99999999999"]) {
        assert.equal((await call("POST", `/food-disposals/${id}/discard`, { body: confirmBody })).status, 400, id);
    }

    assert.equal((await call("GET", "/food-disposals?status=sold")).status, 400);
});

test("marking a no-show now needs confirm_no_show, and the old checkbox field is refused", async () => {
    reset();

    for (const body of [undefined, {}, { confirm_disposal: true }, { confirm_no_show: false }, { confirm_no_show: true, x: 1 }]) {
        const result = await call("POST", "/orders/20/no-show", { body });
        assert.equal(result.status, 400, JSON.stringify(body));
    }
});

// ---------- results ----------

test("confirming pending food from a no-show order records it as discarded", async () => {
    reset();

    const result = await call("POST", "/food-disposals/20/discard", { body: confirmBody });

    assert.equal(result.status, 200);
    assert.deepEqual(result.body.disposal, fake.updatedRow);
    assert.ok(fake.calls.some((entry) => entry.sql === "COMMIT"));
});

test("a second confirmation is refused (409) and nothing new is written", async () => {
    reset();
    fake.current = { status: "discarded", order_status: "no_show" };

    const result = await call("POST", "/food-disposals/20/discard", { body: confirmBody });

    assert.equal(result.status, 409);
    assert.ok(!fake.calls.some((entry) => entry.sql.includes("UPDATE food_disposals")));
    assert.ok(fake.calls.some((entry) => entry.sql === "ROLLBACK"));
});

test("if another staff member confirmed first, the request is refused (409)", async () => {
    reset();
    fake.updatedRow = null;

    assert.equal((await call("POST", "/food-disposals/20/discard", { body: confirmBody })).status, 409);
    assert.ok(!fake.calls.some((entry) => entry.sql.includes("INSERT INTO audit_logs")));
});

test("orders that are not no-shows cannot use this workflow", async () => {
    reset();
    fake.current = null;
    assert.equal((await call("POST", "/food-disposals/20/discard", { body: confirmBody })).status, 404);

    reset();
    fake.current = { status: "pending", order_status: "picked_up" };
    assert.equal((await call("POST", "/food-disposals/20/discard", { body: confirmBody })).status, 409);
});

test("the list returns records and food-waste totals", async () => {
    reset();
    fake.list = [{ order_id: 20, status: "pending", items: [], total_quantity: 2, total_value: "150.00" }];

    const result = await call("GET", "/food-disposals");

    assert.equal(result.status, 200);
    assert.equal(result.body.status, "pending");
    assert.equal(result.body.disposals.length, 1);
    assert.deepEqual(result.body.summary, {
        pending_orders: 1,
        discarded_orders: 2,
        discarded_quantity: 3,
        discarded_value: "225.00"
    });
});

test("database errors return a safe 500 message", async () => {
    reset();
    fake.fail = true;

    await quiet(async () => {
        assert.deepEqual((await call("GET", "/food-disposals")).body, { message: "Unable to load food disposal records." });
        assert.equal((await call("POST", "/food-disposals/20/discard", { body: confirmBody })).status, 500);
    });
});
