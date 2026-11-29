# Top Picks (Issue #94)

One list of Top Picks is shared by:

- the customer menu slideshow (`frontend/src/components/menu/TopPicksCarousel.jsx`)
- the landing page "Top Picks" section (first 4 picks)
- the staff dashboard "Top Picks on the customer menu" list (`frontend/src/components/StaffTopPicks.jsx`)

All three read `GET /api/menu/top-picks`. No page ranks meals by itself.

## How picks are chosen

Backend: `backend/services/topPicks.js`

1. Featured meals (staff turn this on in **Menu management**), in menu order.
2. Then the best sellers from `backend/services/bestSellers.js` (picked-up orders in the last 30 days), in their best-seller rank.
3. Only meals that are available right now. Each meal appears once.
4. At most 8 picks.

To change the rules, edit `topPicks.js` only. Every page follows automatically.

## API

```
GET /api/menu/top-picks
```

Public and read-only, like `GET /api/menu`.

```json
{
  "items": [
    {
      "rank": 1,
      "menu_item_id": 2,
      "name": "Test Rice Meal",
      "description": "Sample meal",
      "price": "75.00",
      "image_url": null,
      "category": "rice_meals",
      "is_available": true,
      "is_featured": true,
      "reason": "featured",
      "best_seller_rank": null
    }
  ],
  "limit": 8
}
```

- `rank` is the order to show (1 = first).
- `reason` is `featured` or `best_seller`. `best_seller_rank` is set only for best sellers.
- An empty `items` list means there are no picks right now.
- On a database error the response is `500 { "message": "Failed to load top picks" }`.

## Customer slideshow

- Swipe on phones, or use the previous/next buttons, the dots, or the left/right arrow keys.
- Each slide shows the photo (with a fallback), a "Top Pick #n" label, featured or best seller, the name, the price and whether it is available.
- **Add** uses the normal cart flow with the same menu item as the menu grid. Meals that became unavailable show "Unavailable" and cannot be added.
- Loading shows placeholder slides. An error shows a message with **Try again**, and the old picks are cleared. An empty list shows "No top picks right now".
- Picks reload together with the menu: **Refresh menu**, returning to the tab, or a menu change.
- The slideshow is hidden while the customer is searching, as before.

The staff list reloads on **Refresh dashboard**.

## Tests

```
node --test backend/test/topPicks.test.js
node --test frontend/src/utils/topPicks.test.js
```

They use a fake database, so no PostgreSQL connection is needed.
