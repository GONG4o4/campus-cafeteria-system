// Checks the GET /api/menu/top-picks response and keeps the backend's order.
// The ranking is decided only by the backend (backend/services/topPicks.js);
// this file never sorts, filters or adds meals.

function isValidPick(pick) {
  return (
    Number.isInteger(pick?.rank) &&
    pick.rank > 0 &&
    Number.isInteger(pick.menu_item_id) &&
    pick.menu_item_id > 0 &&
    typeof pick.name === 'string' &&
    pick.price != null &&
    Number.isFinite(Number(pick.price)) &&
    Number(pick.price) >= 0 &&
    typeof pick.is_available === 'boolean' &&
    (pick.image_url == null || typeof pick.image_url === 'string') &&
    (pick.reason === 'featured' || pick.reason === 'best_seller')
  )
}

// Returns the picks in the order the backend sent them.
// Throws if anything is missing, so a broken list is never shown as current.
export function parseTopPicks(data) {
  if (!Array.isArray(data?.items) || data.items.some((pick) => !isValidPick(pick))) {
    throw new Error('The top picks service returned an invalid list.')
  }

  return data.items.map((pick) => ({ ...pick }))
}

export function getPickLabel(pick) {
  return pick.reason === 'featured' ? 'Featured' : 'Best seller'
}
