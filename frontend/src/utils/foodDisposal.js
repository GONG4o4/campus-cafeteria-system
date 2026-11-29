// Helpers for the "Food to discard" panel (issue #98). The backend checks every rule.

function isValidItem(item) {
  return (
    typeof item?.name === 'string' &&
    Number.isInteger(item.quantity) &&
    item.quantity > 0 &&
    Number.isFinite(Number(item.subtotal))
  )
}

function isValidDisposal(row) {
  return (
    Number.isInteger(row?.order_id) &&
    (row.status === 'pending' || row.status === 'discarded') &&
    Array.isArray(row.items) &&
    row.items.every(isValidItem) &&
    Number.isInteger(row.total_quantity) &&
    Number.isFinite(Number(row.total_value))
  )
}

// Checks GET /api/staff/food-disposals and keeps the backend order.
export function parseFoodDisposals(data) {
  if (
    !Array.isArray(data?.disposals) ||
    !data.disposals.every(isValidDisposal) ||
    !data.summary ||
    !Number.isInteger(data.summary.pending_orders) ||
    !Number.isInteger(data.summary.discarded_orders) ||
    !Number.isInteger(data.summary.discarded_quantity) ||
    !Number.isFinite(Number(data.summary.discarded_value))
  ) {
    throw new Error('The food disposal service returned an invalid list.')
  }

  return {
    disposals: data.disposals,
    summary: {
      pendingOrders: data.summary.pending_orders,
      discardedOrders: data.summary.discarded_orders,
      discardedQuantity: data.summary.discarded_quantity,
      discardedValue: Number(data.summary.discarded_value),
    },
  }
}

// "2026-11-29T14:05:00" -> "Nov 29, 2:05 PM" (the server already sends Manila time).
export function formatDisposalTime(text) {
  if (!text) return ''

  const [date, time] = text.split('T')
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const suffix = hour < 12 ? 'AM' : 'PM'
  const shownHour = hour % 12 === 0 ? 12 : hour % 12

  return `${months[month - 1]} ${day}, ${year} ${shownHour}:${String(minute).padStart(2, '0')} ${suffix}`
}

export function describeItems(items) {
  return items.map((item) => `${item.quantity} × ${item.name}`).join(', ')
}
