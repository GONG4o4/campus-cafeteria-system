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

export function parseTopPicks(data) {
  if (!Array.isArray(data?.items) || data.items.some((pick) => !isValidPick(pick))) {
    throw new Error('The top picks service returned an invalid list.')
  }

  return data.items.map((pick) => ({ ...pick }))
}

export function getPickLabel(pick) {
  return pick.reason === 'featured' ? 'Featured' : 'Best seller'
}
