let synced = false;

const PHOTO_BY_NAME = {
    "chicken adobo rice":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a7/Chicken_adobo_with_rice_and_beans.jpg/960px-Chicken_adobo_with_rice_and_beans.jpg",
    "chicken adobo with rice":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a7/Chicken_adobo_with_rice_and_beans.jpg/960px-Chicken_adobo_with_rice_and_beans.jpg",
    "classic pancit canton":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/9/9a/Lucky_Me_instant_pancit_canton_noodles_%28Philippines%29_02.jpg/960px-Lucky_Me_instant_pancit_canton_noodles_%28Philippines%29_02.jpg",
    "house iced tea":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e1/NCI_iced_tea.jpg/960px-NCI_iced_tea.jpg",
    "pork sinigang with rice":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/b/b1/Sinigang_na_Baboy.jpg/960px-Sinigang_na_Baboy.jpg",
    "tapsilog":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/0/05/Tapsilog_in_U.P._Campus%2C_Diliman%2C_Quezon_City.jpg/960px-Tapsilog_in_U.P._Campus%2C_Diliman%2C_Quezon_City.jpg",
    "tocilog":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/5/5f/Tosilog.jpg/960px-Tosilog.jpg",
    "fried chicken with rice":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/7/71/Fried_rice_with_chicken_%2817234644521%29.jpg/960px-Fried_rice_with_chicken_%2817234644521%29.jpg",
    "pork sisig with rice":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/4/48/Sizzling_Sisig.jpg/960px-Sizzling_Sisig.jpg",
    "chicken curry with rice":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/f/fa/Hainanese_Curry_Rice_by_Banej.jpg/960px-Hainanese_Curry_Rice_by_Banej.jpg",
    "bicol express with rice":
        "https://upload.wikimedia.org/wikipedia/commons/7/7e/Bicol_express.jpg",
    "lechon kawali with rice":
        "https://upload.wikimedia.org/wikipedia/commons/c/cc/Lechon_Kawali.jpg",
    "beef caldereta with rice":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/8/87/Beef_caldereta_from_the_Philippines.jpg/960px-Beef_caldereta_from_the_Philippines.jpg",
    "pancit canton":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/0/0e/02635jfPancit_canton_bihonfvf.jpg/960px-02635jfPancit_canton_bihonfvf.jpg",
    "lumpiang shanghai (5 pcs)":
        "https://upload.wikimedia.org/wikipedia/commons/9/95/Lumpiang_Shanghai_%28Philippines%29.jpg",
    "kwek-kwek (6 pcs)":
        "https://upload.wikimedia.org/wikipedia/commons/a/a0/Fishball_and_Kwek-kwek%2C_Capalonga_%28S._Ciencia%29_-_Flickr.jpg",
    "turon (2 pcs)":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/2/2b/Turon.jpg/960px-Turon.jpg",
    "banana cue":
        "https://upload.wikimedia.org/wikipedia/commons/f/f1/Banana_cue_being_cooked.jpg",
    "siopao asado":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/8/84/Steamed-Pork-Buns-BBQ_Siopao-Asado-Recipe.webp/960px-Steamed-Pork-Buns-BBQ_Siopao-Asado-Recipe.webp",
    "hotdog sandwich":
        "https://upload.wikimedia.org/wikipedia/commons/c/c2/Hot_Dog_Roll_2.jpg",
    "iced tea":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e1/NCI_iced_tea.jpg/960px-NCI_iced_tea.jpg",
    "calamansi juice":
        "https://upload.wikimedia.org/wikipedia/commons/2/2b/Limeade.jpg",
    "iced coffee":
        "https://upload.wikimedia.org/wikipedia/commons/2/2c/Ice_coffee_image.jpg",
    "buko juice":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/6/6b/Buko_juice_%28coconut_water_in_the_Philippines%29.jpg/960px-Buko_juice_%28coconut_water_in_the_Philippines%29.jpg",
    "hot chocolate":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/6/6e/Hot_chocolate_p1150797.jpg/960px-Hot_chocolate_p1150797.jpg",
    "pineapple juice (can)":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/9/96/Pineapple_juice_mixed_with_pear-lemon-chia_seeds-2860722.jpg/960px-Pineapple_juice_mixed_with_pear-lemon-chia_seeds-2860722.jpg",
    "bottled water":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/d/dd/Tube_well_drinking_water_bottle_Sri_Lanka.jpg/960px-Tube_well_drinking_water_bottle_Sri_Lanka.jpg",
    "halo-halo":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/3/30/Halo_halo1.jpg/960px-Halo_halo1.jpg",
    "leche flan":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/4/43/Homemade_Flan.jpg/960px-Homemade_Flan.jpg",
    "buko pandan":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/4/40/Lychee%2C_mango%2C_macapuno_coconut_string%2C_nata_de_coco%2C_jackfruit.jpg/960px-Lychee%2C_mango%2C_macapuno_coconut_string%2C_nata_de_coco%2C_jackfruit.jpg",
    "mais con yelo":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/7/76/Mais_con_yelo.jpg/960px-Mais_con_yelo.jpg",
    "maja blanca":
        "https://upload.wikimedia.org/wikipedia/commons/7/7d/Majablanca.jpg",
    "spaghetti":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/9/97/Filipino_style_spaghetti.jpg/960px-Filipino_style_spaghetti.jpg"
};

const NAME_AND_DESC_CLEANUPS = [
    {
        matchName: "sample chicken adobo rice",
        newName: "Chicken Adobo Rice",
        newDesc: "Savory braised chicken in soy sauce, vinegar, and garlic served with steamed rice."
    },
    {
        matchName: "sample pancit canton",
        newName: "Classic Pancit Canton",
        newDesc: "Stir-fried canton noodles tossed with vegetables and savory soy glaze."
    },
    {
        matchName: "sample iced tea",
        newName: "House Iced Tea",
        newDesc: "Refreshing chilled house-brewed iced tea with a hint of citrus."
    },
    {
        matchName: "siomai rice",
        onlyTestDesc: true,
        newDesc: "Steamed pork siomai served over garlic rice with calamansi and chili garlic sauce."
    },
    {
        matchName: "spaghetti",
        onlyTestDesc: true,
        newDesc: "Sweet-style Filipino spaghetti topped with rich meat sauce, hotdog slices, and grated cheese."
    }
];

async function ensureMenuPhotosAndCleanNames(db) {
    if (synced) return;

    try {
        for (const item of NAME_AND_DESC_CLEANUPS) {
            if (item.newName) {
                await db.query(
                    `UPDATE menu_items
                     SET name = $1,
                         description = CASE
                             WHEN description IS NULL OR TRIM(description) = '' OR LOWER(TRIM(description)) IN ('sample item for testing', 'test')
                             THEN $2
                             ELSE description
                         END,
                         updated_at = CURRENT_TIMESTAMP
                     WHERE LOWER(TRIM(name)) = $3`,
                    [item.newName, item.newDesc, item.matchName]
                );
            } else if (item.onlyTestDesc) {
                await db.query(
                    `UPDATE menu_items
                     SET description = $1,
                         updated_at = CURRENT_TIMESTAMP
                     WHERE LOWER(TRIM(name)) = $2
                       AND (description IS NULL OR TRIM(description) = '' OR LOWER(TRIM(description)) IN ('sample item for testing', 'test'))`,
                    [item.newDesc, item.matchName]
                );
            }
        }

        // Remove any remaining leading "Sample " from any meal name
        await db.query(
            `UPDATE menu_items
             SET name = TRIM(REGEXP_REPLACE(name, '^Sample\\s+', '', 'i')),
                 updated_at = CURRENT_TIMESTAMP
             WHERE name ~* '^Sample\\s+'`
        );

        const rows = await db.query(
            `SELECT menu_item_id, name, image_url FROM menu_items`
        );

        for (const row of rows.rows) {
            const key = String(row.name || "").trim().toLowerCase();
            const photoUrl = PHOTO_BY_NAME[key];
            if (!photoUrl) continue;

            const currentUrl = String(row.image_url || "").trim();
            const needsPhoto =
                !currentUrl ||
                currentUrl.includes("marionskitchen.com/filipino-spaghetti");

            if (needsPhoto) {
                await db.query(
                    `UPDATE menu_items
                     SET image_url = $1,
                         updated_at = CURRENT_TIMESTAMP
                     WHERE menu_item_id = $2`,
                    [photoUrl, row.menu_item_id]
                );
            }
        }

        synced = true;
    } catch (err) {
        console.error("Menu photo seed skipped:", err.message);
    }
}

module.exports = { ensureMenuPhotosAndCleanNames };
