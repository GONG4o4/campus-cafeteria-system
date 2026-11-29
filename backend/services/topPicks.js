// Top Picks: the single list shown on the customer menu, the landing page
// and the staff dashboard. Every page reads it from GET /api/menu/top-picks,
// so no page works out its own ranking.
//
// Rules (same as the old menu page logic, now in one place):
//   1. Featured meals (set by staff on Menu management), in menu order.
//   2. Then the best sellers from services/bestSellers.js, in their rank.
//   3. Only meals that are available right now, and each meal only once.
//   4. At most TOP_PICKS_LIMIT meals.
//
// The menu is read once with SELECT *, so a database without the
// is_featured column (migration 006 not applied yet) still works:
// it simply has no featured meals.
const { getBestSellers } = require("./bestSellers");

const TOP_PICKS_LIMIT = 8;

function toPick(item, reason, bestSellerRank) {
    return {
        menu_item_id: item.menu_item_id,
        name: item.name,
        description: item.description ?? null,
        price: item.price,
        image_url: item.image_url ?? null,
        category: item.category ?? null,
        is_available: item.is_available === true,
        is_featured: item.is_featured === true,
        reason,
        best_seller_rank: bestSellerRank
    };
}

async function getTopPicks(db) {
    const menu = await db.query("SELECT * FROM menu_items ORDER BY menu_item_id ASC");

    const picks = [];
    const added = new Set();

    for (const item of menu.rows) {
        if (picks.length >= TOP_PICKS_LIMIT) break;

        if (item.is_featured === true && item.is_available === true) {
            picks.push(toPick(item, "featured", null));
            added.add(item.menu_item_id);
        }
    }

    if (picks.length < TOP_PICKS_LIMIT) {
        const bestSellers = await getBestSellers(db);

        for (const seller of bestSellers) {
            if (picks.length >= TOP_PICKS_LIMIT) break;
            if (added.has(seller.menu_item_id)) continue;

            const item = menu.rows.find((row) => row.menu_item_id === seller.menu_item_id);

            if (item && item.is_available === true) {
                picks.push(toPick(item, "best_seller", seller.rank));
                added.add(item.menu_item_id);
            }
        }
    }

    return picks.map((pick, index) => ({ rank: index + 1, ...pick }));
}

module.exports = {
    TOP_PICKS_LIMIT,
    getTopPicks
};
