// Tests for the shared Top Picks list (services/topPicks.js and GET /api/menu/top-picks).
// Uses a fake database, so no PostgreSQL connection is needed.
// Run: node --test backend/test/topPicks.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const { getTopPicks, TOP_PICKS_LIMIT } = require("../services/topPicks");

function meal(id, overrides = {}) {
    return {
        menu_item_id: id,
        name: `Meal ${id}`,
        description: null,
        price: "75.00",
        image_url: null,
        category: "rice_meals",
        is_available: true,
        is_featured: false,
        ...overrides
    };
}

// menu: all menu_items rows. sellers: [{ menu_item_id, quantity_sold }] in best-seller order.
function fakeDb(menu, sellers = [], { fail = false } = {}) {
    const calls = [];

    return {
        calls,
        async query(sql, params = []) {
            calls.push(sql);

            if (fail) throw new Error("database is down");

            if (sql.includes("FROM menu_items ORDER BY")) {
                return {
                    rows: [...menu].sort((a, b) => a.menu_item_id - b.menu_item_id)
                };
            }

            // The best-sellers query (it reads order_item_sales since issue #101).
            if (sql.includes("FROM order_items") || sql.includes("FROM order_item_sales")) {
                return {
                    rows: sellers.map((seller) => {
                        const item = menu.find((row) => row.menu_item_id === seller.menu_item_id);
                        return {
                            menu_item_id: seller.menu_item_id,
                            name: item.name,
                            image_url: item.image_url,
                            quantity_sold: seller.quantity_sold,
                            revenue: "0"
                        };
                    })
                };
            }

            throw new Error(`Unexpected query: ${sql}`);
        }
    };
}

test("no featured meals and no sales gives an empty list", async () => {
    const picks = await getTopPicks(fakeDb([meal(1), meal(2)]));
    assert.deepEqual(picks, []);
});

test("one featured meal gives one pick with rank 1", async () => {
    const picks = await getTopPicks(fakeDb([meal(1), meal(2, { is_featured: true })]));

    assert.equal(picks.length, 1);
    assert.equal(picks[0].menu_item_id, 2);
    assert.equal(picks[0].rank, 1);
    assert.equal(picks[0].reason, "featured");
    assert.equal(picks[0].best_seller_rank, null);
});

test("featured meals come first, then best sellers in their rank, each meal once", async () => {
    const menu = [
        meal(1), meal(2, { is_featured: true }), meal(3), meal(4, { is_featured: true }), meal(5)
    ];
    // Meal 4 is featured and also a best seller: it must appear once, as featured.
    const sellers = [
        { menu_item_id: 5, quantity_sold: 30 },
        { menu_item_id: 4, quantity_sold: 20 },
        { menu_item_id: 1, quantity_sold: 10 }
    ];

    const picks = await getTopPicks(fakeDb(menu, sellers));

    assert.deepEqual(picks.map((pick) => pick.menu_item_id), [2, 4, 5, 1]);
    assert.deepEqual(picks.map((pick) => pick.rank), [1, 2, 3, 4]);
    assert.deepEqual(picks.map((pick) => pick.reason), ["featured", "featured", "best_seller", "best_seller"]);
    assert.equal(picks[2].best_seller_rank, 1);
    assert.equal(picks[3].best_seller_rank, 3);
});

test("unavailable meals are left out, even if featured or best selling", async () => {
    const menu = [
        meal(1, { is_featured: true, is_available: false }),
        meal(2, { is_available: false }),
        meal(3)
    ];
    const sellers = [
        { menu_item_id: 2, quantity_sold: 50 },
        { menu_item_id: 3, quantity_sold: 5 }
    ];

    const picks = await getTopPicks(fakeDb(menu, sellers));

    assert.deepEqual(picks.map((pick) => pick.menu_item_id), [3]);
    assert.ok(picks.every((pick) => pick.is_available === true));
});

test("the list never has more than the limit", async () => {
    const menu = [];
    const sellers = [];

    for (let id = 1; id <= 15; id++) {
        menu.push(meal(id, { is_featured: id <= 3 }));
        sellers.push({ menu_item_id: id, quantity_sold: 100 - id });
    }

    const picks = await getTopPicks(fakeDb(menu, sellers.slice(0, 10)));

    assert.equal(picks.length, TOP_PICKS_LIMIT);
    assert.deepEqual(picks.map((pick) => pick.rank), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("when featured meals fill the list, best sellers are not queried", async () => {
    const menu = [];

    for (let id = 1; id <= 10; id++) {
        menu.push(meal(id, { is_featured: true }));
    }

    const db = fakeDb(menu, [{ menu_item_id: 1, quantity_sold: 3 }]);
    const picks = await getTopPicks(db);

    assert.equal(picks.length, TOP_PICKS_LIMIT);
    assert.equal(db.calls.length, 1);
});

test("a database without the is_featured column still returns best sellers", async () => {
    const menu = [meal(1), meal(2)].map(({ is_featured, ...row }) => row);
    const picks = await getTopPicks(fakeDb(menu, [{ menu_item_id: 2, quantity_sold: 6 }]));

    assert.deepEqual(picks.map((pick) => [pick.menu_item_id, pick.reason]), [[2, "best_seller"]]);
    assert.equal(picks[0].is_featured, false);
});

test("picks carry the live menu fields the slideshow shows", async () => {
    const picks = await getTopPicks(fakeDb([
        meal(7, { is_featured: true, name: "Adobo", price: "95.50", image_url: "https://example.com/a.jpg" })
    ]));

    assert.deepEqual(picks[0], {
        rank: 1,
        menu_item_id: 7,
        name: "Adobo",
        description: null,
        price: "95.50",
        image_url: "https://example.com/a.jpg",
        category: "rice_meals",
        is_available: true,
        is_featured: true,
        reason: "featured",
        best_seller_rank: null
    });
});

// ----- GET /api/menu/top-picks -----
// The route's database module is swapped for the fake one before the router loads.
async function requestTopPicks(db) {
    const dbPath = path.join(__dirname, "..", "db.js");
    const routePath = path.join(__dirname, "..", "routes", "menu.js");

    delete require.cache[routePath];
    require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: db };

    const express = require("express");
    const app = express();
    app.use("/api/menu", require(routePath));

    const server = app.listen(0);
    const port = server.address().port;

    try {
        const response = await fetch(`http://127.0.0.1:${port}/api/menu/top-picks`);
        return { status: response.status, body: await response.json() };
    } finally {
        server.close();
        delete require.cache[routePath];
        delete require.cache[dbPath];
    }
}

test("GET /api/menu/top-picks returns the shared list and the limit", async () => {
    const menu = [meal(1, { is_featured: true }), meal(2)];
    const result = await requestTopPicks(fakeDb(menu, [{ menu_item_id: 2, quantity_sold: 4 }]));

    assert.equal(result.status, 200);
    assert.equal(result.body.limit, TOP_PICKS_LIMIT);
    assert.deepEqual(result.body.items.map((pick) => [pick.rank, pick.menu_item_id, pick.reason]), [
        [1, 1, "featured"],
        [2, 2, "best_seller"]
    ]);
});

test("GET /api/menu/top-picks is not mistaken for a menu item ID", async () => {
    const result = await requestTopPicks(fakeDb([]));

    assert.equal(result.status, 200);
    assert.deepEqual(result.body.items, []);
});

test("GET /api/menu/top-picks returns a safe 500 when the database fails", async () => {
    const originalError = console.error;
    console.error = () => {};

    try {
        const result = await requestTopPicks(fakeDb([], [], { fail: true }));

        assert.equal(result.status, 500);
        assert.deepEqual(result.body, { message: "Failed to load top picks" });
    } finally {
        console.error = originalError;
    }
});
