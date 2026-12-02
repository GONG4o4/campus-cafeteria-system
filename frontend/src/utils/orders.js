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
  awaiting_payment: {
    label: 'Awaiting payment',
    message:
      'Payment has not been completed yet. Complete payment in your open HitPay tab, or cancel this order if you no longer need it.',
  },
  payment_review: {
    label: 'Payment under review',
    message:
      'We received a payment that did not match the order total or currency, so your order has not been sent to the kitchen. Cafeteria staff will review and refund it through HitPay.',
  },
  needs_decision: {
    label: 'Action needed',
    message: 'Your payment was received. Please choose how you would like to collect your order.',
  },
  no_show: {
    label: 'Not collected',
    message: 'This order was not collected and was recorded as a no-show.',
  },
}

export function getOrderDisplayStatus(order) {
  if (!order) {
    return {
      label: 'Status unavailable',
      message: 'No status update available.',
      badgeKey: 'pending',
      showKitchenSteps: false,
    }
  }

  if (needsDecision(order)) {
    return {
      ...orderStatuses.needs_decision,
      badgeKey: 'pending',
      showKitchenSteps: false,
    }
  }

  if (order.status !== 'cancelled' && order.paymentStatus === 'manual_review') {
    return {
      ...orderStatuses.payment_review,
      badgeKey: 'pending',
      showKitchenSteps: false,
    }
  }

  if (order.status === 'pending' && order.paymentStatus !== 'paid') {
    return {
      ...orderStatuses.awaiting_payment,
      badgeKey: 'pending',
      showKitchenSteps: false,
    }
  }

  const info = orderStatuses[order.status] || {
    label: 'Status unavailable',
    message: 'No status update available.',
  }

  return {
    ...info,
    badgeKey: order.status,
    showKitchenSteps: order.status !== 'cancelled' && typeof info.step === 'number',
  }
}

export function isCancelledRedirectStatus(statusText) {
  if (typeof statusText !== 'string') return false
  return ['canceled', 'cancelled', 'failed'].includes(statusText.trim().toLowerCase())
}

export function filterOrders(orders, filter) {
  return orders.filter((order) => {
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
