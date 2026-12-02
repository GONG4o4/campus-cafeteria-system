export function needsDecision(order) {
  return order?.resolutionStatus === 'open' || order?.resolutionStatus === 'refund_requested'
}

function clockOf(text) {
  if (typeof text !== 'string') return ''

  const [hour, minute] = text.slice(11, 16).split(':').map(Number)

  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return ''

  const suffix = hour >= 12 ? 'PM' : 'AM'
  const shownHour = hour % 12 === 0 ? 12 : hour % 12

  return `${shownHour}:${String(minute).padStart(2, '0')} ${suffix}`
}

export function getResolutionMessage(reason, status, requestedAt) {
  if (status === 'refund_requested') {
    if (reason === 'customer_cancelled') {
      return 'You requested to cancel this paid order. Your refund request was sent to the cafeteria staff, who process refunds by hand through HitPay. Your order will not be prepared.'
    }

    return 'Your refund request was sent to the cafeteria staff. Refunds are made by hand through HitPay, so it may take a little while. Your order will not be prepared.'
  }

  const time = clockOf(requestedAt)
  const wanted = time ? `your ${time} pickup` : 'your pickup'

  if (reason === 'slot_full') {
    return `We received your payment, but the place for ${wanted} was taken before it arrived. Your order has not been sent to the kitchen yet. Please choose what you would like to do.`
  }

  if (reason === 'time_passed') {
    return `We received your payment, but it arrived too late for the kitchen to prepare ${wanted} on time. Your order has not been sent to the kitchen yet. Please choose what you would like to do.`
  }

  if (reason === 'paid_after_cancel') {
    return 'You cancelled this order, but a payment for it still arrived. The order has not been sent to the kitchen. Please choose what you would like to do.'
  }

  return 'Your payment was received, but your order needs a decision before it goes to the kitchen.'
}

export const resolutionReasonLabels = {
  slot_full: 'Pickup time was full',
  time_passed: 'Paid too late for the pickup time',
  paid_after_cancel: 'Paid after the customer cancelled',
  customer_cancelled: 'Customer requested cancellation',
}
