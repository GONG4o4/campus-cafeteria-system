let synced = false;

const PHOTO_BY_NAME = {
    "chicken adobo rice":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a7/Chicken_adobo_with_rice_and_beans.jpg/960px-Chicken_adobo_with_rice_and_beans.jpg",
    "chicken adobo with rice":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a7/Chicken_adobo_with_rice_and_beans.jpg/960px-Chicken_adobo_with_rice_and_beans.jpg",
    "classic pancit canton":
        "https://upload.wikimedia.org/wikipedia/commons/thumb/7/7e/3936Baliuag_Bulacan_Landmarks_during_the_2020_coronavirus_pandemic_26.jpg/960px-3936Baliuag_Bulacan_Landmarks_during_the_2020_coronavirus_pandemic_26.jpg",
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

const GALLERY_BY_NAME = {
    "chicken adobo rice": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/3/38/Chicken_adobo.jpg/960px-Chicken_adobo.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/f/f2/Filipino_Chicken_Adobo_1.jpg/960px-Filipino_Chicken_Adobo_1.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Filipino_Chicken_Adobo_with_rice_2.jpg/960px-Filipino_Chicken_Adobo_with_rice_2.jpg"
    ],
    "classic pancit canton": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/7/7e/3936Baliuag_Bulacan_Landmarks_during_the_2020_coronavirus_pandemic_26.jpg/960px-3936Baliuag_Bulacan_Landmarks_during_the_2020_coronavirus_pandemic_26.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/0/0a/3936Baliuag_Bulacan_Landmarks_during_the_2020_coronavirus_pandemic_43.jpg/960px-3936Baliuag_Bulacan_Landmarks_during_the_2020_coronavirus_pandemic_43.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/7/78/7202Photos_taken_2020_coronavirus_pandemic_Baliuag%2C_Bulacan_34.jpg/960px-7202Photos_taken_2020_coronavirus_pandemic_Baliuag%2C_Bulacan_34.jpg"
    ],
    "house iced tea": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e1/NCI_iced_tea.jpg/960px-NCI_iced_tea.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/f/f3/Glass_of_iced_tea_-_Evan_Swigart.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/e/e2/Pitcher_and_glass_of_iced_tea_-_Evan_Swigart.jpg"
    ],
    "siomai rice": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/b/bb/Dimsum_Siomai_WF.jpg/960px-Dimsum_Siomai_WF.jpg"
    ],
    "pork sinigang with rice": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/b/b1/Sinigang_na_Baboy.jpg/960px-Sinigang_na_Baboy.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/f/f3/Pork_sinigang.JPG/960px-Pork_sinigang.JPG",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/b/bd/Sinigang_na_Baboy_%28cropped%29.jpg/960px-Sinigang_na_Baboy_%28cropped%29.jpg"
    ],
    "tapsilog": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a6/Tapsilog.jpg/960px-Tapsilog.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/b/b7/Food_%26_Local_Flavors_1.jpg/960px-Food_%26_Local_Flavors_1.jpg"
    ],
    "tocilog": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/c/c3/Tocino.jpg/960px-Tocino.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/c/c8/-SavorFilipino_continues..._breakfast_with_my_parents._Long-Tocilog_-Filipino_-FilipinoFood_-Breakfast_-tocino_-longanisa_%2814909075278%29.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/3/30/-SavorFilipino_continues..._Toci-Long-silog_-FilipinoFood_-Breakfast_-tocino_-longanisa_%2815095209992%29.jpg"
    ],
    "fried chicken with rice": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/7/71/Fried_rice_with_chicken_%2817234644521%29.jpg/960px-Fried_rice_with_chicken_%2817234644521%29.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/7/7e/Plates_of_Jollof_Rice%2C_Fried_Rice_and_Chicken.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/2/29/Fried_rice_and_chicken_garnished_with_sweet_corn%2C_carrot_and_green_peas.jpg"
    ],
    "pork sisig with rice": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/b/b6/Sisig_%2832623486%29.jpg/960px-Sisig_%2832623486%29.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/4/4c/Sisig_2.JPG/960px-Sisig_2.JPG",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/b/be/Sisig_at_Gerrys_Grill_1.jpg/960px-Sisig_at_Gerrys_Grill_1.jpg"
    ],
    "chicken curry with rice": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e5/Thai_green_chicken_curry_and_roti.jpg/960px-Thai_green_chicken_curry_and_roti.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/e/ee/Chicken_curry_gravy.jpg/960px-Chicken_curry_gravy.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e4/Chicken_curry_and_rice.jpg/960px-Chicken_curry_and_rice.jpg"
    ],
    "bicol express with rice": [
        "https://upload.wikimedia.org/wikipedia/commons/7/7e/Bicol_express.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/e/e8/Bicol_Express.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/2/2d/09481jfCuisine_Foods_Fruits_Philippines_Baliuag_Bulacanfvf_22.jpg/960px-09481jfCuisine_Foods_Fruits_Philippines_Baliuag_Bulacanfvf_22.jpg"
    ],
    "lechon kawali with rice": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/7/7d/Pork_Lechon_Belly.jpg/960px-Pork_Lechon_Belly.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/c/c6/Lechong_Kawali_at_La_Herencia_Comida.jpg/960px-Lechong_Kawali_at_La_Herencia_Comida.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/0/08/Chicharon_sa_Carcar_1.jpg/960px-Chicharon_sa_Carcar_1.jpg"
    ],
    "beef caldereta with rice": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e2/Beef_caldereta.jpg/960px-Beef_caldereta.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/4/4e/Caldereta_de_ternera_con_verduras.jpg/960px-Caldereta_de_ternera_con_verduras.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/d/df/Beef_Caldereta_Special.jpg/960px-Beef_Caldereta_Special.jpg"
    ],
    "pancit canton": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/b/b6/Pancit_Ilonggo_Style_-_12110089845.jpg/960px-Pancit_Ilonggo_Style_-_12110089845.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/2/2b/A_Savory_Squash_Pancit.jpg/960px-A_Savory_Squash_Pancit.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/7/7e/Pancit_Canton_with_Rice.jpg/960px-Pancit_Canton_with_Rice.jpg"
    ],
    "lumpiang shanghai (5 pcs)": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/c/c2/Lumpiang_Shanghai_as_street_food.jpg/960px-Lumpiang_Shanghai_as_street_food.jpg"
    ],
    "kwek-kwek (6 pcs)": [
        "https://upload.wikimedia.org/wikipedia/commons/a/a0/Fishball_and_Kwek-kwek%2C_Capalonga_%28S._Ciencia%29_-_Flickr.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/7/77/Kwek-Kwek_or_quail_eggs.jpg/960px-Kwek-Kwek_or_quail_eggs.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/4/44/Lugaw_and_goto_with_kwek-kwek.jpg/960px-Lugaw_and_goto_with_kwek-kwek.jpg"
    ],
    "turon (2 pcs)": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/7/79/Pinoy_Turon.jpg/960px-Pinoy_Turon.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/a/aa/Turon_in_paper_tray.jpg/960px-Turon_in_paper_tray.jpg"
    ],
    "banana cue": [
        "https://upload.wikimedia.org/wikipedia/commons/6/60/Banana_cue.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/7/70/Saba_Banana_at_Carbon_Public_Market.jpg/960px-Saba_Banana_at_Carbon_Public_Market.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/0/0e/Banana_Q.jpg/960px-Banana_Q.jpg"
    ],
    "siopao asado": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/4_siopaos.JPG/960px-4_siopaos.JPG",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/8/84/Steamed-Pork-Buns-BBQ_Siopao-Asado-Recipe.webp/960px-Steamed-Pork-Buns-BBQ_Siopao-Asado-Recipe.webp",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/8/81/Asado_roll_%28baked_siopao%29_from_the_Philippines_01.jpg/960px-Asado_roll_%28baked_siopao%29_from_the_Philippines_01.jpg"
    ],
    "hotdog sandwich": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/60m_Hot_Dog_Akasaka_Aug4_06.jpeg/960px-60m_Hot_Dog_Akasaka_Aug4_06.jpeg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/b/b9/These_made_some_killer_hot_dog_buns_%284880907896%29.jpg/960px-These_made_some_killer_hot_dog_buns_%284880907896%29.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/d/d7/Hot_dog_with_homemade_hot_dog_bun.jpg/960px-Hot_dog_with_homemade_hot_dog_bun.jpg"
    ],
    "iced tea": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a9/Glass_of_Iced_Tea.jpg/960px-Glass_of_Iced_Tea.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e1/NCI_iced_tea.jpg/960px-NCI_iced_tea.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/6/6a/Iced_tea_with_ice_cubes.jpg/960px-Iced_tea_with_ice_cubes.jpg"
    ],
    "calamansi juice": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/c/c2/Calamansi_juice_%28Filipino_lemonade%29.jpg/960px-Calamansi_juice_%28Filipino_lemonade%29.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/9/99/Juice_Dispenser_Cucumber%2C_Lemonade%2C_and_Calamansi_at_Davao_City.jpg/960px-Juice_Dispenser_Cucumber%2C_Lemonade%2C_and_Calamansi_at_Davao_City.jpg"
    ],
    "iced coffee": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/b/be/Ice_Coffee_meets_Soy_Milk.jpg/960px-Ice_Coffee_meets_Soy_Milk.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/4/47/Ice_Milk_Coffee_%28contemporary-style%29_in_Foresthree_Coffee_T%27Pura_branch_-_Telanaipura%2C_Kota_Jambi%2C_JA.jpg/960px-Ice_Milk_Coffee_%28contemporary-style%29_in_Foresthree_Coffee_T%27Pura_branch_-_Telanaipura%2C_Kota_Jambi%2C_JA.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/9/92/Vietnamese_coffee_with_milk_and_ice.jpg/960px-Vietnamese_coffee_with_milk_and_ice.jpg"
    ],
    "buko juice": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/d/df/Coconut_drink.jpg/960px-Coconut_drink.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/5/5c/Coconut_Drink%2C_Pangandaran.JPG/960px-Coconut_Drink%2C_Pangandaran.JPG",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/a/af/Drinking_green_coconut_at_Cox%27s_Bazar_%283994259542%29.jpg/960px-Drinking_green_coconut_at_Cox%27s_Bazar_%283994259542%29.jpg"
    ],
    "hot chocolate": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/6/6e/Hot_chocolate_p1150797.jpg/960px-Hot_chocolate_p1150797.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a3/Hot_chocolate_with_marshmellow.jpg/960px-Hot_chocolate_with_marshmellow.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/6/6d/Cup_of_Hot_Chocolate.jpg/960px-Cup_of_Hot_Chocolate.jpg"
    ],
    "pineapple juice (can)": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/5/56/1984_Oaxaca_fruit_juice_booth._Spielvogel_Archiv.jpg/960px-1984_Oaxaca_fruit_juice_booth._Spielvogel_Archiv.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/d/d5/Advert_for_West_Indian_Lime_Juice_Wellcome_L0040443.jpg/960px-Advert_for_West_Indian_Lime_Juice_Wellcome_L0040443.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/Juice_Production_Armenia_3.jpg/960px-Juice_Production_Armenia_3.jpg"
    ],
    "bottled water": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/1/17/Macaca_fascicularis_drinking_water_from_a_bottle.jpg/960px-Macaca_fascicularis_drinking_water_from_a_bottle.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/d/dd/Tube_well_drinking_water_bottle_Sri_Lanka.jpg/960px-Tube_well_drinking_water_bottle_Sri_Lanka.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/f/f7/Drinking_water-Emmet_Square.jpg/960px-Drinking_water-Emmet_Square.jpg"
    ],
    "halo-halo": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/3/30/Halo_halo1.jpg/960px-Halo_halo1.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/1/1e/Halo_Halo.jpg/960px-Halo_Halo.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/d/d4/Halo_Halo_x2.jpg/960px-Halo_Halo_x2.jpg"
    ],
    "leche flan": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/9/96/Flan_con_dulce_de_leche.jpg/960px-Flan_con_dulce_de_leche.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/4/43/Homemade_Flan.jpg/960px-Homemade_Flan.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/c/cd/Flan_con_dulce_de_leche_2.jpg/960px-Flan_con_dulce_de_leche_2.jpg"
    ],
    "buko pandan": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/8/8b/YosriKuihTepungPelita.jpg/960px-YosriKuihTepungPelita.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/0/0b/Pandan_Sticky_Rice_Puddings_with_Palm_Sugar_Syrup_-_Nelayan_Bakery_%282049255601%29.jpg/960px-Pandan_Sticky_Rice_Puddings_with_Palm_Sugar_Syrup_-_Nelayan_Bakery_%282049255601%29.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/6/61/Pandan_leaves_in_a_pot_for_Vietnamese_pudding_dessert_%28che_chuoi%29.jpg/960px-Pandan_leaves_in_a_pot_for_Vietnamese_pudding_dessert_%28che_chuoi%29.jpg"
    ],
    "mais con yelo": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/7/76/Mais_con_yelo.jpg/960px-Mais_con_yelo.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/6/68/Breakfast_%26_Dining_3.jpg/960px-Breakfast_%26_Dining_3.jpg"
    ],
    "maja blanca": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/6/66/Maja_Blanca_%28Coconut_Pudding%29.jpg/960px-Maja_Blanca_%28Coconut_Pudding%29.jpg"
    ],
    "spaghetti": [
        "https://upload.wikimedia.org/wikipedia/commons/thumb/0/01/Lutong_Bahay_-_Pasta_alla_Carbonara.jpg/960px-Lutong_Bahay_-_Pasta_alla_Carbonara.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/6/60/Spaghettijf.JPG/960px-Spaghettijf.JPG",
        "https://upload.wikimedia.org/wikipedia/commons/thumb/1/1a/01599jfCuisine_of_Bulacan_sauces_vegetables_foodsfvf_23.jpg/960px-01599jfCuisine_of_Bulacan_sauces_vegetables_foodsfvf_23.jpg"
    ]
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
            `SELECT menu_item_id, name, image_url, gallery_urls FROM menu_items`
        );

        for (const row of rows.rows) {
            const key = String(row.name || "").trim().toLowerCase();
            const photoUrl = PHOTO_BY_NAME[key];
            const currentUrl = String(row.image_url || "").trim();
            const needsPhoto =
                !currentUrl ||
                currentUrl.includes("marionskitchen.com/filipino-spaghetti") ||
                currentUrl.includes("Lucky_Me_instant_pancit_canton");

            if (needsPhoto && photoUrl) {
                await db.query(
                    `UPDATE menu_items
                     SET image_url = $1,
                         updated_at = CURRENT_TIMESTAMP
                     WHERE menu_item_id = $2`,
                    [photoUrl, row.menu_item_id]
                );
            }

            const existingGallery = Array.isArray(row.gallery_urls) ? row.gallery_urls : [];
            const candidateGallery = GALLERY_BY_NAME[key] || [];
            if (existingGallery.length === 0 && candidateGallery.length > 0) {
                const effectiveMain = needsPhoto && photoUrl ? photoUrl : currentUrl;
                const extras = candidateGallery.filter((u) => u && u !== effectiveMain).slice(0, 3);
                if (extras.length > 0) {
                    await db.query(
                        `UPDATE menu_items
                         SET gallery_urls = $1::jsonb,
                             updated_at = CURRENT_TIMESTAMP
                         WHERE menu_item_id = $2`,
                        [JSON.stringify(extras), row.menu_item_id]
                    );
                }
            }
        }

        synced = true;
    } catch (err) {
        console.error("Menu photo seed skipped:", err.message);
    }
}

module.exports = { ensureMenuPhotosAndCleanNames };
