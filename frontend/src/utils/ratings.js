// Helpers for food ratings (issue #95). The backend checks every rule;
// these only format and look up values for the pages.

export const ratingLabels = {
  1: 'Poor',
  2: 'Fair',
  3: 'Good',
  4: 'Very good',
  5: 'Excellent',
}

export function describeRating(value) {
  return `${value} ${value === 1 ? 'star' : 'stars'} – ${ratingLabels[value]}`
}

// Key for one rating: one per order and menu item.
export function ratingKey(orderId, menuItemId) {
  return `${orderId}:${menuItemId}`
}

// Turns GET /api/ratings/mine into a lookup by ratingKey.
export function indexMyRatings(data) {
  if (!Array.isArray(data?.ratings)) {
    throw new Error('The ratings service returned an invalid list.')
  }

  const byKey = {}

  for (const item of data.ratings) {
    byKey[ratingKey(item.order_id, item.menu_item_id)] = {
      rating: item.rating,
      edited: item.edited === true,
    }
  }

  return byKey
}

// Turns GET /api/ratings/summary into a lookup by menu_item_id.
// Items that are missing simply have no ratings yet.
export function indexRatingSummary(data) {
  if (!Array.isArray(data?.items)) {
    throw new Error('The ratings service returned an invalid summary.')
  }

  const byItem = {}

  for (const item of data.items) {
    if (
      !Number.isInteger(item?.menu_item_id) ||
      !Number.isFinite(item.average_rating) ||
      !Number.isInteger(item.rating_count) ||
      item.rating_count < 1
    ) {
      throw new Error('The ratings service returned an invalid summary.')
    }

    byItem[item.menu_item_id] = {
      average: item.average_rating,
      count: item.rating_count,
    }
  }

  return byItem
}

// Always one decimal place, for example 4 -> "4.0" and 4.25 -> "4.3".
export function formatAverage(average) {
  return Number(average).toFixed(1)
}

export function formatRatingCount(count) {
  return `${count} ${count === 1 ? 'rating' : 'ratings'}`
}

// Each meal in an order can be rated once, even if it appears on two lines.
export function getRatableItems(order) {
  const seen = new Set()
  const items = []

  for (const item of order.items) {
    if (Number.isInteger(item.menuItemId) && !seen.has(item.menuItemId)) {
      seen.add(item.menuItemId)
      items.push({ menuItemId: item.menuItemId, name: item.name })
    }
  }

  return items
}
