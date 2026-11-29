import { needsDecision } from './resolution'

export const orderFilters = [
  { id: 'all', label: 'All orders' },
  { id: 'active', label: 'Active' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
]

export const orderStatuses = {
  pending: {
    label: 'Pending',
    step: 0,
    message: 'Your order is waiting to be prepared.',
  },
  preparing: {
    label: 'Preparing',
    step: 1,
    message: 'The kitchen is preparing your order.',
  },
  ready: {
    label: 'Ready for pickup',
    step: 2,
    message: 'Your order is ready. Bring your queue number to the counter.',
  },
  picked_up: {
    label: 'Completed',
    step: 3,
    message: 'Your order has been picked up.',
  },
  cancelled: { label: 'Cancelled', message: 'This order was cancelled.' },
  // Paid, but the pickup needs a decision first (utils/resolution.js).
  needs_decision: {
    label: 'Action needed',
    message: 'Your payment was received. Please choose how you would like to collect your order.',
  },
  no_show: {
    label: 'Not collected',
    message: 'This order was not collected and was recorded as a no-show.',
  },
}

export function filterOrders(orders, filter) {
  return orders.filter((order) => {
    // An order waiting for a pickup decision is still active, even when it was
    // cancelled before the payment arrived.
    if (needsDecision(order)) return filter === 'all' || filter === 'active'
    if (filter === 'active')
      return ['pending', 'preparing', 'ready'].includes(order.status)
    if (filter === 'completed') return order.status === 'picked_up'
    if (filter === 'cancelled') return order.status === 'cancelled'
    return true
  })
}

export const formatMoney = (amount) =>
  new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
  }).format(amount)

export const formatOrderDate = (date) =>
  new Intl.DateTimeFormat('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Manila',
  }).format(new Date(date))
