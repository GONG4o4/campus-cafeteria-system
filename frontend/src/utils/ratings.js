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

export function ratingKey(orderId, menuItemId) {
  return `${orderId}:${menuItemId}`
}

export function indexMyRatings(data) {
  if (!Array.isArray(data?.ratings)) {
    throw new Error('The ratings service returned an invalid list.')
  }

  const byKey = {}

  for (const item of data.ratings) {
    byKey[ratingKey(item.order_id, item.menu_item_id)] = {
      rating: item.rating,
      comment: item.comment || '',
      edited: item.edited === true,
    }
  }

  return byKey
}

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

export function formatAverage(average) {
  return Number(average).toFixed(1)
}

export function formatRatingCount(count) {
  return `${count} ${count === 1 ? 'rating' : 'ratings'}`
}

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
