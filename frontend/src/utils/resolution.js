// Paid orders whose pickup could not be honoured (migration 010).
//
// The backend flags such an order with a reason and does NOT change the
// pickup time on its own. Until the customer (or staff) decides, the order is
// not in the kitchen queue and has no queue number.
//
// resolutionStatus: null            an ordinary order
//                   'open'          the customer has to choose
//                   'refund_requested'  the customer asked for a refund, staff refund it by hand
//                   'resolved'      decided (resolutionOutcome: 'slot' | 'asap' | 'refunded')

export function needsDecision(order) {
  return order?.resolutionStatus === 'open' || order?.resolutionStatus === 'refund_requested'
}

// "2026-11-28T10:30:00" (already Asia/Manila time) -> "10:30 AM"
function clockOf(text) {
  if (typeof text !== 'string') return ''

  const [hour, minute] = text.slice(11, 16).split(':').map(Number)

  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return ''

  const suffix = hour >= 12 ? 'PM' : 'AM'
  const shownHour = hour % 12 === 0 ? 12 : hour % 12

  return `${shownHour}:${String(minute).padStart(2, '0')} ${suffix}`
}

// Plain-language explanation for the customer. `requestedAt` is the original
// pickup time the customer asked for (may be empty for an ASAP order).
export function getResolutionMessage(reason, status, requestedAt) {
  if (status === 'refund_requested') {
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

// Same wording for the staff screen.
export const resolutionReasonLabels = {
  slot_full: 'Pickup time was full',
  time_passed: 'Paid too late for the pickup time',
  paid_after_cancel: 'Paid after the customer cancelled',
}
