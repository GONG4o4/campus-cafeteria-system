// API tests for missing / incorrect item reports (issue #101) with a fake database.
// They check login, roles, input validation and photo checks. The real SQL
// rules (ownership, window, states, analytics) are in orderIssuesDb.test.js.
// Run: node --test backend/test/orderIssuesApi.test.js
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const jwt = require("jsonwebtoken");

const SECRET = "order-issues-api-test-secret";
process.env.JWT_SECRET = SECRET;

const dbPath = path.join(__dirname, "..", "db.js");
const routePath = path.join(__dirname, "..", "routes", "orderIssues.js");
const issuesService = require("../services/orderIssues");
const { getImageExtension } = require("../services/orderIssuePhotos");

const fake = { calls: [] };

function handle(sql, params) {
    fake.calls.push({ sql, params });
    if (/^(BEGIN|COMMIT|ROLLBACK)/.test(sql)) return { rows: [] };
    // Every lookup finds nothing, so requests that pass validation end in 404.
    return { rows: [] };
}

const fakePool = {
    async query(sql, params = []) { return handle(sql, params); },
    async connect() {
        return { async query(sql, params = []) { return handle(sql, params); }, release() {} };
    }
};

let server;
let baseUrl;

before(() => {
    require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
    delete require.cache[routePath];

    const express = require("express");
    const app = express();
    app.use(express.json());
    app.use("/api", require(routePath));

    server = app.listen(0);
    baseUrl = `http://127.0.0.1:${server.address().port}/api`;
});

after(() => {
    server.close();
    delete require.cache[routePath];
    delete require.cache[dbPath];
});

function token(role = "student", userId = 5) {
    return jwt.sign({ user_id: userId, role }, SECRET, { algorithm: "HS256", expiresIn: "1h" });
}

async function call(method, url, { auth = token(), body, raw, type } = {}) {
    const headers = {};
    if (auth) headers.Authorization = `Bearer ${auth}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (raw !== undefined) headers["Content-Type"] = type;

    const response = await fetch(baseUrl + url, {
        method,
        headers,
        body: raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body)
    });

    let data = null;
    try { data = await response.json(); } catch { data = null; }
    return { status: response.status, body: data };
}

const goodReport = { order_item_id: 3, issue_type: "missing", quantity: 1 };

// ---------- login and roles ----------

test("customer endpoints need a student login", async () => {
    for (const [method, url, body] of [
        ["GET", "/order-issues/mine"],
        ["GET", "/order-issues/deadlines"],
        ["POST", "/order-issues/orders/10", goodReport],
        ["GET", "/order-issues/1"],
        ["POST", "/order-issues/1/response", { answer: "accept" }]
    ]) {
        assert.equal((await call(method, url, { auth: null, body })).status, 401, `${method} ${url}`);
        assert.equal((await call(method, url, { auth: token("cafeteria_staff"), body })).status, 403, `${method} ${url} staff`);
    }
});

test("only cafeteria staff can act on reports; super admins can only view", async () => {
    const action = { action: "start_review" };

    assert.equal((await call("POST", "/staff/order-issues/1/actions", { auth: null, body: action })).status, 401);
    for (const role of ["student", "super_admin", "staff"]) {
        assert.equal((await call("POST", "/staff/order-issues/1/actions", { auth: token(role), body: action })).status, 403, role);
    }

    assert.equal((await call("GET", "/staff/order-issues", { auth: token("student") })).status, 403);
    assert.equal((await call("GET", "/staff/order-issues", { auth: token("super_admin") })).status, 200);
    assert.equal((await call("GET", "/staff/order-issues", { auth: token("cafeteria_staff") })).status, 200);
});

test("the customer and staff member always come from the login", async () => {
    fake.calls = [];
    await call("POST", "/order-issues/orders/10", { auth: token("student", 77), body: goodReport });

    const orderLookup = fake.calls.find((entry) => entry.sql.includes("FROM orders o") && entry.sql.includes("FOR UPDATE"));
    assert.equal(orderLookup.params[1], 77);
});

// ---------- input validation ----------

test("reports with missing or wrong fields are refused before the database", async () => {
    const bad = [
        {},
        { ...goodReport, issue_type: "late" },
        { ...goodReport, quantity: 0 },
        { ...goodReport, quantity: 1.5 },
        { ...goodReport, order_item_id: "3" },
        { ...goodReport, description: 5 },
        { ...goodReport, description: "x".repeat(501) },
        { ...goodReport, user_id: 1 }
    ];

    for (const body of bad) {
        fake.calls = [];
        const result = await call("POST", "/order-issues/orders/10", { body });
        assert.equal(result.status, 400, JSON.stringify(body));
        assert.equal(fake.calls.length, 0, "nothing reaches the database");
    }

    assert.equal((await call("POST", "/order-issues/orders/abc", { body: goodReport })).status, 400);
});

test("a report without a photo or description is accepted for checking", async () => {
    // The fake database finds no order, so the answer is 404, not 400.
    const result = await call("POST", "/order-issues/orders/10", { body: goodReport });
    assert.equal(result.status, 404);
});

test("answers must be accept or decline", async () => {
    for (const body of [{}, { answer: "yes" }, { answer: "accept", extra: 1 }]) {
        assert.equal((await call("POST", "/order-issues/1/response", { body })).status, 400, JSON.stringify(body));
    }
});

test("staff actions are validated: rejection needs a reason, refunds need the HitPay confirmation", async () => {
    const staff = token("cafeteria_staff");
    const bad = [
        {},
        { action: "delete" },
        { action: "reject" },
        { action: "reject", reason: "no" },
        { action: "reject", reason: "     " },
        { action: "confirm_refund" },
        { action: "confirm_refund", confirm_refund_done: "yes" },
        { action: "offer_alternative" },
        { action: "offer_alternative", menu_item_id: "4" },
        { action: "start_review", note: "x" },
        { action: "offer_replacement", note: "x".repeat(501) }
    ];

    for (const body of bad) {
        fake.calls = [];
        const result = await call("POST", "/staff/order-issues/1/actions", { auth: staff, body });
        assert.equal(result.status, 400, JSON.stringify(body));
        assert.equal(fake.calls.length, 0);
    }

    // Valid actions reach the database (which finds no report here).
    for (const body of [
        { action: "start_review" },
        { action: "reject", reason: "Order was checked on camera" },
        { action: "confirm_refund", confirm_refund_done: true },
        { action: "offer_alternative", menu_item_id: 4 }
    ]) {
        assert.equal((await call("POST", "/staff/order-issues/1/actions", { auth: staff, body })).status, 404, JSON.stringify(body));
    }
});

test("the staff list filter must be active or closed", async () => {
    assert.equal((await call("GET", "/staff/order-issues?view=all", { auth: token("cafeteria_staff") })).status, 400);
});

// ---------- photos ----------

test("photos must really be JPG, PNG or WebP, and need a student login", async () => {
    const fakeJpeg = Buffer.from("this is not an image");
    const realPngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

    assert.equal((await call("POST", "/order-issues/1/photos", { auth: null, raw: realPngHeader, type: "image/png" })).status, 401);
    assert.equal((await call("POST", "/order-issues/1/photos", { auth: token("cafeteria_staff"), raw: realPngHeader, type: "image/png" })).status, 403);

    // Renamed text file: refused by looking at the bytes, not the name or type.
    assert.equal((await call("POST", "/order-issues/1/photos", { raw: fakeJpeg, type: "image/jpeg" })).status, 400);
    // Not an image type at all: no body is read.
    assert.equal((await call("POST", "/order-issues/1/photos", { raw: "<svg/>", type: "image/svg+xml" })).status, 400);
    // A real image header passes the checks and then needs the student's own report (404 here).
    assert.equal((await call("POST", "/order-issues/1/photos", { raw: realPngHeader, type: "image/png" })).status, 404);
});

test("photos larger than 3 MB are refused", async () => {
    const big = Buffer.alloc(3 * 1024 * 1024 + 10, 0xff);
    big[0] = 0xff; big[1] = 0xd8; big[2] = 0xff;
    assert.equal((await call("POST", "/order-issues/1/photos", { raw: big, type: "image/jpeg" })).status, 413);
});

test("photos are not served without a login, and unknown photos are not found", async () => {
    assert.equal((await call("GET", "/order-issues/1/photos/2", { auth: null })).status, 401);
    assert.equal((await call("GET", "/order-issues/1/photos/2")).status, 404);
});

// ---------- pure helpers ----------

test("image type detection reads the file's first bytes", () => {
    assert.equal(getImageExtension(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), "jpg");
    assert.equal(getImageExtension(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), "png");
    assert.equal(getImageExtension(Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(2)])), "webp");
    assert.equal(getImageExtension(Buffer.from("GIF89a-----")), null);
});

test("readReport trims the description and treats an empty one as none", () => {
    assert.equal(issuesService.readReport({ ...goodReport, description: "   " }).value.description, null);
    assert.equal(issuesService.readReport({ ...goodReport, description: "  wrong rice " }).value.description, "wrong rice");
});
